#!/usr/bin/env node
/**
 * Generate WebP thumbnails (and video sprite sheets) for media/.
 *
 * Output layout (per source file basename):
 *   media/_thumbs/<filename>/thumb.webp
 *   media/_thumbs/<filename>/sprite.webp   (video only)
 *   media/_thumbs/<filename>/sprite.vtt    (video only)
 *
 * Sprites: one still per second, tiles ~160×90 (aspect-fit + pad).
 * Frames fill left→right, wrapping to a new row before width exceeds
 * 16,383px. If the sheet would exceed 16,383×16,383px, the sprite is skipped.
 *
 * Usage:
 *   node scripts/generate-media-thumbs.mjs
 *   node scripts/generate-media-thumbs.mjs --media ./media --out ./media/_thumbs
 *   node scripts/generate-media-thumbs.mjs --force
 *
 * Requires ffmpeg and ffprobe on PATH.
 */

import { spawnSync } from "node:child_process"
import {
  existsSync,
  mkdirSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs"
import path from "node:path"
import process from "node:process"

const VIDEO_EXT = new Set([".mp4", ".webm", ".mov"])
const IMAGE_EXT = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif"])

/** Poster thumb max width. */
const THUMB_WIDTH = 480
/** Sprite tile target box (16:9). Actual tiles fit inside, then pad. */
const SPRITE_BOX_W = 160
const SPRITE_BOX_H = 90
/**
 * Browser / canvas-friendly max image edge. Cap at 16383 (not 16384) —
 * some decoders reject a full 16384px side.
 */
const MAX_SPRITE_DIM = 16383

function printHelp() {
  console.log(`Usage:
  node scripts/generate-media-thumbs.mjs [options]

Options:
  --media <dir>   Media root to scan (default: ./media)
  --out <dir>     Thumbnail root (default: <media>/_thumbs)
  --only <name>   Only process this basename (e.g. clip.mp4)
  --force         Overwrite existing thumb/sprite files
  --width <n>     Max poster thumb width (default: ${THUMB_WIDTH})
  --help          Show help

Output:
  <out>/<filename>/thumb.webp
  <out>/<filename>/sprite.webp   (videos; skipped if sheet > ${MAX_SPRITE_DIM}×${MAX_SPRITE_DIM}px)
  <out>/<filename>/sprite.vtt
`)
}

function parseArgs(argv) {
  const opts = {
    media: path.resolve("media"),
    out: null,
    only: null,
    force: false,
    width: THUMB_WIDTH,
    help: false,
  }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === "--help" || a === "-h") opts.help = true
    else if (a === "--force") opts.force = true
    else if (a === "--media") opts.media = path.resolve(argv[++i] ?? "media")
    else if (a === "--out") opts.out = path.resolve(argv[++i] ?? "")
    else if (a === "--only") opts.only = path.basename(argv[++i] ?? "")
    else if (a === "--width")
      opts.width = Math.max(32, Number(argv[++i]) || THUMB_WIDTH)
    else {
      console.error(`Unknown argument: ${a}`)
      opts.help = true
    }
  }
  if (!opts.out) opts.out = path.join(opts.media, "_thumbs")
  return opts
}

function ensureBin(name) {
  const r = spawnSync(name, ["-version"], { encoding: "utf8" })
  if (r.status !== 0) {
    throw new Error(`${name} not found on PATH`)
  }
}

function listMediaFiles(mediaRoot) {
  if (!existsSync(mediaRoot)) {
    throw new Error(`Media directory not found: ${mediaRoot}`)
  }
  const entries = readdirSync(mediaRoot)
  const files = []
  for (const name of entries) {
    if (name === "_thumbs" || name.startsWith(".")) continue
    const full = path.join(mediaRoot, name)
    let st
    try {
      st = statSync(full)
    } catch {
      continue
    }
    if (!st.isFile()) continue
    const ext = path.extname(name).toLowerCase()
    if (VIDEO_EXT.has(ext)) files.push({ full, name, kind: "video" })
    else if (IMAGE_EXT.has(ext)) files.push({ full, name, kind: "image" })
  }
  return files.sort((a, b) => a.name.localeCompare(b.name))
}

function thumbPathFor(outRoot, fileName) {
  return path.join(outRoot, fileName, "thumb.webp")
}

function spritePathFor(outRoot, fileName) {
  return path.join(outRoot, fileName, "sprite.webp")
}

