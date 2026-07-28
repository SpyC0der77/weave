export { Timeline } from "./timeline"
export {
  TimelineRoot,
  useTimeline,
  useTimelineOptional,
} from "./root"
export type {
  TimelineRootProps,
  TimelineRootHandle,
  TimelineContextValue,
} from "./root"
export { TimelineHotkeys } from "./hotkeys"
export type { HotkeyMap } from "./hotkeys"
export {
  TimelineViewport,
  TimelineRuler,
  TimelinePlayhead,
  TimelineTrackList,
  TimelineTrack,
  TimelineTrackHeader,
  TimelineLane,
  TimelineClip,
  TimelineToolbar,
} from "./parts"
export {
  TimelineInteractionProvider,
  useTimelineInteraction,
  useTimelineInteractionOptional,
  clipsOnTrack,
} from "./interaction"
export type { TimelineInteractionContextValue } from "./interaction"
export {
  createPlaybackClock,
  PlaybackClockProvider,
  PlaybackClockContext,
  usePlaybackClock,
  usePlaybackClockOptional,
  usePlaybackTime,
  useIsPlaying,
  usePlaybackClockInstance,
} from "./playback-clock"
export type { PlaybackClock } from "./playback-clock"
export { ClipFilmstrip } from "./filmstrip"
export { Slot, composeEventHandlers, renderWithSlot } from "./slot"
export type { WithAsChild } from "./slot"
export { MEDIA_DRAG_MIME, getMediaDragId } from "./media-drag"

// Re-export core for convenience
export * from "@media-timeline/timeline-core"
