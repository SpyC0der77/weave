import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
  type PointerEvent as ReactPointerEvent,
} from "react"
import { Film, Image, Music2, Scissors, Trash2, ZoomIn, ZoomOut } from "lucide-react"

import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Separator } from "@/components/ui/separator"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { getMediaDragId, MEDIA_DRAG_MIME } from "@/lib/media-library"
import { cn } from "@/lib/utils"

import { resolveLeftTrim, resolveRightTrim, canSplitClipAtTime } from "./clip-placement"
import { ClipFilmstrip } from "./clip-filmstrip"
import { TransitionOverlapControl } from "./crossfade-overlap-control"
import { snapClipStart, snapToFrame } from "./timeline-snap"
import {
  findTransitionJunction,
  getTransitionDragPayload,
  isTransitionDrag,
} from "./transitions"
import type { MediaSpriteSheet, TimelineClip, TimelineTrack } from "./types"
import { formatTimecode } from "./utils"

type TimelineProps = {
  tracks: TimelineTrack[]
  clips: TimelineClip[]
  duration: number
  currentTime: number
  selectedClipId: string | null
  selectedTransitionId: string | null
  pixelsPerSecond: number
  /** Filmstrip sprites keyed by media path (e.g. media/clip.mp4). */
  spritesByPath?: Map<string, MediaSpriteSheet>
  /** Still thumbs for image clips (repeated filmstrip). */
  thumbsByPath?: Map<string, string>
  /** Optional width/height aspect for image stills. */
  aspectsByPath?: Map<string, number>
  onSeek: (time: number) => void
  onSelectClip: (id: string | null) => void
  onSelectTransition: (fromClipId: string | null) => void
  onZoom: (delta: number) => void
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
  onMoveClip: (payload: {
    clipId: string
    trackId: string
    start: number
  }) => void
  onTrimClip: (payload: {
    clipId: string
    start: number
    duration: number
    mediaIn: number
  }) => void
  onDeleteClip: (clipId: string) => void
  onSplitClip: () => void
  constrainPlacement: (payload: {
    clipId?: string
    trackId: string
    start: number
    duration: number
    mediaType: TimelineClip["type"]
  }) => { trackId: string; start: number }
}

const TRACK_HEIGHT = 72
const RULER_HEIGHT = 28
const LABEL_WIDTH = 56
/** Clip bar inset from track (top-1 + bottom-1). */
const CLIP_VERTICAL_INSET = 8
const CLIP_HEIGHT = TRACK_HEIGHT - CLIP_VERTICAL_INSET
/** Title row above the filmstrip inside a clip. */
const CLIP_TITLE_HEIGHT = 16
const CLIP_FILMSTRIP_HEIGHT = CLIP_HEIGHT - CLIP_TITLE_HEIGHT

type MoveDrag = {
  kind: "move"
  clipId: string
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
}

