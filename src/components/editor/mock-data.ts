import type { MediaType, TimelineClip } from "./types"

export const TRACKS = [
  { id: "v1", name: "V1", type: "video" as const },
  { id: "v2", name: "V2", type: "video" as const },
  { id: "a1", name: "A1", type: "audio" as const },
  { id: "a2", name: "A2", type: "audio" as const },
]

export const MIN_TIMELINE_DURATION = 20

const CLIP_COLORS: Record<MediaType, string> = {
  video: "oklch(0.55 0.12 250)",
  audio: "oklch(0.55 0.1 320)",
  image: "oklch(0.58 0.14 145)",
}

export function clipColorFor(type: MediaType): string {
  return CLIP_COLORS[type]
}

export function clipDisplayName(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, "")
}

/** End of the last clip (0 when the timeline is empty). */
export function computeContentDuration(clips: TimelineClip[]): number {
  if (clips.length === 0) return 0
  return Math.max(...clips.map((clip) => clip.start + clip.duration))
}

/**
 * Padded workspace length for the editor timeline UI.
 * Composition / render duration uses {@link computeContentDuration} instead.
 */
export function computeTimelineDuration(clips: TimelineClip[]): number {
  if (clips.length === 0) return MIN_TIMELINE_DURATION
  return Math.max(MIN_TIMELINE_DURATION, computeContentDuration(clips) + 2)
}

export function defaultTrackIdFor(type: MediaType): string {
  if (type === "audio") return "a1"
  return "v1"
}
