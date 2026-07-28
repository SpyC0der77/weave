import type { TimelineClip, TimelineTrack } from "./types"
import {
  allowedOverlapBetween,
  DEFAULT_MAX_OVERLAP_RATIO,
  potentialCrossfadeOverlap,
} from "./transitions"
import { canAddAudioTrack, canAddVideoTrack } from "./tracks"
import { FRAME_DURATION, TIMELINE_FPS, snapToFrame } from "./snap"

export const MIN_CLIP_DURATION = FRAME_DURATION

function rangesOverlap(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number
): boolean {
  return aStart < bEnd && bStart < aEnd
}

function overlapAmount(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number
): number {
  return Math.max(0, Math.min(aEnd, bEnd) - Math.max(aStart, bStart))
}

function toExcludeSet(
  exclude?: string | readonly string[] | null
): Set<string> {
  if (exclude == null) return new Set()
  if (typeof exclude === "string") return new Set([exclude])
  return new Set(exclude)
}

function maxOverlapRatioForTrack(
  tracks: readonly TimelineTrack[] | undefined,
  trackId: string
): number {
  return (
    tracks?.find((t) => t.id === trackId)?.config?.transitions
      ?.maxOverlapRatio ?? DEFAULT_MAX_OVERLAP_RATIO
  )
}

/**
 * True when placing `clipId` at [start, start+duration) on `trackId` would
 * overlap a non-excluded clip beyond an allowed transition overlap.
 */
export function clipPlacementCollides(
  clips: TimelineClip[],
  clipId: string,
  trackId: string,
  start: number,
  duration: number,
  excludeClipIds?: string | readonly string[] | null,
  tracks?: readonly TimelineTrack[]
): boolean {
  const exclude = toExcludeSet(excludeClipIds)
  exclude.add(clipId)
  const moving = clips.find((c) => c.id === clipId)
  const end = start + duration
  const ratio = maxOverlapRatioForTrack(tracks, trackId)
  for (const other of clips) {
    if (other.trackId !== trackId || exclude.has(other.id)) continue
    if (!rangesOverlap(start, end, other.start, other.start + other.duration)) {
      continue
    }
    const overlap = overlapAmount(
      start,
      end,
      other.start,
      other.start + other.duration
    )
    // Use the destination track for allowed overlap (original trackIds may differ
    // while a clip is being dragged onto another lane).
    const allowed = moving
      ? potentialCrossfadeOverlap(
          { type: moving.type, trackId, duration },
          {
            type: other.type,
            trackId,
            duration: other.duration,
          },
          ratio
        )
      : allowedOverlapBetween(clips, clipId, other.id, tracks)
    if (overlap > allowed + 1e-6) return true
  }
  return false
}

/**
 * Rigid multi-clip placement: same time/track deltas for the group.
 * Uniform time translation preserves relative overlaps, so movers are only
 * tested against non-movers (and against each other when trackDelta ≠ 0).
 */
