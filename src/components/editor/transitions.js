 function _nullishCoalesce(lhs, rhsFn) { if (lhs != null) { return lhs; } else { return rhsFn(); } } function _optionalChain(ops) { let lastAccessLHS = undefined; let value = ops[0]; let i = 1; while (i < ops.length) { const op = ops[i]; const fn = ops[i + 1]; i += 2; if ((op === 'optionalAccess' || op === 'optionalCall') && value == null) { return undefined; } if (op === 'access' || op === 'optionalAccess') { lastAccessLHS = value; value = fn(value); } else if (op === 'call' || op === 'optionalCall') { value = fn((...args) => value.call(lastAccessLHS, ...args)); lastAccessLHS = undefined; } } return value; }
import { FRAME_DURATION, snapToFrame } from "./timeline-snap"

export const TRANSITION_DRAG_MIME = "application/x-weave-transition"

export const DEFAULT_FADE_DURATION = 0.5
export const MAX_FADE_DURATION = 4
export const DEFAULT_CROSSFADE_DURATION = 0.5

 
















export const WIPE_DIRECTIONS


 = [
  { value: "left", label: "Left → Right" },
  { value: "right", label: "Right → Left" },
  { value: "up", label: "Top → Bottom" },
  { value: "down", label: "Bottom → Top" },
]

export const CLOCK_WIPE_DIRECTIONS


 = [
  { value: "clockwise", label: "Clockwise" },
  { value: "counterclockwise", label: "Counter-clockwise" },
]

export const DEFAULT_WIPE_DIRECTION = "left"
export const DEFAULT_CLOCK_WIPE_DIRECTION = "clockwise"

 


























export const CROSSFADE_TRANSITION = {
  id: "crossfade",
  type: "crossfade",
  label: "Crossfade",
  duration: DEFAULT_CROSSFADE_DURATION,
}

export const SLIDE_TRANSITION = {
  id: "slide",
  type: "slide",
  label: "Slide",
  duration: DEFAULT_CROSSFADE_DURATION,
  direction: DEFAULT_WIPE_DIRECTION,
}

export const WIPE_TRANSITION = {
  id: "wipe",
  type: "wipe",
  label: "Wipe",
  duration: DEFAULT_CROSSFADE_DURATION,
  direction: DEFAULT_WIPE_DIRECTION,
}

export const SMOOTH_WIPE_TRANSITION = {
  id: "smoothwipe",
  type: "smoothwipe",
  label: "Smooth Wipe",
  duration: DEFAULT_CROSSFADE_DURATION,
  direction: DEFAULT_WIPE_DIRECTION,
}

export const IRIS_TRANSITION = {
  id: "iris",
  type: "iris",
  label: "Iris",
  duration: DEFAULT_CROSSFADE_DURATION,
}

export const CLOCK_WIPE_TRANSITION = {
  id: "clockwipe",
  type: "clockwipe",
  label: "Clock Wipe",
  duration: DEFAULT_CROSSFADE_DURATION,
  direction: DEFAULT_CLOCK_WIPE_DIRECTION,
}

export const TRANSITION_GALLERY = [
  CROSSFADE_TRANSITION,
  SLIDE_TRANSITION,
  WIPE_TRANSITION,
  SMOOTH_WIPE_TRANSITION,
  IRIS_TRANSITION,
  CLOCK_WIPE_TRANSITION,
]

const TRANSITION_TYPES = new Set([
  "crossfade",
  "wipe",
  "smoothwipe",
  "iris",
  "slide",
  "clockwipe",
])

export function isTransitionType(value) {
  return typeof value === "string" && TRANSITION_TYPES.has(value )
}

/** Normalize legacy "radial" → "iris". */
export function normalizeTransitionType(
  value
) {
  if (value === "radial") return "iris"
  if (isTransitionType(value)) return value
  return null
}

export function usesWipeDirection(type) {
  return type === "wipe" || type === "smoothwipe" || type === "slide"
}

export function usesClockDirection(type) {
  return type === "clockwipe"
}

export function usesTransitionDirection(type) {
  return usesWipeDirection(type) || usesClockDirection(type)
}

/** Spatial transitions that support the Ease toggle. */
export function usesTransitionEase(type) {
  return (
    type === "wipe" ||
    type === "smoothwipe" ||
    type === "iris" ||
    type === "slide" ||
    type === "clockwipe"
  )
}

