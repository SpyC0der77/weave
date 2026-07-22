import type { DragEvent } from "react"

import type { MediaItem, MediaType } from "@/components/editor/types"

const MEDIA_DRAG_MIME = "application/x-weave-media"

const mediaModules = import.meta.glob(
  "../../media/**/*.{mp4,webm,mov,MP4,mp3,wav,ogg,png,jpg,jpeg,webp,gif,PNG,JPG,JPEG,WEBP}",
  {
    eager: true,
    query: "?url",
    import: "default",
  }
) as Record<string, string>

function extensionOf(path: string): string {
  const base = path.split(/[/\\]/).pop() ?? path
  const dot = base.lastIndexOf(".")
  return dot >= 0 ? base.slice(dot + 1).toLowerCase() : ""
}

function fileNameOf(path: string): string {
  return path.split(/[/\\]/).pop() ?? path
}

/** Convert a Vite glob key like "../../media/1.mp4" → "media/1.mp4". */
export function toRelativeMediaPath(globPath: string): string {
  const normalized = globPath.replace(/\\/g, "/")
  const match = normalized.match(/media\/.+$/)
  return match?.[0] ?? `media/${fileNameOf(normalized)}`
}

function mediaTypeFromExt(ext: string): MediaType | null {
  if (["mp4", "webm", "mov"].includes(ext)) return "video"
  if (["mp3", "wav", "ogg"].includes(ext)) return "audio"
  if (["png", "jpg", "jpeg", "webp", "gif"].includes(ext)) return "image"
  return null
}

function probeVideoMeta(
  src: string
): Promise<{ duration: number; width: number; height: number }> {
  return new Promise((resolve) => {
    const el = document.createElement("video")
    el.preload = "metadata"
    const finish = (duration: number, width: number, height: number) => {
      el.removeAttribute("src")
      el.load()
      resolve({ duration, width, height })
    }
    el.onloadedmetadata = () => {
      finish(
        Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 5,
        el.videoWidth || 1920,
        el.videoHeight || 1080
      )
    }
    el.onerror = () => finish(5, 1920, 1080)
    el.src = src
  })
}

function probeAudioDuration(src: string): Promise<number> {
  return new Promise((resolve) => {
    const el = document.createElement("audio")
    el.preload = "metadata"
    const finish = (duration: number) => {
      el.removeAttribute("src")
      el.load()
      resolve(duration)
    }
    el.onloadedmetadata = () => {
      finish(Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 5)
    }
    el.onerror = () => finish(5)
    el.src = src
  })
}

function probeImageSize(
  src: string
): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      resolve({
        width: img.naturalWidth || 1920,
        height: img.naturalHeight || 1080,
      })
    }
    img.onerror = () => resolve({ width: 1920, height: 1080 })
    img.src = src
  })
}

export function listBundledMediaSources(): Array<{
  id: string
  name: string
  type: MediaType
  path: string
  src: string
}> {
  return Object.entries(mediaModules)
    .map(([globPath, src]) => {
      const name = fileNameOf(globPath)
      const type = mediaTypeFromExt(extensionOf(name))
      if (!type) return null
      return {
        id: globPath,
        name,
        type,
        path: toRelativeMediaPath(globPath),
        src,
      }
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => a.name.localeCompare(b.name))
}

export async function loadMediaLibrary(): Promise<MediaItem[]> {
  const sources = listBundledMediaSources()

  return Promise.all(
    sources.map(async (source) => {
      if (source.type === "video") {
        const meta = await probeVideoMeta(source.src)
        return {
          id: source.id,
          name: source.name,
          type: source.type,
          path: source.path,
          src: source.src,
          duration: meta.duration,
          width: meta.width,
          height: meta.height,
        } satisfies MediaItem
      }

      if (source.type === "audio") {
        return {
          id: source.id,
          name: source.name,
          type: source.type,
          path: source.path,
          src: source.src,
          duration: await probeAudioDuration(source.src),
        } satisfies MediaItem
      }

      const size = await probeImageSize(source.src)
      return {
        id: source.id,
        name: source.name,
        type: source.type,
        path: source.path,
        src: source.src,
        duration: 5,
        width: size.width,
        height: size.height,
      } satisfies MediaItem
    })
  )
}

/** Map relative composition paths → browser URLs for the preview. */
export function createMediaSrcResolver(
  items: MediaItem[]
): (path: string) => string {
  const byPath = new Map(items.map((item) => [item.path, item.src]))
  return (path) => byPath.get(path) ?? path
}

export function setMediaDragData(event: DragEvent, mediaId: string): void {
  event.dataTransfer.setData(MEDIA_DRAG_MIME, mediaId)
  event.dataTransfer.setData("text/plain", mediaId)
  event.dataTransfer.effectAllowed = "copy"
}

export function getMediaDragId(event: DragEvent): string | null {
  return (
    event.dataTransfer.getData(MEDIA_DRAG_MIME) ||
    event.dataTransfer.getData("text/plain") ||
    null
  )
}

export { MEDIA_DRAG_MIME }
