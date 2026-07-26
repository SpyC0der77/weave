 function _nullishCoalesce(lhs, rhsFn) { if (lhs != null) { return lhs; } else { return rhsFn(); } } function _optionalChain(ops) { let lastAccessLHS = undefined; let value = ops[0]; let i = 1; while (i < ops.length) { const op = ops[i]; const fn = ops[i + 1]; i += 2; if ((op === 'optionalAccess' || op === 'optionalCall') && value == null) { return undefined; } if (op === 'access' || op === 'optionalAccess') { lastAccessLHS = value; value = fn(value); } else if (op === 'call' || op === 'optionalCall') { value = fn((...args) => value.call(lastAccessLHS, ...args)); lastAccessLHS = undefined; } } return value; }

export const MAX_VIDEO_TRACKS = 4
export const MAX_AUDIO_TRACKS = 4

/** Initial timeline: one video + one audio track. */
export const DEFAULT_TRACKS = [
  { id: "v1", name: "V1", type: "video" },
  { id: "a1", name: "A1", type: "audio" },
]

export function createDefaultTracks() {
  return DEFAULT_TRACKS.map((track) => ({ ...track }))
}

export function countTracksByType(
  tracks,
  type
) {
  return tracks.filter((track) => track.type === type).length
}

export function canAddVideoTrack(tracks) {
  return countTracksByType(tracks, "video") < MAX_VIDEO_TRACKS
}

export function canAddAudioTrack(tracks) {
  return countTracksByType(tracks, "audio") < MAX_AUDIO_TRACKS
}

/** Keep at least one track of each kind. */
export function canRemoveTrack(
  tracks,
  trackId
) {
  const track = tracks.find((t) => t.id === trackId)
  if (!track) return false
  return countTracksByType(tracks, track.type) > 1
}

/**
 * Normalize video/audio labels to V1…Vn / A1…An (and matching ids).
 * Returns a map of previous id → new id for any that changed.
 */
export function renumberTracks(tracks)


 {
  const videos = tracks.filter((track) => track.type === "video")
  const audios = tracks.filter((track) => track.type === "audio")
  const idMap = new Map()

  const nextVideos = videos.map((track, index) => {
    const id = `v${index + 1}`
    const name = `V${index + 1}`
    if (track.id !== id) idMap.set(track.id, id)
    return { id, name, type: "video" }
  })

  const nextAudios = audios.map((track, index) => {
    const id = `a${index + 1}`
    const name = `A${index + 1}`
    if (track.id !== id) idMap.set(track.id, id)
    return { id, name, type: "audio" }
  })

  return { tracks: [...nextVideos, ...nextAudios], idMap }
}

export function remapClipTrackIds(
  clips,
  idMap
) {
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
  tracks,
  trackId
) {
  if (!canRemoveTrack(tracks, trackId)) {
    return { tracks, idMap: new Map() }
  }
  return renumberTracks(tracks.filter((track) => track.id !== trackId))
}

/** Append the next video track after existing video tracks, then renumber. */
export function appendVideoTrack(tracks) {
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
export function appendAudioTrack(tracks) {
  if (!canAddAudioTrack(tracks)) return tracks
  const audioCount = countTracksByType(tracks, "audio")
  const result = [
    ...tracks,
    {
      id: `a${audioCount + 1}`,
      name: `A${audioCount + 1}`,
      type: "audio" ,
    },
  ]
  return renumberTracks(result).tracks
}

/**
 * Build editor tracks from a composition's layers (capped). Ensures at least
 * one video and one audio track when layers are missing. Track ids are always
 * sequential (v1… / a1…).
 */
export function tracksFromCompositionLayers(
  layers





) {
  const videoLayers = layers
    .filter((layer) => layer.kind === "video")
    .sort((a, b) => b.zIndex - a.zIndex)
    .slice(0, MAX_VIDEO_TRACKS)
  const audioLayers = layers
    .filter((layer) => layer.kind === "audio")
    .sort((a, b) => b.zIndex - a.zIndex)
    .slice(0, MAX_AUDIO_TRACKS)

  const layerIdMap = new Map()

  const videoTracks =
    videoLayers.length > 0
      ? videoLayers.map((layer, index) => {
          const id = `v${index + 1}`
          layerIdMap.set(layer.id, id)
          return { id, name: `V${index + 1}`, type: "video"  }
        })
      : [{ id: "v1", name: "V1", type: "video" }]

  const audioTracks =
    audioLayers.length > 0
      ? audioLayers.map((layer, index) => {
          const id = `a${index + 1}`
          layerIdMap.set(layer.id, id)
          return { id, name: `A${index + 1}`, type: "audio"  }
        })
      : [{ id: "a1", name: "A1", type: "audio" }]

  return { tracks: [...videoTracks, ...audioTracks], layerIdMap }
}

export const MIN_TIMELINE_DURATION = 20

const CLIP_COLORS = {
  video: "oklch(0.55 0.12 250)",
  audio: "oklch(0.55 0.1 320)",
  image: "oklch(0.58 0.14 145)",
}

export function clipColorFor(type) {
  return CLIP_COLORS[type]
}

export function clipDisplayName(fileName) {
  return fileName.replace(/\.[^.]+$/, "")
}

/** End of the last clip (0 when the timeline is empty). */
export function computeContentDuration(clips) {
  if (clips.length === 0) return 0
  return Math.max(...clips.map((clip) => clip.start + clip.duration))
}

/**
 * Padded workspace length for the editor timeline UI.
 * Composition / render duration uses {@link computeContentDuration} instead.
 */
export function computeTimelineDuration(clips) {
  if (clips.length === 0) return MIN_TIMELINE_DURATION
  return Math.max(MIN_TIMELINE_DURATION, computeContentDuration(clips) + 2)
}

export function defaultTrackIdFor(
  type,
  tracks = DEFAULT_TRACKS
) {
  const kind = type === "audio" ? "audio" : "video"
  return (
    _nullishCoalesce(_optionalChain([tracks, 'access', _ => _.find, 'call', _2 => _2((track) => track.type === kind), 'optionalAccess', _3 => _3.id]), () => (
    (kind === "audio" ? "a1" : "v1")))
  )
}