export function resolveRigidGroupPlacement(
  clips: TimelineClip[],
  moving: Array<{
    clipId: string
    originStart: number
    originTrackId: string
    duration: number
    mediaType: TimelineClip["type"]
  }>,
  desiredDeltaStart: number,
  trackIdFor: (
    mediaType: TimelineClip["type"],
    originTrackId: string,
    trackDelta: number
  ) => string,
  trackDelta: number,
  anchorClipId?: string,
  tracks?: readonly TimelineTrack[]
): Array<{ clipId: string; trackId: string; start: number }> {
  if (moving.length === 0) return []

  const minOrigin = Math.min(...moving.map((m) => m.originStart))
  // snapToFrame() floors at 0 — must not use it for signed deltas.
  const snapDelta = (delta: number) =>
    Math.round(delta * TIMELINE_FPS) / TIMELINE_FPS
  const clampDelta = (delta: number) =>
    snapDelta(Math.max(delta, -minOrigin))

  const propose = (deltaStart: number, deltaTrack: number) => {
    const delta = clampDelta(deltaStart)
    return moving.map((m) => ({
      clipId: m.clipId,
      trackId: trackIdFor(m.mediaType, m.originTrackId, deltaTrack),
      start: snapToFrame(m.originStart + delta),
      duration: m.duration,
      mediaType: m.mediaType,
    }))
  }

  const fits = (
    positions: Array<{
      clipId: string
      trackId: string
      start: number
      duration: number
      mediaType: TimelineClip["type"]
    }>
  ) => {
    const exclude = positions.map((p) => p.clipId)
    for (const p of positions) {
      if (
        clipPlacementCollides(
          clips,
          p.clipId,
          p.trackId,
          p.start,
          p.duration,
          exclude,
          tracks
        )
      ) {
        return false
      }
    }
    // Same-track collisions among movers only matter when lanes change;
    // a pure time shift keeps relative overlaps unchanged.
    if (trackDelta === 0) return true

    for (let i = 0; i < positions.length; i++) {
      for (let j = i + 1; j < positions.length; j++) {
        const a = positions[i]!
        const b = positions[j]!
        if (a.trackId !== b.trackId) continue
        if (
          !rangesOverlap(
            a.start,
            a.start + a.duration,
            b.start,
            b.start + b.duration
          )
        ) {
          continue
        }
        const overlap = overlapAmount(
          a.start,
          a.start + a.duration,
          b.start,
          b.start + b.duration
        )
        const allowed = potentialCrossfadeOverlap(
          { type: a.mediaType, trackId: a.trackId, duration: a.duration },
          { type: b.mediaType, trackId: b.trackId, duration: b.duration },
          maxOverlapRatioForTrack(tracks, a.trackId)
        )
        if (overlap > allowed + 1e-6) return false
      }
    }
    return true
  }

  const search = (deltaTrack: number) => {
    const desired = clampDelta(desiredDeltaStart)
    const full = propose(desired, deltaTrack)
    if (fits(full)) {
      return full.map(({ clipId, trackId, start }) => ({
        clipId,
        trackId,
        start,
      }))
    }

    // Largest fraction of desired delta that still fits (works for ± deltas).
    let best = propose(0, deltaTrack)
    if (!fits(best)) {
      best = propose(0, 0)
    }
    let lo = 0
    let hi = 1
    for (let i = 0; i < 20; i++) {
      const mid = (lo + hi) / 2
      const candidate = propose(desired * mid, deltaTrack)
      if (fits(candidate)) {
        best = candidate
        lo = mid
      } else {
        hi = mid
      }
    }
    return best.map(({ clipId, trackId, start }) => ({
      clipId,
      trackId,
      start,
    }))
  }

  const withTrack = search(trackDelta)
  if (trackDelta === 0) return withTrack

  const without = search(0)
  const anchor =
    moving.find((m) => m.clipId === anchorClipId) ?? moving[0]!
  const target = clampDelta(desiredDeltaStart) + anchor.originStart
  const error = (
    placements: Array<{ clipId: string; trackId: string; start: number }>
  ) => {
    const start =
      placements.find((p) => p.clipId === anchor.clipId)?.start ?? target
    return Math.abs(start - target)
  }
  return error(withTrack) <= error(without) ? withTrack : without
}

export type MovePlacementResult =
  | {
      /** Desired position fits (including legal fade overlap). */
      kind: "place"
      trackId: string
      start: number
    }
  | {
      /**
       * Desired position overlaps another clip beyond the fade limit —
       * insert a new track under `underTrackId` and place at `start`.
       */
      kind: "stack"
      underTrackId: string
      start: number
    }
  | {
      /** Cannot stack (track cap); snap to nearest legal slot. */
      kind: "snap"
      trackId: string
      start: number
    }

/**
 * Same-type tracks listed after `trackId` (visually under it).
 */
function tracksUnder(
  tracks: readonly TimelineTrack[],
  trackId: string
): TimelineTrack[] {
  const index = tracks.findIndex((t) => t.id === trackId)
  if (index < 0) return []
  const kind = tracks[index]!.type
  return tracks.slice(index + 1).filter((t) => t.type === kind)
}

/**
 * Resolve a single-clip move/drop. When the desired position sits on top of
 * another clip too deeply for a fade, prefer an existing clear lane under the
 * drop target; otherwise insert a new track there instead of sliding away.
 */
