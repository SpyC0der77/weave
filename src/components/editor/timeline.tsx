import { useMemo, useRef, type CSSProperties } from "react"
import { Scissors, ZoomIn, ZoomOut } from "lucide-react"

import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Separator } from "@/components/ui/separator"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

import type { TimelineClip, TimelineTrack } from "./types"
import { formatTimecode } from "./utils"

type TimelineProps = {
  tracks: TimelineTrack[]
  clips: TimelineClip[]
  duration: number
  currentTime: number
  selectedClipId: string | null
  pixelsPerSecond: number
  onSeek: (time: number) => void
  onSelectClip: (id: string | null) => void
  onZoom: (delta: number) => void
}

const TRACK_HEIGHT = 40
const RULER_HEIGHT = 28
const LABEL_WIDTH = 56

export function Timeline({
  tracks,
  clips,
  duration,
  currentTime,
  selectedClipId,
  pixelsPerSecond,
  onSeek,
  onSelectClip,
  onZoom,
}: TimelineProps) {
  const trackAreaRef = useRef<HTMLDivElement>(null)
  const timelineWidth = Math.max(duration * pixelsPerSecond, 400)

  const ticks = useMemo(() => {
    const step = pixelsPerSecond >= 48 ? 1 : pixelsPerSecond >= 24 ? 2 : 5
    const result: number[] = []
    for (let t = 0; t <= duration; t += step) {
      result.push(t)
    }
    return result
  }, [duration, pixelsPerSecond])

  function handleSeekFromPointer(clientX: number) {
    const el = trackAreaRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const x = clientX - rect.left + el.scrollLeft - LABEL_WIDTH
    const time = Math.min(Math.max(x / pixelsPerSecond, 0), duration)
    onSeek(time)
  }

  return (
    <div className="flex h-full min-h-0 flex-col border-t border-border bg-background">
      <div className="flex h-8 shrink-0 items-center gap-1 border-b border-border px-2">
        <span className="mr-auto text-xs font-medium text-muted-foreground">
          Timeline
        </span>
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
          className="relative select-none"
          style={{ minWidth: LABEL_WIDTH + timelineWidth }}
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest("[data-clip]")) return
            handleSeekFromPointer(e.clientX)
            onSelectClip(null)
          }}
        >
          {/* Ruler */}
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

          {/* Tracks */}
          {tracks.map((track) => {
            const trackClips = clips.filter((c) => c.trackId === track.id)
            return (
              <div
                key={track.id}
                className="flex border-b border-border/60"
                style={{ height: TRACK_HEIGHT }}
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
                  className="relative bg-[repeating-linear-gradient(90deg,transparent,transparent_calc(var(--pps)*1px-1px),var(--border)_calc(var(--pps)*1px-1px),var(--border)_calc(var(--pps)*1px))]"
                  style={
                    {
                      width: timelineWidth,
                      "--pps": pixelsPerSecond,
                    } as CSSProperties
                  }
                >
                  {trackClips.map((clip) => (
                    <button
                      key={clip.id}
                      type="button"
                      data-clip
                      onClick={(e) => {
                        e.stopPropagation()
                        onSelectClip(clip.id)
                        onSeek(clip.start)
                      }}
                      className={cn(
                        "absolute top-1 bottom-1 overflow-hidden rounded-md border px-1.5 text-left transition-shadow outline-none",
                        selectedClipId === clip.id
                          ? "z-10 border-foreground/40 ring-2 ring-ring/40"
                          : "border-black/20 hover:brightness-110"
                      )}
                      style={{
                        left: clip.start * pixelsPerSecond,
                        width: Math.max(clip.duration * pixelsPerSecond, 24),
                        backgroundColor: clip.color,
                      }}
                      title={clip.name}
                    >
                      <span className="block truncate text-[0.625rem] font-medium text-white drop-shadow-sm">
                        {clip.name}
                      </span>
                      {clip.type === "audio" && (
                        <div className="mt-0.5 flex h-2 items-end gap-px opacity-60">
                          {Array.from({ length: 12 }).map((_, i) => (
                            <div
                              key={i}
                              className="w-0.5 rounded-full bg-white"
                              style={{
                                height: `${30 + ((i * 37) % 70)}%`,
                              }}
                            />
                          ))}
                        </div>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )
          })}

          {/* Playhead */}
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
