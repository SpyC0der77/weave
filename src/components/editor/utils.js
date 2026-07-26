import { TIMELINE_FPS } from "./timeline-snap"

export function formatTimecode(seconds, fps = TIMELINE_FPS) {
  const clamped = Math.max(0, seconds)
  const totalFrames = Math.floor(clamped * fps)
  const frames = totalFrames % fps
  const totalSeconds = Math.floor(totalFrames / fps)
  const s = totalSeconds % 60
  const m = Math.floor(totalSeconds / 60) % 60
  const h = Math.floor(totalSeconds / 3600)

  const pad = (n, w = 2) => String(n).padStart(w, "0")

  if (h > 0) {
    return `${pad(h)}:${pad(m)}:${pad(s)}:${pad(frames)}`
  }

  return `${pad(m)}:${pad(s)}:${pad(frames)}`
}

export function formatDuration(seconds) {
  const m = Math.floor(seconds / 60)
  const s = Math.floor(seconds % 60)
  if (m > 0) return `${m}m ${s}s`
  return `${s}s`
}
