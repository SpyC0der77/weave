import { useCallback, useEffect, useMemo, useState } from "react"

import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable"
import { TooltipProvider } from "@/components/ui/tooltip"

import { EditorSettingsDialog } from "./editor-settings-dialog"
import { EditorToolbar } from "./editor-toolbar"
import { MediaPanel } from "./media-panel"
import {
  INITIAL_CLIPS,
  MEDIA_ITEMS,
  PROJECT_DURATION,
  TRACKS,
} from "./mock-data"
import { DEFAULT_RESOLUTION, type ViewportResolution } from "./resolutions"
import { Timeline } from "./timeline"
import { VideoPreview } from "./video-preview"

export function Editor() {
  const [selectedMediaId, setSelectedMediaId] = useState<string | null>("m1")
  const [selectedClipId, setSelectedClipId] = useState<string | null>("c1")
  const [currentTime, setCurrentTime] = useState(0)
  const [isPlaying, setIsPlaying] = useState(false)
  const [pixelsPerSecond, setPixelsPerSecond] = useState(48)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [resolution, setResolution] =
    useState<ViewportResolution>(DEFAULT_RESOLUTION)

  const clips = INITIAL_CLIPS
  const duration = PROJECT_DURATION

  const activeClip = useMemo(
    () =>
      clips.find(
        (clip) =>
          clip.type === "video" &&
          currentTime >= clip.start &&
          currentTime < clip.start + clip.duration
      ) ?? null,
    [clips, currentTime]
  )

  const activeMedia = useMemo(() => {
    if (activeClip) {
      return MEDIA_ITEMS.find((m) => m.id === activeClip.mediaId) ?? null
    }
    return MEDIA_ITEMS.find((m) => m.id === selectedMediaId) ?? null
  }, [activeClip, selectedMediaId])

  const seek = useCallback(
    (time: number) => {
      setCurrentTime(Math.min(Math.max(time, 0), duration))
    },
    [duration]
  )

  useEffect(() => {
    if (!isPlaying) return

    let frame = 0
    let last = performance.now()

    const tick = (now: number) => {
      const delta = (now - last) / 1000
      last = now
      setCurrentTime((prev) => {
        const next = prev + delta
        if (next >= duration) {
          setIsPlaying(false)
          return duration
        }
        return next
      })
      frame = requestAnimationFrame(tick)
    }

    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [isPlaying, duration])

  return (
    <TooltipProvider>
      <div className="flex h-svh flex-col overflow-hidden bg-background text-foreground">
        <EditorToolbar
          projectName="Untitled Project"
          resolution={resolution}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        <ResizablePanelGroup
          orientation="vertical"
          className="min-h-0 flex-1"
        >
          <ResizablePanel defaultSize="62" minSize="35" className="min-h-0">
            <ResizablePanelGroup
              orientation="horizontal"
              className="h-full min-h-0"
            >
              <ResizablePanel defaultSize="22" minSize="16" maxSize="36">
                <MediaPanel
                  items={MEDIA_ITEMS}
                  selectedId={selectedMediaId}
                  onSelect={setSelectedMediaId}
                />
              </ResizablePanel>

              <ResizableHandle withHandle />

              <ResizablePanel defaultSize="78" minSize="40" className="min-h-0">
                <VideoPreview
                  currentTime={currentTime}
                  clipOffset={activeClip?.start ?? 0}
                  duration={duration}
                  isPlaying={isPlaying}
                  activeMedia={activeMedia}
                  resolution={resolution}
                  onTogglePlay={() => setIsPlaying((p) => !p)}
                  onSeek={seek}
                  onSkip={(delta) => seek(currentTime + delta)}
                />
              </ResizablePanel>
            </ResizablePanelGroup>
          </ResizablePanel>

          <ResizableHandle withHandle />

          <ResizablePanel defaultSize="38" minSize="22" className="min-h-0">
            <Timeline
              tracks={TRACKS}
              clips={clips}
              duration={duration}
              currentTime={currentTime}
              selectedClipId={selectedClipId}
              pixelsPerSecond={pixelsPerSecond}
              onSeek={seek}
              onSelectClip={setSelectedClipId}
              onZoom={(delta) =>
                setPixelsPerSecond((pps) =>
                  Math.min(Math.max(pps + delta, 16), 120)
                )
              }
            />
          </ResizablePanel>
        </ResizablePanelGroup>

        <EditorSettingsDialog
          open={settingsOpen}
          onOpenChange={setSettingsOpen}
          resolution={resolution}
          onResolutionChange={setResolution}
        />
      </div>
    </TooltipProvider>
  )
}
