import { useState, useSyncExternalStore, type DragEvent } from "react"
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
import { getMediaDragId, MEDIA_DRAG_MIME } from "@/lib/media-library"
import { cn } from "@/lib/utils"

import { ClipLayoutOverlay } from "./clip-layout-overlay"
import {
  useIsPlaying,
  usePlaybackClock,
  usePlaybackTime,
} from "./playback-clock"
import { formatTimecode } from "./utils"

type VideoPreviewProps = {
  composition: CompositionDocument
  selectedClipId: string | null
  /** Source media aspect ratio (width/height) for the selected clip */
  selectedClipAspectRatio: number | null
  resolveSrc: (path: string) => string
  onSelectClip: (clipId: string | null) => void
  onClipLayoutChange: (clipId: string, layout: CompositionClipLayout) => void
  /** Drop media from the library onto the viewport at the playhead. */
  onDropMedia: (mediaId: string) => void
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

/** Isolates playhead ticks so the rest of VideoPreview stays still. */
function LiveCompositionPreview({
  composition,
  volume,
  resolveSrc,
  onSelectClip,
}: {
  composition: CompositionDocument
  volume: number
  resolveSrc: (path: string) => string
  onSelectClip: (clipId: string | null) => void
}) {
  const currentTime = usePlaybackTime()
  const isPlaying = useIsPlaying()
  return (
    <CompositionPreview
      composition={composition}
      currentTime={currentTime}
      isPlaying={isPlaying}
      volume={volume}
      resolveSrc={resolveSrc}
      onSelectClip={onSelectClip}
      className="size-full"
    />
  )
}

/** Re-renders only when the overlay should appear/disappear. */
function LayoutOverlayGate({
  composition,
  selectedClipId,
  selectedClipAspectRatio,
  onLayoutChange,
}: {
  composition: CompositionDocument
  selectedClipId: string | null
  selectedClipAspectRatio: number | null
  onLayoutChange: (clipId: string, layout: CompositionClipLayout) => void
}) {
  const playback = usePlaybackClock()
  const show = useSyncExternalStore(
    playback.subscribe,
    () =>
      isSelectedClipActive(composition, selectedClipId, playback.getTime()) &&
      selectedClipAspectRatio != null &&
      selectedClipAspectRatio > 0,
    () => false
  )

  if (!show || !selectedClipId || selectedClipAspectRatio == null) return null

  return (
    <ClipLayoutOverlay
      composition={composition}
      clipId={selectedClipId}
      aspectRatio={selectedClipAspectRatio}
      onLayoutChange={onLayoutChange}
    />
  )
}

function PlayPauseButton() {
  const playback = usePlaybackClock()
  const isPlaying = useIsPlaying()
  return (
    <Button
      variant="secondary"
      size="icon"
      aria-label={isPlaying ? "Pause" : "Play"}
      onClick={() => playback.toggle()}
      className="mx-0.5"
    >
      {isPlaying ? <Pause /> : <Play />}
    </Button>
  )
}

function PlaybackTimecode({ duration }: { duration: number }) {
  const currentTime = usePlaybackTime()
  return (
    <span className="min-w-28 font-mono text-[0.6875rem] tabular-nums text-muted-foreground">
      {formatTimecode(currentTime)}
      <span className="mx-1 text-border">/</span>
      {formatTimecode(duration)}
    </span>
  )
}

function PlaybackScrubber({ duration }: { duration: number }) {
  const playback = usePlaybackClock()
  const currentTime = usePlaybackTime()
  return (
    <Slider
      value={[currentTime]}
      min={0}
      max={duration}
      step={0.01}
      onValueChange={(value) => {
        const next = Array.isArray(value) ? value[0] : value
        if (typeof next === "number") playback.seek(next)
      }}
    />
  )
}

export function VideoPreview({
  composition,
  selectedClipId,
  selectedClipAspectRatio,
  resolveSrc,
  onSelectClip,
  onClipLayoutChange,
  onDropMedia,
}: VideoPreviewProps) {
  const { width, height, duration } = composition
  const playback = usePlaybackClock()
  const [volume, setVolume] = useState(0.7)
  const [mediaDropActive, setMediaDropActive] = useState(false)

  function isMediaDrag(event: DragEvent): boolean {
    return Array.from(event.dataTransfer.types).includes(MEDIA_DRAG_MIME)
  }

  function handleDragOver(event: DragEvent) {
    if (!isMediaDrag(event)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = "copy"
    setMediaDropActive(true)
  }

  function handleDragLeave(event: DragEvent) {
    if (!isMediaDrag(event)) return
    const next = event.relatedTarget as Node | null
    if (next && event.currentTarget.contains(next)) return
    setMediaDropActive(false)
  }

  function handleDrop(event: DragEvent) {
    if (!isMediaDrag(event)) return
    event.preventDefault()
    setMediaDropActive(false)
    const mediaId = getMediaDragId(event)
    if (!mediaId) return
    onDropMedia(mediaId)
  }

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-background">
      <div className="min-h-0 flex-1 overflow-hidden p-3 sm:p-4">
        <div className="grid size-full place-items-center [container-type:size]">
          <div
            className={cn(
              "relative isolate border border-border shadow-sm",
              mediaDropActive && "ring-2 ring-primary/50"
            )}
            style={{
              aspectRatio: `${width} / ${height}`,
              width: `min(100cqw, calc(100cqh * ${width} / ${height}))`,
              height: `min(100cqh, calc(100cqw * ${height} / ${width}))`,
            }}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
          >
            <div className="absolute inset-0 z-0 overflow-hidden">
              <LiveCompositionPreview
                composition={composition}
                volume={volume}
                resolveSrc={resolveSrc}
                onSelectClip={onSelectClip}
              />
            </div>
            <LayoutOverlayGate
              composition={composition}
              selectedClipId={selectedClipId}
              selectedClipAspectRatio={selectedClipAspectRatio}
              onLayoutChange={onClipLayoutChange}
            />
            {mediaDropActive ? (
              <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-primary/10">
                <span className="rounded-md bg-background/90 px-3 py-1.5 text-xs font-medium text-foreground shadow-sm ring-1 ring-border">
                  Drop to add at playhead
                </span>
              </div>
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
                  onClick={() => playback.skip(-1)}
                />
              }
            >
              <SkipBack />
            </TooltipTrigger>
            <TooltipContent>Back 1s</TooltipContent>
          </Tooltip>

          <PlayPauseButton />

          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Skip forward"
                  onClick={() => playback.skip(1)}
                />
              }
            >
              <SkipForward />
            </TooltipTrigger>
            <TooltipContent>Forward 1s</TooltipContent>
          </Tooltip>
        </div>

        <Separator orientation="vertical" className="mx-1 h-4" />

        <PlaybackTimecode duration={duration} />

        <div className="mx-2 flex min-w-0 flex-1 items-center">
          <PlaybackScrubber duration={duration} />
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
