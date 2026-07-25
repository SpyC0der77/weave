import type { DragEvent } from "react"

import type {
  MediaItem,
  MediaSpriteSheet,
  MediaType,
} from "@/components/editor/types"

const MEDIA_DRAG_MIME = "application/x-weave-media"

const mediaModules = import.meta.glob(
  "../../media/**/*.{mp4,webm,mov,MP4,mp3,wav,ogg,png,jpg,jpeg,webp,gif,PNG,JPG,JPEG,WEBP}",
  {
    eager: true,
    query: "?url",
    import: "default",
  }
) as Record<string, string>

/** Pre-generated posters: media/_thumbs/<filename>/thumb.webp */
const thumbModules = import.meta.glob("../../media/_thumbs/**/thumb.webp", {
  eager: true,
  query: "?url",
  import: "default",
}) as Record<string, string>

const spriteImageModules = import.meta.glob(
  "../../media/_thumbs/**/sprite.webp",
  {
    eager: true,
    query: "?url",
    import: "default",
  }
) as Record<string, string>

const spriteVttModules = import.meta.glob("../../media/_thumbs/**/sprite.vtt", {
  eager: true,
  query: "?raw",
  import: "default",
}) as Record<string, string>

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

/**
 * Optimistic thumb URL for a media file basename (e.g. "clip.mp4").
 * Matches scripts/generate-media-thumbs.mjs output layout.
 */
export function mediaThumbUrl(fileName: string): string | undefined {
  const needle = `/_thumbs/${fileName}/thumb.webp`
  for (const [globPath, url] of Object.entries(thumbModules)) {
    const normalized = globPath.replace(/\\/g, "/")
    if (normalized.includes(needle)) return url
  }
  return undefined
}

function mediaSpriteUrl(fileName: string): string | undefined {
  const needle = `/_thumbs/${fileName}/sprite.webp`
  for (const [globPath, url] of Object.entries(spriteImageModules)) {
    if (globPath.replace(/\\/g, "/").includes(needle)) return url
  }
  return undefined
}

function mediaSpriteVtt(fileName: string): string | undefined {
  const needle = `/_thumbs/${fileName}/sprite.vtt`
  for (const [globPath, raw] of Object.entries(spriteVttModules)) {
    if (globPath.replace(/\\/g, "/").includes(needle)) return raw
  }
  return undefined
}

/** Parse WebVTT sprite cues (`…#xywh=x,y,w,h`) into a sheet descriptor. */
export function parseSpriteVtt(
  vtt: string,
  spriteUrl: string
): MediaSpriteSheet | null {
  const cues: Array<{ x: number; y: number; w: number; h: number }> = []
  const re = /#xywh=(\d+),(\d+),(\d+),(\d+)/g
  let match: RegExpExecArray | null
  while ((match = re.exec(vtt)) !== null) {
    cues.push({
      x: Number(match[1]),
      y: Number(match[2]),
      w: Number(match[3]),
      h: Number(match[4]),
    })
  }
  if (cues.length === 0) return null
  const tileWidth = cues[0].w
  const tileHeight = cues[0].h
  if (!(tileWidth > 0 && tileHeight > 0)) return null
  let columns = 1
  for (const cue of cues) {
    columns = Math.max(columns, Math.floor(cue.x / tileWidth) + 1)
  }
  return {
    url: spriteUrl,
    tileWidth,
    tileHeight,
    frameCount: cues.length,
    columns,
    interval: 1,
  }
}

/**
 * Resolve filmstrip sprite for a media basename, if generated.
 */
export function mediaSpriteSheet(
  fileName: string
): MediaSpriteSheet | undefined {
  const url = mediaSpriteUrl(fileName)
  const vtt = mediaSpriteVtt(fileName)
  if (!url || !vtt) return undefined
  return parseSpriteVtt(vtt, url) ?? undefined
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
  thumbnail?: string
  sprite?: MediaSpriteSheet
}> {
  return Object.entries(mediaModules)
    .map(([globPath, src]) => {
      const normalized = globPath.replace(/\\/g, "/")
      // Skip generated thumbs so they aren't imported as library images.
      if (normalized.includes("/media/_thumbs/")) return null
      const name = fileNameOf(globPath)
      const type = mediaTypeFromExt(extensionOf(name))
      if (!type) return null
      return {
        id: globPath,
        name,
        type,
        path: toRelativeMediaPath(globPath),
        src,
        thumbnail: mediaThumbUrl(name),
        sprite: type === "video" ? mediaSpriteSheet(name) : undefined,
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
          ...(source.thumbnail ? { thumbnail: source.thumbnail } : {}),
          ...(source.sprite ? { sprite: source.sprite } : {}),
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
        ...(source.thumbnail ? { thumbnail: source.thumbnail } : {}),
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

/**
 * Build a library item for a file just uploaded via `/api/media/upload`
 * (served from disk, not the Vite glob).
 */
export async function loadUploadedMediaItem(upload: {
  name: string
  path: string
  type: MediaType
  src: string
  thumbnail?: string
}): Promise<MediaItem> {
  const id = `upload:${upload.path}`

  if (upload.type === "video") {
    const meta = await probeVideoMeta(upload.src)
    let sprite: MediaSpriteSheet | undefined
    try {
      const vttUrl = `/api/media/thumb/${encodeURIComponent(upload.name)}/sprite.vtt`
      const spriteUrl = `/api/media/thumb/${encodeURIComponent(upload.name)}/sprite.webp`
      const vttRes = await fetch(vttUrl)
      if (vttRes.ok) {
        const vtt = await vttRes.text()
        sprite = parseSpriteVtt(vtt, spriteUrl) ?? undefined
      }
    } catch {
      // Sprite is optional (long videos may skip it).
    }
    return {
      id,
      name: upload.name,
      type: upload.type,
      path: upload.path,
      src: upload.src,
      duration: meta.duration,
      width: meta.width,
      height: meta.height,
      ...(upload.thumbnail ? { thumbnail: upload.thumbnail } : {}),
      ...(sprite ? { sprite } : {}),
    }
  }

  if (upload.type === "audio") {
    return {
      id,
      name: upload.name,
      type: upload.type,
      path: upload.path,
      src: upload.src,
      duration: await probeAudioDuration(upload.src),
    }
  }

  const size = await probeImageSize(upload.src)
  return {
    id,
    name: upload.name,
    type: upload.type,
    path: upload.path,
    src: upload.src,
    duration: 5,
    width: size.width,
    height: size.height,
    ...(upload.thumbnail ? { thumbnail: upload.thumbnail } : {}),
  }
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
