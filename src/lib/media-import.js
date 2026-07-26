 function _nullishCoalesce(lhs, rhsFn) { if (lhs != null) { return lhs; } else { return rhsFn(); } } function _optionalChain(ops) { let lastAccessLHS = undefined; let value = ops[0]; let i = 1; while (i < ops.length) { const op = ops[i]; const fn = ops[i + 1]; i += 2; if ((op === 'optionalAccess' || op === 'optionalCall') && value == null) { return undefined; } if (op === 'access' || op === 'optionalAccess') { lastAccessLHS = value; value = fn(value); } else if (op === 'call' || op === 'optionalCall') { value = fn((...args) => value.call(lastAccessLHS, ...args)); lastAccessLHS = undefined; } } return value; }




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

} from "@/lib/media-store"

 




function extensionOf(name) {
  const dot = name.lastIndexOf(".")
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : ""
}

function mediaTypeFromExt(ext) {
  if (["mp4", "webm", "mov"].includes(ext)) return "video"
  if (["mp3", "wav", "ogg"].includes(ext)) return "audio"
  if (["png", "jpg", "jpeg", "webp", "gif"].includes(ext)) return "image"
  return null
}

function sanitizeFileName(raw) {
  const base = _optionalChain([raw, 'access', _ => _.split, 'call', _2 => _2(/[/\\]/), 'access', _3 => _3.pop, 'call', _4 => _4(), 'optionalAccess', _5 => _5.trim, 'call', _6 => _6()]) || "media.bin"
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
  src
) {
  return new Promise((resolve) => {
    const el = document.createElement("video")
    el.preload = "metadata"
    const finish = (duration, width, height) => {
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

function probeAudioDuration(src) {
  return new Promise((resolve) => {
    const el = document.createElement("audio")
    el.preload = "metadata"
    const finish = (duration) => {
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
  src
) {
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

function mediaFileNameFromPath(path) {
  return _nullishCoalesce(path.replace(/\\/g, "/").split("/").pop(), () => ( path))
}

/** Persist a File into OPFS/IDB and return a library item. */
export async function importMediaFile(
  file,
  options
) {
  const onProgress = _optionalChain([options, 'optionalAccess', _7 => _7.onProgress])
  const name = sanitizeFileName(file.name)
  const type = mediaTypeFromExt(extensionOf(name))
  if (!type) throw new Error("Unsupported file type")

  _optionalChain([onProgress, 'optionalCall', _8 => _8({ phase: "store", ratio: 0.1 })])
  const path = await allocateMediaPath(name)
  await writeMediaBlob(path, file)

  const src = await getMediaObjectUrl(path)
  if (!src) throw new Error("Failed to read stored media")

  _optionalChain([onProgress, 'optionalCall', _9 => _9({ phase: "store", ratio: 0.4 })])

  let duration = 5
  let width
  let height
  let hasAudio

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

  _optionalChain([onProgress, 'optionalCall', _10 => _10({ phase: "thumbs", ratio: 0.55 })])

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
    _optionalChain([onProgress, 'optionalCall', _11 => _11({ phase: "thumbs", ratio: 0.75 })])
    try {
      const sheet = await generateVideoSprite(src, duration)
      if (sheet) {
        await writeSpriteAssets(path, sheet.spriteBlob, sheet.vtt)
        hasSprite = true
      }
    } catch (e) {
      // Sprite is optional.
    }
  }

  const stored = {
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

  _optionalChain([onProgress, 'optionalCall', _12 => _12({ phase: "done", ratio: 1 })])
  const item = await mediaItemFromStored(stored)
  if (!item) throw new Error("Failed to build media item")
  return item
}
