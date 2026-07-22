import type { TimelineClip } from "./types"
import { FRAME_DURATION, snapToFrame } from "./timeline-snap"

export const TRANSITION_DRAG_MIME = "application/x-weave-transition"

export const DEFAULT_FADE_DURATION = 0.5
export const DEFAULT_CROSSFADE_DURATION = 0.5

export type TransitionType = "crossfade"

export type TransitionDragPayload = {
  type: TransitionType
  duration: number
}

export type ClipTransitionOut = {
  type: TransitionType
  duration: number
  toClipId: string
}

/** Single gallery item — duration is edited on the timeline overlap. */
export const CROSSFADE_TRANSITION = {
  id: "crossfade",
  type: "crossfade" as const,
  label: "Crossfade",
  description: "Dissolve between overlapping clips on the same track",
  duration: DEFAULT_CROSSFADE_DURATION,
}

export function setTransitionDragData(
  event: { dataTransfer: DataTransfer },
  payload: TransitionDragPayload
) {
  const json = JSON.stringify(payload)
  event.dataTransfer.setData(TRANSITION_DRAG_MIME, json)
  event.dataTransfer.setData("text/plain", json)
  event.dataTransfer.effectAllowed = "copy"
}

export function getTransitionDragPayload(
  event: { dataTransfer: DataTransfer }
): TransitionDragPayload | null {
  const raw =
    event.dataTransfer.getData(TRANSITION_DRAG_MIME) ||
    event.dataTransfer.getData("text/plain")
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as TransitionDragPayload
    if (parsed?.type === "crossfade" && typeof parsed.duration === "number") {
      return {
        type: "crossfade",
        duration: Math.max(FRAME_DURATION, parsed.duration),
      }
    }
  } catch {
    /* ignore */
  }
  return null
}

export function isTransitionDrag(event: {
  dataTransfer: { types: readonly string[] | DOMStringList }
}): boolean {
  return Array.from(event.dataTransfer.types as ArrayLike<string>).includes(
    TRANSITION_DRAG_MIME
  )
}

/** Allowed overlap between two clips when a crossfade links them — or the
 *  max overlap allowed while dragging so a new crossfade can form. */
export function allowedOverlapBetween(
  clips: TimelineClip[],
  aId: string,
  bId: string
): number {
  const a = clips.find((c) => c.id === aId)
  const b = clips.find((c) => c.id === bId)
  if (!a || !b) return 0
  return potentialCrossfadeOverlap(a, b)
}

/** Max crossfade duration two clips can share (0 for audio / different tracks).
 *  Capped at half of each clip so neither side is fully covered by the dissolve. */
