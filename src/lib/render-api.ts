import type { CompositionDocument } from "@/composition"
import {
  getStoredMediaMeta,
  mediaFileName,
  putStoredMediaMeta,
  readMediaBlob,
} from "@/lib/media-store"
import { probeHasAudio } from "@/lib/media-thumbs-client"

export type RenderBackend = "server" | "wasm"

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
  ratio?: number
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

/** Stage used media, then run native ffmpeg via Vite. */
export async function requestServerRender(
  composition: CompositionDocument,
  options?: { onProgress?: (progress: RenderProgress) => void }
): Promise<RenderResponse> {
  const onProgress = options?.onProgress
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
    message: "Rendering with server ffmpeg…",
    ratio: 0.85,
  })

  const res = await fetch("/api/render", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(composition),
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
  return { ...payload, backend: "server" }
}

async function loadFfmpeg() {
  const { FFmpeg } = await import("@ffmpeg/ffmpeg")
  const { toBlobURL } = await import("@ffmpeg/util")
  const ffmpeg = new FFmpeg()
  const base = "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm"
  await ffmpeg.load({
    coreURL: await toBlobURL(`${base}/ffmpeg-core.js`, "text/javascript"),
    wasmURL: await toBlobURL(`${base}/ffmpeg-core.wasm`, "application/wasm"),
  })
  return ffmpeg
}

/** Resolve which composition media paths actually have audio (and refresh meta). */
async function resolveAudioPaths(mediaPaths: string[]): Promise<string[]> {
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
    let hasAudio = false
    try {
      hasAudio = await probeHasAudio(url)
      if (meta.hasAudio !== hasAudio) {
        await putStoredMediaMeta({ ...meta, hasAudio })
      }
    } finally {
      URL.revokeObjectURL(url)
    }
    if (hasAudio) audioPaths.push(mediaPath)
  }
  return audioPaths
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

/** Plan on Vite, encode in the browser with ffmpeg.wasm (no media upload). */
export async function requestWasmRender(
  composition: CompositionDocument,
  options?: { onProgress?: (progress: RenderProgress) => void }
): Promise<RenderResponse> {
  const onProgress = options?.onProgress
  const mediaPaths = collectCompositionMediaPaths(composition)

  onProgress?.({
    phase: "plan",
    message: "Detecting audio streams…",
    ratio: 0.05,
  })
  const audioPaths = await resolveAudioPaths(mediaPaths)

  onProgress?.({
    phase: "plan",
    message: "Building ffmpeg plan…",
    ratio: 0.1,
  })

  const planRes = await fetch("/api/render/plan", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ composition, audioPaths }),
  })

  const plan = (await planRes.json()) as {
    ok?: boolean
    error?: string
    args?: string[]
    output?: string
    mediaPaths?: string[]
  }

  if (!planRes.ok || !plan.ok || !plan.args) {
    throw new Error(plan.error || `Plan failed (${planRes.status})`)
  }

  onProgress?.({
    phase: "encode",
    message: "Loading ffmpeg.wasm…",
    ratio: 0.2,
  })

  const ffmpeg = await loadFfmpeg()
  const logs: string[] = []
  ffmpeg.on("log", ({ message }) => {
    logs.push(message)
  })

  try {
    const pathsToWrite = plan.mediaPaths?.length
      ? plan.mediaPaths
      : mediaPaths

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
      message: "Encoding with ffmpeg.wasm…",
      ratio: 0.65,
    })

    const started = Date.now()
    // Drop leading binary name if present; exec takes flags only.
    const rawArgs = plan.args[0] === "ffmpeg" ? plan.args.slice(1) : plan.args
    const args = rewritePlanInputPaths(rawArgs, pathMap)
    const code = await ffmpeg.exec(args)
    if (code !== 0) {
      const tail = logs.slice(-30).join("\n")
      throw new Error(
        `ffmpeg.wasm exited with code ${code}${tail ? `:\n${tail}` : ""}`
      )
    }

    const outName = plan.output || "final.mp4"
    const outData = await ffmpeg.readFile(outName)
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
      output: outName,
      blobUrl,
      elapsedMs,
      backend: "wasm",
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
  backend: RenderBackend = "server",
  options?: { onProgress?: (progress: RenderProgress) => void }
): Promise<RenderResponse> {
  if (backend === "wasm") {
    return requestWasmRender(composition, options)
  }
  return requestServerRender(composition, options)
}
