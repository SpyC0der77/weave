import type { TimelineClip } from "./types"

export const MIN_CLIP_DURATION = 0.1

function rangesOverlap(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number
): boolean {
  return aStart < bEnd && bStart < aEnd
}

/**
 * Find a start time on a track where a clip of `duration` does not overlap
 * any other clip. Prefers the position closest to `desiredStart`.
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
      start: clip.start,
      end: clip.start + clip.duration,
    }))
    .sort((a, b) => a.start - b.start)

  const desired = Math.max(0, desiredStart)

  const fits = (start: number) => {
    const end = start + duration
    return !others.some((other) =>
      rangesOverlap(start, end, other.start, other.end)
    )
  }

  if (fits(desired)) return desired

  const candidates = new Set<number>([0])
  for (const other of others) {
    candidates.add(other.end)
    candidates.add(Math.max(0, other.start - duration))
  }

  let best: number | null = null
  let bestDistance = Number.POSITIVE_INFINITY

  for (const candidate of candidates) {
    const start = Math.max(0, candidate)
    if (!fits(start)) continue
    const distance = Math.abs(start - desired)
    if (distance < bestDistance) {
      best = start
      bestDistance = distance
    }
  }

  if (best !== null) return best

  const lastEnd = others.length > 0 ? Math.max(...others.map((o) => o.end)) : 0
  return lastEnd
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

  const minStart = prev ? prev.start + prev.duration : 0
  const maxStart = timelineOut - MIN_CLIP_DURATION

  // Limited by available media to the left (mediaIn >= 0)
  const earliestByMedia = timelineOut - mediaOut
  const start = Math.min(
    maxStart,
    Math.max(minStart, earliestByMedia, desiredStart)
  )
  const duration = timelineOut - start
  const mediaIn = mediaOut - duration

  return {
    start,
    duration,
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
  const maxByNeighbor = next ? next.start : Number.POSITIVE_INFINITY
  const maxByMedia = clip.start + (clip.sourceDuration - clip.mediaIn)
  const minEnd = clip.start + MIN_CLIP_DURATION

  const end = Math.min(
    maxByNeighbor,
    maxByMedia,
    Math.max(minEnd, desiredEnd)
  )

  return {
    duration: Math.max(MIN_CLIP_DURATION, end - clip.start),
  }
}