export function potentialCrossfadeOverlap(
  a: Pick<TimelineClip, "type" | "trackId" | "duration">,
  b: Pick<TimelineClip, "type" | "trackId" | "duration">
): number {
  if (a.trackId !== b.trackId) return 0
  if (a.type === "audio" || b.type === "audio") return 0
  return snapToFrame(Math.min(a.duration * 0.5, b.duration * 0.5))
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
 * Keep crossfades in sync with clip positions:
 * - consecutive same-track visual clips that overlap get a crossfade
 * - duration tracks the actual overlap (capped)
 * - links are removed when overlap disappears or order/track breaks
 */
export function reconcileTransitions(clips: TimelineClip[]): TimelineClip[] {
  const byTrack = new Map<string, TimelineClip[]>()
  for (const clip of clips) {
    if (clip.type === "audio") continue
    const list = byTrack.get(clip.trackId) ?? []
    list.push(clip)
    byTrack.set(clip.trackId, list)
  }

  const desired = new Map<
    string,
    { toClipId: string; duration: number }
  >()

  for (const trackClips of byTrack.values()) {
    const sorted = [...trackClips].sort(
      (a, b) => a.start - b.start || a.id.localeCompare(b.id)
    )
    for (let i = 0; i < sorted.length - 1; i++) {
      const from = sorted[i]
      const to = sorted[i + 1]
      const overlap = overlapAmount(
        from.start,
        from.start + from.duration,
        to.start,
        to.start + to.duration
      )
      if (overlap < FRAME_DURATION) continue

      const maxDur = potentialCrossfadeOverlap(from, to)
      if (maxDur < FRAME_DURATION) continue

      // Duration follows the dragged overlap up to half of each clip.
      const duration = snapToFrame(Math.min(overlap, maxDur))
      if (duration < FRAME_DURATION) continue
      desired.set(from.id, { toClipId: to.id, duration })
    }
  }

  return clips.map((clip) => {
    if (clip.type === "audio") {
      return clip.transitionOut
        ? { ...clip, transitionOut: undefined }
        : clip
    }
    const link = desired.get(clip.id)
    if (!link) {
      return clip.transitionOut
        ? { ...clip, transitionOut: undefined }
        : clip
    }
    const current = clip.transitionOut
    if (
      current?.type === "crossfade" &&
      current.toClipId === link.toClipId &&
      Math.abs(current.duration - link.duration) < 1e-6
    ) {
      return clip
    }
    return {
      ...clip,
      transitionOut: {
        type: "crossfade" as const,
        duration: link.duration,
        toClipId: link.toClipId,
      },
    }
  })
}

export function clearTransitionsInvolving(
  clips: TimelineClip[],
  clipId: string
): TimelineClip[] {
  return clips.map((clip) => {
    if (clip.id === clipId && clip.transitionOut) {
      return { ...clip, transitionOut: undefined }
    }
    if (clip.transitionOut?.toClipId === clipId) {
      return { ...clip, transitionOut: undefined }
    }
    return clip
  })
}

/**
 * Find a pair of adjacent visual clips on a track near `time` (junction / gap).
 */
export function findTransitionJunction(
  clips: TimelineClip[],
  trackId: string,
  time: number,
  threshold: number
): { from: TimelineClip; to: TimelineClip } | null {
  const trackClips = clips
    .filter(
      (c) =>
        c.trackId === trackId && (c.type === "video" || c.type === "image")
    )
    .sort((a, b) => a.start - b.start || a.id.localeCompare(b.id))

  for (let i = 0; i < trackClips.length - 1; i++) {
    const from = trackClips[i]
    const to = trackClips[i + 1]
    const fromEnd = from.start + from.duration
    const alreadyLinked = from.transitionOut?.toClipId === to.id
    const overlap = overlapAmount(from.start, fromEnd, to.start, to.start + to.duration)
    const junction = alreadyLinked || overlap > 0
      ? (Math.max(from.start, to.start) + Math.min(fromEnd, to.start + to.duration)) /
        2
      : fromEnd

    const inGap =
      time >= fromEnd - threshold && time <= to.start + threshold
    const nearJunction = Math.abs(time - junction) <= threshold
    const inOverlapZone =
      overlap > 0 &&
      time >= Math.min(fromEnd, to.start + to.duration) - overlap - threshold &&
      time <= Math.max(from.start, to.start) + overlap + threshold

    if (inGap || nearJunction || inOverlapZone) {
      return { from, to }
    }
  }
  return null
}

export function applyCrossfade(
  clips: TimelineClip[],
  fromId: string,
  toId: string,
  duration: number
): { clips: TimelineClip[]; error?: string } {
  const from = clips.find((c) => c.id === fromId)
  const to = clips.find((c) => c.id === toId)
  if (!from || !to) return { clips, error: "Clips not found" }
  if (from.trackId !== to.trackId) {
    return { clips, error: "Crossfade requires clips on the same track" }
  }
  if (from.type === "audio" || to.type === "audio") {
    return { clips, error: "Crossfade only works on video or image clips" }
  }

  let a = from
  let b = to
  if (a.start > b.start) {
    a = to
    b = from
  }

  const maxDur = Math.min(a.duration * 0.5, b.duration * 0.5)
  const d = snapToFrame(Math.min(Math.max(FRAME_DURATION, duration), maxDur))
  if (d < FRAME_DURATION) {
    return { clips, error: "Clips are too short for a crossfade" }
  }

  const newBStart = snapToFrame(a.start + a.duration - d)
  if (newBStart < 0) {
    return { clips, error: "Not enough room for this crossfade" }
  }

  // Ensure the moved clip doesn't illegally overlap unrelated clips.
  const bEnd = newBStart + b.duration
  for (const other of clips) {
    if (other.id === a.id || other.id === b.id) continue
    if (other.trackId !== a.trackId) continue
    const otherEnd = other.start + other.duration
    const overlap = overlapAmount(newBStart, bEnd, other.start, otherEnd)
    if (overlap > 1e-6) {
      return { clips, error: "Crossfade would overlap another clip" }
    }
  }

  const next = clearTransitionsInvolving(
    clearTransitionsInvolving(clips, a.id),
    b.id
  ).map((clip) => {
    if (clip.id === a.id) {
      return {
        ...clip,
        transitionOut: {
          type: "crossfade" as const,
          duration: d,
          toClipId: b.id,
        },
      }
    }
    if (clip.id === b.id) {
      return { ...clip, start: newBStart }
    }
    return clip
  })

  return { clips: next }
}

/** Change an existing crossfade duration (repositions the incoming clip). */
export function updateCrossfadeDuration(
  clips: TimelineClip[],
  fromClipId: string,
  duration: number
): { clips: TimelineClip[]; error?: string } {
  const from = clips.find((c) => c.id === fromClipId)
  const toId = from?.transitionOut?.toClipId
  if (!from?.transitionOut || !toId) {
    return { clips, error: "No crossfade on this clip" }
  }
  return applyCrossfade(clips, from.id, toId, duration)
}

/** Remove a crossfade and abut the clips (incoming starts at outgoing end). */
export function removeCrossfade(
  clips: TimelineClip[],
  fromClipId: string
): TimelineClip[] {
  const from = clips.find((c) => c.id === fromClipId)
  const toId = from?.transitionOut?.toClipId
  if (!from?.transitionOut || !toId) return clips

  const to = clips.find((c) => c.id === toId)
  const abutStart = snapToFrame(from.start + from.duration)

  return clips.map((clip) => {
    if (clip.id === fromClipId) {
      return { ...clip, transitionOut: undefined }
    }
    if (clip.id === toId && to) {
      return { ...clip, start: abutStart }
    }
    return clip
  })
}

/** Effective fade-in/out including crossfade (incoming fade-in only). */
export function effectiveClipFades(
  clip: Pick<TimelineClip, "id" | "fadeIn" | "fadeOut" | "transitionOut">,
  clips: Array<Pick<TimelineClip, "id" | "transitionOut">>
): { fadeIn: number; fadeOut: number } {
  let fadeIn = clip.fadeIn ?? 0
  const fadeOut = clip.fadeOut ?? 0
  // Keep the outgoing clip opaque; only the incoming fades in over it.
  const incoming = clips.find((c) => c.transitionOut?.toClipId === clip.id)
  if (incoming?.transitionOut) {
    fadeIn = Math.max(fadeIn, incoming.transitionOut.duration)
  }
  return { fadeIn, fadeOut }
}
