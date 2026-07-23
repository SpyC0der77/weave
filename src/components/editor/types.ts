import type {
  CompositionClipEq,
  CompositionClipLayout,
  CompositionClipMask,
} from "@/composition"

import type { ClipTransitionOut } from "./transitions"

export type MediaType = "video" | "audio" | "image"

export type MediaItem = {
  id: string
  name: string
  type: MediaType
  duration: number
  /** Relative path for composition JSON (e.g. "media/1.mp4") */
  path: string
  /** Browser-resolvable URL for previews / scrubbing */
  src: string
  thumbnail?: string
  /** Filmstrip sprite for timeline micro-thumbs (video). */
  sprite?: MediaSpriteSheet
  /** Intrinsic pixel size for video/image (used for layout aspect lock) */
  width?: number
  height?: number
}

/** Pre-baked 1fps sprite sheet + VTT metadata for timeline filmstrips. */
export type MediaSpriteSheet = {
  url: string
  tileWidth: number
  tileHeight: number
  frameCount: number
  /** Seconds covered by each tile (always 1 from the generator). */
  interval: number
}

export type ClipLayout = CompositionClipLayout

export type TimelineClip = {
  id: string
  mediaId: string
  trackId: string
  name: string
  type: MediaType
  /** Relative media path written into composition JSON */
  path: string
  start: number
  duration: number
  /** In-point within source media */
  mediaIn: number
  /** Full source media length in seconds (trim limit) */
  sourceDuration: number
  color: string
  /**
   * Viewport placement for video/image clips (composition pixels).
   * Audio clips omit this.
   */
  layout?: ClipLayout
  /** Intrinsic media width in pixels (video/image); locks layout aspect ratio */
  sourceWidth?: number
  /** Intrinsic media height in pixels (video/image); locks layout aspect ratio */
  sourceHeight?: number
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
  /** Optional crossfade into a later clip on the same track */
  transitionOut?: ClipTransitionOut
  /** Optional shape mask (e.g. circle PiP) */
  mask?: CompositionClipMask
  /**
   * Layout captured before a circle mask squared the box.
   * Editor-only — not written to composition JSON.
   */
  layoutBeforeMask?: ClipLayout
  /** Optional color equalizer (FFmpeg eq / SVG preview) */
  eq?: CompositionClipEq
}

export type TimelineTrack = {
  id: string
  name: string
  type: "video" | "audio"
}
