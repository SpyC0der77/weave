/**
 * Import a user File into the persistent media store (+ client thumbs).
 */

import type { MediaItem, MediaType } from "@/components/editor/types"
import { mediaItemFromStored } from "@/lib/media-library"
import {
  generateImageThumbnail,
  generateVideoPoster,
  generateVideoSprite,
  probeHasAudio,
} from "@/lib/media-thumbs-client"
import {
  allocateMediaPath,
  getMediaObjectUrl,
  putStoredMediaMeta,
  writeMediaBlob,
  writeSpriteAssets,
  writeThumbBlob,
  type StoredMediaMeta,
} from "@/lib/media-store"

export type MediaImportProgress = {
  phase: "store" | "thumbs" | "done"
  ratio: number
}

function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".")
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : ""
}

function mediaTypeFromExt(ext: string): MediaType | null {
  if (["mp4", "webm", "mov"].includes(ext)) return "video"
  if (["mp3", "wav", "ogg"].includes(ext)) return "audio"
  if (["png", "jpg", "jpeg", "webp", "gif"].includes(ext)) return "image"
  return null
}

function sanitizeFileName(raw: string): string {
  const base = raw.split(/[/\\]/).pop()?.trim() || "media.bin"
  const cleaned = base.replace(/[^\w.\- ()[\]]+/g, "_")
  if (!cleaned || cleaned === "." || cleaned === "..") {
    throw new Error("Invalid filename")
  }
  const ext = extensionOf(cleaned)
  if (!mediaTypeFromExt(ext)) {
    throw new Error(
      `Unsupported file type (.${ext || "none"}). Use video, audio, or image.`
    )
  }
  return cleaned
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

function mediaFileNameFromPath(path: string): string {
  return path.replace(/\\/g, "/").split("/").pop() ?? path
}

/** Persist a File into OPFS/IDB and return a library item. */
export async function importMediaFile(
  file: File,
  options?: { onProgress?: (progress: MediaImportProgress) => void }
): Promise<MediaItem> {
  const onProgress = options?.onProgress
  const name = sanitizeFileName(file.name)
  const type = mediaTypeFromExt(extensionOf(name))
  if (!type) throw new Error("Unsupported file type")

  onProgress?.({ phase: "store", ratio: 0.1 })
  const path = await allocateMediaPath(name)
  await writeMediaBlob(path, file)

  const src = await getMediaObjectUrl(path)
  if (!src) throw new Error("Failed to read stored media")

  onProgress?.({ phase: "store", ratio: 0.4 })

  let duration = 5
  let width: number | undefined
  let height: number | undefined
  let hasAudio: boolean | undefined

  if (type === "video") {
    const meta = await probeVideoMeta(src)
    duration = meta.duration
    width = meta.width
    height = meta.height
    hasAudio = await probeHasAudio(src)
  } else if (type === "audio") {
    duration = await probeAudioDuration(src)
    hasAudio = true
  } else {
    const size = await probeImageSize(src)
    width = size.width
    height = size.height
  }

  onProgress?.({ phase: "thumbs", ratio: 0.55 })

  let hasThumbnail = false
  let hasSprite = false

  if (type === "image") {
    const thumb = await generateImageThumbnail(src)
    await writeThumbBlob(path, thumb)
    hasThumbnail = true
  } else if (type === "video") {
    const poster = await generateVideoPoster(src)
    await writeThumbBlob(path, poster)
    hasThumbnail = true
    onProgress?.({ phase: "thumbs", ratio: 0.75 })
    try {
      const sheet = await generateVideoSprite(src, duration)
      if (sheet) {
        await writeSpriteAssets(path, sheet.spriteBlob, sheet.vtt)
        hasSprite = true
      }
    } catch {
      // Sprite is optional.
    }
  }

  const stored: StoredMediaMeta = {
    path,
    name: mediaFileNameFromPath(path),
    type,
    mimeType: file.type || "application/octet-stream",
    duration,
    width,
    height,
    size: file.size,
    createdAt: Date.now(),
    hasThumbnail,
    hasSprite,
    hasAudio,
  }
  await putStoredMediaMeta(stored)

  onProgress?.({ phase: "done", ratio: 1 })
  const item = await mediaItemFromStored(stored)
  if (!item) throw new Error("Failed to build media item")
  return item
}
