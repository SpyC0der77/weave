import type { CompositionDocument } from "@/composition"
import {
  getStoredMediaMeta,
  mediaFileName,
  putStoredMediaMeta,
  readMediaBlob,
} from "@/lib/media-store"
import { probeHasAudio } from "@/lib/media-thumbs-client"
import { buildRenderPlan } from "@/lib/translate-composition.mjs"

export type RenderBackend = "wasm" | "wasm-mt" | "native"

/**
 * True when the build is meant to run without the Vite render API / host ffmpeg.
 * Set `VITE_NO_SERVER=true` at build time (or in `.env`) for static deployments.
 */
export const NO_SERVER =
  String(import.meta.env.VITE_NO_SERVER ?? "").toLowerCase() === "true"

export const RENDER_BACKEND_OPTIONS: {
  value: RenderBackend
  label: string
  description: string
  /** When true, option is unavailable (e.g. static / no-server deploy). */
  disabled?: boolean
}[] = [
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
      ? "Unavailable: this build has no render server (VITE_NO_SERVER)."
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
] as const

export type X264Preset = (typeof X264_PRESETS)[number]

export const DEFAULT_X264_PRESET: X264Preset = "medium"

export type RenderRequestOptions = {
  backend: RenderBackend
  preset?: X264Preset | string
  /** Full ffmpeg argv (optional leading `ffmpeg`). Overrides the generated plan. */
  customArgs?: string[]
  onProgress?: (progress: RenderProgress) => void
}

export type RenderResponse = {
  ok: boolean
  error?: string
  output?: string
  url?: string
  /** Object URL for wasm downloads (caller should revoke when done). */
  blobUrl?: string
  elapsedMs?: number
  backend?: RenderBackend
}

export type RenderProgress = {
  phase: "stage" | "plan" | "encode" | "done"
  message: string
  /** Overall 0–1 progress (includes plan/load + encode). */
  ratio?: number
  /** Latest ffmpeg log line (wasm encode). */
  log?: string
}

export type RenderPlan = {
  ok: boolean
  error?: string
  args: string[]
  output: string
  mediaPaths: string[]
  meta?: { duration?: number; width?: number; height?: number }
}

/** Unique media paths referenced by a composition. */
export function collectCompositionMediaPaths(
  composition: CompositionDocument
): string[] {
  const paths = new Set<string>()
  for (const layer of composition.layers) {
    for (const clip of layer.clips) {
      if (clip.path) paths.add(String(clip.path).replace(/\\/g, "/"))
    }
  }
  return [...paths]
}

export function normalizeX264Preset(value: string | undefined): X264Preset {
  const preset = String(value ?? DEFAULT_X264_PRESET).toLowerCase()
  if ((X264_PRESETS as readonly string[]).includes(preset)) {
    return preset as X264Preset
  }
  return DEFAULT_X264_PRESET
}

/** Serialize ffmpeg args for the command editor (one token per line). */
export function formatFfmpegArgs(args: string[]): string {
  const tokens = args[0] === "ffmpeg" ? args : ["ffmpeg", ...args]
  return tokens.join("\n")
}

/** Parse the command editor textarea back into argv. */
export function parseFfmpegArgs(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.length > 0 && !line.startsWith("#"))
}

