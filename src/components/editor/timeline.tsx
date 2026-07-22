import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
  type PointerEvent as ReactPointerEvent,
} from "react"
import { Scissors, Trash2, ZoomIn, ZoomOut } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Separator } from "@/components/ui/separator"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { getMediaDragId, MEDIA_DRAG_MIME } from "@/lib/media-library"
import { cn } from "@/lib/utils"

import { resolveLeftTrim, resolveRightTrim } from "./clip-placement"
import { TransitionOverlapControl } from "./crossfade-overlap-control"
import { snapClipStart, snapToFrame, FRAME_DURATION } from "./timeline-snap"
import {
  DEFAULT_FADE_DURATION,
  findTransitionJunction,
  getTransitionDragPayload,
  isTransitionDrag,
} from "./transitions"
import type { TimelineClip, TimelineTrack } from "./types"
import { formatTimecode } from "./utils"

type TimelineProps = {
  tracks: TimelineTrack[]
  clips: TimelineClip[]
  duration: number
  currentTime: number
  selectedClipId: string | null
  selectedTransitionId: string | null
  pixelsPerSecond: number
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
    direction?: import("./transitions").WipeDirection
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
  onSetClipFades: (payload: {
    clipId: string
    fadeIn?: number
    fadeOut?: number
  }) => void
  constrainPlacement: (payload: {
    clipId?: string
    trackId: string
    start: number
    duration: number
    mediaType: TimelineClip["type"]
  }) => { trackId: string; start: number }
}

