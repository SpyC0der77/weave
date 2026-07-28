import type { ClipTransitionOut, TransitionType } from "./transitions"

export type MediaType = "video" | "audio" | "image"

export type MediaItem = {
  id: string
  name: string
  type: MediaType
  duration: number
  path: string
  src: string
  thumbnail?: string
  sprite?: MediaSpriteSheet
  width?: number
  height?: number
}

export type MediaSpriteSheet = {
  url: string
  tileWidth: number
  tileHeight: number
  frameCount: number
  columns: number
  interval: number
}

export type ClipLayout = {
  x: number
  y: number
  width: number
  height: number
  fit?: "contain" | "cover" | "stretch"
}

/** Host-defined operation handlers keyed by command name. */
export type TimelineOperations = Record<
  string,
  (ctx: TimelineOpContext) => TimelineOpResult | void | null
>

export type TimelineOpContext = {
  document: TimelineDocument
  selection: TimelineSelection
  clipboard: TimelineClipboard | null
  playhead: number
  /** Clip ids this command targets (selection or resolved). */
  clipIds: string[]
  /** Track owning the primary clip, when applicable. */
  trackId?: string
}

export type TimelineOpResult = {
  document?: TimelineDocument
  selection?: TimelineSelection
  clipboard?: TimelineClipboard | null
}

/**
 * Per-track transition policy. Omit fields for sensible defaults.
 * Host apps fully configure duration / overlap — core does not hard-wire editor UX.
 */
export type TrackTransitionConfig = {
  /** Default duration (seconds) when applying a transition. Default 0.5 */
  defaultDuration?: number
  /** Max fraction of each clip that may overlap (0–1). Default 0.5 */
  maxOverlapRatio?: number
  /**
   * When adjacent clips overlap, auto-link a transition from the geometric overlap.
   * Default true. Set false to require explicit applyTransition from the host.
   */
  autoLink?: boolean
  /** Type used when auto-linking a new overlap. Default "crossfade" */
  defaultType?: TransitionType
}

/** At most one config object per track; clips inherit. */
export type TrackConfig = {
  operations?: Partial<TimelineOperations>
  locked?: boolean
  acceptMediaTypes?: MediaType[]
  transitions?: TrackTransitionConfig
}

export type TimelineClip = {
  id: string
  mediaId: string
  trackId: string
  name: string
  type: MediaType
  path: string
  start: number
  duration: number
  mediaIn: number
  sourceDuration: number
  color: string
  layout?: ClipLayout
  sourceWidth?: number
  sourceHeight?: number
  fadeIn?: number
  fadeOut?: number
  volume?: number
  audioFadeIn?: number
  audioFadeOut?: number
  transitionOut?: ClipTransitionOut
  /** Host passthrough — core does not interpret. */
  mask?: { type: "circle" }
  layoutBeforeMask?: ClipLayout
  eq?: {
    contrast?: number
    brightness?: number
    saturation?: number
    gamma?: number
  }
}

export type TimelineTrack = {
  id: string
  name: string
  type: "video" | "audio"
  /** Max one config per track; omit to inherit timeline defaults. */
  config?: TrackConfig
}

export type TimelineDocument = {
  schemaVersion: 1
  fps: number
  tracks: TimelineTrack[]
  clips: TimelineClip[]
}

export type TimelineSelection = {
  clipIds: string[]
  transitionId?: string | null
}

export type TimelineClipboard = {
  clips: TimelineClip[]
  /** Min start of copied clips (for relative paste). */
  originStart: number
}

export function createEmptyDocument(fps = 30): TimelineDocument {
  return {
    schemaVersion: 1,
    fps,
    tracks: [
      { id: "v1", name: "V1", type: "video" },
      { id: "a1", name: "A1", type: "audio" },
    ],
    clips: [],
  }
}