/** Ease defaults on; only explicit false disables. */
export function transitionEaseEnabled(ease) {
  return ease !== false
}

export function transitionLabel(type) {
  switch (type) {
    case "slide":
      return "Slide"
    case "wipe":
      return "Wipe"
    case "smoothwipe":
      return "Smooth Wipe"
    case "iris":
      return "Iris"
    case "clockwipe":
      return "Clock Wipe"
    default:
      return "Crossfade"
  }
}

export function setTransitionDragData(
  event,
  payload
) {
  const json = JSON.stringify(payload)
  event.dataTransfer.setData(TRANSITION_DRAG_MIME, json)
  event.dataTransfer.setData("text/plain", json)
  event.dataTransfer.effectAllowed = "copy"
}

export function getTransitionDragPayload(event

) {
  const raw =
    event.dataTransfer.getData(TRANSITION_DRAG_MIME) ||
    event.dataTransfer.getData("text/plain")
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) 
    const type = normalizeTransitionType(_optionalChain([parsed, 'optionalAccess', _ => _.type]))
    if (!type || typeof parsed.duration !== "number") {
      return null
    }
    const payload = {
      type,
      duration: Math.max(FRAME_DURATION, parsed.duration),
    }
    if (usesTransitionDirection(type)) {
      payload.direction = normalizeTransitionDirection(type, parsed.direction)
    }
    return payload
  } catch (e) {
    return null
  }
}

export function isTransitionDrag(event

) {
  return Array.from(event.dataTransfer.types ).includes(
    TRANSITION_DRAG_MIME
  )
}

export function normalizeWipeDirection(
  value
) {
  if (
    value === "left" ||
    value === "right" ||
    value === "up" ||
    value === "down"
  ) {
    return value
  }
  return DEFAULT_WIPE_DIRECTION
}

export function normalizeClockWipeDirection(
  value
) {
  if (value === "clockwise" || value === "counterclockwise") {
    return value
  }
  return DEFAULT_CLOCK_WIPE_DIRECTION
}

export function normalizeTransitionDirection(
  type,
  value
) {
  if (usesClockDirection(type)) {
    return normalizeClockWipeDirection(value)
  }
  if (usesWipeDirection(type)) {
    return normalizeWipeDirection(value)
  }
  return undefined
}

/** Allowed overlap between two clips for transitions while dragging. */
export function allowedOverlapBetween(
  clips,
  aId,
  bId
) {
  const a = clips.find((c) => c.id === aId)
  const b = clips.find((c) => c.id === bId)
  if (!a || !b) return 0
  return potentialCrossfadeOverlap(a, b)
}

/** Max transition duration two clips can share (half of each clip). */
export function potentialCrossfadeOverlap(
  a,
  b
) {
  if (a.trackId !== b.trackId) return 0
  if (a.type === "audio" || b.type === "audio") return 0
  return snapToFrame(Math.min(a.duration * 0.5, b.duration * 0.5))
}

function overlapAmount(
  aStart,
  aEnd,
  bStart,
  bEnd
) {
  return Math.max(0, Math.min(aEnd, bEnd) - Math.max(aStart, bStart))
}

/**
 * Keep transitions in sync with clip positions.
 * Preserves transition type/direction; auto-overlap creates a crossfade.
 */
