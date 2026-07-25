/**
 * Client-side poster + simple 1fps filmstrip generation (canvas).
 */

const POSTER_MAX = 480
const SPRITE_TILE_W = 160
const SPRITE_MAX_FRAMES = 120

function canvasToWebp(canvas: HTMLCanvasElement, quality = 0.82): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob)
        else reject(new Error("Failed to encode webp thumbnail"))
      },
      "image/webp",
      quality
    )
  })
}

function loadVideo(src: string): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video")
    video.muted = true
    video.playsInline = true
    video.preload = "auto"
    video.onloadeddata = () => resolve(video)
    video.onerror = () => reject(new Error("Could not load video for thumbs"))
    video.src = src
  })
}

function seekVideo(video: HTMLVideoElement, time: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const onSeeked = () => {
      video.removeEventListener("seeked", onSeeked)
      resolve()
    }
    video.addEventListener("seeked", onSeeked)
    video.onerror = () => reject(new Error("Seek failed"))
    const t = Math.min(
      Math.max(0, time),
      Math.max(0, (video.duration || 0) - 0.05)
    )
    if (Math.abs(video.currentTime - t) < 0.01) {
      video.removeEventListener("seeked", onSeeked)
      resolve()
      return
    }
    video.currentTime = t
  })
}

export async function generateImageThumbnail(src: string): Promise<Blob> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image()
    el.onload = () => resolve(el)
    el.onerror = () => reject(new Error("Could not load image for thumbnail"))
    el.src = src
  })
  const scale = Math.min(1, POSTER_MAX / Math.max(img.naturalWidth, img.naturalHeight))
  const w = Math.max(1, Math.round(img.naturalWidth * scale))
  const h = Math.max(1, Math.round(img.naturalHeight * scale))
  const canvas = document.createElement("canvas")
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext("2d")
  if (!ctx) throw new Error("No 2d context")
  ctx.drawImage(img, 0, 0, w, h)
  return canvasToWebp(canvas)
}

export async function generateVideoPoster(src: string): Promise<Blob> {
  const video = await loadVideo(src)
  try {
    const t =
      Number.isFinite(video.duration) && video.duration > 1
        ? Math.min(1, video.duration * 0.1)
        : 0
    await seekVideo(video, t)
    const vw = video.videoWidth || 1920
    const vh = video.videoHeight || 1080
    const scale = Math.min(1, POSTER_MAX / Math.max(vw, vh))
    const w = Math.max(1, Math.round(vw * scale))
    const h = Math.max(1, Math.round(vh * scale))
    const canvas = document.createElement("canvas")
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext("2d")
    if (!ctx) throw new Error("No 2d context")
    ctx.drawImage(video, 0, 0, w, h)
    return canvasToWebp(canvas)
  } finally {
    video.removeAttribute("src")
    video.load()
  }
}

export type ClientSpriteSheet = {
  spriteBlob: Blob
  vtt: string
  tileWidth: number
  tileHeight: number
  frameCount: number
  columns: number
  interval: number
}

/** 1fps sprite strip for timeline filmstrips (capped length). */
export async function generateVideoSprite(
  src: string,
  durationHint?: number
): Promise<ClientSpriteSheet | null> {
  const video = await loadVideo(src)
  try {
    const duration =
      Number.isFinite(video.duration) && video.duration > 0
        ? video.duration
        : durationHint && durationHint > 0
          ? durationHint
          : 0
    if (!(duration > 0.5)) return null

    const frameCount = Math.min(SPRITE_MAX_FRAMES, Math.max(1, Math.floor(duration)))
    const vw = video.videoWidth || 1920
    const vh = video.videoHeight || 1080
    const tileHeight = Math.round((SPRITE_TILE_W * vh) / vw)
    const columns = Math.ceil(Math.sqrt(frameCount))
    const rows = Math.ceil(frameCount / columns)
    const canvas = document.createElement("canvas")
    canvas.width = columns * SPRITE_TILE_W
    canvas.height = rows * tileHeight
    const ctx = canvas.getContext("2d")
    if (!ctx) return null

    // Sample mid-second (0.5, 1.5, …) so each 1s filmstrip cell shows the
    // middle of its window instead of the leading edge (which reads late).
    const SAMPLE_OFFSET = 0.5
    const cues: string[] = ["WEBVTT", ""]
    for (let i = 0; i < frameCount; i++) {
      await seekVideo(video, i + SAMPLE_OFFSET)
      const col = i % columns
      const row = Math.floor(i / columns)
      const x = col * SPRITE_TILE_W
      const y = row * tileHeight
      ctx.drawImage(video, x, y, SPRITE_TILE_W, tileHeight)
      const start = formatVttTime(i)
      const end = formatVttTime(i + 1)
      cues.push(`${start} --> ${end}`)
      cues.push(`sprite.webp#xywh=${x},${y},${SPRITE_TILE_W},${tileHeight}`)
      cues.push("")
    }

    const spriteBlob = await canvasToWebp(canvas, 0.75)
    return {
      spriteBlob,
      vtt: cues.join("\n"),
      tileWidth: SPRITE_TILE_W,
      tileHeight,
      frameCount,
      columns,
      interval: 1,
    }
  } finally {
    video.removeAttribute("src")
    video.load()
  }
}

function formatVttTime(seconds: number): string {
  const s = Math.max(0, seconds)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const whole = Math.floor(sec)
  const ms = Math.round((sec - whole) * 1000)
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(whole).padStart(2, "0")}.${String(ms).padStart(3, "0")}`
}

type VideoAudioProbeEl = HTMLVideoElement & {
  audioTracks?: { length: number }
  mozHasAudio?: boolean
  captureStream?: () => MediaStream
  mozCaptureStream?: () => MediaStream
}

/**
 * Probe whether a media URL has an audio track.
 * Defaults to false when unknown — safer for ffmpeg (mapping missing [n:a] fails).
 */
export async function probeHasAudio(src: string): Promise<boolean> {
  const el = document.createElement("video") as VideoAudioProbeEl
  el.preload = "auto"
  el.muted = true
  el.playsInline = true
  el.setAttribute("playsinline", "")

  const cleanup = () => {
    el.pause()
    el.removeAttribute("src")
    el.load()
  }

  try {
    await new Promise<void>((resolve, reject) => {
      el.onloadeddata = () => resolve()
      el.onerror = () => reject(new Error("Could not load media for audio probe"))
      el.src = src
    })

    if (typeof el.mozHasAudio === "boolean") {
      return el.mozHasAudio
    }
    if (el.audioTracks && typeof el.audioTracks.length === "number") {
      return el.audioTracks.length > 0
    }

    try {
      await el.play()
      const stream = el.captureStream?.() ?? el.mozCaptureStream?.()
      el.pause()
      if (stream) {
        return stream.getAudioTracks().length > 0
      }
    } catch {
      // play()/captureStream may be blocked — fall through
    }

    // Unknown: omit audio in the ffmpeg plan rather than map a missing stream.
    return false
  } catch {
    return false
  } finally {
    cleanup()
  }
}