export function resolveMovePlacement(
  clips: TimelineClip[],
  clipId: string,
  trackId: string,
  duration: number,
  desiredStart: number,
  tracks: readonly TimelineTrack[]
): MovePlacementResult {
  const start = snapToFrame(Math.max(0, desiredStart))
  if (
    !clipPlacementCollides(
      clips,
      clipId,
      trackId,
      start,
      duration,
      clipId,
      tracks
    )
  ) {
    return { kind: "place", trackId, start }
  }

  for (const under of tracksUnder(tracks, trackId)) {
    if (
      !clipPlacementCollides(
        clips,
        clipId,
        under.id,
        start,
        duration,
        clipId,
        tracks
      )
    ) {
      return { kind: "place", trackId: under.id, start }
    }
  }

  const track = tracks.find((t) => t.id === trackId)
  const canStack =
    track != null &&
    (track.type === "video"
      ? canAddVideoTrack(tracks as TimelineTrack[])
      : canAddAudioTrack(tracks as TimelineTrack[]))

  if (canStack) {
    return { kind: "stack", underTrackId: trackId, start }
  }

  return {
    kind: "snap",
    trackId,
    start: resolveNonOverlappingStart(
      clips,
      trackId,
      duration,
      start,
      clipId,
      tracks
    ),
  }
}

/**
 * Find a start time on a track where a clip of `duration` does not overlap
 * any other clip beyond an allowed transition overlap. Prefers the position
 * closest to `desiredStart`.
 */
export function resolveNonOverlappingStart(
  clips: TimelineClip[],
  trackId: string,
  duration: number,
  desiredStart: number,
  excludeClipId?: string | readonly string[],
  tracks?: readonly TimelineTrack[]
): number {
  const exclude = toExcludeSet(excludeClipId)
  const others = clips
    .filter((clip) => clip.trackId === trackId && !exclude.has(clip.id))
    .map((clip) => ({
      id: clip.id,
      start: clip.start,
      end: clip.start + clip.duration,
    }))
    .sort((a, b) => a.start - b.start)

  const desired = snapToFrame(Math.max(0, desiredStart))

  const fits = (start: number) => {
    const end = start + duration
    return !others.some((other) => {
      if (!rangesOverlap(start, end, other.start, other.end)) return false
      const overlap = overlapAmount(start, end, other.start, other.end)
      // Use the first excluded id when checking allowed overlap (single-clip moves).
      const probeId = exclude.values().next().value as string | undefined
      const allowed = probeId
        ? allowedOverlapBetween(clips, probeId, other.id, tracks)
        : 0
      return overlap > allowed + 1e-6
    })
  }

  if (fits(desired)) return desired

  const candidates = new Set<number>([0])
  for (const other of others) {
    candidates.add(snapToFrame(other.end))
    candidates.add(snapToFrame(Math.max(0, other.start - duration)))
    const probeId = exclude.values().next().value as string | undefined
    if (probeId) {
      const allowed = allowedOverlapBetween(clips, probeId, other.id, tracks)
      if (allowed > 0) {
        candidates.add(snapToFrame(Math.max(0, other.end - allowed)))
        candidates.add(
          snapToFrame(Math.max(0, other.start + allowed - duration))
        )
      }
    }
  }

  let best: number | null = null
  let bestDistance = Number.POSITIVE_INFINITY

  for (const candidate of candidates) {
    const start = snapToFrame(Math.max(0, candidate))
    if (!fits(start)) continue
    const distance = Math.abs(start - desired)
    if (distance < bestDistance) {
      best = start
      bestDistance = distance
    }
  }

  if (best !== null) return best

  const lastEnd = others.length > 0 ? Math.max(...others.map((o) => o.end)) : 0
  return snapToFrame(lastEnd)
}

function neighborsOnTrack(clips: TimelineClip[], clip: TimelineClip) {
  const others = clips
    .filter((c) => c.trackId === clip.trackId && c.id !== clip.id)
    .sort((a, b) => a.start - b.start)

  const prev = [...others].reverse().find((c) => c.start < clip.start) ?? null
  const next = others.find((c) => c.start >= clip.start) ?? null
  return { prev, next }
}

