/**
 * Shared composition document schema.
 *
 * The timeline editor produces this JSON. CompositionPreview (and later the
 * server) consume it. Paths are relative project paths (e.g. "media/1.mp4").
 */

import type { CompositionClipEq } from "./eq"

export type { CompositionClipEq } from "./eq"

export type CompositionMediaType = "video" | "audio" | "image"

/** How media fills its layout box. */
export type CompositionClipFit = "contain" | "cover" | "stretch"

/**
 * Viewport placement in composition pixels (origin top-left).
 * When omitted on a clip, the translator/preview treat it as full-frame.
 */
export type CompositionClipLayout = {
  x: number
  y: number
  width: number
  height: number
  /** Default: "contain" */
  fit?: CompositionClipFit
}

export type CompositionTransitionOut = {
  type:
    | "crossfade"
    | "wipe"
    | "smoothwipe"
    | "iris"
    | "radial"
    | "slide"
    | "clockwipe"
  duration: number
  toClipId: string
  /** Wipe / smoothwipe / slide / clockwipe direction */
  direction?:
    | "left"
    | "right"
    | "up"
    | "down"
    | "clockwise"
    | "counterclockwise"
  /**
   * Ease progress (ease-in-out cubic) for spatial transitions.
   * Defaults on; set false for linear.
   */
  ease?: boolean
}

/** Ease-in-out cubic. Input/output in 0…1. */
export function easeInOutCubic(p: number): number {
  const t = Math.min(1, Math.max(0, p))
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
}

/** Apply optional transition easing. Defaults on (only explicit false is linear). */
export function easeTransitionProgress(p: number, ease?: boolean): number {
  const t = Math.min(1, Math.max(0, p))
  return ease === false ? t : easeInOutCubic(t)
}

/** Optional alpha mask applied inside the clip layout box. */
export type CompositionClipMask = {
  type: "circle"
}

export type CompositionClip = {
  id: string
  type: CompositionMediaType
  /** Relative media path for server processing */
  path: string
  /** Display label (usually file stem) */
  label: string
  /** Timeline start time in seconds */
  start: number
  /** Timeline end time in seconds */
  end: number
  /** In-point within the source media (seconds) */
  in: number
  /** Out-point within the source media (seconds) */
  out: number
  /** Optional size/position in the composition viewport */
  layout?: CompositionClipLayout
  /** Visual fade in from transparent at clip start (seconds) */
  fadeIn?: number
  /** Visual fade out to transparent at clip end (seconds) */
  fadeOut?: number
  /** Per-clip audio gain (0–1). Default 1 when omitted. */
  volume?: number
  /** Audio fade in at clip start (seconds) */
  audioFadeIn?: number
  /** Audio fade out at clip end (seconds) */
  audioFadeOut?: number
  /** Crossfade into another clip (same layer); clips should overlap by duration */
  transitionOut?: CompositionTransitionOut
  /** Optional shape mask (e.g. circle PiP) */
  mask?: CompositionClipMask
  /** Optional color equalizer (contrast / brightness / saturation / gamma) */
  eq?: CompositionClipEq
}

/** Resolve per-clip volume to 0–1 (default 1). */
export function resolveClipVolume(clip: Pick<CompositionClip, "volume">): number {
  const v = clip.volume
  if (typeof v !== "number" || !Number.isFinite(v)) return 1
  return Math.min(1, Math.max(0, v))
}

export type CompositionLayer = {
  id: string
  name: string
  /** Higher values render above lower values */
  zIndex: number
  /** "video" layers hold video/image; "audio" holds audio */
  kind: "video" | "audio"
  clips: CompositionClip[]
}

export type CompositionDocument = {
  version: 1
  width: number
  height: number
  /** Total composition length in seconds */
  duration: number
  layers: CompositionLayer[]
}