export function reconcileTransitions(clips) {
  const byTrack = new Map()
  for (const clip of clips) {
    if (clip.type === "audio") continue
    const list = _nullishCoalesce(byTrack.get(clip.trackId), () => ( []))
    list.push(clip)
    byTrack.set(clip.trackId, list)
  }

  const desired = new Map








()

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

      const duration = snapToFrame(Math.min(overlap, maxDur))
      if (duration < FRAME_DURATION) continue

      const existing =
        _optionalChain([from, 'access', _2 => _2.transitionOut, 'optionalAccess', _3 => _3.toClipId]) === to.id ? from.transitionOut : null
      const type =
        _nullishCoalesce(normalizeTransitionType(_optionalChain([existing, 'optionalAccess', _4 => _4.type])), () => ( "crossfade"))
      const direction = normalizeTransitionDirection(type, _optionalChain([existing, 'optionalAccess', _5 => _5.direction]))
      // Ease defaults on; preserve explicit false.
      const ease = usesTransitionEase(type)
        ? transitionEaseEnabled(_optionalChain([existing, 'optionalAccess', _6 => _6.ease]))
        : undefined

      desired.set(from.id, {
        toClipId: to.id,
        duration,
        type,
        ...(direction ? { direction } : {}),
        ...(ease !== undefined ? { ease } : {}),
      })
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
    const nextDirection = normalizeTransitionDirection(
      link.type,
      link.direction
    )
    const nextEase = usesTransitionEase(link.type)
      ? transitionEaseEnabled(link.ease)
      : undefined
    if (
      current &&
      current.type === link.type &&
      current.toClipId === link.toClipId &&
      Math.abs(current.duration - link.duration) < 1e-6 &&
      (usesTransitionDirection(link.type)
        ? normalizeTransitionDirection(link.type, current.direction) ===
          nextDirection
        : true) &&
      (usesTransitionEase(link.type)
        ? transitionEaseEnabled(current.ease) === nextEase
        : true)
    ) {
      return clip
    }
    return {
      ...clip,
      transitionOut: {
        type: link.type,
        duration: link.duration,
        toClipId: link.toClipId,
        ...(nextDirection ? { direction: nextDirection } : {}),
        ...(nextEase !== undefined ? { ease: nextEase } : {}),
      },
    }
  })
}

export function clearTransitionsInvolving(
  clips,
  clipId
) {
  return clips.map((clip) => {
    if (clip.id === clipId && clip.transitionOut) {
      return { ...clip, transitionOut: undefined }
    }
    if (_optionalChain([clip, 'access', _7 => _7.transitionOut, 'optionalAccess', _8 => _8.toClipId]) === clipId) {
      return { ...clip, transitionOut: undefined }
    }
    return clip
  })
}

/**
 * Find a pair of adjacent visual clips on a track near `time` (junction / gap).
 */
