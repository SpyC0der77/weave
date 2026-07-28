export type {
  MediaType,
  MediaItem,
  MediaSpriteSheet,
  ClipLayout,
  TimelineOperations,
  TimelineOpContext,
  TimelineOpResult,
  TrackTransitionConfig,
  TrackConfig,
  TimelineClip,
  TimelineTrack,
  TimelineDocument,
  TimelineSelection,
  TimelineClipboard,
} from "./types"
export { createEmptyDocument } from "./types"

export {
  TIMELINE_FPS,
  FRAME_DURATION,
  snapToFrame,
  snapToNearest,
  snapClipStart,
  formatTimecode,
  formatDuration,
} from "./snap"

export {
  MIN_CLIP_DURATION,
  clipPlacementCollides,
  resolveRigidGroupPlacement,
  resolveMovePlacement,
  resolveNonOverlappingStart,
  resolveLeftTrim,
  resolveRightTrim,
  canSplitClipAtTime,
  splitClipAtTime,
} from "./placement"
export type { MovePlacementResult } from "./placement"

export {
  TRANSITION_DRAG_MIME,
  DEFAULT_FADE_DURATION,
  MAX_FADE_DURATION,
  DEFAULT_CROSSFADE_DURATION,
  DEFAULT_MAX_OVERLAP_RATIO,
  resolveTransitionConfig,
  transitionConfigForTrackId,
  WIPE_DIRECTIONS,
  CLOCK_WIPE_DIRECTIONS,
  DEFAULT_WIPE_DIRECTION,
  DEFAULT_CLOCK_WIPE_DIRECTION,
  CROSSFADE_TRANSITION,
  SLIDE_TRANSITION,
  WIPE_TRANSITION,
  SMOOTH_WIPE_TRANSITION,
  IRIS_TRANSITION,
  CLOCK_WIPE_TRANSITION,
  TRANSITION_GALLERY,
  isTransitionType,
  normalizeTransitionType,
  usesWipeDirection,
  usesClockDirection,
  usesTransitionDirection,
  usesTransitionEase,
  transitionEaseEnabled,
  transitionLabel,
  setTransitionDragData,
  getTransitionDragPayload,
  isTransitionDrag,
  normalizeWipeDirection,
  normalizeClockWipeDirection,
  normalizeTransitionDirection,
  allowedOverlapBetween,
  potentialCrossfadeOverlap,
  reconcileTransitions,
  clearTransitionsInvolving,
  findTransitionJunction,
  applyTransition,
  applyCrossfade,
  updateCrossfadeDuration,
  replaceTransitionType,
  updateTransitionDirection,
  updateTransitionEase,
  removeCrossfade,
  effectiveClipFades,
} from "./transitions"
export type {
  TransitionType,
  WipeDirection,
  ClockWipeDirection,
  TransitionDirection,
  TransitionDragPayload,
  ClipTransitionOut,
  TransitionGalleryItem,
  ResolvedTransitionConfig,
} from "./transitions"

export {
  MAX_VIDEO_TRACKS,
  MAX_AUDIO_TRACKS,
  DEFAULT_TRACKS,
  MIN_TIMELINE_DURATION,
  createDefaultTracks,
  countTracksByType,
  canAddVideoTrack,
  canAddAudioTrack,
  canRemoveTrack,
  renumberTracks,
  remapClipTrackIds,
  removeTrack,
  appendVideoTrack,
  appendAudioTrack,
  insertTrackAfter,
  tracksFromCompositionLayers,
  clipColorFor,
  clipDisplayName,
  computeContentDuration,
  computeTimelineDuration,
  defaultTrackIdFor,
} from "./tracks"

export { copySelection, cutSelection, pasteAt } from "./clipboard"

export {
  resolveCompatibleTrackId,
  applyClipMoves,
  mergeClipPreviews,
  computeMovePreviews,
} from "./moves"
export type { ClipMove, ClipPreview, MoveDragSession } from "./moves"

export {
  createBuiltinOperations,
  buildOpContext,
  runCommand,
  resolveOperation,
} from "./commands"
export type { BuiltinCommand } from "./commands"

export {
  serializeDocument,
  parseDocument,
  documentToJson,
  documentFromJson,
} from "./serialize"
export type { ParseDocumentResult } from "./serialize"
