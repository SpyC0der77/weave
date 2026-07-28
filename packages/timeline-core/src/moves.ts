import type { MediaType, TimelineClip, TimelineDocument } from "./types"
import {
  clipPlacementCollides,
  resolveMovePlacement,
  resolveNonOverlappingStart,
  resolveRigidGroupPlacement,
} from "./placement"
import { snapClipStart, snapToFrame } from "./snap"
import {
  defaultTrackIdFor,
  insertTrackAfter,
  remapClipTrackIds,
} from "./tracks"
import { reconcileTransitions } from "./transitions"

export function resolveCompatibleTrackId(
  mediaType: MediaType,
  trackId: string,
  tracks: TimelineDocument["tracks"]
): string {
  const track = tracks.find((t) => t.id === trackId)
  const compatible =
    track &&
    ((mediaType === "audio" && track.type === "audio") ||
      (mediaType !== "audio" && track.type === "video"))
  return compatible ? trackId : defaultTrackIdFor(mediaType, tracks)
}

export type ClipMove = {
  clipId: string
  trackId: string
  start: number
}

/**
 * Apply clip moves (and optional stack-under-track insert), then reconcile
 * transitions. Pure document transform for hosts / React interaction.
 */
export function applyClipMoves(
  document: TimelineDocument,
  moves: ClipMove[],
  options?: { stackUnderTrackId?: string }
): TimelineDocument {
  if (moves.length === 0) return document

  let tracks = document.tracks
  let clips = document.clips
  let stackTrackId: string | undefined

  if (options?.stackUnderTrackId) {
    const moving = clips.find((c) => c.id === moves[0]?.clipId)
    const under = resolveCompatibleTrackId(
      moving?.type ?? "video",
      options.stackUnderTrackId,
      tracks
    )
    const inserted = insertTrackAfter(tracks, under)
    if (inserted) {
      tracks = inserted.tracks
      clips = remapClipTrackIds(clips, inserted.idMap)
      stackTrackId = inserted.insertedTrackId
    }
  }

  const byId = new Map(moves.map((m) => [m.clipId, m]))
  let changed = tracks !== document.tracks
  const moved = clips.map((clip) => {
    const m = byId.get(clip.id)
    if (!m) return clip
    let trackId = stackTrackId
      ? stackTrackId
      : resolveCompatibleTrackId(clip.type, m.trackId, tracks)
    let start = snapToFrame(m.start)
    if (
      !stackTrackId &&
      options?.stackUnderTrackId &&
      clipPlacementCollides(
        clips,
        clip.id,
        trackId,
        start,
        clip.duration,
        clip.id,
        tracks
      )
    ) {
      start = resolveNonOverlappingStart(
        clips,
        trackId,
        clip.duration,
        start,
        clip.id,
        tracks
      )
    }
    if (trackId === clip.trackId && Math.abs(start - clip.start) < 1e-6) {
      return clip
    }
    changed = true
    return { ...clip, start, trackId }
  })

  if (!changed) return document
  return {
    ...document,
    tracks,
    clips: reconcileTransitions(moved, tracks),
  }
}

export type ClipPreview = {
  clipId: string
  start: number
  trackId: string
  duration: number
  mediaIn: number
  stackUnderTrackId?: string
}

export type MoveDragSession = {
  clipId: string
  movingIds: string[]
  origins: Record<string, { start: number; trackId: string }>
  originTrackId: string
  pointerOffsetX: number
}

/** Merge live drag previews onto document clips for WYSIWYG rendering. */
export function mergeClipPreviews(
  clips: TimelineClip[],
  previews: ClipPreview[] | null | undefined
): TimelineClip[] {
  if (!previews || previews.length === 0) return clips
  const byId = new Map(previews.map((p) => [p.clipId, p]))
  return clips.map((clip) => {
    const p = byId.get(clip.id)
    if (!p) return clip
    return {
      ...clip,
      start: p.start,
      trackId: p.trackId,
      duration: p.duration,
      mediaIn: p.mediaIn,
    }
  })
}

function shiftTrackId(
  tracks: TimelineDocument["tracks"],
  mediaType: MediaType,
  originTrackId: string,
  delta: number
): string {
  const kind = mediaType === "audio" ? "audio" : "video"
  const lane = tracks.filter((t) => t.type === kind)
  const idx = lane.findIndex((t) => t.id === originTrackId)
  if (idx < 0) return resolveCompatibleTrackId(mediaType, originTrackId, tracks)
  const next = lane[Math.max(0, Math.min(lane.length - 1, idx + delta))]
  return next?.id ?? originTrackId
}

/**
 * Compute WYSIWYG move previews for an active drag session.
 */
export function computeMovePreviews(
  clips: TimelineClip[],
  tracks: TimelineDocument["tracks"],
  session: MoveDragSession,
  rawStart: number,
  desiredTrackId: string,
  playhead: number,
  pixelsPerSecond: number
): ClipPreview[] {
  const anchor = clips.find((c) => c.id === session.clipId)
  if (!anchor) return []

  const movingSet = new Set(session.movingIds)
  const edgeTimes = clips
    .filter((c) => !movingSet.has(c.id))
    .flatMap((c) => [c.start, c.start + c.duration])
  const snappedStart = snapClipStart({
    rawStart,
    duration: anchor.duration,
    currentTime: playhead,
    edgeTimes,
    pixelsPerSecond,
  })
  const trackId = resolveCompatibleTrackId(anchor.type, desiredTrackId, tracks)
  const originStart = session.origins[session.clipId]?.start ?? anchor.start

  if (session.movingIds.length === 1) {
    const placement = resolveMovePlacement(
      clips,
      session.clipId,
      trackId,
      anchor.duration,
      snappedStart,
      tracks
    )
    if (placement.kind === "stack") {
      return [
        {
          clipId: session.clipId,
          start: placement.start,
          trackId,
          duration: anchor.duration,
          mediaIn: anchor.mediaIn,
          stackUnderTrackId: placement.underTrackId,
        },
      ]
    }
    return [
      {
        clipId: session.clipId,
        start: placement.start,
        trackId: placement.trackId,
        duration: anchor.duration,
        mediaIn: anchor.mediaIn,
      },
    ]
  }

  const kind = anchor.type === "audio" ? "audio" : "video"
  const lane = tracks.filter((t) => t.type === kind)
  const originLaneIdx = lane.findIndex(
    (t) =>
      t.id ===
      (session.origins[session.clipId]?.trackId ?? session.originTrackId)
  )
  const desireLaneIdx = lane.findIndex((t) => t.id === trackId)
  const trackDelta =
    originLaneIdx >= 0 && desireLaneIdx >= 0
      ? desireLaneIdx - originLaneIdx
      : 0

  const moving = session.movingIds
    .map((id) => {
      const c = clips.find((clip) => clip.id === id)
      const origin = session.origins[id]
      if (!c || !origin) return null
      return {
        clipId: id,
        originStart: origin.start,
        originTrackId: origin.trackId,
        duration: c.duration,
        mediaType: c.type,
      }
    })
    .filter((m): m is NonNullable<typeof m> => m != null)

  const placements = resolveRigidGroupPlacement(
    clips,
    moving,
    snappedStart - originStart,
    (mediaType, originTrackId, delta) =>
      shiftTrackId(tracks, mediaType, originTrackId, delta),
    trackDelta,
    session.clipId,
    tracks
  )

  return placements.map((p) => {
    const c = clips.find((clip) => clip.id === p.clipId)!
    return {
      clipId: p.clipId,
      start: p.start,
      trackId: p.trackId,
      duration: c.duration,
      mediaIn: c.mediaIn,
    }
  })
}