const TRACK_HEIGHT = 40
const RULER_HEIGHT = 28
const LABEL_WIDTH = 56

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
  onSetClipFades,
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
  const [fadeDuration, setFadeDuration] = useState(DEFAULT_FADE_DURATION)

  const selectedClip = useMemo(
    () => clips.find((c) => c.id === selectedClipId) ?? null,
    [clips, selectedClipId]
  )
  const canFadeSelected =
    !!selectedClip &&
    (selectedClip.type === "video" || selectedClip.type === "image")

  const dragRef = useRef(drag)
  const previewRef = useRef(preview)
  const clipsRef = useRef(clips)
  const currentTimeRef = useRef(currentTime)
  const constrainRef = useRef(constrainPlacement)
  const onMoveClipRef = useRef(onMoveClip)
  const onTrimClipRef = useRef(onTrimClip)

  useEffect(() => {
    dragRef.current = drag
    previewRef.current = preview
    clipsRef.current = clips
    currentTimeRef.current = currentTime
    constrainRef.current = constrainPlacement
    onMoveClipRef.current = onMoveClip
    onTrimClipRef.current = onTrimClip
  }, [
    clips,
    constrainPlacement,
    currentTime,
    drag,
    onMoveClip,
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
      if (event.key !== "Delete" && event.key !== "Backspace") return
      const target = event.target as HTMLElement | null
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return
      }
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
    onDeleteClip,
    onRemoveTransition,
    selectedClipId,
    selectedTransitionId,
  ])

  return (
    <div className="flex h-full min-h-0 flex-col border-t border-border bg-background">
      <div className="flex h-8 shrink-0 items-center gap-1.5 border-b border-border px-2">
        <span className="text-xs font-medium text-muted-foreground">
          Timeline
        </span>
        <label
          className={cn(
            "ml-2 flex items-center gap-1.5 text-[0.625rem] text-muted-foreground",
            !canFadeSelected && "opacity-40"
          )}
        >
          <Checkbox
            checked={canFadeSelected && (selectedClip?.fadeIn ?? 0) > 0}
            disabled={!canFadeSelected}
            onCheckedChange={(checked) => {
              if (!selectedClip || !canFadeSelected) return
              onSetClipFades({
                clipId: selectedClip.id,
                fadeIn: checked ? fadeDuration : 0,
                fadeOut: selectedClip.fadeOut,
              })
            }}
          />
          Fade in
        </label>
        <label
          className={cn(
            "flex items-center gap-1.5 text-[0.625rem] text-muted-foreground",
            !canFadeSelected && "opacity-40"
          )}
        >
          <Checkbox
            checked={canFadeSelected && (selectedClip?.fadeOut ?? 0) > 0}
            disabled={!canFadeSelected}
            onCheckedChange={(checked) => {
              if (!selectedClip || !canFadeSelected) return
              onSetClipFades({
                clipId: selectedClip.id,
                fadeIn: selectedClip.fadeIn,
                fadeOut: checked ? fadeDuration : 0,
              })
            }}
          />
          Fade out
        </label>
        <Input
          type="number"
          min={FRAME_DURATION}
          step={FRAME_DURATION}
          disabled={!canFadeSelected}
          value={fadeDuration}
          title="Fade duration (seconds)"
          aria-label="Fade duration in seconds"
          className="h-6 w-14 px-1.5 font-mono text-[0.625rem]"
          onChange={(e) => {
            const next = snapToFrame(Number(e.target.value))
            if (!Number.isFinite(next) || next < FRAME_DURATION) return
            setFadeDuration(next)
            if (!selectedClip || !canFadeSelected) return
            onSetClipFades({
              clipId: selectedClip.id,
              fadeIn:
                (selectedClip.fadeIn ?? 0) > 0 ? next : selectedClip.fadeIn,
              fadeOut:
                (selectedClip.fadeOut ?? 0) > 0 ? next : selectedClip.fadeOut,
            })
          }}
        />
        <span className="mr-auto text-[0.625rem] text-muted-foreground">s</span>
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
              <Button variant="ghost" size="icon-xs" aria-label="Split clip" />
            }
          >
            <Scissors />
          </TooltipTrigger>
          <TooltipContent>Split</TooltipContent>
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
            <div className="relative" style={{ width: timelineWidth }}>
              {ticks.map((t) => (
                <div
                  key={t}
                  className="absolute top-0 flex h-full flex-col justify-end"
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
                    const fadeInHint = Math.max(
                      clip.fadeIn ?? 0,
                      displayClips.find(
                        (c) =>
                          c.transitionOut?.toClipId === clip.id &&
                          c.transitionOut.type === "crossfade"
                      )?.transitionOut?.duration ?? 0
                    )
                    return (
                      <div
                        key={clip.id}
                        data-clip
                        className={cn(
                          "absolute top-1 bottom-1 touch-none rounded-md border text-left outline-none",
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
                        {fadeInHint > 0 ? (
                          <div
                            className="pointer-events-none absolute inset-y-0 left-0 bg-linear-to-r from-black/45 to-transparent"
                            style={{
                              width:
                                Math.min(
                                  100,
                                  (fadeInHint / clip.duration) * 100
                                ) + "%",
                            }}
                          />
                        ) : null}
                        {fadeOutHint > 0 ? (
                          <div
                            className="pointer-events-none absolute inset-y-0 right-0 bg-linear-to-l from-black/45 to-transparent"
                            style={{
                              width:
                                Math.min(
                                  100,
                                  (fadeOutHint / clip.duration) * 100
                                ) + "%",
                            }}
                          />
                        ) : null}
                        <div
                          className={cn(
                            "relative z-2 flex h-full items-center overflow-hidden px-2",
                            drag?.kind === "move" && drag.clipId === clip.id
                              ? "cursor-grabbing"
                              : "cursor-grab"
                          )}
                          onPointerDown={(e) => beginMoveDrag(e, clip)}
                        >
                          <span className="block truncate text-[0.625rem] font-medium text-white drop-shadow-sm">
                            {clip.name}
                          </span>
                        </div>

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
                        type={from.transitionOut.type}
                        duration={from.transitionOut.duration}
                        leftPx={overlapStart * pixelsPerSecond}
                        widthPx={overlapDur * pixelsPerSecond}
                        selected={selectedTransitionId === from.id}
                        onSelect={(id) => {
                          onSelectTransition(id)
                          onSelectClip(null)
                        }}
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
