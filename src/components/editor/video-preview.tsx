import { useState } from "react"
import {
  Maximize2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
} from "lucide-react"

import { CompositionPreview } from "@/composition"
import type {
  CompositionClipLayout,
  CompositionDocument,
} from "@/composition"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { Slider } from "@/components/ui/slider"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"

import { ClipLayoutOverlay } from "./clip-layout-overlay"
import { formatTimecode } from "./utils"

type VideoPreviewProps = {
  composition: CompositionDocument
  currentTime: number
  isPlaying: boolean
  selectedClipId: string | null
  /** Source media aspect ratio (width/height) for the selected clip */
  selectedClipAspectRatio: number | null
  resolveSrc: (path: string) => string
  onTogglePlay: () => void
  onSeek: (time: number) => void
  onSkip: (delta: number) => void
  onClipLayoutChange: (clipId: string, layout: CompositionClipLayout) => void
}

function isSelectedClipActive(
  composition: CompositionDocument,
  clipId: string | null,
  currentTime: number
): boolean {
  if (!clipId) return false
  for (const layer of composition.layers) {
    for (const clip of layer.clips) {
      if (
        clip.id === clipId &&
        (clip.type === "video" || clip.type === "image") &&
        currentTime >= clip.start &&
        currentTime < clip.end
      ) {
        return true
      }
    }
  }
  return false
}

export function VideoPreview({
  composition,
  currentTime,
  isPlaying,
  selectedClipId,
  selectedClipAspectRatio,
  resolveSrc,
  onTogglePlay,
  onSeek,
  onSkip,
  onClipLayoutChange,
}: VideoPreviewProps) {
  const { width, height, duration } = composition
  const [volume, setVolume] = useState(0.7)
  const showLayoutOverlay =
    isSelectedClipActive(composition, selectedClipId, currentTime) &&
    selectedClipAspectRatio != null &&
    selectedClipAspectRatio > 0

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-background">
      <div className="min-h-0 flex-1 overflow-hidden p-3 sm:p-4">
        <div className="grid size-full place-items-center [container-type:size]">
          <div
            className="relative border border-border shadow-sm"
            style={{
              aspectRatio: `${width} / ${height}`,
              width: `min(100cqw, calc(100cqh * ${width} / ${height}))`,
              height: `min(100cqh, calc(100cqw * ${height} / ${width}))`,
            }}
          >
            <div className="absolute inset-0 z-0 overflow-hidden">
              <CompositionPreview
                composition={composition}
                currentTime={currentTime}
                isPlaying={isPlaying}
                volume={volume}
                resolveSrc={resolveSrc}
                className="size-full"
              />
            </div>
            {showLayoutOverlay && selectedClipId && selectedClipAspectRatio ? (
              <ClipLayoutOverlay
                composition={composition}
                clipId={selectedClipId}
                aspectRatio={selectedClipAspectRatio}
                onLayoutChange={onClipLayoutChange}
              />
            ) : null}
          </div>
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
            <Slider
              value={[volume * 100]}
              min={0}
              max={100}
              step={1}
              onValueChange={(value) => {
                const next = Array.isArray(value) ? value[0] : value
                if (typeof next === "number") setVolume(next / 100)
              }}
            />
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