export function findTransitionJunction(
  clips,
  trackId,
  time,
  threshold
) {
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
    const alreadyLinked = _optionalChain([from, 'access', _9 => _9.transitionOut, 'optionalAccess', _10 => _10.toClipId]) === to.id
    const overlap = overlapAmount(
      from.start,
      fromEnd,
      to.start,
      to.start + to.duration
    )
    const junction =
      alreadyLinked || overlap > 0
        ? (Math.max(from.start, to.start) +
            Math.min(fromEnd, to.start + to.duration)) /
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

export function applyTransition(
  clips,
  fromId,
  toId,
  duration,
  type = "crossfade",
  direction,
  ease
) {
  const from = clips.find((c) => c.id === fromId)
  const to = clips.find((c) => c.id === toId)
  if (!from || !to) return { clips, error: "Clips not found" }
  if (from.trackId !== to.trackId) {
    return { clips, error: "Transition requires clips on the same track" }
  }
  if (from.type === "audio" || to.type === "audio") {
    return { clips, error: "Transitions only work on video or image clips" }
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
    return { clips, error: "Clips are too short for a transition" }
  }

  const newBStart = snapToFrame(a.start + a.duration - d)
  if (newBStart < 0) {
    return { clips, error: "Not enough room for this transition" }
  }

  const bEnd = newBStart + b.duration
  for (const other of clips) {
    if (other.id === a.id || other.id === b.id) continue
    if (other.trackId !== a.trackId) continue
    const otherEnd = other.start + other.duration
    const overlap = overlapAmount(newBStart, bEnd, other.start, otherEnd)
    if (overlap > 1e-6) {
      return { clips, error: "Transition would overlap another clip" }
    }
  }

  const nextDirection = normalizeTransitionDirection(type, direction)
  // Preserve ease when re-applying the same pair; otherwise default on.
  const existingEase =
    _optionalChain([a, 'access', _11 => _11.transitionOut, 'optionalAccess', _12 => _12.toClipId]) === b.id ? a.transitionOut.ease : undefined
  const nextEase = usesTransitionEase(type)
    ? transitionEaseEnabled(ease !== undefined ? ease : existingEase)
    : undefined

  const next = clearTransitionsInvolving(
    clearTransitionsInvolving(clips, a.id),
    b.id
  ).map((clip) => {
    if (clip.id === a.id) {
      return {
        ...clip,
        transitionOut: {
          type,
          duration: d,
          toClipId: b.id,
          ...(nextDirection ? { direction: nextDirection } : {}),
          ...(nextEase !== undefined ? { ease: nextEase } : {}),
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

/** @deprecated Prefer applyTransition */
export function applyCrossfade(
  clips,
  fromId,
  toId,
  duration
) {
  return applyTransition(clips, fromId, toId, duration, "crossfade")
}

/** Change an existing transition duration (repositions the incoming clip). */
export function updateCrossfadeDuration(
  clips,
  fromClipId,
  duration
) {
  const from = clips.find((c) => c.id === fromClipId)
  const toId = _optionalChain([from, 'optionalAccess', _13 => _13.transitionOut, 'optionalAccess', _14 => _14.toClipId])
  if (!_optionalChain([from, 'optionalAccess', _15 => _15.transitionOut]) || !toId) {
    return { clips, error: "No transition on this clip" }
  }
  return applyTransition(
    clips,
    from.id,
    toId,
    duration,
    from.transitionOut.type,
    from.transitionOut.direction,
    from.transitionOut.ease
  )
}

/**
 * Replace an existing transition's type (and default direction) without
 * changing overlap duration or clip positions.
 */
export function replaceTransitionType(
  clips,
  fromClipId,
  type,
  direction
) {
  const from = clips.find((c) => c.id === fromClipId)
  if (!_optionalChain([from, 'optionalAccess', _16 => _16.transitionOut])) {
    return { clips, error: "No transition on this clip" }
  }
  const existing = from.transitionOut
  const nextDirection = normalizeTransitionDirection(type, direction)
  const nextEase = usesTransitionEase(type)
    ? transitionEaseEnabled(existing.ease)
    : undefined

  const next = clips.map((clip) => {
    if (clip.id !== fromClipId || !clip.transitionOut) return clip
    return {
      ...clip,
      transitionOut: {
        type,
        duration: existing.duration,
        toClipId: existing.toClipId,
        ...(nextDirection ? { direction: nextDirection } : {}),
        ...(nextEase !== undefined ? { ease: nextEase } : {}),
      },
    }
  })
  return { clips: next }
}

/** Update wipe / clockwipe direction without changing duration/overlap. */
export function updateTransitionDirection(
  clips,
  fromClipId,
  direction
) {
  return clips.map((clip) => {
    if (clip.id !== fromClipId || !clip.transitionOut) return clip
    if (!usesTransitionDirection(clip.transitionOut.type)) return clip
    const nextDirection = normalizeTransitionDirection(
      clip.transitionOut.type,
      direction
    )
    if (!nextDirection) return clip
    return {
      ...clip,
      transitionOut: {
        ...clip.transitionOut,
        direction: nextDirection,
      },
    }
  })
}

/** Toggle eased progress for spatial transitions (default on). */
export function updateTransitionEase(
  clips,
  fromClipId,
  ease
) {
  return clips.map((clip) => {
    if (clip.id !== fromClipId || !clip.transitionOut) return clip
    if (!usesTransitionEase(clip.transitionOut.type)) return clip
    return {
      ...clip,
      transitionOut: {
        ...clip.transitionOut,
        ease,
      },
    }
  })
}

/** Remove a transition and abut the clips (incoming starts at outgoing end). */
export function removeCrossfade(
  clips,
  fromClipId
) {
  const from = clips.find((c) => c.id === fromClipId)
  const toId = _optionalChain([from, 'optionalAccess', _17 => _17.transitionOut, 'optionalAccess', _18 => _18.toClipId])
  if (!_optionalChain([from, 'optionalAccess', _19 => _19.transitionOut]) || !toId) return clips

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

/**
 * Effective fade-in/out. Crossfade boosts incoming fade-in;
 * wipe/iris/slide use spatial motion/alpha instead.
 */
export function effectiveClipFades(
  clip,
  clips
) {
  let fadeIn = _nullishCoalesce(clip.fadeIn, () => ( 0))
  const fadeOut = _nullishCoalesce(clip.fadeOut, () => ( 0))
  const incoming = clips.find((c) => _optionalChain([c, 'access', _20 => _20.transitionOut, 'optionalAccess', _21 => _21.toClipId]) === clip.id)
  if (_optionalChain([incoming, 'optionalAccess', _22 => _22.transitionOut, 'optionalAccess', _23 => _23.type]) === "crossfade") {
    fadeIn = Math.max(fadeIn, incoming.transitionOut.duration)
  }
  return { fadeIn, fadeOut }
}