function vttPathFor(outRoot, fileName) {
  return path.join(outRoot, fileName, "sprite.vtt")
}

function run(cmd, args) {
  const r = spawnSync(cmd, args, {
    encoding: "utf8",
    maxBuffer: 20 * 1024 * 1024,
  })
  if (r.status !== 0) {
    const err = (r.stderr || r.stdout || "").trim()
    throw new Error(err.slice(-800) || `${cmd} exited with ${r.status}`)
  }
  return r
}

function runFfmpeg(args) {
  return run("ffmpeg", args)
}

/** Even positive integer ≥ 2 (yuv / webp friendly). */
function evenDim(n) {
  const v = Math.max(2, Math.round(n))
  return v % 2 === 0 ? v : v + 1
}

/**
 * Tile size that fits inside 160×90, preserving aspect, then we pad to that
 * box in ffmpeg so every cell is identical.
 */
function spriteTileSize(srcW, srcH) {
  const aspect =
    srcW > 0 && srcH > 0 ? srcW / srcH : SPRITE_BOX_W / SPRITE_BOX_H
  let tw = SPRITE_BOX_W
  let th = Math.round(SPRITE_BOX_W / aspect)
  if (th > SPRITE_BOX_H) {
    th = SPRITE_BOX_H
    tw = Math.round(SPRITE_BOX_H * aspect)
  }
  return { tileW: evenDim(tw), tileH: evenDim(th) }
}

/**
 * Pack frames into a grid that never exceeds MAX_SPRITE_DIM on either edge.
 * @returns {{ cols: number, rows: number, sheetW: number, sheetH: number } | null}
 */
function spriteGridLayout(frameCount, tileW, tileH) {
  if (!(tileW > 0) || !(tileH > 0) || !(frameCount > 0)) return null
  const maxCols = Math.floor(MAX_SPRITE_DIM / tileW)
  const maxRows = Math.floor(MAX_SPRITE_DIM / tileH)
  if (maxCols < 1 || maxRows < 1) return null

  const cols = Math.min(frameCount, maxCols)
  const rows = Math.ceil(frameCount / cols)
  if (rows > maxRows) return null

  return {
    cols,
    rows,
    sheetW: cols * tileW,
    sheetH: rows * tileH,
  }
}

function probeVideo(src) {
  const r = run("ffprobe", [
    "-v",
    "error",
    "-select_streams",
    "v:0",
    "-show_entries",
    "stream=width,height:format=duration",
    "-of",
    "json",
    src,
  ])
  const json = JSON.parse(r.stdout || "{}")
  const stream = json.streams?.[0] ?? {}
  const duration = Number(json.format?.duration)
  const width = Number(stream.width) || 1920
  const height = Number(stream.height) || 1080
  if (!(duration > 0)) {
    throw new Error("Could not read video duration")
  }
  return { duration, width, height }
}

function formatVttTimestamp(seconds) {
  const s = Math.max(0, seconds)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const whole = Math.floor(sec)
  const ms = Math.round((sec - whole) * 1000)
  const pad = (n, w = 2) => String(n).padStart(w, "0")
  return `${pad(h)}:${pad(m)}:${pad(whole)}.${pad(ms, 3)}`
}

function writeSpriteVtt(dest, frameCount, tileW, tileH, cols) {
  const lines = ["WEBVTT", ""]
  for (let i = 0; i < frameCount; i++) {
    const start = formatVttTimestamp(i)
    const end = formatVttTimestamp(i + 1)
    const col = i % cols
    const row = Math.floor(i / cols)
    const x = col * tileW
    const y = row * tileH
    lines.push(`${start} --> ${end}`)
    lines.push(`sprite.webp#xywh=${x},${y},${tileW},${tileH}`)
    lines.push("")
  }
  writeFileSync(dest, lines.join("\n"), "utf8")
}

function generateVideoThumb(src, dest, width) {
  try {
    runFfmpeg([
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-ss",
      "1",
      "-i",
      src,
      "-frames:v",
      "1",
      "-vf",
      `scale=${width}:-2:flags=lanczos`,
      "-c:v",
      "libwebp",
      "-quality",
      "80",
      dest,
    ])
  } catch {
    runFfmpeg([
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-i",
      src,
      "-frames:v",
      "1",
      "-vf",
      `scale=${width}:-2:flags=lanczos`,
      "-c:v",
      "libwebp",
      "-quality",
      "80",
      dest,
    ])
  }
}