/** Clips active at a given playhead time (inclusive start, exclusive end). */
export function getActiveClipsAtTime(
  composition: CompositionDocument,
  currentTime: number
): Array<CompositionClip & { layerId: string; zIndex: number }> {
  const active: Array<CompositionClip & { layerId: string; zIndex: number }> =
    []

  for (const layer of composition.layers) {
    for (const clip of layer.clips) {
      if (currentTime >= clip.start && currentTime < clip.end) {
        active.push({
          ...clip,
          layerId: layer.id,
          zIndex: layer.zIndex,
        })
      }
    }
  }

  // Match the translator: lower layer z first, then earlier start under later
  // start so same-track crossfades paint the incoming clip on top.
  return active.sort((a, b) => {
    if (a.zIndex !== b.zIndex) return a.zIndex - b.zIndex
    if (a.start !== b.start) return a.start - b.start
    return a.id.localeCompare(b.id)
  })
}

/**
 * Paint order for preview: layer z-index, then timeline start within a layer.
 * Later-starting clips (crossfade incoming) must sit above earlier ones.
 */
export function previewStackZIndex(
  clip: CompositionClip & { zIndex: number },
  orderedActive: Array<CompositionClip & { zIndex: number }>
): number {
  const index = orderedActive.findIndex((c) => c.id === clip.id)
  return clip.zIndex * 1000 + (index >= 0 ? index : 0)
}

export function compositionClipDuration(clip: CompositionClip): number {
  return Math.max(0, clip.end - clip.start)
}

/** Fade durations. Crossfade boosts incoming fade-in; spatial transitions do not. */
export function effectiveCompositionFades(
  clip: CompositionClip,
  siblings: CompositionClip[]
): { fadeIn: number; fadeOut: number } {
  let fadeIn = clip.fadeIn ?? 0
  const fadeOut = clip.fadeOut ?? 0
  const incoming = siblings.find((c) => c.transitionOut?.toClipId === clip.id)
  if (incoming?.transitionOut?.type === "crossfade") {
    fadeIn = Math.max(fadeIn, incoming.transitionOut.duration)
  }
  return { fadeIn, fadeOut }
}

/**
 * Audio fade durations from `audioFadeIn` / `audioFadeOut`. Unlike visual
 * crossfade (incoming alpha only), audio fades both sides of any overlapping
 * transition so levels don't stack.
 */
export function effectiveAudioFades(
  clip: CompositionClip,
  siblings: CompositionClip[]
): { fadeIn: number; fadeOut: number } {
  let fadeIn = clip.audioFadeIn ?? 0
  let fadeOut = clip.audioFadeOut ?? 0
  const incoming = siblings.find((c) => c.transitionOut?.toClipId === clip.id)
  if (incoming?.transitionOut && incoming.transitionOut.duration > 0) {
    fadeIn = Math.max(fadeIn, incoming.transitionOut.duration)
  }
  if (clip.transitionOut && clip.transitionOut.duration > 0) {
    fadeOut = Math.max(fadeOut, clip.transitionOut.duration)
  }
  return { fadeIn, fadeOut }
}

/**
 * Linear gain 0–1 at `currentTime` from per-clip volume, audio fades, and
 * transition overlaps.
 */
export function compositionClipAudioGain(
  clip: CompositionClip,
  currentTime: number,
  siblings: CompositionClip[]
): number {
  const dur = compositionClipDuration(clip)
  if (dur <= 0) return 0
  const t = currentTime - clip.start
  if (t < 0 || t >= dur) return 0
  const { fadeIn, fadeOut } = effectiveAudioFades(clip, siblings)
  let gain = resolveClipVolume(clip)
  if (fadeIn > 0 && t < fadeIn) {
    gain *= t / fadeIn
  }
  if (fadeOut > 0 && t > dur - fadeOut) {
    gain *= (dur - t) / fadeOut
  }
  return Math.min(1, Math.max(0, gain))
}

/** Transition that reveals this clip (incoming side). */
export function incomingTransitionFor(
  clip: CompositionClip,
  siblings: CompositionClip[]
): CompositionTransitionOut | null {
  const from = siblings.find((c) => c.transitionOut?.toClipId === clip.id)
  return from?.transitionOut ?? null
}

