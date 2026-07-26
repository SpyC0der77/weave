 function _nullishCoalesce(lhs, rhsFn) { if (lhs != null) { return lhs; } else { return rhsFn(); } } async function _asyncNullishCoalesce(lhs, rhsFn) { if (lhs != null) { return lhs; } else { return await rhsFn(); } } function _optionalChain(ops) { let lastAccessLHS = undefined; let value = ops[0]; let i = 1; while (i < ops.length) { const op = ops[i]; const fn = ops[i + 1]; i += 2; if ((op === 'optionalAccess' || op === 'optionalCall') && value == null) { return undefined; } if (op === 'access' || op === 'optionalAccess') { lastAccessLHS = value; value = fn(value); } else if (op === 'call' || op === 'optionalCall') { value = fn((...args) => value.call(lastAccessLHS, ...args)); lastAccessLHS = undefined; } } return value; } async function _asyncOptionalChain(ops) { let lastAccessLHS = undefined; let value = ops[0]; let i = 1; while (i < ops.length) { const op = ops[i]; const fn = ops[i + 1]; i += 2; if ((op === 'optionalAccess' || op === 'optionalCall') && value == null) { return undefined; } if (op === 'access' || op === 'optionalAccess') { lastAccessLHS = value; value = await fn(value); } else if (op === 'call' || op === 'optionalCall') { value = await fn((...args) => value.call(lastAccessLHS, ...args)); lastAccessLHS = undefined; } } return value; }
import {
  getStoredMediaMeta,
  mediaFileName,
  putStoredMediaMeta,
  readMediaBlob,
} from "@/lib/media-store"
import { probeHasAudio } from "@/lib/media-thumbs-client"
import { buildRenderPlan } from "./translate-composition.mjs"

 

/**
 * True unless Vite was started with `--mode with-server` (see vite.config.ts).
 * Default builds / static deploys have no host render API.
 */
export const NO_SERVER = __NO_SERVER__

export const RENDER_BACKEND_OPTIONS





 = [
  {
    value: "wasm",
    label: "Browser, single-threaded (ffmpeg.wasm)",
    description: "Slowest, but more stable. Default.",
  },
  {
    value: "wasm-mt",
    label: "Browser, multi-threaded (ffmpeg.wasm, mt)",
    description: "Slow. Uses more memory and can be less stable.",
  },
  {
    value: "native",
    label: "Host, native ffmpeg",
    description: NO_SERVER
      ? "Fastest. Requires the Vite server to be running and ffmpeg to be installed in your machine. (N/A)"
      : "Fastest. Requires the Vite server to be running and ffmpeg to be installed in your machine.",
    disabled: NO_SERVER,
  },
]

export const X264_PRESETS = [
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



export const DEFAULT_X264_PRESET = "medium"

 




































/** Unique media paths referenced by a composition. */
export function collectCompositionMediaPaths(
  composition
) {
  const paths = new Set()
  for (const layer of composition.layers) {
    for (const clip of layer.clips) {
      if (clip.path) paths.add(String(clip.path).replace(/\\/g, "/"))
    }
  }
  return [...paths]
}

export function normalizeX264Preset(value) {
  const preset = String(_nullishCoalesce(value, () => ( DEFAULT_X264_PRESET))).toLowerCase()
  if ((X264_PRESETS ).includes(preset)) {
    return preset 
  }
  return DEFAULT_X264_PRESET
}

/** Serialize ffmpeg args for the command editor (one token per line). */
export function formatFfmpegArgs(args) {
  const tokens = args[0] === "ffmpeg" ? args : ["ffmpeg", ...args]
  return tokens.join("\n")
}

/** Parse the command editor textarea back into argv. */
export function parseFfmpegArgs(text) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.length > 0 && !line.startsWith("#"))
}

async function stageMediaPath(
  path,
  onProgress
) {
  const file = await readMediaBlob(path)
  if (!file) {
    throw new Error(`Media not in browser storage: ${path}`)
  }

  await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open("POST", "/api/render/stage")
    xhr.setRequestHeader(
      "Content-Type",
      file.type || "application/octet-stream"
    )
    xhr.setRequestHeader("X-Media-Path", encodeURIComponent(path))
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) _optionalChain([onProgress, 'optionalCall', _ => _(event.loaded, event.total)])
    }
    xhr.onerror = () => reject(new Error(`Failed to stage ${path}`))
    xhr.onload = () => {
      if (xhr.status < 200 || xhr.status >= 300) {
        try {
          const payload = JSON.parse(xhr.responseText) 
          reject(new Error(payload.error || `Stage failed (${xhr.status})`))
        } catch (e) {
          reject(new Error(`Stage failed (${xhr.status})`))
        }
        return
      }
      resolve()
    }
    xhr.send(file)
  })
}

