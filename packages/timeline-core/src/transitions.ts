import type { TimelineClip, TimelineTrack } from "./types"
import { FRAME_DURATION, snapToFrame } from "./snap"

export const TRANSITION_DRAG_MIME = "application/x-media-timeline-transition"

export const DEFAULT_FADE_DURATION = 0.5
export const MAX_FADE_DURATION = 4
/** Sensible default — override via track `config.transitions.defaultDuration`. */
export const DEFAULT_CROSSFADE_DURATION = 0.5
/** Sensible default — override via track `config.transitions.maxOverlapRatio`. */
export const DEFAULT_MAX_OVERLAP_RATIO = 0.5

export type TransitionType =
  | "crossfade"
  | "wipe"
  | "smoothwipe"
  | "iris"
  | "slide"
  | "clockwipe"

export type ResolvedTransitionConfig = {
  defaultDuration: number
  maxOverlapRatio: number
  autoLink: boolean
  defaultType: TransitionType
}

/** Resolve per-track transition policy with sensible defaults. */
export function resolveTransitionConfig(
  track?: Pick<TimelineTrack, "config"> | null
): ResolvedTransitionConfig {
  const t = track?.config?.transitions
  return {
    defaultDuration: t?.defaultDuration ?? DEFAULT_CROSSFADE_DURATION,
    maxOverlapRatio: t?.maxOverlapRatio ?? DEFAULT_MAX_OVERLAP_RATIO,
    autoLink: t?.autoLink ?? true,
    defaultType: t?.defaultType ?? "crossfade",
  }
}

export function transitionConfigForTrackId(
  tracks: readonly TimelineTrack[] | undefined,
  trackId: string
): ResolvedTransitionConfig {
  return resolveTransitionConfig(tracks?.find((t) => t.id === trackId))
}

/** Wipe / smoothwipe / slide direction. */
export type WipeDirection = "left" | "right" | "up" | "down"

/** Clock wipe rotation direction. */
export type ClockWipeDirection = "clockwise" | "counterclockwise"

/** Any transition direction field value. */
export type TransitionDirection = WipeDirection | ClockWipeDirection

export const WIPE_DIRECTIONS: Array<{
  value: WipeDirection
  label: string
}> = [
  { value: "left", label: "Left → Right" },
  { value: "right", label: "Right → Left" },
  { value: "up", label: "Top → Bottom" },
  { value: "down", label: "Bottom → Top" },
]

export const CLOCK_WIPE_DIRECTIONS: Array<{
  value: ClockWipeDirection
  label: string
}> = [
  { value: "clockwise", label: "Clockwise" },
  { value: "counterclockwise", label: "Counter-clockwise" },
]

export const DEFAULT_WIPE_DIRECTION: WipeDirection = "left"
export const DEFAULT_CLOCK_WIPE_DIRECTION: ClockWipeDirection = "clockwise"

export type TransitionDragPayload = {
  type: TransitionType
  duration: number
  direction?: TransitionDirection
}

export type ClipTransitionOut = {
  type: TransitionType
  duration: number
  toClipId: string
  /** Wipe / smoothwipe / slide / clockwipe */
  direction?: TransitionDirection
  /**
   * Ease progress curve for spatial transitions.
   * Defaults on; set false to use linear progress.
   */
  ease?: boolean
}

export type TransitionGalleryItem = {
  id: string
  type: TransitionType
  label: string
  duration: number
  direction?: TransitionDirection
}

export const CROSSFADE_TRANSITION: TransitionGalleryItem = {
  id: "crossfade",
  type: "crossfade",
  label: "Crossfade",
  duration: DEFAULT_CROSSFADE_DURATION,
}

export const SLIDE_TRANSITION: TransitionGalleryItem = {
  id: "slide",
  type: "slide",
  label: "Slide",
  duration: DEFAULT_CROSSFADE_DURATION,
  direction: DEFAULT_WIPE_DIRECTION,
}

export const WIPE_TRANSITION: TransitionGalleryItem = {
  id: "wipe",
  type: "wipe",
  label: "Wipe",
  duration: DEFAULT_CROSSFADE_DURATION,
  direction: DEFAULT_WIPE_DIRECTION,
}

export const SMOOTH_WIPE_TRANSITION: TransitionGalleryItem = {
  id: "smoothwipe",
  type: "smoothwipe",
  label: "Smooth Wipe",
  duration: DEFAULT_CROSSFADE_DURATION,
  direction: DEFAULT_WIPE_DIRECTION,
}

export const IRIS_TRANSITION: TransitionGalleryItem = {
  id: "iris",
  type: "iris",
  label: "Iris",
  duration: DEFAULT_CROSSFADE_DURATION,
}

export const CLOCK_WIPE_TRANSITION: TransitionGalleryItem = {
  id: "clockwipe",
  type: "clockwipe",
  label: "Clock Wipe",
  duration: DEFAULT_CROSSFADE_DURATION,
  direction: DEFAULT_CLOCK_WIPE_DIRECTION,
}

