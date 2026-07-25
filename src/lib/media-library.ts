import type { DragEvent } from "react"

import type {
  MediaItem,
  MediaSpriteSheet,
  MediaType,
} from "@/components/editor/types"
import { probeHasAudio } from "@/lib/media-thumbs-client"
import {
  clearAllStoredMedia,
  getMediaObjectUrl,
  getSpriteObjectUrl,
  getThumbObjectUrl,
  isMediaStoreSupported,
  listStoredMedia,
  putStoredMediaMeta,
  readSpriteVtt,
  writeMediaBlob,
  writeSpriteAssets,
  writeThumbBlob,
} from "@/lib/media-store"

const MEDIA_DRAG_MIME = "application/x-weave-media"

/**
 * Default demo media served from Vite `public/media/` (URL `/media/…`).
 * Composition paths stay `media/<file>` for compatibility with the renderer.
 */
const DEFAULT_PUBLIC_MEDIA: ReadonlyArray<{
  name: string
  type: MediaType
}> = [
  { name: "alexguz-funk-amp-breakbeat-541097.mp3", type: "audio" },
  { name: "black_1920x1080.png", type: "image" },
  { name: "butterfly.mp4", type: "video" },
  { name: "sample__1080__libx264__aac__30s__video.mp4", type: "video" },
  { name: "smiley.png", type: "image" },
]

/** Public URL for a composition media path (`media/foo.mp4` → `/media/foo.mp4`). */
export function publicMediaUrl(path: string): string {
  const normalized = path.replace(/\\/g, "/").replace(/^\/+/, "")
  return `/${normalized}`
}

/**
 * Optional poster URL under public (`/media/_thumbs/<filename>/thumb.webp`).
 */
export function mediaThumbUrl(fileName: string): string {
  return `/media/_thumbs/${fileName}/thumb.webp`
}

function mediaSpriteUrl(fileName: string): string {
  return `/media/_thumbs/${fileName}/sprite.webp`
}

function mediaSpriteVttUrl(fileName: string): string {
  return `/media/_thumbs/${fileName}/sprite.vtt`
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

export type DefaultMediaSource = {
  id: string
  name: string
  type: MediaType
  path: string
  src: string
  thumbnail: string
  spriteUrl?: string
  spriteVttUrl?: string
}

/** Default demo assets from `public/media/` (not bundled via import.meta.glob). */
export function listDefaultMediaSources(): DefaultMediaSource[] {
  return DEFAULT_PUBLIC_MEDIA.map(({ name, type }) => {
    const path = `media/${name}`
    return {
      id: `public:${path}`,
      name,
      type,
      path,
      src: publicMediaUrl(path),
      thumbnail: mediaThumbUrl(name),
      ...(type === "video"
        ? {
            spriteUrl: mediaSpriteUrl(name),
            spriteVttUrl: mediaSpriteVttUrl(name),
          }
        : {}),
    }
  }).sort((a, b) => a.name.localeCompare(b.name))
}

/** Build a MediaItem from OPFS/IDB catalog + object URLs. */
export async function mediaItemFromStored(meta: {
  path: string
  name: string
  type: MediaType
  duration: number
  width?: number
  height?: number
  hasThumbnail: boolean
  hasSprite: boolean
}): Promise<MediaItem | null> {
  const src = await getMediaObjectUrl(meta.path)
  if (!src) return null

  let thumbnail: string | undefined
  if (meta.hasThumbnail) {
    thumbnail = (await getThumbObjectUrl(meta.path)) ?? undefined
  }

  let sprite: MediaSpriteSheet | undefined
  if (meta.hasSprite) {
    const spriteUrl = await getSpriteObjectUrl(meta.path)
    const vtt = await readSpriteVtt(meta.path)
    if (spriteUrl && vtt) {
      sprite = parseSpriteVtt(vtt, spriteUrl) ?? undefined
    }
  }

  return {
    id: `store:${meta.path}`,
    name: meta.name,
    type: meta.type,
    path: meta.path,
    src,
    duration: meta.duration,
    width: meta.width,
    height: meta.height,
    ...(thumbnail ? { thumbnail } : {}),
    ...(sprite ? { sprite } : {}),
  }
}

/** Copy `public/media` defaults into the persistent store when missing. */
async function seedDefaultMediaIntoStore(): Promise<void> {
  if (!isMediaStoreSupported()) return

  const existing = new Set((await listStoredMedia()).map((m) => m.path))
  const sources = listDefaultMediaSources()

  for (const source of sources) {
    if (existing.has(source.path)) continue

    try {
      const res = await fetch(source.src)
      if (!res.ok) continue
      const blob = await res.blob()
      await writeMediaBlob(source.path, blob)

      let duration = 5
      let width: number | undefined
      let height: number | undefined
      let hasAudio = false
      const objectUrl = URL.createObjectURL(blob)
      try {
        if (source.type === "video") {
          const meta = await probeVideoMeta(objectUrl)
          duration = meta.duration
          width = meta.width
          height = meta.height
          hasAudio = await probeHasAudio(objectUrl)
        } else if (source.type === "audio") {
          duration = await probeAudioDuration(objectUrl)
          hasAudio = true
        } else {
          const size = await probeImageSize(objectUrl)
          width = size.width
          height = size.height
        }
      } finally {
        URL.revokeObjectURL(objectUrl)
      }

      let hasThumbnail = false
      let hasSprite = false

      try {
        const thumbRes = await fetch(source.thumbnail)
        if (thumbRes.ok) {
          await writeThumbBlob(source.path, await thumbRes.blob())
          hasThumbnail = true
        }
      } catch {
        // optional
      }

      if (source.type === "video" && source.spriteUrl && source.spriteVttUrl) {
        try {
          const [spriteRes, vttRes] = await Promise.all([
            fetch(source.spriteUrl),
            fetch(source.spriteVttUrl),
          ])
          if (spriteRes.ok && vttRes.ok) {
            await writeSpriteAssets(
              source.path,
              await spriteRes.blob(),
              await vttRes.text()
            )
            hasSprite = true
          }
        } catch {
          // optional
        }
      }

      await putStoredMediaMeta({
        path: source.path,
        name: source.name,
        type: source.type,
        mimeType: blob.type || "application/octet-stream",
        duration,
        width,
        height,
        size: blob.size,
        createdAt: Date.now(),
        hasThumbnail,
        hasSprite,
        hasAudio,
      })
    } catch (err) {
      console.warn(`[weave] Failed to seed ${source.path}`, err)
    }
  }
}

/**
 * Load the media library from browser persistent storage.
 * Default assets are seeded from `public/media/` on first load.
 */
export async function loadMediaLibrary(): Promise<MediaItem[]> {
  if (!isMediaStoreSupported()) {
    throw new Error(
      "This browser does not support OPFS media storage (navigator.storage.getDirectory)."
    )
  }

  await seedDefaultMediaIntoStore()
  const rows = await listStoredMedia()
  const items = await Promise.all(rows.map((row) => mediaItemFromStored(row)))
  return items
    .filter((item): item is MediaItem => item !== null)
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** Clear all stored media, then re-seed defaults from `public/media/`. */
export async function resetMediaLibrary(): Promise<MediaItem[]> {
  await clearAllStoredMedia()
  return loadMediaLibrary()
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