/** Resolve which composition media paths actually have audio (and refresh meta). */
export async function resolveAudioPaths(
  mediaPaths
) {
  const audioPaths = []
  for (const mediaPath of mediaPaths) {
    const meta = await getStoredMediaMeta(mediaPath)
    if (!meta) continue
    if (meta.type === "audio") {
      audioPaths.push(mediaPath)
      continue
    }
    if (meta.type !== "video") continue

    // Always re-probe before wasm plan — stale hasAudio:true (e.g. silent
    // butterfly.mp4 from an older seed) maps missing [n:a] and fails encode.
    const file = await readMediaBlob(mediaPath)
    if (!file) continue
    const url = URL.createObjectURL(file)
    try {
      const hasAudio = await probeHasAudio(url)
      if (meta.hasAudio !== hasAudio) {
        await putStoredMediaMeta({ ...meta, hasAudio })
      }
      if (hasAudio) audioPaths.push(mediaPath)
    } finally {
      URL.revokeObjectURL(url)
    }
  }
  return audioPaths
}

/** Build an ffmpeg plan for the current composition (used by wasm + command editor). */
export async function fetchRenderPlan(
  composition,
  options
) {
  const mediaPaths = collectCompositionMediaPaths(composition)
  const audioPaths =
    await _asyncNullishCoalesce(await _asyncOptionalChain([options, 'optionalAccess', async _2 => _2.audioPaths]), async () => ( (await resolveAudioPaths(mediaPaths))))
  const preset = normalizeX264Preset(_optionalChain([options, 'optionalAccess', _3 => _3.preset]))

  try {
    const plan = buildRenderPlan(composition, {
      audioPaths,
      preset,
      relativeInputs: true,
      skipExists: true,
      outPath: "final.mp4",
    })

    if (!_optionalChain([plan, 'access', _4 => _4.args, 'optionalAccess', _5 => _5.length])) {
      throw new Error("Translator returned no ffmpeg args")
    }

    return {
      ok: true,
      args: plan.args,
      output: plan.output || "final.mp4",
      mediaPaths: _optionalChain([plan, 'access', _6 => _6.mediaPaths, 'optionalAccess', _7 => _7.length]) ? plan.mediaPaths : mediaPaths,
      meta: plan.meta ,
    }
  } catch (err) {
    throw new Error(
      err instanceof Error ? err.message : `Plan failed: ${String(err)}`,
      { cause: err }
    )
  }
}

/** Stage used media, then run native ffmpeg via Vite. */
export async function requestServerRender(
  composition,
  options
) {
  if (NO_SERVER) {
    throw new Error(
      "Native render is unavailable in this build (no host render server)."
    )
  }

  const onProgress = _optionalChain([options, 'optionalAccess', _8 => _8.onProgress])
  const preset = normalizeX264Preset(_optionalChain([options, 'optionalAccess', _9 => _9.preset]))
  const customArgs = _optionalChain([options, 'optionalAccess', _10 => _10.customArgs])
  const mediaPaths = collectCompositionMediaPaths(composition)

  for (let i = 0; i < mediaPaths.length; i++) {
    const mediaPath = mediaPaths[i]
    _optionalChain([onProgress, 'optionalCall', _11 => _11({
      phase: "stage",
      message: `Uploading ${mediaPath} (${i + 1}/${mediaPaths.length})…`,
      ratio: mediaPaths.length ? i / mediaPaths.length : 0,
    })])
    await stageMediaPath(mediaPath)
  }

  _optionalChain([onProgress, 'optionalCall', _12 => _12({
    phase: "encode",
    message: "Rendering with native ffmpeg…",
    ratio: 0.85,
  })])

  const res = await fetch("/api/render", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      composition,
      preset,
      ...(_optionalChain([customArgs, 'optionalAccess', _13 => _13.length]) ? { customArgs } : {}),
    }),
  })

  let payload
  try {
    payload = (await res.json()) 
  } catch (e2) {
    throw new Error(`Render failed (${res.status})`)
  }

  if (!res.ok || !payload.ok) {
    throw new Error(payload.error || `Render failed (${res.status})`)
  }

  _optionalChain([onProgress, 'optionalCall', _14 => _14({ phase: "done", message: "Done", ratio: 1 })])
  return { ...payload, backend: "native" }
}

