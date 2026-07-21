import { useEffect, useRef } from "react"
import {
  Maximize2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { Slider } from "@/components/ui/slider"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"

import type { MediaItem } from "./types"
import { formatTimecode } from "./utils"

type VideoPreviewProps = {
  currentTime: number
  clipOffset: number
  duration: number
  isPlaying: boolean
  activeMedia: MediaItem | null
  onTogglePlay: () => void
  onSeek: (time: number) => void
  onSkip: (delta: number) => void
}

export function VideoPreview({
  currentTime,
  clipOffset,
  duration,
  isPlaying,
  activeMedia,
  onTogglePlay,
  onSeek,
  onSkip,
}: VideoPreviewProps) {
  const videoRef = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    const video = videoRef.current
    if (!video || !activeMedia?.src) return

    if (isPlaying) {
      void video.play().catch(() => undefined)
    } else {
      video.pause()
    }
  }, [isPlaying, activeMedia?.src])

  useEffect(() => {
    const video = videoRef.current
    if (!video || !activeMedia?.src) return
    const localTime = Math.max(currentTime - clipOffset, 0)
    if (Math.abs(video.currentTime - localTime) > 0.3) {
      video.currentTime = localTime
    }
  }, [currentTime, clipOffset, activeMedia?.src])

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <div className="flex min-h-0 flex-1 items-center justify-center p-4">
        <div className="relative aspect-video w-full max-w-4xl overflow-hidden rounded-lg border border-border bg-black shadow-sm">
          {activeMedia?.src ? (
            <video
              ref={videoRef}
              key={activeMedia.id}
              src={activeMedia.src}
              className="size-full object-contain"
              muted
              playsInline
            />
          ) : (
            <div className="flex size-full flex-col items-center justify-center gap-2 bg-[radial-gradient(ellipse_at_center,oklch(0.22_0_0),oklch(0.12_0_0))]">
              <div className="size-16 rounded-full border border-white/10 bg-white/5" />
              <p className="text-xs text-white/50">
                {activeMedia
                  ? `${activeMedia.name} (preview placeholder)`
                  : "No clip at playhead"}
              </p>
            </div>
          )}

          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-linear-to-t from-black/50 to-transparent" />
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 border-t border-border px-3 py-2">
        <div className="flex items-center gap-0.5">
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Skip back"
                  onClick={() => onSkip(-1)}
                />
              }
            >
              <SkipBack />
            </TooltipTrigger>
            <TooltipContent>Back 1s</TooltipContent>
          </Tooltip>

          <Button
            variant="secondary"
            size="icon"
            aria-label={isPlaying ? "Pause" : "Play"}
            onClick={onTogglePlay}
            className="mx-0.5"
          >
            {isPlaying ? <Pause /> : <Play />}
          </Button>

          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Skip forward"
                  onClick={() => onSkip(1)}
                />
              }
            >
              <SkipForward />
            </TooltipTrigger>
            <TooltipContent>Forward 1s</TooltipContent>
          </Tooltip>
        </div>

        <Separator orientation="vertical" className="mx-1 h-4" />

        <span className="min-w-28 font-mono text-[0.6875rem] tabular-nums text-muted-foreground">
          {formatTimecode(currentTime)}
          <span className="mx-1 text-border">/</span>
          {formatTimecode(duration)}
        </span>

        <div className="mx-2 flex min-w-0 flex-1 items-center">
          <Slider
            value={[currentTime]}
            min={0}
            max={duration}
            step={0.01}
            onValueChange={(value) => {
              const next = Array.isArray(value) ? value[0] : value
              if (typeof next === "number") onSeek(next)
            }}
          />
        </div>

        <div className="flex items-center gap-1">
          <Volume2 className="size-3.5 text-muted-foreground" />
          <div className="w-16">
            <Slider defaultValue={[70]} min={0} max={100} step={1} />
          </div>
        </div>

        <Tooltip>
          <TooltipTrigger
            render={
              <Button variant="ghost" size="icon-sm" aria-label="Fullscreen" />
            }
          >
            <Maximize2 />
          </TooltipTrigger>
          <TooltipContent>Fullscreen</TooltipContent>
        </Tooltip>
      </div>
    </div>
  )
}
