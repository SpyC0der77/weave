#!/usr/bin/env node
/**
 * Translate a Weave composition JSON into a single ffmpeg filter graph.
 *
 * Logical layers are still built separately in code (video bottom→top by
 * zIndex; video-embedded audio + audio-layer clips mixed together), but
 * everything renders in one ffmpeg pass to final.mp4 — no intermediate
 * layer files.
 *
 * Usage:
 *   node scripts/translate-composition.mjs path/to/composition.json
 *   node scripts/translate-composition.mjs composition.json --run
 *   node scripts/translate-composition.mjs composition.json --out ./render --media .
 *
 * Requires ffmpeg on PATH.
 */

import { spawn, spawnSync } from "node:child_process"
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  existsSync,
} from "node:fs"
import path from "node:path"
import process from "node:process"

const FPS = 30
const SAMPLE_RATE = 48000

const X264_PRESETS = [
  "ultrafast",
  "superfast",
  "veryfast",
  "faster",
  "fast",
  "medium",
  "slow",
  "slower",
  "veryslow",
]

function ffmpegBaseArgs() {
  return ["-y", "-hide_banner", "-stats", "-loglevel", "warning"]
}

function normalizeX264Preset(value) {
  const preset = String(value ?? "medium").toLowerCase()
  if (!X264_PRESETS.includes(preset)) {
    throw new Error(
      `Invalid x264 preset "${value}". Use one of: ${X264_PRESETS.join(", ")}`
    )
  }
  return preset
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

function printHelp() {
  console.log(`Usage:
  node scripts/translate-composition.mjs <composition.json> [options]

Options:
  --out <dir>       Output directory (default: ./output)
  --media <dir>     Root for relative media paths (default: cwd)
  --preset <name>   libx264 preset (default: medium)
  --run             Execute the generated ffmpeg command
  --print           Print the full ffmpeg command
  --help            Show help

Note: without --run this only writes the plan/script (no video is encoded).
`)
}

function parseArgs(argv) {
  const args = {
    compositionPath: null,
    outDir: path.resolve("output"),
    mediaRoot: process.cwd(),
    run: false,
    print: false,
    /** Emit job JSON on stdout (for /api/render/plan + ffmpeg.wasm). */
    planStdout: false,
    /** Use composition-relative paths in -i args (MEMFS / staged tree). */
    relativeInputs: false,
    /** Comma-separated media paths that have audio (skip ffprobe). */
    audioPaths: null,
    /** Skip existsSync checks (plan-only / wasm). */
    skipExists: false,
    /** libx264 -preset */
    preset: "medium",
  }

  const positional = []
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === "--help" || arg === "-h") {
      printHelp()
      process.exit(0)
    }
    if (arg === "--run") {
      args.run = true
      continue
    }
    if (arg === "--print") {
      args.print = true
      continue
    }
    if (arg === "--plan-stdout") {
      args.planStdout = true
      args.relativeInputs = true
      args.skipExists = true
      continue
    }
    if (arg === "--relative-inputs") {
      args.relativeInputs = true
      continue
    }
    if (arg === "--skip-exists") {
      args.skipExists = true
      continue
    }
    if (arg === "--audio-paths") {
      args.audioPaths = String(argv[++i] ?? "")
        .split(",")
        .map((p) => p.trim().replace(/\\/g, "/"))
        .filter(Boolean)
      continue
    }
    if (arg === "--preset") {
      args.preset = normalizeX264Preset(argv[++i] ?? "medium")
      continue
    }
    if (arg === "--out") {
      args.outDir = path.resolve(argv[++i] ?? "output")
      continue
    }
    if (arg === "--media") {
      args.mediaRoot = path.resolve(argv[++i] ?? ".")
      continue
    }
    if (arg.startsWith("-")) {
      console.error(`Unknown option: ${arg}`)
      printHelp()
      process.exit(1)
    }
    positional.push(arg)
  }

  if (positional.length === 0) {
    printHelp()
    process.exit(1)
  }

  args.compositionPath = path.resolve(positional[0])
  return args
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function shellQuote(value) {
  if (process.platform === "win32") {
    if (/[\s"&|;<>()[\]{}^%$]/u.test(value) || value.includes(",")) {
      return `"${value.replaceAll('"', '`"')}"`
    }
    return value
  }
  if (/[^a-zA-Z0-9_@%+=:,./-]/u.test(value)) {
    return `'${value.replaceAll("'", `'\\''`)}'`
  }
  return value
}

function ffFloat(n) {
  return Number(n).toFixed(6).replace(/\.?0+$/u, "") || "0"
}

function resolveMedia(mediaRoot, relativePath) {
  return path.resolve(mediaRoot, relativePath)
}

function ensureDir(dir) {
  mkdirSync(dir, { recursive: true })
}

function validateComposition(doc) {
  if (!doc || doc.version !== 1) {
    throw new Error("composition.version must be 1")
  }
  if (!doc.width || !doc.height || !doc.duration) {
    throw new Error("composition requires width, height, duration")
  }
  if (!Array.isArray(doc.layers)) {
    throw new Error("composition.layers must be an array")
  }
}

/** yuva420p / yuv420p require even dimensions; round down to nearest even ≥ min. */
function toEven(n, min = 0) {
  const rounded = Math.round(Number(n) || 0)
  const even = rounded - (rounded % 2)
  return Math.max(min, even)
}

function resolveClipLayout(clip, compositionWidth, compositionHeight) {
  const fitDefault = "contain"
  let x
  let y
  let width
  let height
  let fit = fitDefault

  if (!clip.layout) {
    x = 0
    y = 0
    width = toEven(compositionWidth, 2)
    height = toEven(compositionHeight, 2)
  } else {
    fit =
      clip.layout.fit === "cover" || clip.layout.fit === "stretch"
        ? clip.layout.fit
        : fitDefault
    // Even size/position avoids "Padded dimensions cannot be smaller than input"
    // after format=yuva420p rounds odd frames up.
    x = toEven(clip.layout.x, 0)
    y = toEven(clip.layout.y, 0)
    width = toEven(clip.layout.width, 2)
    height = toEven(clip.layout.height, 2)
  }

  // Circle masks fill a square (same as the editor preview).
  if (clip.mask && clip.mask.type === "circle") {
    const side = toEven(Math.min(width, height), 2)
    const cx = x + width / 2
    const cy = y + height / 2
    x = toEven(cx - side / 2, 0)
    y = toEven(cy - side / 2, 0)
    width = side
    height = side
    fit = "cover"
  }

  return { x, y, width, height, fit }
}

/** Build the scale/pad/crop chain that sizes media into the clip layout box. */
function buildLayoutScaleFilter(layout) {
  const { width, height, fit } = layout
  if (fit === "stretch") {
    return `scale=${width}:${height},format=yuva420p`
  }
  if (fit === "cover") {
    return (
      `scale=${width}:${height}:force_original_aspect_ratio=increase,` +
      `crop=${width}:${height},` +
      `format=yuva420p`
    )
  }
  // contain — letterbox inside a transparent box so overlay only covers the layout rect.
  // Force even iw/ih before format=yuva420p so pad never sees a rounded-up frame.
  return (
    `scale=${width}:${height}:force_original_aspect_ratio=decrease,` +
    `scale=trunc(iw/2)*2:trunc(ih/2)*2,` +
    `format=yuva420p,` +
    `pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=0x00000000`
  )
}

function effectiveFades(clip, siblings) {
  let fadeIn = Number(clip.fadeIn) > 0 ? Number(clip.fadeIn) : 0
  let fadeOut = Number(clip.fadeOut) > 0 ? Number(clip.fadeOut) : 0
  // Crossfade: fade the incoming clip in. Wipe / iris / slide use spatial effects.
  const incoming = siblings.find((c) => c.transitionOut?.toClipId === clip.id)
  if (
    incoming?.transitionOut?.type === "crossfade" &&
    incoming.transitionOut.duration > 0
  ) {
    fadeIn = Math.max(fadeIn, Number(incoming.transitionOut.duration))
  }
  return { fadeIn, fadeOut }
}

/**
 * Audio fades: boost both sides of any overlapping transition so levels
 * don't stack during crossfade / wipe / iris overlaps.
 */
function effectiveAudioFades(clip, siblings) {
  let fadeIn = Number(clip.audioFadeIn) > 0 ? Number(clip.audioFadeIn) : 0
  let fadeOut = Number(clip.audioFadeOut) > 0 ? Number(clip.audioFadeOut) : 0
  const incoming = siblings.find((c) => c.transitionOut?.toClipId === clip.id)
  if (incoming?.transitionOut?.duration > 0) {
    fadeIn = Math.max(fadeIn, Number(incoming.transitionOut.duration))
  }
  if (clip.transitionOut?.duration > 0) {
    fadeOut = Math.max(fadeOut, Number(clip.transitionOut.duration))
  }
  return { fadeIn, fadeOut }
}

function resolveClipVolume(clip) {
  const v = Number(clip.volume)
  if (!Number.isFinite(v)) return 1
  return Math.min(1, Math.max(0, v))
}

/** Clip-local alpha fades (before setpts places the clip on the timeline). */
function buildFadeFilter(clipDur, fadeIn, fadeOut) {
  const parts = []
  const inDur = Math.min(fadeIn, clipDur)
  const outDur = Math.min(fadeOut, clipDur)
  if (inDur > 0.001) {
    parts.push(`fade=t=in:st=0:d=${ffFloat(inDur)}:alpha=1`)
  }
  if (outDur > 0.001) {
    const st = Math.max(0, clipDur - outDur)
    parts.push(`fade=t=out:st=${ffFloat(st)}:d=${ffFloat(outDur)}:alpha=1`)
  }
  return parts.join(",")
}

/** Clip-local audio fades (before adelay places the clip on the timeline). */
function buildAudioFadeFilter(clipDur, fadeIn, fadeOut) {
  const parts = []
  const inDur = Math.min(fadeIn, clipDur)
  const outDur = Math.min(fadeOut, clipDur)
  if (inDur > 0.001) {
    parts.push(`afade=t=in:st=0:d=${ffFloat(inDur)}`)
  }
  if (outDur > 0.001) {
    const st = Math.max(0, clipDur - outDur)
    parts.push(`afade=t=out:st=${ffFloat(st)}:d=${ffFloat(outDur)}`)
  }
  return parts.join(",")
}

/** True when the media file has at least one audio stream. */
function mediaHasAudio(mediaPath) {
  const result = spawnSync(
    "ffprobe",
    [
      "-v",
      "error",
      "-select_streams",
      "a:0",
      "-show_entries",
      "stream=codec_type",
      "-of",
      "csv=p=0",
      mediaPath,
    ],
    { encoding: "utf8" }
  )
  if (result.status !== 0) return false
  return String(result.stdout ?? "").trim().length > 0
}

function pushPreparedAudio({
  filterParts,
  preparedAudioLabels,
  inputIndex,
  clipDur,
  clipStart,
  fadeIn,
  fadeOut,
  volume = 1,
}) {
  const delayMs = Math.max(0, Math.round(clipStart * 1000))
  const afadeFilter = buildAudioFadeFilter(clipDur, fadeIn, fadeOut)
  const vol = Math.min(1, Math.max(0, Number(volume) || 0))
  const volumeFilter =
    Math.abs(vol - 1) > 0.0005 ? `volume=${ffFloat(vol)}` : ""
  const label = `ac${preparedAudioLabels.length}`
  filterParts.push(
    `[${inputIndex}:a]` +
      `aformat=sample_rates=${SAMPLE_RATE}:channel_layouts=stereo,` +
      `asetpts=PTS-STARTPTS` +
      (volumeFilter ? `,${volumeFilter}` : "") +
      (afadeFilter ? `,${afadeFilter}` : "") +
      `,adelay=${delayMs}|${delayMs}` +
      `[${label}]`
  )
  preparedAudioLabels.push(label)
}

/**
 * Ease-in-out cubic over a linear 0…1 expression (matches preview).
 * linearExpr must be safe to embed repeatedly.
 */
function easeProgressExpr(linearExpr, ease) {
  if (!ease) return linearExpr
  return (
    `if(lt((${linearExpr})\\,0.5)\\,` +
    `4*(${linearExpr})*(${linearExpr})*(${linearExpr})\\,` +
    `1-pow(2-2*(${linearExpr})\\,3)/2)`
  )
}

/** Reveal window length for wipe / smoothwipe / iris; 0 if not a spatial reveal. */
function revealTransitionDuration(transition) {
  if (
    !transition ||
    transition.type === "crossfade" ||
    transition.type === "slide"
  ) {
    return 0
  }
  const d = Number(transition.duration)
  return d > 0.001 ? d : 0
}

/**
 * Spatial reveal for wipe / smoothwipe / iris on the incoming clip.
 * Uses geq + T (clip-local seconds before timeline setpts).
 * Prefer pushPreparedVideo's split path so geq only runs for this window.
 *
 * Always multiply by source alpha — forcing 255 in the revealed region turns
 * transparent PNG pixels (typically black RGB) into an opaque black plate.
 */
function buildRevealFilter(transition) {
  const d = revealTransitionDuration(transition)
  if (!(d > 0)) return ""
  const ds = ffFloat(d)
  const type = transition.type === "radial" ? "iris" : transition.type
  const dir =
    transition.direction ||
    (type === "clockwipe" ? "clockwise" : "left")
  // Ease defaults on; only explicit false is linear.
  const ease = transition.ease !== false
  const p = easeProgressExpr(`min(1\\,max(0\\,T/${ds}))`, ease)
  const srcA = "alpha(X\\,Y)"

  let aExpr
  if (type === "iris") {
    aExpr =
      `if(gte(T\\,${ds})\\,${srcA}\\,` +
      `if(lte(hypot(X-W/2\\,Y-H/2)\\,hypot(W/2\\,H/2)*(${p}))\\,${srcA}\\,0))`
  } else if (type === "clockwipe") {
    // Match CSS conic-gradient: 0 at 12 o'clock. Empirically FFmpeg
    // atan2(a,b) behaves like JS Math.atan2(a,b) here (not C's swapped args).
    // CW: atan2(dx, -dy); CCW: atan2(-dx, -dy).
    const angCw = `mod(atan2(X-W/2\\,H/2-Y)+2*PI\\,2*PI)`
    const angCcw = `mod(atan2(W/2-X\\,H/2-Y)+2*PI\\,2*PI)`
    const ang = dir === "counterclockwise" ? angCcw : angCw
    aExpr =
      `if(gte(T\\,${ds})\\,${srcA}\\,` +
      `if(lte(${ang}\\,2*PI*(${p}))\\,${srcA}\\,0))`
  } else if (type === "smoothwipe") {
    // Soft band ~8% of the wipe axis. Progress maps so the feather starts
    // fully off-screen and clears the far edge by p=1 (no end snap).
    const soft = 0.08
    const span = 1 + 2 * soft
    const gate = (edgeExpr) =>
      `${srcA}*clip((${edgeExpr})\\,0\\,255)/255`
    if (dir === "left") {
      aExpr =
        `if(gte(T\\,${ds})\\,${srcA}\\,` +
        `${gate(`(W*(-${soft}+${span}*(${p}))-X)/(${soft}*W)*255`)})`
    } else if (dir === "right") {
      aExpr =
        `if(gte(T\\,${ds})\\,${srcA}\\,` +
        `${gate(`(X-(W-W*(-${soft}+${span}*(${p}))))/(${soft}*W)*255`)})`
    } else if (dir === "up") {
      aExpr =
        `if(gte(T\\,${ds})\\,${srcA}\\,` +
        `${gate(`(H*(-${soft}+${span}*(${p}))-Y)/(${soft}*H)*255`)})`
    } else {
      aExpr =
        `if(gte(T\\,${ds})\\,${srcA}\\,` +
        `${gate(`(Y-(H-H*(-${soft}+${span}*(${p}))))/(${soft}*H)*255`)})`
    }
  } else {
    // Hard wipe
    if (dir === "left") {
      aExpr =
        `if(gte(T\\,${ds})\\,${srcA}\\,` +
        `if(lte(X\\,W*(${p}))\\,${srcA}\\,0))`
    } else if (dir === "right") {
      aExpr =
        `if(gte(T\\,${ds})\\,${srcA}\\,` +
        `if(gte(X\\,W-W*(${p}))\\,${srcA}\\,0))`
    } else if (dir === "up") {
      aExpr =
        `if(gte(T\\,${ds})\\,${srcA}\\,` +
        `if(lte(Y\\,H*(${p}))\\,${srcA}\\,0))`
    } else {
      aExpr =
        `if(gte(T\\,${ds})\\,${srcA}\\,` +
        `if(gte(Y\\,H-H*(${p}))\\,${srcA}\\,0))`
    }
  }

  return `geq=lum='p(X,Y)':a='${aExpr}'`
}

/**
 * Prep one visual clip: layout → eq → optional reveal → mask → fade → timeline pts.
 * When a spatial reveal is shorter than the clip, geq runs only on [0, revealDur)
 * and the opaque remainder is concat'd (avoids per-pixel geq for the whole clip).
 */
function pushPreparedVideo({
  filterParts,
  inputIndex,
  label,
  clipDur,
  clipStart,
  layout,
  eqFilter,
  fromTransition,
  maskFilter,
  fadeFilter,
}) {
  const revealFilter = buildRevealFilter(fromTransition)
  const revealDur = revealTransitionDuration(fromTransition)

  const head =
    `[${inputIndex}:v]` +
    `fps=${FPS},` +
    `${buildLayoutScaleFilter(layout)}` +
    (eqFilter ? `,${eqFilter}` : "")

  const tail =
    (maskFilter ? `,${maskFilter}` : "") +
    (fadeFilter ? `,${fadeFilter}` : "") +
    `,setpts=PTS-STARTPTS+${ffFloat(clipStart)}/TB[${label}]`

  if (revealFilter && clipDur > revealDur + 0.001) {
    const ds = ffFloat(revealDur)
    const s0 = `${label}_rs`
    const s1 = `${label}_rt`
    const a = `${label}_ra`
    const b = `${label}_rb`
    const mid = `${label}_rv`
    filterParts.push(`${head},split=2[${s0}][${s1}]`)
    filterParts.push(
      `[${s0}]trim=duration=${ds},setpts=PTS-STARTPTS,${revealFilter}[${a}]`
    )
    // Tail keeps source alpha (incl. transparent PNGs); no reveal geq needed.
    filterParts.push(`[${s1}]trim=start=${ds},setpts=PTS-STARTPTS[${b}]`)
    filterParts.push(`[${a}][${b}]concat=n=2:v=1:a=0[${mid}]`)
    filterParts.push(`[${mid}]${tail.replace(/^,/, "")}`)
    return
  }

  filterParts.push(
    head + (revealFilter ? `,${revealFilter}` : "") + tail
  )
}

/** Shared overlap progress expression for both slide participants. */
function slideOverlapProgressExpr(a, b, ease) {
  const overlapStart = Math.max(a.start, b.start)
  const overlapEnd = Math.min(a.end, b.end)
  const span = overlapEnd - overlapStart
  if (!(span > 0)) return null
  const linear = `min(1\\,max(0\\,(t-${ffFloat(overlapStart)})/${ffFloat(span)}))`
  return easeProgressExpr(linear, ease !== false)
}

/** Overlay x/y expressions for slide (eval=frame). */
function slideOverlayPosition(clip, siblings, layout, compW, compH) {
  const lx = layout.x
  const ly = layout.y

  if (clip.transitionOut?.type === "slide" && clip.transitionOut.duration > 0) {
    const to = siblings.find((c) => c.id === clip.transitionOut.toClipId)
    if (!to) return { x: String(lx), y: String(ly), dynamic: false }
    const p = slideOverlapProgressExpr(
      clip,
      to,
      clip.transitionOut.ease !== false
    )
    if (!p) return { x: String(lx), y: String(ly), dynamic: false }
    return slideOverlayExprs(
      clip.transitionOut.direction || "left",
      p,
      "out",
      lx,
      ly,
      compW,
      compH
    )
  }

  const from = siblings.find((c) => c.transitionOut?.toClipId === clip.id)
  if (from?.transitionOut?.type === "slide" && from.transitionOut.duration > 0) {
    const p = slideOverlapProgressExpr(
      from,
      clip,
      from.transitionOut.ease !== false
    )
    if (!p) return { x: String(lx), y: String(ly), dynamic: false }
    return slideOverlayExprs(
      from.transitionOut.direction || "left",
      p,
      "in",
      lx,
      ly,
      compW,
      compH
    )
  }

  return { x: String(lx), y: String(ly), dynamic: false }
}

function slideOverlayExprs(direction, p, role, lx, ly, compW, compH) {
  const signed = role === "out" ? `-(${p})` : `(1-(${p}))`
  if (direction === "left") {
    return {
      x: `${lx}+(${compW})*(${signed})`,
      y: String(ly),
      dynamic: true,
    }
  }
  if (direction === "right") {
    return {
      x: `${lx}-(${compW})*(${signed})`,
      y: String(ly),
      dynamic: true,
    }
  }
  if (direction === "up") {
    return {
      x: String(lx),
      y: `${ly}+(${compH})*(${signed})`,
      dynamic: true,
    }
  }
  return {
    x: String(lx),
    y: `${ly}-(${compH})*(${signed})`,
    dynamic: true,
  }
}

/** Shape mask inside the layout box (alpha only). Preserves prior alpha. */
function buildMaskFilter(mask) {
  if (!mask || mask.type !== "circle") return ""
  return (
    `geq=lum='p(X,Y)':` +
    `a='if(lte(pow(X-W/2\\,2)+pow(Y-H/2\\,2)\\,pow(min(W\\,H)/2\\,2))\\,alpha(X\\,Y)\\,0)'`
  )
}

/**
 * Color equalizer — FFmpeg `eq` (same params as the editor / SVG preview).
 * Defaults: contrast=1, brightness=0, saturation=1, gamma=1.
 */
function buildEqFilter(eq) {
  if (!eq || typeof eq !== "object") return ""
  const contrast = Number(eq.contrast)
  const brightness = Number(eq.brightness)
  const saturation = Number(eq.saturation)
  const gamma = Number(eq.gamma)
  const parts = []
  if (Number.isFinite(contrast) && Math.abs(contrast - 1) > 0.0005) {
    parts.push(`contrast=${ffFloat(contrast)}`)
  }
  if (Number.isFinite(brightness) && Math.abs(brightness) > 0.0005) {
    parts.push(`brightness=${ffFloat(brightness)}`)
  }
  if (Number.isFinite(saturation) && Math.abs(saturation - 1) > 0.0005) {
    parts.push(`saturation=${ffFloat(saturation)}`)
  }
  if (Number.isFinite(gamma) && Math.abs(gamma - 1) > 0.0005) {
    parts.push(`gamma=${ffFloat(gamma)}`)
  }
  if (parts.length === 0) return ""
  return `eq=${parts.join(":")}`
}

/** Output length = end of the last clip (not a padded editor timeline). */
function effectiveDuration(doc) {
  let maxEnd = 0
  for (const layer of doc.layers) {
    for (const clip of layer.clips) {
      maxEnd = Math.max(maxEnd, Number(clip.end) || 0)
    }
  }
  if (maxEnd > 0) return maxEnd
  return Math.max(Number(doc.duration) || 0, 0.1)
}

// ---------------------------------------------------------------------------
// Single-graph builder
// ---------------------------------------------------------------------------

/**
 * Build one ffmpeg job: black base + all video clips overlaid by layer zIndex
 * (low → high) + video-embedded audio and audio-layer clips delayed/mixed.
 * Gaps show layers beneath (or black), same as stacking transparent layer files.
 */
function buildSinglePassJob(doc, mediaRoot, outPath, options = {}) {
  validateComposition(doc)

  const relativeInputs = options.relativeInputs === true
  const skipExists = options.skipExists === true || relativeInputs
  const x264Preset = normalizeX264Preset(options.preset ?? "medium")
  const audioPathSet =
    options.audioPaths instanceof Set
      ? options.audioPaths
      : Array.isArray(options.audioPaths)
        ? new Set(
            options.audioPaths.map((p) => String(p).replace(/\\/g, "/"))
          )
        : null

  const duration = effectiveDuration(doc)
  const { width, height } = doc

  const videoLayers = doc.layers
    .filter((l) => l.kind === "video")
    .sort((a, b) => a.zIndex - b.zIndex)
    .map((layer) => ({
      ...layer,
      clips: [...layer.clips].sort((a, b) => a.start - b.start),
    }))

  const audioLayers = doc.layers
    .filter((l) => l.kind === "audio")
    .sort((a, b) => a.zIndex - b.zIndex)
    .map((layer) => ({
      ...layer,
      clips: [...layer.clips].sort((a, b) => a.start - b.start),
    }))

  const videoClips = videoLayers.flatMap((layer) =>
    layer.clips.map((clip) => ({ clip, layerId: layer.id, zIndex: layer.zIndex }))
  )
  const allVisualClips = videoClips.map(({ clip }) => clip)
  const audioClips = audioLayers.flatMap((layer) =>
    layer.clips.map((clip) => ({ clip, layerId: layer.id, zIndex: layer.zIndex }))
  )
  const allAudioSiblingClips = [
    ...allVisualClips.filter((c) => c.type === "video"),
    ...audioClips.map(({ clip }) => clip),
  ]

  const args = [...ffmpegBaseArgs()]
  const filterParts = []

  // Input 0: opaque black timeline base
  args.push(
    "-f",
    "lavfi",
    "-i",
    `color=c=black:s=${width}x${height}:d=${ffFloat(duration)}:r=${FPS},format=yuv420p`
  )

  // Input 1: silence bed (keeps audio timeline length stable even with no clips)
  args.push(
    "-f",
    "lavfi",
    "-i",
    `anullsrc=channel_layout=stereo:sample_rate=${SAMPLE_RATE}:d=${ffFloat(duration)}`
  )

  let nextInput = 2

  // --- Video clips as inputs + prep filters ---
  const preparedVideoLabels = []
  const preparedAudioLabels = []

  for (const { clip } of videoClips) {
    const inputIndex = nextInput++
    const clipDur = Math.max(0.001, clip.end - clip.start)
    const mediaDur = Math.max(0.001, clip.out - clip.in)
    const relPath = String(clip.path).replace(/\\/g, "/")
    const mediaPath = relativeInputs
      ? relPath
      : resolveMedia(mediaRoot, clip.path)

    if (!skipExists && !existsSync(mediaPath)) {
      throw new Error(`Media not found for clip ${clip.id}: ${mediaPath}`)
    }

    if (clip.type === "image") {
      args.push("-loop", "1", "-t", ffFloat(clipDur), "-i", mediaPath)
    } else {
      args.push("-ss", ffFloat(clip.in), "-t", ffFloat(mediaDur), "-i", mediaPath)
    }

    const layout = resolveClipLayout(clip, width, height)
    const { fadeIn, fadeOut } = effectiveFades(clip, allVisualClips)
    const fadeFilter = buildFadeFilter(clipDur, fadeIn, fadeOut)
    const eqFilter = buildEqFilter(clip.eq)
    const fromTransition = allVisualClips.find(
      (c) => c.transitionOut?.toClipId === clip.id
    )?.transitionOut
    const maskFilter = buildMaskFilter(clip.mask)
    const label = `vc${preparedVideoLabels.length}`
    pushPreparedVideo({
      filterParts,
      inputIndex,
      label,
      clipDur,
      clipStart: clip.start,
      layout,
      eqFilter,
      fromTransition,
      maskFilter,
      fadeFilter,
    })

    const overlayPos = slideOverlayPosition(
      clip,
      allVisualClips,
      layout,
      width,
      height
    )
    preparedVideoLabels.push({
      label,
      x: overlayPos.x,
      y: overlayPos.y,
      dynamic: overlayPos.dynamic,
    })

    // Mix embedded video audio (same input) with transition-aware afades.
    const videoHasAudio = audioPathSet
      ? audioPathSet.has(relPath)
      : relativeInputs
        ? true
        : mediaHasAudio(mediaPath)
    if (clip.type === "video" && videoHasAudio) {
      const audioFades = effectiveAudioFades(clip, allVisualClips)
      pushPreparedAudio({
        filterParts,
        preparedAudioLabels,
        inputIndex,
        clipDur,
        clipStart: clip.start,
        fadeIn: audioFades.fadeIn,
        fadeOut: audioFades.fadeOut,
        volume: resolveClipVolume(clip),
      })
    }
  }

  // Overlay video bottom → top (already ordered by layer zIndex then start)
  if (preparedVideoLabels.length === 0) {
    filterParts.push(`[0:v]null[outv]`)
  } else {
    let last = "0:v"
    preparedVideoLabels.forEach(({ label, x, y, dynamic }, index) => {
      const outLabel =
        index === preparedVideoLabels.length - 1 ? "outv" : `vt${index}`
      const evalMode = dynamic ? ":eval=frame" : ""
      filterParts.push(
        `[${last}][${label}]overlay=x='${x}':y='${y}'${evalMode}:eof_action=pass:format=auto[${outLabel}]`
      )
      last = outLabel
    })
  }

  // --- Dedicated audio-layer clips as inputs + delay / fade filters ---
  for (const { clip } of audioClips) {
    const inputIndex = nextInput++
    const clipDur = Math.max(0.001, clip.end - clip.start)
    const mediaDur = Math.max(0.001, clip.out - clip.in)
    const mediaPath = relativeInputs
      ? String(clip.path).replace(/\\/g, "/")
      : resolveMedia(mediaRoot, clip.path)

    if (!skipExists && !existsSync(mediaPath)) {
      throw new Error(`Media not found for clip ${clip.id}: ${mediaPath}`)
    }

    args.push("-ss", ffFloat(clip.in), "-t", ffFloat(mediaDur), "-i", mediaPath)

    const audioFades = effectiveAudioFades(clip, allAudioSiblingClips)
    pushPreparedAudio({
      filterParts,
      preparedAudioLabels,
      inputIndex,
      clipDur,
      clipStart: clip.start,
      fadeIn: audioFades.fadeIn,
      fadeOut: audioFades.fadeOut,
      volume: resolveClipVolume(clip),
    })
  }

  if (preparedAudioLabels.length === 0) {
    filterParts.push(`[1:a]anull[outa]`)
  } else {
    const mixInputs = [`[1:a]`, ...preparedAudioLabels.map((l) => `[${l}]`)].join(
      ""
    )
    filterParts.push(
      `${mixInputs}amix=inputs=${preparedAudioLabels.length + 1}:duration=first:dropout_transition=0:normalize=0[outa]`
    )
  }

  args.push(
    "-filter_complex",
    filterParts.join(";"),
    "-map",
    "[outv]",
    "-map",
    "[outa]",
    "-c:v",
    "libx264",
    "-preset",
    x264Preset,
    "-crf",
    "20",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-b:a",
    "192k",
    "-shortest",
    "-movflags",
    "+faststart",
    outPath
  )

  return {
    id: "final",
    kind: "single-pass",
    output: outPath,
    args,
    meta: {
      duration,
      width,
      height,
      videoLayers: videoLayers.length,
      audioLayers: audioLayers.length,
      videoClips: videoClips.length,
      audioClips: audioClips.length,
    },
  }
}

function translateComposition(doc, { outDir, mediaRoot, ...jobOptions }) {
  const outPath = jobOptions.relativeInputs
    ? "final.mp4"
    : path.join(outDir, "final.mp4")
  const job = buildSinglePassJob(doc, mediaRoot, outPath, jobOptions)
  return {
    duration: job.meta.duration,
    width: job.meta.width,
    height: job.meta.height,
    meta: job.meta,
    jobs: [job],
  }
}

function formatCommand(args) {
  return ["ffmpeg", ...args].map(shellQuote).join(" ")
}

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", args, { stdio: "inherit" })
    child.on("error", (err) => {
      if (err.code === "ENOENT") {
        reject(new Error("ffmpeg not found on PATH"))
      } else {
        reject(err)
      }
    })
    child.on("exit", (code) => {
      if (code === 0) resolve()
      else reject(new Error(`ffmpeg exited with code ${code}`))
    })
  })
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  const options = parseArgs(process.argv.slice(2))

  if (!existsSync(options.compositionPath)) {
    console.error(`Composition not found: ${options.compositionPath}`)
    process.exit(1)
  }

  const doc = JSON.parse(readFileSync(options.compositionPath, "utf8"))
  const jobOptions = {
    outDir: options.outDir,
    mediaRoot: options.mediaRoot,
    relativeInputs: options.relativeInputs,
    skipExists: options.skipExists,
    audioPaths: options.audioPaths,
    preset: options.preset,
  }
  const plan = translateComposition(doc, jobOptions)

  const job = plan.jobs[0]

  if (options.planStdout) {
    const mediaPaths = []
    for (let i = 0; i < job.args.length; i++) {
      if (job.args[i] !== "-i") continue
      const p = job.args[i + 1]
      if (
        typeof p === "string" &&
        !p.startsWith("color=") &&
        !p.startsWith("anullsrc=")
      ) {
        mediaPaths.push(p)
      }
    }
    process.stdout.write(
      JSON.stringify({
        ok: true,
        args: job.args,
        output: job.output,
        mediaPaths: [...new Set(mediaPaths)],
        meta: plan.meta,
      })
    )
    return
  }

  ensureDir(options.outDir)

  const planPath = path.join(options.outDir, "ffmpeg-plan.json")
  const scriptPath = path.join(
    options.outDir,
    process.platform === "win32" ? "render.ps1" : "render.sh"
  )

  const serializable = {
    composition: options.compositionPath,
    mediaRoot: options.mediaRoot,
    mode: "single-pass",
    duration: plan.duration,
    width: plan.width,
    height: plan.height,
    videoLayers: plan.meta.videoLayers,
    audioLayers: plan.meta.audioLayers,
    videoClips: plan.meta.videoClips,
    audioClips: plan.meta.audioClips,
    steps: [
      {
        id: job.id,
        kind: job.kind,
        output: job.output,
        command: formatCommand(job.args),
        args: job.args,
      },
    ],
  }

  writeFileSync(planPath, JSON.stringify(serializable, null, 2))

  if (process.platform === "win32") {
    const lines = [
      "$ErrorActionPreference = 'Stop'",
      `Write-Host ">> single-pass render"`,
      `& ffmpeg ${job.args.map((a) => shellQuote(a)).join(" ")}`,
      `Write-Host "Done: ${job.output}"`,
    ]
    writeFileSync(scriptPath, lines.join("\n") + "\n")
  } else {
    const lines = [
      "#!/usr/bin/env bash",
      "set -euo pipefail",
      `echo ">> single-pass render"`,
      formatCommand(job.args),
      `echo "Done: ${job.output}"`,
    ]
    writeFileSync(scriptPath, lines.join("\n") + "\n", { mode: 0o755 })
  }

  console.log(`Wrote plan:   ${planPath}`)
  console.log(`Wrote script: ${scriptPath}`)
  console.log(
    `Single-pass graph: ${plan.meta.videoClips} video clip(s), ${plan.meta.audioClips} audio clip(s) across ${plan.meta.videoLayers} video + ${plan.meta.audioLayers} audio layer(s)`
  )
  console.log(
    `Timeline: ${plan.duration.toFixed(2)}s @ ${plan.width}x${plan.height}`
  )
  console.log(`Output: ${job.output}`)

  if (options.print || !options.run) {
    console.log("")
    console.log(`# ${job.id} (${job.kind})`)
    if (options.print || !options.run) {
      console.log(formatCommand(job.args))
    }
  }

  if (!options.run) {
    console.log(
      "\nNo encode ran (plan only). To render:\n" +
        `  npm run render -- ${shellQuote(options.compositionPath)} --media ${shellQuote(options.mediaRoot)}`
    )
    return
  }

  console.log(`\n[1/1] single-pass → ${job.output}`)
  const started = Date.now()
  await runFfmpeg(job.args)
  const elapsed = ((Date.now() - started) / 1000).toFixed(1)
  console.log(`✓ finished in ${elapsed}s`)
  console.log(`\nFinal output: ${job.output}`)
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