export const TRANSITION_GALLERY: TransitionGalleryItem[] = [
  CROSSFADE_TRANSITION,
  SLIDE_TRANSITION,
  WIPE_TRANSITION,
  SMOOTH_WIPE_TRANSITION,
  IRIS_TRANSITION,
  CLOCK_WIPE_TRANSITION,
]

const TRANSITION_TYPES = new Set<TransitionType>([
  "crossfade",
  "wipe",
  "smoothwipe",
  "iris",
  "slide",
  "clockwipe",
])

export function isTransitionType(value: unknown): value is TransitionType {
  return typeof value === "string" && TRANSITION_TYPES.has(value as TransitionType)
}

/** Normalize legacy "radial" → "iris". */
export function normalizeTransitionType(
  value: unknown
): TransitionType | null {
  if (value === "radial") return "iris"
  if (isTransitionType(value)) return value
  return null
}

export function usesWipeDirection(type: TransitionType): boolean {
  return type === "wipe" || type === "smoothwipe" || type === "slide"
}

export function usesClockDirection(type: TransitionType): boolean {
  return type === "clockwipe"
}

export function usesTransitionDirection(type: TransitionType): boolean {
  return usesWipeDirection(type) || usesClockDirection(type)
}

/** Spatial transitions that support the Ease toggle. */
export function usesTransitionEase(type: TransitionType): boolean {
  return (
    type === "wipe" ||
    type === "smoothwipe" ||
    type === "iris" ||
    type === "slide" ||
    type === "clockwipe"
  )
}

/** Ease defaults on; only explicit false disables. */
export function transitionEaseEnabled(ease?: boolean): boolean {
  return ease !== false
}

export function transitionLabel(type: TransitionType): string {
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
  event: { dataTransfer: DataTransfer },
  payload: TransitionDragPayload
) {
  const json = JSON.stringify(payload)
  event.dataTransfer.setData(TRANSITION_DRAG_MIME, json)
  event.dataTransfer.setData("text/plain", json)
  event.dataTransfer.effectAllowed = "copy"
}

export function getTransitionDragPayload(event: {
  dataTransfer: DataTransfer
}): TransitionDragPayload | null {
  const raw =
    event.dataTransfer.getData(TRANSITION_DRAG_MIME) ||
    event.dataTransfer.getData("text/plain")
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as TransitionDragPayload
    const type = normalizeTransitionType(parsed?.type)
    if (!type || typeof parsed.duration !== "number") {
      return null
    }
    const payload: TransitionDragPayload = {
      type,
      duration: Math.max(FRAME_DURATION, parsed.duration),
    }
    if (usesTransitionDirection(type)) {
      payload.direction = normalizeTransitionDirection(type, parsed.direction)
    }
    return payload
  } catch {
    return null
  }
}

export function isTransitionDrag(event: {
  dataTransfer: { types: readonly string[] | DOMStringList }
}): boolean {
  return Array.from(event.dataTransfer.types as ArrayLike<string>).includes(
    TRANSITION_DRAG_MIME
  )
}

export function normalizeWipeDirection(
  value: unknown
): WipeDirection {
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
  value: unknown
): ClockWipeDirection {
  if (value === "clockwise" || value === "counterclockwise") {
    return value
  }
  return DEFAULT_CLOCK_WIPE_DIRECTION
}

export function normalizeTransitionDirection(
  type: TransitionType,
  value: unknown
): TransitionDirection | undefined {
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
  clips: TimelineClip[],
  aId: string,
  bId: string,
  tracks?: readonly TimelineTrack[]
): number {
  const a = clips.find((c) => c.id === aId)
  const b = clips.find((c) => c.id === bId)
  if (!a || !b) return 0
  const { maxOverlapRatio } = transitionConfigForTrackId(tracks, a.trackId)
  return potentialCrossfadeOverlap(a, b, maxOverlapRatio)
}

