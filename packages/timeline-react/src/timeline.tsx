import { TimelineRoot } from "./root"
import { TimelineHotkeys } from "./hotkeys"
import {
  TimelineClip,
  TimelineLane,
  TimelinePlayhead,
  TimelineRuler,
  TimelineToolbar,
  TimelineTrack,
  TimelineTrackHeader,
  TimelineTrackList,
  TimelineViewport,
} from "./parts"

/** Radix-style compound components. */
export const Timeline = {
  Root: TimelineRoot,
  Hotkeys: TimelineHotkeys,
  Viewport: TimelineViewport,
  Ruler: TimelineRuler,
  Playhead: TimelinePlayhead,
  TrackList: TimelineTrackList,
  Track: TimelineTrack,
  TrackHeader: TimelineTrackHeader,
  Lane: TimelineLane,
  Clip: TimelineClip,
  Toolbar: TimelineToolbar,
}
