import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type DragEvent,
  type PointerEvent as ReactPointerEvent,
} from "react"
import { flushSync } from "react-dom"
import {
  ClipboardPaste,
  Copy,
  Film,
  Image,
  Music2,
  Scissors,
  Trash2,
  ZoomIn,
  ZoomOut,
} from "lucide-react"
import { useTimeline } from "@media-timeline/timeline-react"

import { Button } from "@/components/ui/button"
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuTrigger,
} from "@/components/ui/context-menu"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Separator } from "@/components/ui/separator"
import { Slider } from "@/components/ui/slider"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { getMediaDragId, MEDIA_DRAG_MIME } from "@/lib/media-drag"
import { cn } from "@/lib/utils"

import {
  resolveLeftTrim,
  resolveRightTrim,
  resolveMovePlacement,
  resolveRigidGroupPlacement,
  canSplitClipAtTime,
} from "./clip-placement"
import { ClipFilmstrip } from "./clip-filmstrip"
import { TransitionOverlapControl } from "./crossfade-overlap-control"
import { usePlaybackClock } from "./playback-clock"
import { snapClipStart, snapToFrame } from "./timeline-snap"
import {
  findTransitionJunction,
  getTransitionDragPayload,
  isTransitionDrag,
} from "./transitions"
import type { MediaSpriteSheet, TimelineClip, TimelineTrack } from "./types"
import { formatTimecode } from "./utils"

export type TimelineViewProps = {
  tracks: TimelineTrack[]
  clips: TimelineClip[]
  duration: number
  selectedClipIds: string[]
  selectedTransitionId: string | null
  pixelsPerSecond: number
  /** Filmstrip sprites keyed by media path (e.g. media/clip.mp4). */
  spritesByPath?: Map<string, MediaSpriteSheet>
  /** Still thumbs for image clips (repeated filmstrip). */
  thumbsByPath?: Map<string, string>
  /** Optional width/height aspect for image stills. */
  aspectsByPath?: Map<string, number>
  onSelectClips: (ids: string[]) => void
  onSelectTransition: (fromClipId: string | null) => void
  /** Absolute zoom in pixels-per-second (clamped by the parent). */
  onZoomChange: (pixelsPerSecond: number) => void
  onDropMedia: (payload: {
    mediaId: string
    trackId: string
    start: number
  }) => void
  onDropTransition: (payload: {
    type: import("./transitions").TransitionType
    duration: number
    direction?: import("./transitions").TransitionDirection
    trackId: string
    time: number
  }) => void
  onRemoveTransition: (fromClipId: string) => void
  onMoveClips: (
    moves: Array<{
      clipId: string
      trackId: string
      start: number
    }>,
    options?: {
      /** Insert a new track under this id, then place moves on the new track. */
      stackUnderTrackId?: string
    }
  ) => void
  onTrimClip: (payload: {
    clipId: string
    start: number
    duration: number
    mediaIn: number
  }) => void
  onDeleteClips: (clipIds: string[]) => void
  onSplitClip: () => void
  onAddVideoTrack?: () => void
  onAddAudioTrack?: () => void
  onDeleteTrack?: (trackId: string) => void
  canAddVideoTrack?: boolean
  canAddAudioTrack?: boolean
  canDeleteTrack?: (trackId: string) => boolean
  resolveTrackId: (
    mediaType: TimelineClip["type"],
    trackId: string
  ) => string
}

const TRACK_HEIGHT = 72
const RULER_HEIGHT = 28
const LABEL_WIDTH = 64
const MIN_PIXELS_PER_SECOND = 16
const MAX_PIXELS_PER_SECOND = 120
const ZOOM_STEP = 8
/** Clip bar inset from track (top-1 + bottom-1). */
const CLIP_VERTICAL_INSET = 8
const CLIP_HEIGHT = TRACK_HEIGHT - CLIP_VERTICAL_INSET
/** Title row above the filmstrip inside a clip. */
const CLIP_TITLE_HEIGHT = 16
const CLIP_FILMSTRIP_HEIGHT = CLIP_HEIGHT - CLIP_TITLE_HEIGHT
/** Pointer travel before empty-space drag becomes a marquee. */
const MARQUEE_THRESHOLD_PX = 4

type MoveDrag = {
  kind: "move"
  /** Clip under the pointer (defines snap / track delta). */
  clipId: string
  movingIds: string[]
  origins: Record<string, { start: number; trackId: string }>
  originTrackId: string
  pointerOffsetX: number
}

type TrimDrag = {
  kind: "trim-left" | "trim-right"
  clipId: string
  origin: TimelineClip
}

type DragState = MoveDrag | TrimDrag

type ClipPreview = {
  clipId: string
  start: number
  trackId: string
  duration: number
  mediaIn: number
  /** When set, commit inserts a track under this id for the move. */
  stackUnderTrackId?: string
}

type MarqueeState = {
  originClientX: number
  originClientY: number
  clientX: number
  clientY: number
  additive: boolean
  active: boolean
}