async function loadFfmpeg(multithreaded) {
  const { FFmpeg } = await import("@ffmpeg/ffmpeg")
  const { toBlobURL } = await import("@ffmpeg/util")
  const ffmpeg = new FFmpeg()
  if (multithreaded) {
    const base =
      "https://cdn.jsdelivr.net/npm/@ffmpeg/core-mt@0.12.10/dist/esm"
    await ffmpeg.load({
      coreURL: await toBlobURL(`${base}/ffmpeg-core.js`, "text/javascript"),
      wasmURL: await toBlobURL(`${base}/ffmpeg-core.wasm`, "application/wasm"),
      workerURL: await toBlobURL(
        `${base}/ffmpeg-core.worker.js`,
        "text/javascript"
      ),
    })
  } else {
    const base = "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm"
    await ffmpeg.load({
      coreURL: await toBlobURL(`${base}/ffmpeg-core.js`, "text/javascript"),
      wasmURL: await toBlobURL(`${base}/ffmpeg-core.wasm`, "application/wasm"),
    })
  }
  return ffmpeg
}

function rewritePlanInputPaths(
  args,
  pathMap
) {
  return args.map((arg, index) => {
    if (args[index - 1] === "-i" && pathMap.has(arg)) {
      return pathMap.get(arg)
    }
    return arg
  })
}

