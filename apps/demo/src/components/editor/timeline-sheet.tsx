import { useMemo, useRef, type PointerEvent as ReactPointerEvent } from "react"
import {
  Timeline,
  clipsOnTrack,
  useIsPlaying,
  usePlaybackClock,
  usePlaybackTime,
  useTimeline,
  useTimelineInteraction,
  formatTimecode,
  computeTimelineDuration,
} from "@media-timeline/timeline-react"

import "./timeline-sheet.css"

const HEADER_WIDTH = 72

/**
 * Alternate host skin: Timeline.* primitives + host CSS only.
 * Drag/move/selection/hotkeys come from the library (WYSIWYG).
 */
export function TimelineSheet() {
  const { document, pixelsPerSecond, setPixelsPerSecond, can, run } =
    useTimeline()
  const { displayClips, isDragging } = useTimelineInteraction()
  const playback = usePlaybackClock()
  const time = usePlaybackTime()
  const playing = useIsPlaying()
  const scrollRef = useRef<HTMLDivElement>(null)

  const duration = useMemo(
    () => computeTimelineDuration(document.clips),
    [document.clips]
  )
  const timelineWidth = Math.max(duration * pixelsPerSecond, 640)
  const ticks = useMemo(() => {
    const step = pixelsPerSecond < 28 ? 5 : pixelsPerSecond < 64 ? 2 : 1
    const out: number[] = []
    for (let t = 0; t <= duration + 1e-6; t += step) out.push(t)
    return out
  }, [duration, pixelsPerSecond])

  function seekFromClientX(clientX: number) {
    const el = scrollRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const x = clientX - rect.left + el.scrollLeft - HEADER_WIDTH
    playback.seek(Math.max(0, x / pixelsPerSecond))
  }

  function onRulerPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return
    event.preventDefault()
    seekFromClientX(event.clientX)
    const onMove = (e: PointerEvent) => seekFromClientX(e.clientX)
    const onUp = () => {
      window.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerup", onUp)
    }
    window.addEventListener("pointermove", onMove)
    window.addEventListener("pointerup", onUp)
  }

  return (
    <div
      className="timeline-skin-sheet"
      style={{ ["--timeline-track-label-width" as string]: `${HEADER_WIDTH}px` }}
      data-dragging={isDragging ? "" : undefined}
    >
      <Timeline.Toolbar>
        <button
          type="button"
          onClick={() => (playing ? playback.pause() : playback.play())}
        >
          {playing ? "Pause" : "Play"}
        </button>
        <button
          type="button"
          disabled={!can("split-at-playhead")}
          onClick={() => run("split-at-playhead")}
        >
          Split
        </button>
        <button
          type="button"
          disabled={!can("delete-selection")}
          onClick={() => run("delete-selection")}
        >
          Delete
        </button>
        <button
          type="button"
          onClick={() =>
            setPixelsPerSecond(Math.max(16, pixelsPerSecond - 8))
          }
        >
          −
        </button>
        <button
          type="button"
          onClick={() =>
            setPixelsPerSecond(Math.min(120, pixelsPerSecond + 8))
          }
        >
          +
        </button>
        <span className="sheet-meta">
          {formatTimecode(time)} · {Math.round(pixelsPerSecond)}px/s ·
          primitives skin
        </span>
      </Timeline.Toolbar>

      <div ref={scrollRef} className="sheet-scroll">
        <Timeline.Viewport
          style={{ ["--sheet-pps" as string]: `${pixelsPerSecond}px` }}
        >
          <Timeline.Ruler onPointerDown={onRulerPointerDown}>
            <div className="sheet-ruler-gutter" />
            <div className="sheet-ruler-scale" style={{ width: timelineWidth }}>
              {ticks.map((t) => (
                <div
                  key={t}
                  className="sheet-tick"
                  style={{ left: t * pixelsPerSecond }}
                >
                  <span>{formatTimecode(t).slice(0, 5)}</span>
                  <i />
                </div>
              ))}
            </div>
          </Timeline.Ruler>

          <Timeline.Playhead />

          <Timeline.TrackList style={{ width: HEADER_WIDTH + timelineWidth }}>
            {document.tracks.map((track) => (
              <Timeline.Track key={track.id} trackId={track.id}>
                <Timeline.TrackHeader>{track.name}</Timeline.TrackHeader>
                <Timeline.Lane style={{ width: timelineWidth }}>
                  {clipsOnTrack(displayClips, track.id).map((clip) => (
                    <Timeline.Clip key={clip.id} clipId={clip.id} asChild>
                      <div>{clip.name}</div>
                    </Timeline.Clip>
                  ))}
                </Timeline.Lane>
              </Timeline.Track>
            ))}
          </Timeline.TrackList>
        </Timeline.Viewport>
      </div>

      <div className="sheet-note">
        Unstyled Timeline.* primitives — host CSS only. Drag is library WYSIWYG.
      </div>
    </div>
  )
}
