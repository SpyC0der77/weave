import type { TimelineClip } from "./types"
import { allowedOverlapBetween } from "./transitions"
import { FRAME_DURATION, snapToFrame } from "./timeline-snap"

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

/**
 * Find a start time on a track where a clip of `duration` does not overlap
 * any other clip beyond an allowed crossfade overlap. Prefers the position
 * closest to `desiredStart`.
 */
export function resolveNonOverlappingStart(
  clips: TimelineClip[],
  trackId: string,
  duration: number,
  desiredStart: number,
  excludeClipId?: string
): number {
  const others = clips
    .filter((clip) => clip.trackId === trackId && clip.id !== excludeClipId)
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
      const allowed = excludeClipId
        ? allowedOverlapBetween(clips, excludeClipId, other.id)
        : 0
      return overlap > allowed + 1e-6
    })
  }

  if (fits(desired)) return desired

  const candidates = new Set<number>([0])
  for (const other of others) {
    candidates.add(snapToFrame(other.end))
    candidates.add(snapToFrame(Math.max(0, other.start - duration)))
    if (excludeClipId) {
      const allowed = allowedOverlapBetween(clips, excludeClipId, other.id)
      if (allowed > 0) {
        candidates.add(snapToFrame(Math.max(0, other.end - allowed)))
        candidates.add(snapToFrame(Math.max(0, other.start + allowed - duration)))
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
  desiredStart: number
): Pick<TimelineClip, "start" | "duration" | "mediaIn"> {
  const timelineOut = clip.start + clip.duration
  const mediaOut = clip.mediaIn + clip.duration
  const { prev } = neighborsOnTrack(clips, clip)

  const allowed = prev ? allowedOverlapBetween(clips, clip.id, prev.id) : 0
  const minStart = prev ? prev.start + prev.duration - allowed : 0
  const maxStart = timelineOut - MIN_CLIP_DURATION

  // Limited by available media to the left (mediaIn >= 0)
  const earliestByMedia = timelineOut - mediaOut
  const start = snapToFrame(
    Math.min(maxStart, Math.max(minStart, earliestByMedia, desiredStart))
  )
  const duration = snapToFrame(timelineOut - start)
  const mediaIn = snapToFrame(mediaOut - duration)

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
  desiredEnd: number
): Pick<TimelineClip, "duration"> {
  const { next } = neighborsOnTrack(clips, clip)
  const allowed = next ? allowedOverlapBetween(clips, clip.id, next.id) : 0
  const maxByNeighbor = next
    ? next.start + allowed
    : Number.POSITIVE_INFINITY
  const maxByMedia = clip.start + (clip.sourceDuration - clip.mediaIn)
  const minEnd = clip.start + MIN_CLIP_DURATION

  const end = snapToFrame(
    Math.min(maxByNeighbor, maxByMedia, Math.max(minEnd, desiredEnd))
  )

  return {
    duration: Math.max(MIN_CLIP_DURATION, snapToFrame(end - clip.start)),
  }
}