export function TimelineView({
  tracks,
  clips,
  duration,
  selectedClipIds,
  selectedTransitionId,
  pixelsPerSecond,
  spritesByPath,
  thumbsByPath,
  aspectsByPath,
  onSelectClips,
  onSelectTransition,
  onZoomChange,
  onDropMedia,
  onDropTransition,
  onRemoveTransition,
  onMoveClips,
  onTrimClip,
  onDeleteClips,
  onSplitClip,
  onAddVideoTrack,
  onAddAudioTrack,
  onDeleteTrack,
  canAddVideoTrack = true,
  canAddAudioTrack = true,
  canDeleteTrack,
  resolveTrackId,
}: TimelineViewProps) {
  const { can, run } = useTimeline()
  const runRef = useRef(run)
  runRef.current = run
  const playback = usePlaybackClock()
  const trackAreaRef = useRef<HTMLDivElement>(null)
  const scrollRootRef = useRef<HTMLDivElement>(null)
  const rulerPlayheadRef = useRef<HTMLDivElement>(null)
  const trackPlayheadRef = useRef<HTMLDivElement>(null)
  const pixelsPerSecondRef = useRef(pixelsPerSecond)
  const onZoomChangeRef = useRef(onZoomChange)
  const [dropTargetTrackId, setDropTargetTrackId] = useState<string | null>(
    null
  )
  const [transitionDropHint, setTransitionDropHint] = useState<{
    trackId: string
    time: number
  } | null>(null)
  const [drag, setDrag] = useState<DragState | null>(null)
  const [previews, setPreviews] = useState<ClipPreview[] | null>(null)
  /** Playhead scrubbing — only while dragging on the time ruler. */
  const [scrubbing, setScrubbing] = useState(false)
  const [marquee, setMarquee] = useState<MarqueeState | null>(null)

  const dragRef = useRef(drag)
  const previewsRef = useRef(previews)
  const clipsRef = useRef(clips)
  const resolveTrackIdRef = useRef(resolveTrackId)
  const onMoveClipsRef = useRef(onMoveClips)
  const onTrimClipRef = useRef(onTrimClip)
  const onSelectClipsRef = useRef(onSelectClips)
  const durationRef = useRef(duration)
  const selectedClipIdsRef = useRef(selectedClipIds)
  const marqueeRef = useRef(marquee)

  const syncPlayheadDom = (time: number, pps: number) => {
    if (rulerPlayheadRef.current) {
      rulerPlayheadRef.current.style.left = `${time * pps}px`
    }
    if (trackPlayheadRef.current) {
      trackPlayheadRef.current.style.left = `${LABEL_WIDTH + time * pps}px`
    }
  }

  useEffect(() => {
    pixelsPerSecondRef.current = pixelsPerSecond
    syncPlayheadDom(playback.getTime(), pixelsPerSecond)
  }, [playback, pixelsPerSecond])

  useEffect(() => {
    onZoomChangeRef.current = onZoomChange
  }, [onZoomChange])

  // Ctrl/Cmd + wheel zooms the timeline (non-passive so we can prevent browser zoom).
  useEffect(() => {
    const node = scrollRootRef.current
    if (!node) return

    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return
      event.preventDefault()
      const current = pixelsPerSecondRef.current
      // deltaY > 0 → zoom out; scale step with wheel intensity.
      const steps = Math.max(1, Math.round(Math.abs(event.deltaY) / 40))
      const delta =
        (event.deltaY > 0 ? -ZOOM_STEP : ZOOM_STEP) * steps
      const next = Math.min(
        MAX_PIXELS_PER_SECOND,
        Math.max(MIN_PIXELS_PER_SECOND, current + delta)
      )
      if (next !== current) onZoomChangeRef.current(next)
    }

    node.addEventListener("wheel", onWheel, { passive: false })
    return () => node.removeEventListener("wheel", onWheel)
  }, [])

  useEffect(() => {
    return playback.subscribe(() => {
      syncPlayheadDom(playback.getTime(), pixelsPerSecondRef.current)
    })
  }, [playback])

  useEffect(() => {
    dragRef.current = drag
    previewsRef.current = previews
    clipsRef.current = clips
    resolveTrackIdRef.current = resolveTrackId
    onMoveClipsRef.current = onMoveClips
    onTrimClipRef.current = onTrimClip
    onSelectClipsRef.current = onSelectClips
    durationRef.current = duration
    selectedClipIdsRef.current = selectedClipIds
    marqueeRef.current = marquee
  }, [
    clips,
    drag,
    duration,
    marquee,
    onMoveClips,
    onSelectClips,
    onTrimClip,
    previews,
    resolveTrackId,
    selectedClipIds,
  ])

  const selectedClipIdSet = useMemo(
    () => new Set(selectedClipIds),
    [selectedClipIds]
  )
  const selectedClipId =
    selectedClipIds.length === 1 ? selectedClipIds[0]! : null

  const timelineWidth = Math.max(duration * pixelsPerSecond, 400)

  const ticks = useMemo(() => {
    const step = pixelsPerSecond >= 48 ? 1 : pixelsPerSecond >= 24 ? 2 : 5
    const result: number[] = []
    for (let t = 0; t <= duration; t += step) {
      result.push(t)
    }
    return result
  }, [duration, pixelsPerSecond])

  const displayClips = useMemo(() => {
    if (!previews || previews.length === 0) return clips
    const byId = new Map(previews.map((p) => [p.clipId, p]))
    return clips.map((clip) => {
      const preview = byId.get(clip.id)
      return preview
        ? {
            ...clip,
            start: preview.start,
            trackId: preview.trackId,
            duration: preview.duration,
            mediaIn: preview.mediaIn,
          }
        : clip
    })
  }, [clips, previews])

  function timeFromClientX(clientX: number): number {
    const el = trackAreaRef.current
    if (!el) return 0
    const rect = el.getBoundingClientRect()
    const x = clientX - rect.left + el.scrollLeft - LABEL_WIDTH
    return Math.max(0, x / pixelsPerSecond)
  }

  function trackIdFromClientY(clientY: number): string | null {
    const el = trackAreaRef.current
    if (!el) return null
    const rect = el.getBoundingClientRect()
    const y = clientY - rect.top + el.scrollTop - RULER_HEIGHT
    if (y < 0) return tracks[0]?.id ?? null
    const index = Math.min(
      tracks.length - 1,
      Math.max(0, Math.floor(y / TRACK_HEIGHT))
    )
    return tracks[index]?.id ?? null
  }

  function handleSeekFromPointer(clientX: number) {
    playback.seek(Math.min(snapToFrame(timeFromClientX(clientX)), duration))
  }

  function beginRulerScrub(event: ReactPointerEvent<HTMLElement>) {
    if (event.button !== 0) return
    if (drag || marquee) return
    event.stopPropagation()
    event.preventDefault()
    setScrubbing(true)
    handleSeekFromPointer(event.clientX)
    onSelectClips([])
    onSelectTransition(null)
  }

  function shiftTrackId(
    mediaType: TimelineClip["type"],
    originTrackId: string,
    trackDelta: number
  ): string {
    const kind = mediaType === "audio" ? "audio" : "video"
    const lane = tracks.filter((t) => t.type === kind)
    const from = lane.findIndex((t) => t.id === originTrackId)
    if (from < 0 || lane.length === 0) {
      return resolveTrackIdRef.current(mediaType, originTrackId)
    }
    const to = Math.min(lane.length - 1, Math.max(0, from + trackDelta))
    return lane[to]!.id
  }

  function clipsInMarquee(state: MarqueeState): string[] {
    const el = trackAreaRef.current
    if (!el) return []
    const rect = el.getBoundingClientRect()
    const toLocal = (clientX: number, clientY: number) => {
      const x = clientX - rect.left + el.scrollLeft - LABEL_WIDTH
      const y = clientY - rect.top + el.scrollTop - RULER_HEIGHT
      return { x, y }
    }
    const a = toLocal(state.originClientX, state.originClientY)
    const b = toLocal(state.clientX, state.clientY)
    const left = Math.min(a.x, b.x)
    const right = Math.max(a.x, b.x)
    const top = Math.min(a.y, b.y)
    const bottom = Math.max(a.y, b.y)
    const t0 = left / pixelsPerSecond
    const t1 = right / pixelsPerSecond
    const track0 = Math.min(
      tracks.length - 1,
      Math.max(0, Math.floor(top / TRACK_HEIGHT))
    )
    const track1 = Math.min(
      tracks.length - 1,
      Math.max(0, Math.floor(bottom / TRACK_HEIGHT))
    )
    const lo = Math.min(track0, track1)
    const hi = Math.max(track0, track1)

    return clips
      .filter((clip) => {
        const trackIndex = tracks.findIndex((t) => t.id === clip.trackId)
        if (trackIndex < lo || trackIndex > hi) return false
        const c0 = clip.start
        const c1 = clip.start + clip.duration
        return c0 < t1 && t0 < c1
      })
      .map((clip) => clip.id)
  }

  function beginMarquee(event: ReactPointerEvent<HTMLElement>) {
    if (event.button !== 0) return
    if (drag || scrubbing) return
    if ((event.target as HTMLElement).closest("[data-clip]")) return
    if ((event.target as HTMLElement).closest("[data-transition]")) return
    // Ignore clicks on track labels / sticky chrome.
    if ((event.target as HTMLElement).closest("[data-track-label]")) return
    event.preventDefault()
    setMarquee({
      originClientX: event.clientX,
      originClientY: event.clientY,
      clientX: event.clientX,
      clientY: event.clientY,
      additive: event.metaKey || event.ctrlKey || event.shiftKey,
      active: false,
    })
  }

  // Scrub the playhead while dragging on the timestamp ruler only.
  useEffect(() => {
    if (!scrubbing) return

    const onMove = (event: PointerEvent) => {
      playback.seek(
        Math.min(
          snapToFrame(timeFromClientX(event.clientX)),
          durationRef.current
        )
      )
    }
    const onUp = () => setScrubbing(false)

    window.addEventListener("pointermove", onMove)
    window.addEventListener("pointerup", onUp)
    window.addEventListener("pointercancel", onUp)
    return () => {
      window.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerup", onUp)
      window.removeEventListener("pointercancel", onUp)
    }
  }, [playback, scrubbing])

  // Rubber-band select on empty timeline space.
  useEffect(() => {
    if (!marquee) return

    const onMove = (event: PointerEvent) => {
      const current = marqueeRef.current
      if (!current) return
      const dx = event.clientX - current.originClientX
      const dy = event.clientY - current.originClientY
      const active =
        current.active ||
        Math.hypot(dx, dy) >= MARQUEE_THRESHOLD_PX
      const next: MarqueeState = {
        ...current,
        clientX: event.clientX,
        clientY: event.clientY,
        active,
      }
      marqueeRef.current = next
      setMarquee(next)
    }

    const onUp = () => {
      const current = marqueeRef.current
      setMarquee(null)
      marqueeRef.current = null
      if (!current) return

      if (current.active) {
        const hit = clipsInMarquee(current)
        if (current.additive) {
          const merged = new Set(selectedClipIdsRef.current)
          for (const id of hit) merged.add(id)
          onSelectClipsRef.current([...merged])
        } else {
          onSelectClipsRef.current(hit)
        }
        onSelectTransition(null)
        return
      }

      // Plain click on empty space: seek + clear selection.
      handleSeekFromPointer(current.originClientX)
      if (!current.additive) {
        onSelectClipsRef.current([])
        onSelectTransition(null)
      }
    }

    window.addEventListener("pointermove", onMove)
    window.addEventListener("pointerup", onUp)
    window.addEventListener("pointercancel", onUp)
    return () => {
      window.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerup", onUp)
      window.removeEventListener("pointercancel", onUp)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- marquee session
  }, [marquee, pixelsPerSecond, tracks, clips])

  function isMediaDrag(event: DragEvent): boolean {
    return Array.from(event.dataTransfer.types).includes(MEDIA_DRAG_MIME)
  }

  function handleTrackDragOver(event: DragEvent, trackId: string) {
    if (isTransitionDrag(event)) {
      event.preventDefault()
      event.dataTransfer.dropEffect = "copy"
      const time = snapToFrame(timeFromClientX(event.clientX))
      setDropTargetTrackId(trackId)
      setTransitionDropHint({ trackId, time })
      return
    }
    if (!isMediaDrag(event)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = "copy"
    setDropTargetTrackId(trackId)
    setTransitionDropHint(null)
  }

  function handleTrackDrop(event: DragEvent, trackId: string) {
    event.preventDefault()
    setDropTargetTrackId(null)
    setTransitionDropHint(null)

    const transition = getTransitionDragPayload(event)
    if (transition) {
      onDropTransition({
        type: transition.type,
        duration: transition.duration,
        direction: transition.direction,
        trackId,
        time: snapToFrame(timeFromClientX(event.clientX)),
      })
      return
    }

    const mediaId = getMediaDragId(event)
    if (!mediaId) return
    onDropMedia({
      mediaId,
      trackId,
      start: snapToFrame(timeFromClientX(event.clientX)),
    })
  }

  function beginMoveDrag(
    event: ReactPointerEvent<HTMLElement>,
    clip: TimelineClip
  ) {
    if (event.button !== 0) return
    event.stopPropagation()
    event.preventDefault()

    const toggle = event.metaKey || event.ctrlKey
    let nextIds: string[]
    if (toggle) {
      nextIds = selectedClipIds.includes(clip.id)
        ? selectedClipIds.filter((id) => id !== clip.id)
        : [...selectedClipIds, clip.id]
      onSelectClips(nextIds)
      onSelectTransition(null)
      // Toggle-deselect: no drag.
      if (!nextIds.includes(clip.id)) return
    } else if (selectedClipIds.includes(clip.id)) {
      nextIds = selectedClipIds
      onSelectTransition(null)
    } else {
      nextIds = [clip.id]
      onSelectClips(nextIds)
      onSelectTransition(null)
    }

    const movingIds = nextIds.filter((id) =>
      clips.some((c) => c.id === id)
    )
    if (movingIds.length === 0) return

    const origins: MoveDrag["origins"] = {}
    for (const id of movingIds) {
      const c = clips.find((clipItem) => clipItem.id === id)
      if (!c) continue
      origins[id] = { start: c.start, trackId: c.trackId }
    }

    const el = trackAreaRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const clipLeft =
      LABEL_WIDTH + clip.start * pixelsPerSecond - el.scrollLeft + rect.left

    setDrag({
      kind: "move",
      clipId: clip.id,
      movingIds,
      origins,
      originTrackId: clip.trackId,
      pointerOffsetX: event.clientX - clipLeft,
    })
    setPreviews(
      movingIds.map((id) => {
        const c = clips.find((clipItem) => clipItem.id === id)!
        return {
          clipId: id,
          start: c.start,
          trackId: c.trackId,
          duration: c.duration,
          mediaIn: c.mediaIn,
        }
      })
    )
  }

  function beginTrimDrag(
    event: ReactPointerEvent<HTMLElement>,
    clip: TimelineClip,
    edge: "trim-left" | "trim-right"
  ) {
    if (event.button !== 0) return
    event.stopPropagation()
    event.preventDefault()
    onSelectClips([clip.id])
    onSelectTransition(null)
    setDrag({
      kind: edge,
      clipId: clip.id,
      origin: { ...clip },
    })
    setPreviews([
      {
        clipId: clip.id,
        start: clip.start,
        trackId: clip.trackId,
        duration: clip.duration,
        mediaIn: clip.mediaIn,
      },
    ])
  }

  // Keep drag alive for as long as the mouse is down — even if the clip snaps
  // away from the cursor or the pointer leaves the timeline.
  useEffect(() => {
    if (!drag) return

    const computePreviews = (
      clientX: number,
      clientY: number
    ): ClipPreview[] | null => {
      const active = dragRef.current
      if (!active) return null
      const allClips = clipsRef.current

      if (active.kind === "move") {
        const anchor = allClips.find((c) => c.id === active.clipId)
        if (!anchor) return null
        const el = trackAreaRef.current
        if (!el) return null
        const rect = el.getBoundingClientRect()
        const x =
          clientX -
          rect.left +
          el.scrollLeft -
          LABEL_WIDTH -
          active.pointerOffsetX
        const rawStart = Math.max(0, x / pixelsPerSecond)
        const movingSet = new Set(active.movingIds)
        const edgeTimes = allClips
          .filter((c) => !movingSet.has(c.id))
          .flatMap((c) => [c.start, c.start + c.duration])
        const snappedStart = snapClipStart({
          rawStart,
          duration: anchor.duration,
          currentTime: playback.getTime(),
          edgeTimes,
          pixelsPerSecond,
        })
        const originStart = active.origins[active.clipId]?.start ?? anchor.start
        const rawTrackId =
          trackIdFromClientY(clientY) ?? active.originTrackId
        const desiredTrackId = resolveTrackIdRef.current(
          anchor.type,
          rawTrackId
        )

        // Single-clip moves: place when legal, stack onto a new track under
        // the drop target when overlap is too deep for a fade, else snap.
        if (active.movingIds.length === 1) {
          const placement = resolveMovePlacement(
            allClips,
            active.clipId,
            desiredTrackId,
            anchor.duration,
            snappedStart,
            tracks
          )
          if (placement.kind === "stack") {
            return [
              {
                clipId: active.clipId,
                start: placement.start,
                trackId: desiredTrackId,
                duration: anchor.duration,
                mediaIn: anchor.mediaIn,
                stackUnderTrackId: placement.underTrackId,
              },
            ]
          }
          return [
            {
              clipId: active.clipId,
              start: placement.start,
              trackId: placement.trackId,
              duration: anchor.duration,
              mediaIn: anchor.mediaIn,
            },
          ]
        }

        // Multi-clip: rigid translation from the pointer (not per-anchor slot
        // search). Slot search ignores sibling movers and can yield a delta
        // that the group then rejects — which felt like "can't move left".
        const kind = anchor.type === "audio" ? "audio" : "video"
        const lane = tracks.filter((t) => t.type === kind)
        const originLaneIdx = lane.findIndex(
          (t) =>
            t.id ===
            (active.origins[active.clipId]?.trackId ?? active.originTrackId)
        )
        const desireLaneIdx = lane.findIndex((t) => t.id === desiredTrackId)
        const trackDelta =
          originLaneIdx >= 0 && desireLaneIdx >= 0
            ? desireLaneIdx - originLaneIdx
            : 0

        const moving = active.movingIds
          .map((id) => {
            const c = allClips.find((clip) => clip.id === id)
            const origin = active.origins[id]
            if (!c || !origin) return null
            return {
              clipId: id,
              originStart: origin.start,
              originTrackId: origin.trackId,
              duration: c.duration,
              mediaType: c.type,
            }
          })
          .filter((m): m is NonNullable<typeof m> => m != null)

        const groupDelta = snappedStart - originStart

        const placements = resolveRigidGroupPlacement(
          allClips,
          moving,
          groupDelta,
          (mediaType, originTrackId, delta) =>
            shiftTrackId(mediaType, originTrackId, delta),
          trackDelta,
          active.clipId,
          tracks
        )

        return placements.map((p) => {
          const c = allClips.find((clip) => clip.id === p.clipId)!
          return {
            clipId: p.clipId,
            start: p.start,
            trackId: p.trackId,
            duration: c.duration,
            mediaIn: c.mediaIn,
          }
        })
      }

      const origin = active.origin
      if (active.kind === "trim-left") {
        const trimmed = resolveLeftTrim(
          allClips,
          origin,
          snapToFrame(timeFromClientX(clientX)),
          tracks
        )
        return [
          {
            clipId: origin.id,
            start: trimmed.start,
            trackId: origin.trackId,
            duration: trimmed.duration,
            mediaIn: trimmed.mediaIn,
          },
        ]
      }

      const trimmed = resolveRightTrim(
        allClips,
        origin,
        snapToFrame(timeFromClientX(clientX)),
        tracks
      )
      return [
        {
          clipId: origin.id,
          start: origin.start,
          trackId: origin.trackId,
          duration: trimmed.duration,
          mediaIn: origin.mediaIn,
        },
      ]
    }

    const onMove = (event: PointerEvent) => {
      const next = computePreviews(event.clientX, event.clientY)
      if (next) {
        previewsRef.current = next
        setPreviews(next)
      }
    }

    const onUp = (event: PointerEvent) => {
      const active = dragRef.current
      const final =
        computePreviews(event.clientX, event.clientY) ?? previewsRef.current
      setDrag(null)
      setPreviews(null)
      previewsRef.current = null
      if (!active || !final || final.length === 0) return

      if (active.kind === "move") {
        const stackUnderTrackId = final.find(
          (p) => p.stackUnderTrackId
        )?.stackUnderTrackId
        const moves = final
          .map((p) => {
            const original = clipsRef.current.find((c) => c.id === p.clipId)
            if (!original) return null
            if (
              !stackUnderTrackId &&
              original.trackId === p.trackId &&
              Math.abs(original.start - p.start) < 1e-6
            ) {
              return null
            }
            return {
              clipId: p.clipId,
              trackId: p.trackId,
              start: snapToFrame(p.start),
            }
          })
          .filter((m): m is NonNullable<typeof m> => m != null)
        if (moves.length > 0) {
          onMoveClipsRef.current(
            moves,
            stackUnderTrackId ? { stackUnderTrackId } : undefined
          )
        }
        return
      }

      const only = final[0]!
      onTrimClipRef.current({
        clipId: only.clipId,
        start: snapToFrame(only.start),
        duration: snapToFrame(only.duration),
        mediaIn: snapToFrame(only.mediaIn),
      })
    }

    window.addEventListener("pointermove", onMove)
    window.addEventListener("pointerup", onUp)
    window.addEventListener("pointercancel", onUp)
    return () => {
      window.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerup", onUp)
      window.removeEventListener("pointercancel", onUp)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- drag session keyed on `drag`
  }, [drag, pixelsPerSecond, tracks])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return
      }

      if (event.key === "s" || event.key === "S") {
        if (!selectedClipId) return
        const clip = clips.find((c) => c.id === selectedClipId)
        if (!canSplitClipAtTime(clip, playback.getTime())) return
        event.preventDefault()
        onSplitClip()
        return
      }

      if (event.key !== "Delete" && event.key !== "Backspace") return
      if (selectedTransitionId) {
        event.preventDefault()
        onRemoveTransition(selectedTransitionId)
        return
      }
      if (selectedClipIds.length === 0) return
      event.preventDefault()
      onDeleteClips(selectedClipIds)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [
    clips,
    onDeleteClips,
    onRemoveTransition,
    onSplitClip,
    playback,
    selectedClipId,
    selectedClipIds,
    selectedTransitionId,
  ])

  const selectedClip = selectedClipId
    ? clips.find((c) => c.id === selectedClipId)
    : null
  const splitEnabled = useSyncExternalStore(
    playback.subscribe,
    () => canSplitClipAtTime(selectedClip, playback.getTime()),
    () => false
  )

  const marqueeBox = useMemo(() => {
    if (!marquee?.active || !trackAreaRef.current) return null
    const el = trackAreaRef.current
    const rect = el.getBoundingClientRect()
    const x0 =
      marquee.originClientX - rect.left + el.scrollLeft
    const y0 =
      marquee.originClientY - rect.top + el.scrollTop
    const x1 = marquee.clientX - rect.left + el.scrollLeft
    const y1 = marquee.clientY - rect.top + el.scrollTop
    return {
      left: Math.min(x0, x1),
      top: Math.min(y0, y1),
      width: Math.abs(x1 - x0),
      height: Math.abs(y1 - y0),
    }
  }, [marquee])

  const movingIdSet = useMemo(() => {
    if (drag?.kind !== "move") return null
    return new Set(drag.movingIds)
  }, [drag])

  return (
    <div className="flex h-full min-h-0 flex-col border-t border-border bg-background">
      <div className="flex h-8 shrink-0 items-center gap-1.5 border-b border-border px-2">
        <span className="mr-auto text-xs font-medium text-muted-foreground">
          Timeline
        </span>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label="Delete selected"
                disabled={
                  selectedClipIds.length === 0 && !selectedTransitionId
                }
                onClick={() => {
                  if (selectedTransitionId) {
                    onRemoveTransition(selectedTransitionId)
                    return
                  }
                  if (selectedClipIds.length > 0) {
                    onDeleteClips(selectedClipIds)
                  }
                }}
              />
            }
          >
            <Trash2 />
          </TooltipTrigger>
          <TooltipContent>Delete (Del)</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label="Split clip"
                disabled={!splitEnabled}
                onClick={onSplitClip}
              />
            }
          >
            <Scissors />
          </TooltipTrigger>
          <TooltipContent>Split (S)</TooltipContent>
        </Tooltip>
        <Separator orientation="vertical" className="mx-1 h-3.5" />
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label="Zoom out"
                disabled={pixelsPerSecond <= MIN_PIXELS_PER_SECOND}
                onClick={() =>
                  onZoomChange(
                    Math.max(
                      MIN_PIXELS_PER_SECOND,
                      pixelsPerSecond - ZOOM_STEP
                    )
                  )
                }
              />
            }
          >
            <ZoomOut />
          </TooltipTrigger>
          <TooltipContent>Zoom out</TooltipContent>
        </Tooltip>
        <Slider
          min={MIN_PIXELS_PER_SECOND}
          max={MAX_PIXELS_PER_SECOND}
          step={1}
          value={[pixelsPerSecond]}
          onValueChange={(value) => {
            const next = Array.isArray(value) ? value[0] : value
            if (typeof next === "number") onZoomChange(next)
          }}
          className="mx-1 w-24 shrink-0 data-horizontal:w-24"
          aria-label="Timeline zoom"
        />
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label="Zoom in"
                disabled={pixelsPerSecond >= MAX_PIXELS_PER_SECOND}
                onClick={() =>
                  onZoomChange(
                    Math.min(
                      MAX_PIXELS_PER_SECOND,
                      pixelsPerSecond + ZOOM_STEP
                    )
                  )
                }
              />
            }
          >
            <ZoomIn />
          </TooltipTrigger>
          <TooltipContent>Zoom in</TooltipContent>
        </Tooltip>
      </div>

      <div ref={scrollRootRef} className="min-h-0 flex-1 overflow-hidden">
        <ScrollArea className="h-full">
        <ContextMenu>
          <ContextMenuTrigger
            render={
              <div
                ref={trackAreaRef}
                className={cn(
                  "relative select-none",
                  (drag || marquee?.active) && "cursor-crosshair",
                  drag && "cursor-grabbing"
                )}
                style={{ minWidth: LABEL_WIDTH + timelineWidth }}
                onPointerDown={beginMarquee}
                onDragLeave={() => {
                  setDropTargetTrackId(null)
                  setTransitionDropHint(null)
                }}
              />
            }
          >
          <div
            className="sticky top-0 z-40 flex border-b border-border bg-primary-foreground/90"
            style={{ height: RULER_HEIGHT }}
          >
            <div
              className="sticky left-0 z-30 flex shrink-0 items-center justify-center gap-0.5 border-r border-border bg-background px-0.5"
              style={{ width: LABEL_WIDTH }}
              onPointerDown={(event) => event.stopPropagation()}
            >
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-6 min-w-0 flex-1 px-1 text-[0.625rem] font-semibold"
                aria-label="Add video track"
                disabled={!canAddVideoTrack || !onAddVideoTrack}
                onClick={onAddVideoTrack}
              >
                +V
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-6 min-w-0 flex-1 px-1 text-[0.625rem] font-semibold"
                aria-label="Add audio track"
                disabled={!canAddAudioTrack || !onAddAudioTrack}
                onClick={onAddAudioTrack}
              >
                +A
              </Button>
            </div>
            <div
              className={cn(
                "relative cursor-ew-resize",
                scrubbing && "cursor-grabbing"
              )}
              style={{ width: timelineWidth }}
              onPointerDown={beginRulerScrub}
            >
              {ticks.map((t) => (
                <div
                  key={t}
                  className="pointer-events-none absolute top-0 flex h-full -translate-x-1/2 flex-col items-center justify-end"
                  style={{ left: t * pixelsPerSecond }}
                >
                  <span className="mb-0.5 font-mono text-[0.5625rem] text-muted-foreground">
                    {formatTimecode(t).slice(0, 5)}
                  </span>
                  <div className="h-1.5 w-px bg-border" />
                </div>
              ))}
              <div
                ref={rulerPlayheadRef}
                className="pointer-events-none absolute inset-y-0 z-10 w-px -translate-x-1/2 bg-red-500"
                style={{ left: playback.getTime() * pixelsPerSecond }}
              >
                <div className="absolute top-0 left-1/2 size-0 -translate-x-1/2 border-x-[5px] border-t-[7px] border-x-transparent border-t-red-500" />
              </div>
            </div>
          </div>

          {tracks.map((track) => {
            const trackClips = displayClips.filter(
              (c) => c.trackId === track.id
            )
            const isDropTarget = dropTargetTrackId === track.id
            return (
              <div
                key={track.id}
                className="flex border-b border-border/60"
                style={{ height: TRACK_HEIGHT }}
                onDragOver={(e) => handleTrackDragOver(e, track.id)}
                onDrop={(e) => handleTrackDrop(e, track.id)}
              >
                <ContextMenu>
                  <ContextMenuTrigger
                    render={
                      <div
                        data-track-label
                        className="sticky left-0 z-10 flex shrink-0 items-center justify-center border-r border-border bg-muted/30"
                        style={{ width: LABEL_WIDTH }}
                        onPointerDown={(event) => event.stopPropagation()}
                      />
                    }
                  >
                    <span className="font-mono text-[0.625rem] font-medium text-muted-foreground">
                      {track.name}
                    </span>
                  </ContextMenuTrigger>
                  <ContextMenuContent>
                    <ContextMenuItem
                      disabled={!can("paste")}
                      onClick={() => runRef.current("paste")}
                    >
                      <ClipboardPaste />
                      Paste
                      <ContextMenuShortcut>Ctrl+V</ContextMenuShortcut>
                    </ContextMenuItem>
                    <ContextMenuSeparator />
                    <ContextMenuItem
                      variant="destructive"
                      disabled={
                        !onDeleteTrack ||
                        (canDeleteTrack ? !canDeleteTrack(track.id) : false)
                      }
                      onClick={() => onDeleteTrack?.(track.id)}
                    >
                      <Trash2 />
                      Delete track
                    </ContextMenuItem>
                  </ContextMenuContent>
                </ContextMenu>
                <div
                  className={cn(
                    "relative bg-[repeating-linear-gradient(90deg,var(--border)_0,var(--border)_1px,transparent_1px,transparent_calc(var(--pps)*1px))]",
                    isDropTarget &&
                      "bg-primary/5 ring-1 ring-inset ring-primary/30"
                  )}
                  style={
                    {
                      width: timelineWidth,
                      "--pps": pixelsPerSecond,
                      // Nudge the 1px grid lines so they center on each second mark.
                      backgroundPosition: "-0.5px 0",
                    } as CSSProperties
                  }
                >
                  {trackClips.map((clip) => {
                    const isSelected = selectedClipIdSet.has(clip.id)
                    const isMoving = movingIdSet?.has(clip.id) ?? false
                    const isActive = isMoving || isSelected
                    const fadeOutHint = clip.fadeOut ?? 0
                    const incomingTransition = displayClips.find(
                      (c) => c.transitionOut?.toClipId === clip.id
                    )
                    const fadeInHint = Math.max(
                      clip.fadeIn ?? 0,
                      incomingTransition?.transitionOut?.type === "crossfade"
                        ? (incomingTransition.transitionOut.duration ?? 0)
                        : 0
                    )
                    // Push the title past the transition overlay on the incoming clip.
                    let titlePadLeft = 0
                    if (incomingTransition?.transitionOut) {
                      const fromEnd =
                        incomingTransition.start + incomingTransition.duration
                      const overlapEnd = Math.min(
                        fromEnd,
                        clip.start + clip.duration
                      )
                      titlePadLeft = Math.max(
                        0,
                        (overlapEnd - clip.start) * pixelsPerSecond
                      )
                    }
                    return (
                      <ContextMenu key={clip.id}>
                        <ContextMenuTrigger
                          render={
                            <div
                              data-clip
                              className={cn(
                                "absolute top-1 bottom-1 flex touch-none flex-col overflow-hidden rounded-md border text-left outline-none",
                                isMoving
                                  ? "z-20"
                                  : isSelected
                                    ? "z-10"
                                    : "",
                                isSelected
                                  ? "border-foreground/40 ring-2 ring-ring/40"
                                  : "border-black/20 hover:brightness-110"
                              )}
                              style={{
                                left: clip.start * pixelsPerSecond,
                                width: Math.max(
                                  clip.duration * pixelsPerSecond,
                                  24
                                ),
                                backgroundColor: clip.color,
                              }}
                              title={`${clip.name}${clip.mask?.type === "circle" ? " · circle mask" : ""} (${formatTimecode(clip.duration).slice(0, 5)})`}
                              onContextMenu={() => {
                                if (!selectedClipIdSet.has(clip.id)) {
                                  onSelectClips([clip.id])
                                }
                              }}
                            />
                          }
                        >
                        <div
                          className={cn(
                            "relative z-2 flex shrink-0 items-center gap-1 overflow-hidden bg-black/25 px-1.5",
                            drag?.kind === "move" && isMoving
                              ? "cursor-grabbing"
                              : "cursor-grab"
                          )}
                          style={{
                            height: CLIP_TITLE_HEIGHT,
                            paddingLeft:
                              titlePadLeft > 0 ? titlePadLeft + 6 : undefined,
                          }}
                          onPointerDown={(e) => beginMoveDrag(e, clip)}
                        >
                          {clip.type === "audio" ? (
                            <Music2 className="size-2.5 shrink-0 text-white/90" />
                          ) : clip.type === "image" ? (
                            <Image className="size-2.5 shrink-0 text-white/90" />
                          ) : (
                            <Film className="size-2.5 shrink-0 text-white/90" />
                          )}
                          <span className="block min-w-0 truncate text-[0.625rem] font-medium leading-none text-white/95">
                            {clip.name}
                          </span>
                        </div>

                        <div
                          className={cn(
                            "relative min-h-0 flex-1 overflow-hidden",
                            drag?.kind === "move" && isMoving
                              ? "cursor-grabbing"
                              : "cursor-grab"
                          )}
                          style={{ height: CLIP_FILMSTRIP_HEIGHT }}
                          onPointerDown={(e) => beginMoveDrag(e, clip)}
                        >
                          {clip.type === "video" &&
                          spritesByPath?.get(clip.path) ? (
                            <ClipFilmstrip
                              sprite={spritesByPath.get(clip.path)!}
                              mediaIn={clip.mediaIn}
                              duration={clip.duration}
                              pixelsPerSecond={pixelsPerSecond}
                              clipHeight={CLIP_FILMSTRIP_HEIGHT}
                            />
                          ) : null}
                          {clip.type === "image" &&
                          thumbsByPath?.get(clip.path) ? (
                            <ClipFilmstrip
                              stillUrl={thumbsByPath.get(clip.path)!}
                              stillAspect={aspectsByPath?.get(clip.path)}
                              mediaIn={clip.mediaIn}
                              duration={clip.duration}
                              pixelsPerSecond={pixelsPerSecond}
                              clipHeight={CLIP_FILMSTRIP_HEIGHT}
                            />
                          ) : null}
                        </div>

                        {fadeInHint > 0 ? (
                          <div
                            className="pointer-events-none absolute bottom-0 left-0 z-3 bg-black/60"
                            title={`Fade in ${fadeInHint.toFixed(2)}s`}
                            style={{
                              top: CLIP_TITLE_HEIGHT,
                              width:
                                Math.min(
                                  100,
                                  (fadeInHint / clip.duration) * 100
                                ) + "%",
                              // Opacity 0→1: cover is full on the left, tapers along a
                              // diagonal that rises from bottom-left to top-right.
                              clipPath: "polygon(0 0, 0 100%, 100% 0)",
                            }}
                          />
                        ) : null}
                        {fadeOutHint > 0 ? (
                          <div
                            className="pointer-events-none absolute right-0 bottom-0 z-3 bg-black/60"
                            title={`Fade out ${fadeOutHint.toFixed(2)}s`}
                            style={{
                              top: CLIP_TITLE_HEIGHT,
                              width:
                                Math.min(
                                  100,
                                  (fadeOutHint / clip.duration) * 100
                                ) + "%",
                              // Opacity 1→0: mirror of fade-in (full cover on the right).
                              clipPath: "polygon(0 0, 100% 0, 100% 100%)",
                            }}
                          />
                        ) : null}

                        <div
                          role="separator"
                          aria-label="Trim start"
                          className={cn(
                            "absolute inset-y-0 left-0 z-10 w-1.5 cursor-ew-resize rounded-l-md",
                            isActive
                              ? "bg-white/50"
                              : "bg-transparent hover:bg-white/40"
                          )}
                          onPointerDown={(e) =>
                            beginTrimDrag(e, clip, "trim-left")
                          }
                        />
                        <div
                          role="separator"
                          aria-label="Trim end"
                          className={cn(
                            "absolute inset-y-0 right-0 z-10 w-1.5 cursor-ew-resize rounded-r-md",
                            isActive
                              ? "bg-white/50"
                              : "bg-transparent hover:bg-white/40"
                          )}
                          onPointerDown={(e) =>
                            beginTrimDrag(e, clip, "trim-right")
                          }
                        />
                        </ContextMenuTrigger>
                        <ContextMenuContent>
                          <ContextMenuItem
                            onClick={() => {
                              flushSync(() => {
                                if (!selectedClipIdSet.has(clip.id)) {
                                  onSelectClips([clip.id])
                                }
                              })
                              runRef.current("cut")
                            }}
                          >
                            <Scissors />
                            Cut
                            <ContextMenuShortcut>Ctrl+X</ContextMenuShortcut>
                          </ContextMenuItem>
                          <ContextMenuItem
                            onClick={() => {
                              flushSync(() => {
                                if (!selectedClipIdSet.has(clip.id)) {
                                  onSelectClips([clip.id])
                                }
                              })
                              runRef.current("copy")
                            }}
                          >
                            <Copy />
                            Copy
                            <ContextMenuShortcut>Ctrl+C</ContextMenuShortcut>
                          </ContextMenuItem>
                          <ContextMenuItem
                            disabled={!can("paste")}
                            onClick={() => runRef.current("paste")}
                          >
                            <ClipboardPaste />
                            Paste
                            <ContextMenuShortcut>Ctrl+V</ContextMenuShortcut>
                          </ContextMenuItem>
                          <ContextMenuSeparator />
                          <ContextMenuItem
                            onClick={() => {
                              flushSync(() => onSelectClips([clip.id]))
                              onSplitClip()
                            }}
                          >
                            <Scissors />
                            Split
                            <ContextMenuShortcut>S</ContextMenuShortcut>
                          </ContextMenuItem>
                          <ContextMenuItem
                            variant="destructive"
                            onClick={() => {
                              const ids = selectedClipIdSet.has(clip.id)
                                ? selectedClipIds
                                : [clip.id]
                              onDeleteClips(ids)
                            }}
                          >
                            <Trash2 />
                            Delete
                            <ContextMenuShortcut>Del</ContextMenuShortcut>
                          </ContextMenuItem>
                        </ContextMenuContent>
                      </ContextMenu>
                    )
                  })}
                  {trackClips.map((from) => {
                    if (!from.transitionOut) return null
                    const to = trackClips.find(
                      (c) => c.id === from.transitionOut?.toClipId
                    )
                    if (!to) return null
                    const fromEnd = from.start + from.duration
                    const toEnd = to.start + to.duration
                    const overlapStart = Math.max(from.start, to.start)
                    const overlapEnd = Math.min(fromEnd, toEnd)
                    const overlapDur = overlapEnd - overlapStart
                    if (overlapDur <= 0) return null
                    return (
                      <TransitionOverlapControl
                        key={`xfade-${from.id}`}
                        fromClipId={from.id}
                        trackId={track.id}
                        type={from.transitionOut.type}
                        duration={from.transitionOut.duration}
                        leftPx={overlapStart * pixelsPerSecond}
                        widthPx={overlapDur * pixelsPerSecond}
                        overlapMidTime={(overlapStart + overlapEnd) / 2}
                        selected={selectedTransitionId === from.id}
                        onSelect={(id) => {
                          onSelectTransition(id)
                          onSelectClips([])
                        }}
                        onDropTransition={onDropTransition}
                      />
                    )
                  })}
                  {transitionDropHint?.trackId === track.id
                    ? (() => {
                        const junction = findTransitionJunction(
                          clips,
                          track.id,
                          transitionDropHint.time,
                          Math.max(0.25, 16 / pixelsPerSecond)
                        )
                        if (!junction) return null
                        const fromEnd =
                          junction.from.start + junction.from.duration
                        const x = fromEnd * pixelsPerSecond
                        return (
                          <div
                            className="pointer-events-none absolute top-0 bottom-0 z-30 w-0.5 bg-sky-400 shadow-[0_0_0_1px_rgba(0,0,0,0.35)]"
                            style={{ left: x }}
                          />
                        )
                      })()
                    : null}
                </div>
              </div>
            )
          })}

          <div
            ref={trackPlayheadRef}
            className="pointer-events-none absolute z-50 w-px -translate-x-1/2 bg-red-500"
            style={{
              left: LABEL_WIDTH + playback.getTime() * pixelsPerSecond,
              top: RULER_HEIGHT,
              height: tracks.length * TRACK_HEIGHT,
            }}
          />

          {marqueeBox ? (
            <div
              className="pointer-events-none absolute z-40 border border-sky-400/80 bg-sky-400/15"
              style={{
                left: marqueeBox.left,
                top: marqueeBox.top,
                width: marqueeBox.width,
                height: marqueeBox.height,
              }}
            />
          ) : null}
          </ContextMenuTrigger>
          <ContextMenuContent>
            <ContextMenuItem
              disabled={!can("cut")}
              onClick={() => runRef.current("cut")}
            >
              <Scissors />
              Cut
              <ContextMenuShortcut>Ctrl+X</ContextMenuShortcut>
            </ContextMenuItem>
            <ContextMenuItem
              disabled={!can("copy")}
              onClick={() => runRef.current("copy")}
            >
              <Copy />
              Copy
              <ContextMenuShortcut>Ctrl+C</ContextMenuShortcut>
            </ContextMenuItem>
            <ContextMenuItem
              disabled={!can("paste")}
              onClick={() => runRef.current("paste")}
            >
              <ClipboardPaste />
              Paste
              <ContextMenuShortcut>Ctrl+V</ContextMenuShortcut>
            </ContextMenuItem>
          </ContextMenuContent>
        </ContextMenu>
      </ScrollArea>
      </div>
    </div>
  )
}