/** Max transition duration two clips can share (ratio of each clip). */
export function potentialCrossfadeOverlap(
  a: Pick<TimelineClip, "type" | "trackId" | "duration">,
  b: Pick<TimelineClip, "type" | "trackId" | "duration">,
  maxOverlapRatio: number = DEFAULT_MAX_OVERLAP_RATIO
): number {
  if (a.trackId !== b.trackId) return 0
  if (a.type === "audio" || b.type === "audio") return 0
  const ratio = Math.min(1, Math.max(0, maxOverlapRatio))
  return snapToFrame(Math.min(a.duration * ratio, b.duration * ratio))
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
 * Keep transitions in sync with clip positions.
 * Preserves transition type/direction; auto-overlap uses track `defaultType`
 * (crossfade by default). Pass `tracks` so per-track policy applies.
 */
export function reconcileTransitions(
  clips: TimelineClip[],
  tracks?: readonly TimelineTrack[]
): TimelineClip[] {
  const byTrack = new Map<string, TimelineClip[]>()
  for (const clip of clips) {
    if (clip.type === "audio") continue
    const list = byTrack.get(clip.trackId) ?? []
    list.push(clip)
    byTrack.set(clip.trackId, list)
  }

  const desired = new Map<
    string,
    {
      toClipId: string
      duration: number
      type: TransitionType
      direction?: TransitionDirection
      ease?: boolean
    }
  >()

  for (const trackClips of byTrack.values()) {
    const sorted = [...trackClips].sort(
      (a, b) => a.start - b.start || a.id.localeCompare(b.id)
    )
    for (let i = 0; i < sorted.length - 1; i++) {
      const from = sorted[i]
      const to = sorted[i + 1]
      const config = transitionConfigForTrackId(tracks, from.trackId)
      const overlap = overlapAmount(
        from.start,
        from.start + from.duration,
        to.start,
        to.start + to.duration
      )
      if (overlap < FRAME_DURATION) continue

      const maxDur = potentialCrossfadeOverlap(
        from,
        to,
        config.maxOverlapRatio
      )
      if (maxDur < FRAME_DURATION) continue

      const duration = snapToFrame(Math.min(overlap, maxDur))
      if (duration < FRAME_DURATION) continue

      const existing =
        from.transitionOut?.toClipId === to.id ? from.transitionOut : null
      if (!existing && !config.autoLink) continue

      const type: TransitionType =
        normalizeTransitionType(existing?.type) ?? config.defaultType
      const direction = normalizeTransitionDirection(type, existing?.direction)
      // Ease defaults on; preserve explicit false.
      const ease = usesTransitionEase(type)
        ? transitionEaseEnabled(existing?.ease)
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
  clips: TimelineClip[],
  fromId: string,
  toId: string,
  duration: number,
  type: TransitionType = "crossfade",
  direction?: TransitionDirection,
  ease?: boolean,
  tracks?: readonly TimelineTrack[]
): { clips: TimelineClip[]; error?: string } {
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

  const { maxOverlapRatio } = transitionConfigForTrackId(tracks, a.trackId)
  const maxDur = potentialCrossfadeOverlap(a, b, maxOverlapRatio)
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
    a.transitionOut?.toClipId === b.id ? a.transitionOut.ease : undefined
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
  clips: TimelineClip[],
  fromId: string,
  toId: string,
  duration: number,
  tracks?: readonly TimelineTrack[]
): { clips: TimelineClip[]; error?: string } {
  return applyTransition(
    clips,
    fromId,
    toId,
    duration,
    "crossfade",
    undefined,
    undefined,
    tracks
  )
}

/** Change an existing transition duration (repositions the incoming clip). */
export function updateCrossfadeDuration(
  clips: TimelineClip[],
  fromClipId: string,
  duration: number,
  tracks?: readonly TimelineTrack[]
): { clips: TimelineClip[]; error?: string } {
  const from = clips.find((c) => c.id === fromClipId)
  const toId = from?.transitionOut?.toClipId
  if (!from?.transitionOut || !toId) {
    return { clips, error: "No transition on this clip" }
  }
  return applyTransition(
    clips,
    from.id,
    toId,
    duration,
    from.transitionOut.type,
    from.transitionOut.direction,
    from.transitionOut.ease,
    tracks
  )
}

/**
 * Replace an existing transition's type (and default direction) without
 * changing overlap duration or clip positions.
 */
export function replaceTransitionType(
  clips: TimelineClip[],
  fromClipId: string,
  type: TransitionType,
  direction?: TransitionDirection
): { clips: TimelineClip[]; error?: string } {
  const from = clips.find((c) => c.id === fromClipId)
  if (!from?.transitionOut) {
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
  clips: TimelineClip[],
  fromClipId: string,
  direction: TransitionDirection
): TimelineClip[] {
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
  clips: TimelineClip[],
  fromClipId: string,
  ease: boolean
): TimelineClip[] {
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

/**
 * Effective fade-in/out. Crossfade boosts incoming fade-in;
 * wipe/iris/slide use spatial motion/alpha instead.
 */
export function effectiveClipFades(
  clip: Pick<TimelineClip, "id" | "fadeIn" | "fadeOut" | "transitionOut">,
  clips: Array<Pick<TimelineClip, "id" | "transitionOut">>
): { fadeIn: number; fadeOut: number } {
  let fadeIn = clip.fadeIn ?? 0
  const fadeOut = clip.fadeOut ?? 0
  const incoming = clips.find((c) => c.transitionOut?.toClipId === clip.id)
  if (incoming?.transitionOut?.type === "crossfade") {
    fadeIn = Math.max(fadeIn, incoming.transitionOut.duration)
  }
  return { fadeIn, fadeOut }
}