/** Opacity 0–1 at `currentTime` from fade in/out / crossfade. */
export function compositionClipOpacity(
  clip: CompositionClip,
  currentTime: number,
  siblings: CompositionClip[]
): number {
  const dur = compositionClipDuration(clip)
  if (dur <= 0) return 0
  const t = currentTime - clip.start
  if (t < 0 || t >= dur) return 0
  const { fadeIn, fadeOut } = effectiveCompositionFades(clip, siblings)
  let opacity = 1
  if (fadeIn > 0 && t < fadeIn) {
    opacity = Math.min(opacity, t / fadeIn)
  }
  if (fadeOut > 0 && t > dur - fadeOut) {
    opacity = Math.min(opacity, (dur - t) / fadeOut)
  }
  return Math.min(1, Math.max(0, opacity))
}

/** Shared time window for a slide between two linked clips. */
function slideOverlapWindow(
  clip: CompositionClip,
  siblings: CompositionClip[]
): {
  overlapStart: number
  overlapEnd: number
  direction: "left" | "right" | "up" | "down"
  role: "in" | "out"
  ease: boolean
} | null {
  if (clip.transitionOut?.type === "slide") {
    const to = siblings.find((c) => c.id === clip.transitionOut!.toClipId)
    if (!to || !(clip.transitionOut.duration > 0)) return null
    const overlapStart = Math.max(clip.start, to.start)
    const overlapEnd = Math.min(clip.end, to.end)
    if (overlapEnd - overlapStart <= 0) return null
    const dir = clip.transitionOut.direction
    return {
      overlapStart,
      overlapEnd,
      direction:
        dir === "left" || dir === "right" || dir === "up" || dir === "down"
          ? dir
          : "left",
      role: "out",
      ease: clip.transitionOut.ease !== false,
    }
  }

  const from = siblings.find((c) => c.transitionOut?.toClipId === clip.id)
  if (!from?.transitionOut || from.transitionOut.type !== "slide") return null
  if (!(from.transitionOut.duration > 0)) return null
  const overlapStart = Math.max(from.start, clip.start)
  const overlapEnd = Math.min(from.end, clip.end)
  if (overlapEnd - overlapStart <= 0) return null
  const dir = from.transitionOut.direction
  return {
    overlapStart,
    overlapEnd,
    direction:
      dir === "left" || dir === "right" || dir === "up" || dir === "down"
        ? dir
        : "left",
    role: "in",
    ease: from.transitionOut.ease !== false,
  }
}

/** True while this clip is inside a slide overlap window. */
export function compositionClipInSlideOverlap(
  clip: CompositionClip,
  currentTime: number,
  siblings: CompositionClip[]
): boolean {
  const win = slideOverlapWindow(clip, siblings)
  if (!win) return false
  return currentTime >= win.overlapStart && currentTime < win.overlapEnd
}

/**
 * Pixel offset for slide transitions (push). Both clips share the same
 * overlap progress so they move together (not one-then-the-other).
 */
export function compositionClipSlideOffset(
  clip: CompositionClip,
  currentTime: number,
  siblings: CompositionClip[],
  compositionWidth: number,
  compositionHeight: number
): { x: number; y: number } {
  const win = slideOverlapWindow(clip, siblings)
  if (!win) return { x: 0, y: 0 }
  const p = easeTransitionProgress(
    slideProgress(currentTime, win.overlapStart, win.overlapEnd),
    win.ease
  )
  return slideOffsetForProgress(
    win.direction,
    p,
    win.role,
    compositionWidth,
    compositionHeight
  )
}

/** 0 before overlap, 0→1 during, 1 after — shared by both slide participants. */
function slideProgress(
  currentTime: number,
  overlapStart: number,
  overlapEnd: number
): number {
  const span = overlapEnd - overlapStart
  if (span <= 0) return 0
  if (currentTime <= overlapStart) return 0
  if (currentTime >= overlapEnd) return 1
  return (currentTime - overlapStart) / span
}

function slideOffsetForProgress(
  direction: "left" | "right" | "up" | "down",
  p: number,
  role: "in" | "out",
  compositionWidth: number,
  compositionHeight: number
): { x: number; y: number } {
  // Push: outgoing exits in `direction`, incoming enters from the opposite side.
  const axis =
    direction === "left" || direction === "right"
      ? compositionWidth
      : compositionHeight
  const signed = role === "out" ? -p : 1 - p
  if (direction === "left") return { x: signed * axis, y: 0 }
  if (direction === "right") return { x: -signed * axis, y: 0 }
  if (direction === "up") return { x: 0, y: signed * axis }
  return { x: 0, y: -signed * axis }
}

