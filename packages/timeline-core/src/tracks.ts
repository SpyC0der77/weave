import type { MediaType, TimelineClip, TimelineTrack } from "./types"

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

/**
 * Normalize video/audio labels to V1…Vn / A1…An (and matching ids).
 * Returns a map of previous id → new id for any that changed.
 */
export function renumberTracks(tracks: TimelineTrack[]): {
  tracks: TimelineTrack[]
  idMap: Map<string, string>
} {
  const videos = tracks.filter((track) => track.type === "video")
  const audios = tracks.filter((track) => track.type === "audio")
  const idMap = new Map<string, string>()

  const nextVideos: TimelineTrack[] = videos.map((track, index) => {
    const id = `v${index + 1}`
    const name = `V${index + 1}`
    if (track.id !== id) idMap.set(track.id, id)
    return {
      id,
      name,
      type: "video",
      ...(track.config ? { config: track.config } : {}),
    }
  })

  const nextAudios: TimelineTrack[] = audios.map((track, index) => {
    const id = `a${index + 1}`
    const name = `A${index + 1}`
    if (track.id !== id) idMap.set(track.id, id)
    return {
      id,
      name,
      type: "audio",
      ...(track.config ? { config: track.config } : {}),
    }
  })

  return { tracks: [...nextVideos, ...nextAudios], idMap }
}

export function remapClipTrackIds(
  clips: TimelineClip[],
  idMap: Map<string, string>
): TimelineClip[] {
  if (idMap.size === 0) return clips
  let changed = false
  const next = clips.map((clip) => {
    const trackId = idMap.get(clip.trackId)
    if (!trackId) return clip
    changed = true
    return { ...clip, trackId }
  })
  return changed ? next : clips
}

export function removeTrack(
  tracks: TimelineTrack[],
  trackId: string
): { tracks: TimelineTrack[]; idMap: Map<string, string> } {
  if (!canRemoveTrack(tracks, trackId)) {
    return { tracks, idMap: new Map() }
  }
  return renumberTracks(tracks.filter((track) => track.id !== trackId))
}

/** Append the next video track after existing video tracks, then renumber. */
export function appendVideoTrack(tracks: TimelineTrack[]): TimelineTrack[] {
  if (!canAddVideoTrack(tracks)) return tracks
  const videoCount = countTracksByType(tracks, "video")
  const result = [...tracks]
  result.splice(videoCount, 0, {
    id: `v${videoCount + 1}`,
    name: `V${videoCount + 1}`,
    type: "video",
  })
  return renumberTracks(result).tracks
}

/** Append the next audio track at the end, then renumber. */
export function appendAudioTrack(tracks: TimelineTrack[]): TimelineTrack[] {
  if (!canAddAudioTrack(tracks)) return tracks
  const audioCount = countTracksByType(tracks, "audio")
  const result = [
    ...tracks,
    {
      id: `a${audioCount + 1}`,
      name: `A${audioCount + 1}`,
      type: "audio" as const,
    },
  ]
  return renumberTracks(result).tracks
}

/**
 * Insert a new track of the same type directly under `afterTrackId`
 * (next index in the track list), then renumber. Returns null when the
 * target is missing or the per-type track cap is reached.
 */
export function insertTrackAfter(
  tracks: TimelineTrack[],
  afterTrackId: string
): {
  tracks: TimelineTrack[]
  idMap: Map<string, string>
  insertedTrackId: string
} | null {
  const index = tracks.findIndex((track) => track.id === afterTrackId)
  if (index < 0) return null
  const after = tracks[index]!
  if (after.type === "video" && !canAddVideoTrack(tracks)) return null
  if (after.type === "audio" && !canAddAudioTrack(tracks)) return null

  const tempId = `${after.type === "video" ? "v" : "a"}-insert`
  const next = [...tracks]
  next.splice(index + 1, 0, {
    id: tempId,
    name: tempId,
    type: after.type,
  })
  const { tracks: renumbered, idMap } = renumberTracks(next)
  const insertedTrackId = idMap.get(tempId)
  if (!insertedTrackId) return null
  return { tracks: renumbered, idMap, insertedTrackId }
}

/**
 * Build editor tracks from a composition's layers (capped). Ensures at least
 * one video and one audio track when layers are missing. Track ids are always
 * sequential (v1… / a1…).
 */
export function tracksFromCompositionLayers(
  layers: Array<{
    id: string
    name: string
    kind: "video" | "audio"
    zIndex: number
  }>
): { tracks: TimelineTrack[]; layerIdMap: Map<string, string> } {
  const videoLayers = layers
    .filter((layer) => layer.kind === "video")
    .sort((a, b) => b.zIndex - a.zIndex)
    .slice(0, MAX_VIDEO_TRACKS)
  const audioLayers = layers
    .filter((layer) => layer.kind === "audio")
    .sort((a, b) => b.zIndex - a.zIndex)
    .slice(0, MAX_AUDIO_TRACKS)

  const layerIdMap = new Map<string, string>()

  const videoTracks: TimelineTrack[] =
    videoLayers.length > 0
      ? videoLayers.map((layer, index) => {
          const id = `v${index + 1}`
          layerIdMap.set(layer.id, id)
          return { id, name: `V${index + 1}`, type: "video" as const }
        })
      : [{ id: "v1", name: "V1", type: "video" }]

  const audioTracks: TimelineTrack[] =
    audioLayers.length > 0
      ? audioLayers.map((layer, index) => {
          const id = `a${index + 1}`
          layerIdMap.set(layer.id, id)
          return { id, name: `A${index + 1}`, type: "audio" as const }
        })
      : [{ id: "a1", name: "A1", type: "audio" }]

  return { tracks: [...videoTracks, ...audioTracks], layerIdMap }
}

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

export function defaultTrackIdFor(
  type: MediaType,
  tracks: TimelineTrack[] = DEFAULT_TRACKS
): string {
  const kind = type === "audio" ? "audio" : "video"
  return (
    tracks.find((track) => track.type === kind)?.id ??
    (kind === "audio" ? "a1" : "v1")
  )
}