/** Trim the left edge; timeline out-point stays fixed. */
export function resolveLeftTrim(
  clips: TimelineClip[],
  clip: TimelineClip,
  desiredStart: number,
  tracks?: readonly TimelineTrack[]
): Pick<TimelineClip, "start" | "duration" | "mediaIn"> {
  const timelineOut = clip.start + clip.duration
  const mediaOut = clip.mediaIn + clip.duration
  const { prev } = neighborsOnTrack(clips, clip)

  const allowed = prev
    ? allowedOverlapBetween(clips, clip.id, prev.id, tracks)
    : 0
  const minStart = prev ? prev.start + prev.duration - allowed : 0
  const maxStart = timelineOut - MIN_CLIP_DURATION

  // Limited by available media to the left (mediaIn >= 0). Stills have no
  // source timeline — they can shrink from either edge freely.
  const earliestByMedia =
    clip.type === "image"
      ? Number.NEGATIVE_INFINITY
      : timelineOut - mediaOut
  const start = snapToFrame(
    Math.min(maxStart, Math.max(minStart, earliestByMedia, desiredStart))
  )
  const duration = snapToFrame(timelineOut - start)
  const mediaIn =
    clip.type === "image" ? 0 : snapToFrame(mediaOut - duration)

  return {
    start,
    duration: Math.max(MIN_CLIP_DURATION, duration),
    mediaIn: Math.max(0, mediaIn),
  }
}

/** Trim the right edge; timeline in-point and mediaIn stay fixed. */
export function resolveRightTrim(
  clips: TimelineClip[],
  clip: TimelineClip,
  desiredEnd: number,
  tracks?: readonly TimelineTrack[]
): Pick<TimelineClip, "duration"> {
  const { next } = neighborsOnTrack(clips, clip)
  const allowed = next
    ? allowedOverlapBetween(clips, clip.id, next.id, tracks)
    : 0
  const maxByNeighbor = next
    ? next.start + allowed
    : Number.POSITIVE_INFINITY
  // Images are stills — stretch freely past the default placement duration.
  const maxByMedia =
    clip.type === "image"
      ? Number.POSITIVE_INFINITY
      : clip.start + (clip.sourceDuration - clip.mediaIn)
  const minEnd = clip.start + MIN_CLIP_DURATION

  const end = snapToFrame(
    Math.min(maxByNeighbor, maxByMedia, Math.max(minEnd, desiredEnd))
  )

  return {
    duration: Math.max(MIN_CLIP_DURATION, snapToFrame(end - clip.start)),
  }
}

function clampFade(
  fade: number | undefined,
  maxDuration: number
): number | undefined {
  if (!fade || fade <= 0) return undefined
  const next = snapToFrame(Math.min(fade, maxDuration))
  return next >= MIN_CLIP_DURATION ? next : undefined
}

/** True when the playhead sits far enough inside the clip for a two-sided split. */
export function canSplitClipAtTime(
  clip: TimelineClip | null | undefined,
  time: number
): boolean {
  if (!clip) return false
  const splitAt = snapToFrame(time)
  const leftDur = snapToFrame(splitAt - clip.start)
  const rightDur = snapToFrame(clip.start + clip.duration - splitAt)
  return leftDur >= MIN_CLIP_DURATION && rightDur >= MIN_CLIP_DURATION
}

/**
 * Split `clipId` at `time` (playhead). Left keeps the original id; right is new.
 * Fade-in stays on the left, fade-out / transitionOut move to the right.
 */
export function splitClipAtTime(
  clips: TimelineClip[],
  clipId: string,
  time: number
): { clips: TimelineClip[]; error?: string } {
  const clip = clips.find((c) => c.id === clipId)
  if (!clip) return { clips, error: "No clip selected" }

  const splitAt = snapToFrame(time)
  const leftDur = snapToFrame(splitAt - clip.start)
  const rightDur = snapToFrame(clip.start + clip.duration - splitAt)

  if (leftDur < MIN_CLIP_DURATION || rightDur < MIN_CLIP_DURATION) {
    return {
      clips,
      error: "Move the playhead inside the selected clip to split",
    }
  }

  const left: TimelineClip = {
    ...clip,
    duration: leftDur,
    fadeIn: clampFade(clip.fadeIn, leftDur),
    audioFadeIn: clampFade(clip.audioFadeIn, leftDur),
    fadeOut: undefined,
    audioFadeOut: undefined,
    transitionOut: undefined,
  }

  const right: TimelineClip = {
    ...clip,
    id: `clip-${crypto.randomUUID()}`,
    start: splitAt,
    duration: rightDur,
    mediaIn: snapToFrame(clip.mediaIn + leftDur),
    fadeIn: undefined,
    audioFadeIn: undefined,
    fadeOut: clampFade(clip.fadeOut, rightDur),
    audioFadeOut: clampFade(clip.audioFadeOut, rightDur),
  }

  const next = clips.flatMap((c) => (c.id === clipId ? [left, right] : [c]))
  return { clips: next }
}