/**
 * CSS mask for wipe / smoothwipe / iris / clockwipe on the incoming clip
 * during the overlap. Empty after the transition window (fully revealed).
 */
export function compositionClipRevealMask(
  clip: CompositionClip,
  currentTime: number,
  siblings: CompositionClip[]
): { maskImage: string; WebkitMaskImage: string } | null {
  const transition = incomingTransitionFor(clip, siblings)
  if (
    !transition ||
    transition.type === "crossfade" ||
    transition.type === "slide"
  ) {
    return null
  }

  const t = currentTime - clip.start
  if (t < 0) return null
  if (t >= transition.duration) return null

  const p = easeTransitionProgress(
    Math.min(1, Math.max(0, t / transition.duration)),
    transition.ease
  )
  /** Soft band width as a fraction of the wipe axis (smoothwipe). */
  const soft = 0.08
  let maskImage: string

  if (transition.type === "iris" || transition.type === "radial") {
    // Hard edge; farthest-corner so p=1 reaches the box corners (full frame).
    const r = p * 100
    maskImage = `radial-gradient(circle farthest-corner at 50% 50%, #000 ${r}%, transparent ${r}%)`
  } else if (transition.type === "clockwipe") {
    // CSS conic-gradient: 0deg = 12 o'clock, positive angles clockwise.
    const angle = p * 360
    const cw = transition.direction !== "counterclockwise"
    maskImage = cw
      ? `conic-gradient(from 0deg at 50% 50%, #000 0deg ${angle}deg, transparent ${angle}deg 360deg)`
      : `conic-gradient(from 0deg at 50% 50%, transparent 0deg ${360 - angle}deg, #000 ${360 - angle}deg 360deg)`
  } else {
    const dir = transition.direction ?? "left"
    const hard = transition.type === "wipe"
    const softPct = soft * 100
    // Smoothwipe: soft band starts fully off-screen (p=0) and finishes fully
    // past the far edge (p=1) so the feather never sits on-frame at the ends.
    const edge = hard
      ? p * 100
      : -softPct + p * (100 + 2 * softPct)
    const a = hard ? edge : edge - softPct
    const b = hard ? edge : edge + softPct
    if (dir === "left") {
      maskImage = `linear-gradient(to right, #000 ${a}%, transparent ${b}%)`
    } else if (dir === "right") {
      maskImage = `linear-gradient(to left, #000 ${a}%, transparent ${b}%)`
    } else if (dir === "up") {
      maskImage = `linear-gradient(to bottom, #000 ${a}%, transparent ${b}%)`
    } else {
      maskImage = `linear-gradient(to top, #000 ${a}%, transparent ${b}%)`
    }
  }

  return { maskImage, WebkitMaskImage: maskImage }
}

export type ResolvedClipLayout = {
  x: number
  y: number
  width: number
  height: number
  fit: CompositionClipFit
}

/** Resolve a clip's layout, defaulting to the full composition frame. */
export function resolveClipLayout(
  clip: Pick<CompositionClip, "layout" | "mask">,
  compositionWidth: number,
  compositionHeight: number
): ResolvedClipLayout {
  const layout = clip.layout
  const base: ResolvedClipLayout = !layout
    ? {
        x: 0,
        y: 0,
        width: compositionWidth,
        height: compositionHeight,
        fit: "contain",
      }
    : {
        x: layout.x,
        y: layout.y,
        width: Math.max(1, layout.width),
        height: Math.max(1, layout.height),
        fit: layout.fit ?? "contain",
      }

  // Circle masks fill a square: shrink to min side, keep center.
  // Use cover so media fills the circle (no letterbox crescents).
  if (clip.mask?.type === "circle") {
    const side = Math.min(base.width, base.height)
    const cx = base.x + base.width / 2
    const cy = base.y + base.height / 2
    return {
      ...base,
      x: cx - side / 2,
      y: cy - side / 2,
      width: side,
      height: side,
      fit: "cover",
    }
  }

  return base
}
