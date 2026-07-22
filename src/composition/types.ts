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
  type: "crossfade"
  duration: number
  toClipId: string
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
  /** Fade in from transparent at clip start (seconds) */
  fadeIn?: number
  /** Fade out to transparent at clip end (seconds) */
  fadeOut?: number
  /** Crossfade into another clip (same layer); clips should overlap by duration */
  transitionOut?: CompositionTransitionOut
  /** Optional shape mask (e.g. circle PiP) */
  mask?: CompositionClipMask
  /** Optional color equalizer (contrast / brightness / saturation / gamma) */
  eq?: CompositionClipEq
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

/** Fade durations including crossfade (incoming fade-in only). */
export function effectiveCompositionFades(
  clip: CompositionClip,
  siblings: CompositionClip[]
): { fadeIn: number; fadeOut: number } {
  let fadeIn = clip.fadeIn ?? 0
  const fadeOut = clip.fadeOut ?? 0
  // Keep the outgoing clip opaque; only the incoming fades in over it.
  const incoming = siblings.find((c) => c.transitionOut?.toClipId === clip.id)
  if (incoming?.transitionOut) {
    fadeIn = Math.max(fadeIn, incoming.transitionOut.duration)
  }
  return { fadeIn, fadeOut }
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