/** Parse `time=HH:MM:SS.ms` from ffmpeg -stats / progress logs. */
function parseFfmpegTimeSeconds(line) {
  const match = /time=\s*(-?)(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(line)
  if (!match) return null
  if (match[1] === "-") return 0
  const hours = Number(match[2])
  const minutes = Number(match[3])
  const seconds = Number(match[4])
  if (![hours, minutes, seconds].every(Number.isFinite)) return null
  return hours * 3600 + minutes * 60 + seconds
}

/** Plan on Vite, encode in the browser with ffmpeg.wasm (no media upload). */
export async function requestWasmRender(
  composition,
  options


) {
  const onProgress = _optionalChain([options, 'optionalAccess', _15 => _15.onProgress])
  const preset = normalizeX264Preset(_optionalChain([options, 'optionalAccess', _16 => _16.preset]))
  const multithreaded = _optionalChain([options, 'optionalAccess', _17 => _17.multithreaded]) === true
  const backend = multithreaded ? "wasm-mt" : "wasm"
  const engineLabel = multithreaded ? "ffmpeg.wasm mt" : "ffmpeg.wasm"
  const mediaPaths = collectCompositionMediaPaths(composition)

  _optionalChain([onProgress, 'optionalCall', _18 => _18({
    phase: "plan",
    message: "Detecting audio streams…",
    ratio: 0.05,
  })])

  let plan
  if (_optionalChain([options, 'optionalAccess', _19 => _19.customArgs, 'optionalAccess', _20 => _20.length])) {
    _optionalChain([onProgress, 'optionalCall', _21 => _21({
      phase: "plan",
      message: "Using custom ffmpeg command…",
      ratio: 0.1,
    })])
    plan = {
      ok: true,
      args: options.customArgs,
      output: "final.mp4",
      mediaPaths,
    }
    // Still need mediaPaths from a plan when possible (for nested paths).
    try {
      const generated = await fetchRenderPlan(composition, { preset })
      plan = {
        ...plan,
        mediaPaths: generated.mediaPaths,
        output: generated.output || plan.output,
        meta: generated.meta,
      }
    } catch (e3) {
      // Keep composition media paths if plan fails — custom args may still work.
    }
  } else {
    _optionalChain([onProgress, 'optionalCall', _22 => _22({
      phase: "plan",
      message: "Building ffmpeg plan…",
      ratio: 0.1,
    })])
    plan = await fetchRenderPlan(composition, { preset })
  }

  _optionalChain([onProgress, 'optionalCall', _23 => _23({
    phase: "encode",
    message: `Loading ${engineLabel}…`,
    ratio: 0.2,
  })])

  const durationSec = Math.max(
    0.001,
    Number(composition.duration) || Number(_optionalChain([plan, 'access', _24 => _24.meta, 'optionalAccess', _25 => _25.duration])) || 1
  )

  const ffmpeg = await loadFfmpeg(multithreaded)
  const logs = []
  let lastLog = ""
  let lastEncodeFraction = 0
  let lastProgressEmit = 0
  const emitEncodeProgress = (progress01, logLine) => {
    if (logLine !== undefined) lastLog = logLine
    const now = Date.now()
    // Throttle UI updates — ffmpeg fires these very frequently.
    if (now - lastProgressEmit < 120) return
    lastProgressEmit = now
    const clamped = Math.min(1, Math.max(0, progress01))
    const pct = Math.round(clamped * 100)
    _optionalChain([onProgress, 'optionalCall', _26 => _26({
      phase: "encode",
      message: `Encoding with ${engineLabel}… ${pct}%`,
      // Encode progress 0–1 (filter graphs often leave wasm `progress` at 0).
      ratio: clamped,
      log: lastLog,
    })])
  }

  ffmpeg.on("log", ({ message }) => {
    logs.push(message)
    const t = parseFfmpegTimeSeconds(message)
    if (t != null) {
      lastEncodeFraction = Math.min(1, Math.max(lastEncodeFraction, t / durationSec))
    }
    emitEncodeProgress(lastEncodeFraction, message)
  })

  ffmpeg.on("progress", ({ progress, time }) => {
    // Prefer explicit progress; fall back to time (µs). Filter graphs often
    // leave `progress` stuck at 0 while `time` / log lines still advance.
    if (Number.isFinite(progress) && progress > 0) {
      lastEncodeFraction = Math.min(1, Math.max(lastEncodeFraction, progress))
    } else if (Number.isFinite(time) && time > 0) {
      lastEncodeFraction = Math.min(
        1,
        Math.max(lastEncodeFraction, time / 1000000 / durationSec)
      )
    }
    emitEncodeProgress(lastEncodeFraction)
  })

  try {
    const pathsToWrite = plan.mediaPaths.length ? plan.mediaPaths : mediaPaths

    // Flatten to basenames in MEMFS — nested paths are fragile in wasm FS.
    const pathMap = new Map()
    for (const mediaPath of pathsToWrite) {
      pathMap.set(mediaPath, mediaFileName(mediaPath))
    }

    for (let i = 0; i < pathsToWrite.length; i++) {
      const mediaPath = pathsToWrite[i]
      const virtualName = pathMap.get(mediaPath)
      _optionalChain([onProgress, 'optionalCall', _27 => _27({
        phase: "encode",
        message: `Loading ${mediaPath} into wasm…`,
        ratio: 0.25 + (0.35 * i) / Math.max(1, pathsToWrite.length),
      })])
      const file = await readMediaBlob(mediaPath)
      if (!file) throw new Error(`Media not in browser storage: ${mediaPath}`)
      const data = new Uint8Array(await file.arrayBuffer())
      await ffmpeg.writeFile(virtualName, data)
    }

    _optionalChain([onProgress, 'optionalCall', _28 => _28({
      phase: "encode",
      message: `Encoding with ${engineLabel}… 0%`,
      ratio: 0.65,
      log: "Starting encode…",
    })])

    const started = Date.now()
    // Drop leading binary name if present; exec takes flags only.
    const rawArgs = plan.args[0] === "ffmpeg" ? plan.args.slice(1) : plan.args
    const args = rewritePlanInputPaths(rawArgs, pathMap)
    const code = await ffmpeg.exec(args)
    if (code !== 0) {
      const tail = logs.slice(-30).join("\n")
      throw new Error(
        `${engineLabel} exited with code ${code}${tail ? `:\n${tail}` : ""}`
      )
    }

    const outName = plan.output || "final.mp4"
    // Prefer basename when plan used a nested/absolute output path.
    const outBase = outName.replace(/\\/g, "/").split("/").pop() || "final.mp4"
    let outData
    try {
      outData = await ffmpeg.readFile(outBase)
    } catch (e4) {
      outData = await ffmpeg.readFile(outName)
    }
    const bytes =
      typeof outData === "string"
        ? new TextEncoder().encode(outData)
        : new Uint8Array(outData)
    const blob = new Blob([bytes.buffer ], { type: "video/mp4" })
    const blobUrl = URL.createObjectURL(blob)
    const elapsedMs = Date.now() - started

    _optionalChain([onProgress, 'optionalCall', _29 => _29({ phase: "done", message: "Done", ratio: 1 })])
    return {
      ok: true,
      output: outBase,
      blobUrl,
      elapsedMs,
      backend,
    }
  } finally {
    try {
      ffmpeg.terminate()
    } catch (e5) {
      // ignore
    }
  }
}

export async function requestCompositionRender(
  composition,
  options
) {
  const { backend, ...rest } = options
  if (backend === "wasm" || backend === "wasm-mt") {
    return requestWasmRender(composition, {
      ...rest,
      multithreaded: backend === "wasm-mt",
    })
  }
  return requestServerRender(composition, rest)
}