export function Timeline({
  tracks,
  clips,
  duration,
  currentTime,
  selectedClipId,
  selectedTransitionId,
  pixelsPerSecond,
  spritesByPath,
  thumbsByPath,
  aspectsByPath,
  onSeek,
  onSelectClip,
  onSelectTransition,
  onZoom,
  onDropMedia,
  onDropTransition,
  onRemoveTransition,
  onMoveClip,
  onTrimClip,
  onDeleteClip,
  onSplitClip,
  constrainPlacement,
}: TimelineProps) {
  const trackAreaRef = useRef<HTMLDivElement>(null)
  const [dropTargetTrackId, setDropTargetTrackId] = useState<string | null>(
    null
  )
  const [transitionDropHint, setTransitionDropHint] = useState<{
    trackId: string
    time: number
  } | null>(null)
  const [drag, setDrag] = useState<DragState | null>(null)
  const [preview, setPreview] = useState<ClipPreview | null>(null)
  /** Playhead scrubbing — only while dragging on the time ruler. */
  const [scrubbing, setScrubbing] = useState(false)

  const dragRef = useRef(drag)
  const previewRef = useRef(preview)
  const clipsRef = useRef(clips)
  const currentTimeRef = useRef(currentTime)
  const constrainRef = useRef(constrainPlacement)
  const onMoveClipRef = useRef(onMoveClip)
  const onTrimClipRef = useRef(onTrimClip)
  const onSeekRef = useRef(onSeek)
  const durationRef = useRef(duration)

  useEffect(() => {
    dragRef.current = drag
    previewRef.current = preview
    clipsRef.current = clips
    currentTimeRef.current = currentTime
    constrainRef.current = constrainPlacement
    onMoveClipRef.current = onMoveClip
    onTrimClipRef.current = onTrimClip
    onSeekRef.current = onSeek
    durationRef.current = duration
  }, [
    clips,
    constrainPlacement,
    currentTime,
    drag,
    duration,
    onMoveClip,
    onSeek,
    onTrimClip,
    preview,
  ])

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
    if (!preview) return clips
    return clips.map((clip) =>
      clip.id === preview.clipId
        ? {
            ...clip,
            start: preview.start,
            trackId: preview.trackId,
            duration: preview.duration,
            mediaIn: preview.mediaIn,
          }
        : clip
    )
  }, [clips, preview])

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
    onSeek(Math.min(snapToFrame(timeFromClientX(clientX)), duration))
  }

  function beginRulerScrub(event: ReactPointerEvent<HTMLElement>) {
    if (drag) return
    event.stopPropagation()
    event.preventDefault()
    setScrubbing(true)
    handleSeekFromPointer(event.clientX)
    onSelectClip(null)
    onSelectTransition(null)
  }

  // Scrub the playhead while dragging on the timestamp ruler only.
  useEffect(() => {
    if (!scrubbing) return

    const onMove = (event: PointerEvent) => {
      onSeekRef.current(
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
  }, [scrubbing])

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
    event.stopPropagation()
    event.preventDefault()
    onSelectClip(clip.id)
    onSelectTransition(null)

    const el = trackAreaRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const clipLeft =
      LABEL_WIDTH + clip.start * pixelsPerSecond - el.scrollLeft + rect.left

    setDrag({
      kind: "move",
      clipId: clip.id,
      originTrackId: clip.trackId,
      pointerOffsetX: event.clientX - clipLeft,
    })
    setPreview({
      clipId: clip.id,
      start: clip.start,
      trackId: clip.trackId,
      duration: clip.duration,
      mediaIn: clip.mediaIn,
    })
  }

  function beginTrimDrag(
    event: ReactPointerEvent<HTMLElement>,
    clip: TimelineClip,
    edge: "trim-left" | "trim-right"
  ) {
    event.stopPropagation()
    event.preventDefault()
    onSelectClip(clip.id)
    onSelectTransition(null)
    setDrag({
      kind: edge,
      clipId: clip.id,
      origin: { ...clip },
    })
    setPreview({
      clipId: clip.id,
      start: clip.start,
      trackId: clip.trackId,
      duration: clip.duration,
      mediaIn: clip.mediaIn,
    })
  }

  // Keep drag alive for as long as the mouse is down — even if the clip snaps
  // away from the cursor or the pointer leaves the timeline.
  useEffect(() => {
    if (!drag) return

    const computePreview = (
      clientX: number,
      clientY: number
    ): ClipPreview | null => {
      const active = dragRef.current
      if (!active) return null
      const allClips = clipsRef.current

      if (active.kind === "move") {
        const clip = allClips.find((c) => c.id === active.clipId)
        if (!clip) return null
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
        const edgeTimes = allClips
          .filter((c) => c.id !== active.clipId)
          .flatMap((c) => [c.start, c.start + c.duration])
        const snappedStart = snapClipStart({
          rawStart,
          duration: clip.duration,
          currentTime: currentTimeRef.current,
          edgeTimes,
          pixelsPerSecond,
        })
        const rawTrackId =
          trackIdFromClientY(clientY) ?? active.originTrackId
        const placement = constrainRef.current({
          clipId: active.clipId,
          trackId: rawTrackId,
          start: snappedStart,
          duration: clip.duration,
          mediaType: clip.type,
        })
        return {
          clipId: active.clipId,
          start: snapToFrame(placement.start),
          trackId: placement.trackId,
          duration: clip.duration,
          mediaIn: clip.mediaIn,
        }
      }

      const origin = active.origin
      if (active.kind === "trim-left") {
        const trimmed = resolveLeftTrim(
          allClips,
          origin,
          snapToFrame(timeFromClientX(clientX))
        )
        return {
          clipId: origin.id,
          start: trimmed.start,
          trackId: origin.trackId,
          duration: trimmed.duration,
          mediaIn: trimmed.mediaIn,
        }
      }

      const trimmed = resolveRightTrim(
        allClips,
        origin,
        snapToFrame(timeFromClientX(clientX))
      )
      return {
        clipId: origin.id,
        start: origin.start,
        trackId: origin.trackId,
        duration: trimmed.duration,
        mediaIn: origin.mediaIn,
      }
    }

    const onMove = (event: PointerEvent) => {
      const next = computePreview(event.clientX, event.clientY)
      if (next) {
        previewRef.current = next
        setPreview(next)
      }
    }

    const onUp = (event: PointerEvent) => {
      const active = dragRef.current
      const final =
        computePreview(event.clientX, event.clientY) ?? previewRef.current
      setDrag(null)
      setPreview(null)
      previewRef.current = null
      if (!active || !final) return

      if (active.kind === "move") {
        const original = clipsRef.current.find((c) => c.id === final.clipId)
        if (
          original &&
          original.trackId === final.trackId &&
          Math.abs(original.start - final.start) < 1e-6
        ) {
          return
        }
        onMoveClipRef.current({
          clipId: final.clipId,
          trackId: final.trackId,
          start: snapToFrame(final.start),
        })
        return
      }

      onTrimClipRef.current({
        clipId: final.clipId,
        start: snapToFrame(final.start),
        duration: snapToFrame(final.duration),
        mediaIn: snapToFrame(final.mediaIn),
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
    // trackIdFromClientY / timeFromClientX close over pixelsPerSecond & tracks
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
        if (!canSplitClipAtTime(clip, currentTime)) return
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
      if (!selectedClipId) return
      event.preventDefault()
      onDeleteClip(selectedClipId)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [
    clips,
    currentTime,
    onDeleteClip,
    onRemoveTransition,
    onSplitClip,
    selectedClipId,
    selectedTransitionId,
  ])

  const selectedClip = selectedClipId
    ? clips.find((c) => c.id === selectedClipId)
    : null
  const splitEnabled = canSplitClipAtTime(selectedClip, currentTime)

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
                disabled={!selectedClipId && !selectedTransitionId}
                onClick={() => {
                  if (selectedTransitionId) {
                    onRemoveTransition(selectedTransitionId)
                    return
                  }
                  if (selectedClipId) onDeleteClip(selectedClipId)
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
                onClick={() => onZoom(-8)}
              />
            }
          >
            <ZoomOut />
          </TooltipTrigger>
          <TooltipContent>Zoom out</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label="Zoom in"
                onClick={() => onZoom(8)}
              />
            }
          >
            <ZoomIn />
          </TooltipTrigger>
          <TooltipContent>Zoom in</TooltipContent>
        </Tooltip>
      </div>

      <ScrollArea className="min-h-0 flex-1">
        <div
          ref={trackAreaRef}
          className={cn(
            "relative select-none",
            drag && "cursor-grabbing"
          )}
          style={{ minWidth: LABEL_WIDTH + timelineWidth }}
          onPointerDown={(e) => {
            if (drag) return
            if ((e.target as HTMLElement).closest("[data-clip]")) return
            if ((e.target as HTMLElement).closest("[data-transition]")) return
            handleSeekFromPointer(e.clientX)
            onSelectClip(null)
            onSelectTransition(null)
          }}
          onDragLeave={() => {
            setDropTargetTrackId(null)
            setTransitionDropHint(null)
          }}
        >
          <div
            className="sticky top-0 z-20 flex border-b border-border bg-muted/40"
            style={{ height: RULER_HEIGHT }}
          >
            <div
              className="sticky left-0 z-30 shrink-0 border-r border-border bg-background"
              style={{ width: LABEL_WIDTH }}
            />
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
                  className="pointer-events-none absolute top-0 flex h-full flex-col justify-end"
                  style={{ left: t * pixelsPerSecond }}
                >
                  <span className="mb-0.5 -translate-x-1/2 font-mono text-[0.5625rem] text-muted-foreground">
                    {formatTimecode(t).slice(0, 5)}
                  </span>
                  <div className="h-1.5 w-px bg-border" />
                </div>
              ))}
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
                <div
                  className="sticky left-0 z-10 flex shrink-0 items-center justify-center border-r border-border bg-muted/30"
                  style={{ width: LABEL_WIDTH }}
                >
                  <span className="font-mono text-[0.625rem] font-medium text-muted-foreground">
                    {track.name}
                  </span>
                </div>
                <div
                  className={cn(
                    "relative bg-[repeating-linear-gradient(90deg,transparent,transparent_calc(var(--pps)*1px-1px),var(--border)_calc(var(--pps)*1px-1px),var(--border)_calc(var(--pps)*1px))]",
                    isDropTarget &&
                      "bg-primary/5 ring-1 ring-inset ring-primary/30"
                  )}
                  style={
                    {
                      width: timelineWidth,
                      "--pps": pixelsPerSecond,
                    } as CSSProperties
                  }
                >
                  {trackClips.map((clip) => {
                    const isActive =
                      drag?.clipId === clip.id || selectedClipId === clip.id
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
                      <div
                        key={clip.id}
                        data-clip
                        className={cn(
                          "absolute top-1 bottom-1 flex touch-none flex-col overflow-hidden rounded-md border text-left outline-none",
                          drag?.clipId === clip.id
                            ? "z-20"
                            : selectedClipId === clip.id
                              ? "z-10"
                              : "",
                          selectedClipId === clip.id
                            ? "border-foreground/40 ring-2 ring-ring/40"
                            : "border-black/20 hover:brightness-110"
                        )}
                        style={{
                          left: clip.start * pixelsPerSecond,
                          width: Math.max(clip.duration * pixelsPerSecond, 24),
                          backgroundColor: clip.color,
                        }}
                        title={`${clip.name}${clip.mask?.type === "circle" ? " · circle mask" : ""} (${formatTimecode(clip.duration).slice(0, 5)})`}
                      >
                        <div
                          className={cn(
                            "relative z-2 flex shrink-0 items-center gap-1 overflow-hidden bg-black/25 px-1.5",
                            drag?.kind === "move" && drag.clipId === clip.id
                              ? "cursor-grabbing"
                              : "cursor-grab"
                          )}
                          style={{
                            height: CLIP_TITLE_HEIGHT,
                            paddingLeft: titlePadLeft > 0 ? titlePadLeft + 6 : undefined,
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
                            drag?.kind === "move" && drag.clipId === clip.id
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
                      </div>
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
                          onSelectClip(null)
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
            className="pointer-events-none absolute top-0 z-30 w-px bg-red-500"
            style={{
              left: LABEL_WIDTH + currentTime * pixelsPerSecond,
              height: RULER_HEIGHT + tracks.length * TRACK_HEIGHT,
            }}
          >
            <div className="absolute top-0 -left-[5px] size-0 border-x-[5px] border-t-[7px] border-x-transparent border-t-red-500" />
          </div>
        </div>
      </ScrollArea>
    </div>
  )
}
