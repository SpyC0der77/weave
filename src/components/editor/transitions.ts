import type { TimelineClip } from "./types"
import { FRAME_DURATION, snapToFrame } from "./timeline-snap"

export const TRANSITION_DRAG_MIME = "application/x-weave-transition"

export const DEFAULT_FADE_DURATION = 0.5
export const DEFAULT_CROSSFADE_DURATION = 1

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

export const TRANSITION_PRESETS: Array<{
  id: string
  type: TransitionType
  label: string
  description: string
  duration: number
}> = [
  {
    id: "crossfade-0.5",
    type: "crossfade",
    label: "Crossfade",
    description: "0.5s blend",
    duration: 0.5,
  },
  {
    id: "crossfade-1",
    type: "crossfade",
    label: "Crossfade",
    description: "1s blend",
    duration: 1,
  },
  {
    id: "crossfade-2",
    type: "crossfade",
    label: "Crossfade",
    description: "2s blend",
    duration: 2,
  },
]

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

/** Allowed overlap between two clips when a crossfade links them. */
export function allowedOverlapBetween(
  clips: TimelineClip[],
  aId: string,
  bId: string
): number {
  const a = clips.find((c) => c.id === aId)
  const b = clips.find((c) => c.id === bId)
  if (!a || !b) return 0
  if (a.transitionOut?.toClipId === bId) return a.transitionOut.duration
  if (b.transitionOut?.toClipId === aId) return b.transitionOut.duration
  return 0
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

function overlapAmount(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number
): number {
  return Math.max(0, Math.min(aEnd, bEnd) - Math.max(aStart, bStart))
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

/** Effective fade-in/out including crossfade contribution. */
export function effectiveClipFades(
  clip: Pick<TimelineClip, "id" | "fadeIn" | "fadeOut" | "transitionOut">,
  clips: Array<Pick<TimelineClip, "id" | "transitionOut">>
): { fadeIn: number; fadeOut: number } {
  let fadeIn = clip.fadeIn ?? 0
  let fadeOut = clip.fadeOut ?? 0
  if (clip.transitionOut) {
    fadeOut = Math.max(fadeOut, clip.transitionOut.duration)
  }
  const incoming = clips.find((c) => c.transitionOut?.toClipId === clip.id)
  if (incoming?.transitionOut) {
    fadeIn = Math.max(fadeIn, incoming.transitionOut.duration)
  }
  return { fadeIn, fadeOut }
}
