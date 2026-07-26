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

/** Videos first, then audios — preserves each track's id and name. */
export function normalizeTrackOrder(tracks: TimelineTrack[]): TimelineTrack[] {
  return [
    ...tracks.filter((track) => track.type === "video"),
    ...tracks.filter((track) => track.type === "audio"),
  ]
}

/**
 * Next unused vN / aN identity. Reuses gaps (e.g. after deleting V2).
 * Names stay with tracks for life; this only assigns defaults for new tracks.
 */
export function nextTrackIdentity(
  tracks: TimelineTrack[],
  type: TimelineTrack["type"]
): { id: string; name: string } {
  const prefix = type === "video" ? "v" : "a"
  const label = type === "video" ? "V" : "A"
  const used = new Set(tracks.map((track) => track.id))
  let n = 1
  while (used.has(`${prefix}${n}`)) n += 1
  return { id: `${prefix}${n}`, name: `${label}${n}` }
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
): TimelineTrack[] {
  if (!canRemoveTrack(tracks, trackId)) return tracks
  return normalizeTrackOrder(tracks.filter((track) => track.id !== trackId))
}

/** Append the next video track after existing video tracks. */
export function appendVideoTrack(tracks: TimelineTrack[]): TimelineTrack[] {
  if (!canAddVideoTrack(tracks)) return tracks
  const videoCount = countTracksByType(tracks, "video")
  const identity = nextTrackIdentity(tracks, "video")
  const result = [...tracks]
  result.splice(videoCount, 0, { ...identity, type: "video" })
  return normalizeTrackOrder(result)
}

/** Append the next audio track at the end. */
export function appendAudioTrack(tracks: TimelineTrack[]): TimelineTrack[] {
  if (!canAddAudioTrack(tracks)) return tracks
  const identity = nextTrackIdentity(tracks, "audio")
  return normalizeTrackOrder([
    ...tracks,
    { ...identity, type: "audio" },
  ])
}

/**
 * Move a track within its kind (video among videos, audio among audios).
 * Ids and names stay with the track; only list order (layering) changes.
 */
export function reorderTrack(
  tracks: TimelineTrack[],
  trackId: string,
  toIndexWithinType: number
): TimelineTrack[] {
  const track = tracks.find((t) => t.id === trackId)
  if (!track) return tracks

  const videos = tracks.filter((t) => t.type === "video")
  const audios = tracks.filter((t) => t.type === "audio")
  const lane = track.type === "video" ? [...videos] : [...audios]
  const fromIndex = lane.findIndex((t) => t.id === trackId)
  if (fromIndex < 0) return tracks

  const toIndex = Math.max(0, Math.min(lane.length - 1, toIndexWithinType))
  if (fromIndex === toIndex) return tracks

  const [moved] = lane.splice(fromIndex, 1)
  lane.splice(toIndex, 0, moved!)

  return track.type === "video" ? [...lane, ...audios] : [...videos, ...lane]
}

export function renameTrack(
  tracks: TimelineTrack[],
  trackId: string,
  name: string
): TimelineTrack[] {
  const trimmed = name.trim()
  if (!trimmed) return tracks
  let changed = false
  const next = tracks.map((track) => {
    if (track.id !== trackId || track.name === trimmed) return track
    changed = true
    return { ...track, name: trimmed }
  })
  return changed ? next : tracks
}

/**
 * Build editor tracks from a composition's layers (capped). Ensures at least
 * one video and one audio track when layers are missing. Preserves layer ids
 * and names so identity survives export/import and reorder.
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
  const usedIds = new Set<string>()

  function allocateId(
    preferred: string,
    type: TimelineTrack["type"],
    index: number
  ): string {
    const fallback = type === "video" ? `v${index + 1}` : `a${index + 1}`
    let id = preferred || fallback
    if (usedIds.has(id)) id = fallback
    let n = 1
    while (usedIds.has(id)) {
      id = `${type === "video" ? "v" : "a"}${n}`
      n += 1
    }
    usedIds.add(id)
    return id
  }

  const videoTracks: TimelineTrack[] =
    videoLayers.length > 0
      ? videoLayers.map((layer, index) => {
          const id = allocateId(layer.id, "video", index)
          layerIdMap.set(layer.id, id)
          return {
            id,
            name: layer.name.trim() || `V${index + 1}`,
            type: "video" as const,
          }
        })
      : [{ id: "v1", name: "V1", type: "video" }]

  if (videoLayers.length === 0) usedIds.add("v1")

  const audioTracks: TimelineTrack[] =
    audioLayers.length > 0
      ? audioLayers.map((layer, index) => {
          const id = allocateId(layer.id, "audio", index)
          layerIdMap.set(layer.id, id)
          return {
            id,
            name: layer.name.trim() || `A${index + 1}`,
            type: "audio" as const,
          }
        })
      : [{ id: "a1", name: "A1", type: "audio" }]

  return { tracks: [...videoTracks, ...audioTracks], layerIdMap }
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
