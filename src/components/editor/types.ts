import type { CompositionClipLayout } from "@/composition"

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
  /** Intrinsic pixel size for video/image (used for layout aspect lock) */
  width?: number
  height?: number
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
}

export type TimelineTrack = {
  id: string
  name: string
  type: "video" | "audio"
}
