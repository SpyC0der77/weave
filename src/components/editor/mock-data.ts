import type { TimelineClip, TimelineTrack } from "./types"

export const MAX_VIDEO_TRACKS = 4
export const MAX_AUDIO_TRACKS = 4

/** Initial timeline: one video + one audio track. */
export const DEFAULT_TRACKS: TimelineTrack[] = [
  { id: "v1", name: "V1", type: "video" },
  { id: "a1", name: "A1", type: "audio" },
]

export function createDefaultTracks(): TimelineTrack[] {
  return DEFAULT_TRACKS.map((track) => ({ ...track }))
}

export function countTracksByType(
  tracks: TimelineTrack[],
  type: TimelineTrack["type"]
): number {
  return tracks.filter((track) => track.type === type).length
}

export function canAddVideoTrack(tracks: TimelineTrack[]): boolean {
  return countTracksByType(tracks, "video") < MAX_VIDEO_TRACKS
}

export function canAddAudioTrack(tracks: TimelineTrack[]): boolean {
  return countTracksByType(tracks, "audio") < MAX_AUDIO_TRACKS
}

/** Keep at least one track of each kind. */
export function canRemoveTrack(
  tracks: TimelineTrack[],
  trackId: string
): boolean {
  const track = tracks.find((t) => t.id === trackId)
  if (!track) return false
  return countTracksByType(tracks, track.type) > 1
}

export function removeTrack(
  tracks: TimelineTrack[],
  trackId: string
): TimelineTrack[] {
  if (!canRemoveTrack(tracks, trackId)) return tracks
  return tracks.filter((track) => track.id !== trackId)
}

/** Append the next video track (V2, V3, …) after existing video tracks. */
export function appendVideoTrack(tracks: TimelineTrack[]): TimelineTrack[] {
  if (!canAddVideoTrack(tracks)) return tracks
  const n = countTracksByType(tracks, "video") + 1
  const next: TimelineTrack = { id: `v${n}`, name: `V${n}`, type: "video" }
  const videoCount = countTracksByType(tracks, "video")
  const result = [...tracks]
  result.splice(videoCount, 0, next)
  return result
}

/** Append the next audio track (A2, A3, …) at the end. */
export function appendAudioTrack(tracks: TimelineTrack[]): TimelineTrack[] {
  if (!canAddAudioTrack(tracks)) return tracks
  const n = countTracksByType(tracks, "audio") + 1
  const next: TimelineTrack = { id: `a${n}`, name: `A${n}`, type: "audio" }
  return [...tracks, next]
}

/**
 * Build editor tracks from a composition's layers (capped). Ensures at least
 * one video and one audio track when layers are missing.
 */
export function tracksFromCompositionLayers(
  layers: Array<{ id: string; name: string; kind: "video" | "audio"; zIndex: number }>
): TimelineTrack[] {
  const videoLayers = layers
    .filter((layer) => layer.kind === "video")
    .sort((a, b) => b.zIndex - a.zIndex)
    .slice(0, MAX_VIDEO_TRACKS)
  const audioLayers = layers
    .filter((layer) => layer.kind === "audio")
    .sort((a, b) => b.zIndex - a.zIndex)
    .slice(0, MAX_AUDIO_TRACKS)

  const videoTracks: TimelineTrack[] =
    videoLayers.length > 0
      ? videoLayers.map((layer, index) => ({
          id: layer.id,
          name: layer.name || `V${index + 1}`,
          type: "video" as const,
        }))
      : [{ id: "v1", name: "V1", type: "video" }]

  const audioTracks: TimelineTrack[] =
    audioLayers.length > 0
      ? audioLayers.map((layer, index) => ({
          id: layer.id,
          name: layer.name || `A${index + 1}`,
          type: "audio" as const,
        }))
      : [{ id: "a1", name: "A1", type: "audio" }]

  return [...videoTracks, ...audioTracks]
}

export const MIN_TIMELINE_DURATION = 20

const CLIP_COLORS: Record<import("./types").MediaType, string> = {
  video: "oklch(0.55 0.12 250)",
  audio: "oklch(0.55 0.1 320)",
  image: "oklch(0.58 0.14 145)",
}

export function clipColorFor(type: import("./types").MediaType): string {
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

export function defaultTrackIdFor(
  type: import("./types").MediaType,
  tracks: TimelineTrack[] = DEFAULT_TRACKS
): string {
  const kind = type === "audio" ? "audio" : "video"
  return (
    tracks.find((track) => track.type === kind)?.id ??
    (kind === "audio" ? "a1" : "v1")
  )
}