async function stageMediaPath(
  path: string,
  onProgress?: (loaded: number, total: number) => void
): Promise<void> {
  const file = await readMediaBlob(path)
  if (!file) {
    throw new Error(`Media not in browser storage: ${path}`)
  }

  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open("POST", "/api/render/stage")
    xhr.setRequestHeader(
      "Content-Type",
      file.type || "application/octet-stream"
    )
    xhr.setRequestHeader("X-Media-Path", encodeURIComponent(path))
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(event.loaded, event.total)
    }
    xhr.onerror = () => reject(new Error(`Failed to stage ${path}`))
    xhr.onload = () => {
      if (xhr.status < 200 || xhr.status >= 300) {
        try {
          const payload = JSON.parse(xhr.responseText) as { error?: string }
          reject(new Error(payload.error || `Stage failed (${xhr.status})`))
        } catch {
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
  mediaPaths: string[]
): Promise<string[]> {
  const audioPaths: string[] = []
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
  composition: CompositionDocument,
  options?: { preset?: string; audioPaths?: string[] }
): Promise<RenderPlan> {
  const mediaPaths = collectCompositionMediaPaths(composition)
  const audioPaths =
    options?.audioPaths ?? (await resolveAudioPaths(mediaPaths))
  const preset = normalizeX264Preset(options?.preset)

  try {
    const plan = buildRenderPlan(composition, {
      audioPaths,
      preset,
      relativeInputs: true,
      skipExists: true,
      outPath: "final.mp4",
    })

    if (!plan.args?.length) {
      throw new Error("Translator returned no ffmpeg args")
    }

    return {
      ok: true,
      args: plan.args,
      output: plan.output || "final.mp4",
      mediaPaths: plan.mediaPaths?.length ? plan.mediaPaths : mediaPaths,
      meta: plan.meta as RenderPlan["meta"],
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
  composition: CompositionDocument,
  options?: Omit<RenderRequestOptions, "backend">
): Promise<RenderResponse> {
  if (NO_SERVER) {
    throw new Error(
      "Native render is unavailable in this build (VITE_NO_SERVER=true)."
    )
  }

  const onProgress = options?.onProgress
  const preset = normalizeX264Preset(options?.preset)
  const customArgs = options?.customArgs
  const mediaPaths = collectCompositionMediaPaths(composition)

  for (let i = 0; i < mediaPaths.length; i++) {
    const mediaPath = mediaPaths[i]!
    onProgress?.({
      phase: "stage",
      message: `Uploading ${mediaPath} (${i + 1}/${mediaPaths.length})…`,
      ratio: mediaPaths.length ? i / mediaPaths.length : 0,
    })
    await stageMediaPath(mediaPath)
  }

  onProgress?.({
    phase: "encode",
    message: "Rendering with native ffmpeg…",
    ratio: 0.85,
  })

  const res = await fetch("/api/render", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      composition,
      preset,
      ...(customArgs?.length ? { customArgs } : {}),
    }),
  })

  let payload: RenderResponse
  try {
    payload = (await res.json()) as RenderResponse
  } catch {
    throw new Error(`Render failed (${res.status})`)
  }

  if (!res.ok || !payload.ok) {
    throw new Error(payload.error || `Render failed (${res.status})`)
  }

  onProgress?.({ phase: "done", message: "Done", ratio: 1 })
  return { ...payload, backend: "native" }
}

async function loadFfmpeg(multithreaded: boolean) {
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
  args: string[],
  pathMap: Map<string, string>
): string[] {
  return args.map((arg, index) => {
    if (args[index - 1] === "-i" && pathMap.has(arg)) {
      return pathMap.get(arg)!
    }
    return arg
  })
}

/** Parse `time=HH:MM:SS.ms` from ffmpeg -stats / progress logs. */
function parseFfmpegTimeSeconds(line: string): number | null {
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
  composition: CompositionDocument,
  options?: Omit<RenderRequestOptions, "backend"> & {
    multithreaded?: boolean
  }
): Promise<RenderResponse> {
  const onProgress = options?.onProgress
  const preset = normalizeX264Preset(options?.preset)
  const multithreaded = options?.multithreaded === true
  const backend: RenderBackend = multithreaded ? "wasm-mt" : "wasm"
  const engineLabel = multithreaded ? "ffmpeg.wasm mt" : "ffmpeg.wasm"
  const mediaPaths = collectCompositionMediaPaths(composition)

  onProgress?.({
    phase: "plan",
    message: "Detecting audio streams…",
    ratio: 0.05,
  })

  let plan: RenderPlan
  if (options?.customArgs?.length) {
    onProgress?.({
      phase: "plan",
      message: "Using custom ffmpeg command…",
      ratio: 0.1,
    })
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
    } catch {
      // Keep composition media paths if plan fails — custom args may still work.
    }
  } else {
    onProgress?.({
      phase: "plan",
      message: "Building ffmpeg plan…",
      ratio: 0.1,
    })
    plan = await fetchRenderPlan(composition, { preset })
  }

  onProgress?.({
    phase: "encode",
    message: `Loading ${engineLabel}…`,
    ratio: 0.2,
  })

  const durationSec = Math.max(
    0.001,
    Number(composition.duration) || Number(plan.meta?.duration) || 1
  )

  const ffmpeg = await loadFfmpeg(multithreaded)
  const logs: string[] = []
  let lastLog = ""
  let lastEncodeFraction = 0
  let lastProgressEmit = 0
  const emitEncodeProgress = (progress01: number, logLine?: string) => {
    if (logLine !== undefined) lastLog = logLine
    const now = Date.now()
    // Throttle UI updates — ffmpeg fires these very frequently.
    if (now - lastProgressEmit < 120) return
    lastProgressEmit = now
    const clamped = Math.min(1, Math.max(0, progress01))
    const pct = Math.round(clamped * 100)
    onProgress?.({
      phase: "encode",
      message: `Encoding with ${engineLabel}… ${pct}%`,
      // Encode progress 0–1 (filter graphs often leave wasm `progress` at 0).
      ratio: clamped,
      log: lastLog,
    })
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
        Math.max(lastEncodeFraction, time / 1_000_000 / durationSec)
      )
    }
    emitEncodeProgress(lastEncodeFraction)
  })

  try {
    const pathsToWrite = plan.mediaPaths.length ? plan.mediaPaths : mediaPaths

    // Flatten to basenames in MEMFS — nested paths are fragile in wasm FS.
    const pathMap = new Map<string, string>()
    for (const mediaPath of pathsToWrite) {
      pathMap.set(mediaPath, mediaFileName(mediaPath))
    }

    for (let i = 0; i < pathsToWrite.length; i++) {
      const mediaPath = pathsToWrite[i]!
      const virtualName = pathMap.get(mediaPath)!
      onProgress?.({
        phase: "encode",
        message: `Loading ${mediaPath} into wasm…`,
        ratio: 0.25 + (0.35 * i) / Math.max(1, pathsToWrite.length),
      })
      const file = await readMediaBlob(mediaPath)
      if (!file) throw new Error(`Media not in browser storage: ${mediaPath}`)
      const data = new Uint8Array(await file.arrayBuffer())
      await ffmpeg.writeFile(virtualName, data)
    }

    onProgress?.({
      phase: "encode",
      message: `Encoding with ${engineLabel}… 0%`,
      ratio: 0.65,
      log: "Starting encode…",
    })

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
    let outData: string | Uint8Array
    try {
      outData = await ffmpeg.readFile(outBase)
    } catch {
      outData = await ffmpeg.readFile(outName)
    }
    const bytes =
      typeof outData === "string"
        ? new TextEncoder().encode(outData)
        : new Uint8Array(outData)
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: "video/mp4" })
    const blobUrl = URL.createObjectURL(blob)
    const elapsedMs = Date.now() - started

    onProgress?.({ phase: "done", message: "Done", ratio: 1 })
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
    } catch {
      // ignore
    }
  }
}

export async function requestCompositionRender(
  composition: CompositionDocument,
  options: RenderRequestOptions
): Promise<RenderResponse> {
  const { backend, ...rest } = options
  if (backend === "wasm" || backend === "wasm-mt") {
    return requestWasmRender(composition, {
      ...rest,
      multithreaded: backend === "wasm-mt",
    })
  }
  return requestServerRender(composition, rest)
}
