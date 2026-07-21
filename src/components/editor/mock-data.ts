import type { MediaType, TimelineClip } from "./types"

export const TRACKS = [
  { id: "v1", name: "V1", type: "video" as const },
  { id: "v2", name: "V2", type: "video" as const },
  { id: "a1", name: "A1", type: "audio" as const },
  { id: "a2", name: "A2", type: "audio" as const },
]

export const MIN_TIMELINE_DURATION = 20

const VIDEO_COLORS = [
  "oklch(0.55 0.12 250)",
  "oklch(0.55 0.12 200)",
  "oklch(0.52 0.1 280)",
]
const AUDIO_COLORS = [
  "oklch(0.55 0.1 320)",
  "oklch(0.58 0.12 50)",
  "oklch(0.55 0.1 30)",
]
const IMAGE_COLORS = ["oklch(0.58 0.14 145)", "oklch(0.55 0.12 160)"]

export function clipColorFor(type: MediaType, index: number): string {
  const palette =
    type === "audio"
      ? AUDIO_COLORS
      : type === "image"
        ? IMAGE_COLORS
        : VIDEO_COLORS
  return palette[index % palette.length]
}

export function clipDisplayName(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, "")
}

export function computeTimelineDuration(clips: TimelineClip[]): number {
  if (clips.length === 0) return MIN_TIMELINE_DURATION
  const end = Math.max(...clips.map((clip) => clip.start + clip.duration))
  return Math.max(MIN_TIMELINE_DURATION, end + 2)
}

export function defaultTrackIdFor(type: MediaType): string {
  if (type === "audio") return "a1"
  return "v1"
}