function generateImageThumb(src, dest, width) {
  runFfmpeg([
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    "-i",
    src,
    "-frames:v",
    "1",
    "-vf",
    `scale=${width}:-2:flags=lanczos`,
    "-c:v",
    "libwebp",
    "-quality",
    "80",
    dest,
  ])
}

/**
 * @returns {{ status: "ok", cols: number, rows: number, sheetW: number, sheetH: number } | { status: "skip-wide" }}
 */
function generateVideoSprite(src, spriteDest, vttDest, meta) {
  const { tileW, tileH } = spriteTileSize(meta.width, meta.height)
  const frameCount = Math.max(1, Math.ceil(meta.duration))
  const layout = spriteGridLayout(frameCount, tileW, tileH)

  if (!layout) {
    const maxCols = Math.max(0, Math.floor(MAX_SPRITE_DIM / tileW))
    const maxRows = Math.max(0, Math.floor(MAX_SPRITE_DIM / tileH))
    const maxFrames = maxCols * maxRows
    console.log(
      `skip-sprite  (would exceed ${MAX_SPRITE_DIM}×${MAX_SPRITE_DIM}; ${frameCount} frames @ ${tileW}×${tileH}, max ${maxFrames})`
    )
    return { status: "skip-wide" }
  }

  const { cols, rows, sheetW, sheetH } = layout

  // 1 fps → one still per second; pad to uniform cells; multi-row tile sheet.
  const vf = [
    `fps=1`,
    `scale=${tileW}:${tileH}:force_original_aspect_ratio=decrease:flags=lanczos`,
    `pad=${tileW}:${tileH}:(ow-iw)/2:(oh-ih)/2`,
    `tile=${cols}x${rows}`,
  ].join(",")

  runFfmpeg([
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    "-i",
    src,
    "-vf",
    vf,
    "-frames:v",
    "1",
    "-c:v",
    "libwebp",
    "-quality",
    "75",
    spriteDest,
  ])
  writeSpriteVtt(vttDest, frameCount, tileW, tileH, cols)
  return { status: "ok", cols, rows, sheetW, sheetH }
}

function main() {
  const opts = parseArgs(process.argv.slice(2))
  if (opts.help) {
    printHelp()
    process.exit(0)
  }

  ensureBin("ffmpeg")
  ensureBin("ffprobe")

  const files = listMediaFiles(opts.media).filter((file) =>
    opts.only ? file.name === opts.only : true
  )
  if (files.length === 0) {
    console.log(
      opts.only
        ? `No matching media file: ${opts.only}`
        : `No video/image files in ${opts.media}`
    )
    return
  }

  mkdirSync(opts.out, { recursive: true })
  let thumbsMade = 0
  let spritesMade = 0
  let skipped = 0
  let failed = 0

  for (const file of files) {
    const dir = path.join(opts.out, file.name)
    mkdirSync(dir, { recursive: true })
    const thumbDest = thumbPathFor(opts.out, file.name)
    const spriteDest = spritePathFor(opts.out, file.name)
    const vttDest = vttPathFor(opts.out, file.name)

    try {
      if (!opts.force && existsSync(thumbDest)) {
        console.log(`skip-thumb   ${file.name}`)
        skipped++
      } else {
        if (file.kind === "video") {
          generateVideoThumb(file.full, thumbDest, opts.width)
        } else {
          generateImageThumb(file.full, thumbDest, opts.width)
        }
        console.log(`ok-thumb     ${file.name}`)
        thumbsMade++
      }

      if (file.kind === "video") {
        if (!opts.force && existsSync(spriteDest) && existsSync(vttDest)) {
          console.log(`skip-sprite  ${file.name}`)
          skipped++
        } else {
          const meta = probeVideo(file.full)
          const result = generateVideoSprite(
            file.full,
            spriteDest,
            vttDest,
            meta
          )
          if (result.status === "ok") {
            const grid =
              result.rows > 1
                ? `, ${result.cols}×${result.rows} @ ${result.sheetW}×${result.sheetH}`
                : ""
            console.log(
              `ok-sprite    ${file.name} (${Math.ceil(meta.duration)} frames${grid})`
            )
            spritesMade++
          }
        }
      }
    } catch (err) {
      console.error(`fail         ${file.name}: ${err.message}`)
      failed++
    }
  }

  console.log(
    `\nDone. thumbs=${thumbsMade} sprites=${spritesMade} skipped=${skipped} failed=${failed}`
  )
  if (failed > 0) process.exit(1)
}

main()
