import { useEffect, useMemo, useRef, type CSSProperties } from "react"

import { cn } from "@/lib/utils"

import {
  compositionClipOpacity,
  getActiveClipsAtTime,
  previewStackZIndex,
  resolveClipLayout,
  type CompositionClip,
  type CompositionClipFit,
  type CompositionDocument,
} from "./types"

export type CompositionPreviewProps = {
  /** Timeline / composition JSON produced by the editor (or any producer). */
  composition: CompositionDocument
  /** Playhead time in seconds. */
  currentTime: number
  /** Whether media should be playing. */
  isPlaying?: boolean
  /** Master volume 0–1 for audio clips (videos stay muted). */
  volume?: number
  /**
   * Resolve a relative composition path (e.g. "media/1.mp4") to a URL the
   * browser can load. Defaults to using the path as-is.
   */
  resolveSrc?: (path: string) => string
  className?: string
  /** Extra class for the stage (aspect-ratio box). */
  stageClassName?: string
}

function mediaLocalTime(clip: CompositionClip, currentTime: number): number {
  return Math.max(0, currentTime - clip.start + clip.in)
}

function objectFitFor(fit: CompositionClipFit): CSSProperties["objectFit"] {
  if (fit === "cover") return "cover"
  if (fit === "stretch") return "fill"
  return "contain"
}

function layoutStyle(
  clip: CompositionClip,
  compositionWidth: number,
  compositionHeight: number,
  zIndex: number,
  opacity: number
): CSSProperties {
  const layout = resolveClipLayout(clip, compositionWidth, compositionHeight)
  return {
    position: "absolute",
    left: `${(layout.x / compositionWidth) * 100}%`,
    top: `${(layout.y / compositionHeight) * 100}%`,
    width: `${(layout.width / compositionWidth) * 100}%`,
    height: `${(layout.height / compositionHeight) * 100}%`,
    zIndex,
    objectFit: objectFitFor(layout.fit),
    opacity,
  }
}

function PreviewVideo({
  clip,
  src,
  currentTime,
  isPlaying,
  zIndex,
  compositionWidth,
  compositionHeight,
  opacity,
}: {
  clip: CompositionClip
  src: string
  currentTime: number
  isPlaying: boolean
  zIndex: number
  compositionWidth: number
  compositionHeight: number
  opacity: number
}) {
  const ref = useRef<HTMLVideoElement>(null)
  const localTime = mediaLocalTime(clip, currentTime)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (Math.abs(el.currentTime - localTime) > 0.25) {
      el.currentTime = localTime
    }
  }, [localTime])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (isPlaying) {
      void el.play().catch(() => undefined)
    } else {
      el.pause()
    }
  }, [isPlaying, src])

  return (
    <video
      ref={ref}
      data-clip-id={clip.id}
      data-layer-z={zIndex}
      src={src}
      className="pointer-events-none"
      style={layoutStyle(
        clip,
        compositionWidth,
        compositionHeight,
        zIndex,
        opacity
      )}
      muted
      playsInline
      preload="auto"
    />
  )
}

function PreviewImage({
  clip,
  src,
  zIndex,
  compositionWidth,
  compositionHeight,
  opacity,
}: {
  clip: CompositionClip
  src: string
  zIndex: number
  compositionWidth: number
  compositionHeight: number
  opacity: number
}) {
  return (
    <img
      data-clip-id={clip.id}
      data-layer-z={zIndex}
      src={src}
      alt={clip.label}
      className="pointer-events-none"
      style={layoutStyle(
        clip,
        compositionWidth,
        compositionHeight,
        zIndex,
        opacity
      )}
      draggable={false}
    />
  )
}

function PreviewAudio({
  clip,
  src,
  currentTime,
  isPlaying,
  volume,
}: {
  clip: CompositionClip
  src: string
  currentTime: number
  isPlaying: boolean
  volume: number
}) {
  const ref = useRef<HTMLAudioElement>(null)
  const localTime = mediaLocalTime(clip, currentTime)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (Math.abs(el.currentTime - localTime) > 0.25) {
      el.currentTime = localTime
    }
  }, [localTime])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.volume = Math.min(1, Math.max(0, volume))
  }, [volume])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (isPlaying) {
      void el.play().catch(() => undefined)
    } else {
      el.pause()
    }
  }, [isPlaying, src])

  return (
    <audio
      ref={ref}
      data-clip-id={clip.id}
      src={src}
      preload="auto"
      className="hidden"
    />
  )
}

/**
 * Reusable frontend preview: consumes a composition JSON document and renders
 * every clip that is active at `currentTime` as its own React element.
 * Overlapping layers intentionally produce stacked elements; audio clips play
 * as hidden <audio> elements.
 */
export function CompositionPreview({
  composition,
  currentTime,
  isPlaying = false,
  volume = 1,
  resolveSrc = (path) => path,
  className,
  stageClassName,
}: CompositionPreviewProps) {
  const active = getActiveClipsAtTime(composition, currentTime)
  const allVisual = useMemo(
    () =>
      composition.layers.flatMap((layer) =>
        layer.clips.filter((c) => c.type === "video" || c.type === "image")
      ),
    [composition.layers]
  )
  const visual = active.filter(
    (clip) => clip.type === "video" || clip.type === "image"
  )
  const audio = active.filter((clip) => clip.type === "audio")

  return (
    <div
      className={cn(
        "relative size-full overflow-hidden bg-black",
        className,
        stageClassName
      )}
      data-composition-width={composition.width}
      data-composition-height={composition.height}
    >
      {visual.length === 0 ? (
        <div className="flex size-full flex-col items-center justify-center gap-2 bg-[radial-gradient(ellipse_at_center,oklch(0.22_0_0),oklch(0.12_0_0))]">
          <div className="size-16 rounded-full border border-white/10 bg-white/5" />
          <p className="px-4 text-center text-xs text-white/50">
            {audio.length > 0 ? "Audio only at playhead" : "No clip at playhead"}
          </p>
        </div>
      ) : (
        visual.map((clip) => {
          const src = resolveSrc(clip.path)
          const opacity = compositionClipOpacity(clip, currentTime, allVisual)
          const stackZ = previewStackZIndex(clip, visual)
          if (clip.type === "image") {
            return (
              <PreviewImage
                key={clip.id}
                clip={clip}
                src={src}
                zIndex={stackZ}
                compositionWidth={composition.width}
                compositionHeight={composition.height}
                opacity={opacity}
              />
            )
          }
          return (
            <PreviewVideo
              key={clip.id}
              clip={clip}
              src={src}
              currentTime={currentTime}
              isPlaying={isPlaying}
              zIndex={stackZ}
              compositionWidth={composition.width}
              compositionHeight={composition.height}
              opacity={opacity}
            />
          )
        })
      )}

      {audio.map((clip) => (
        <PreviewAudio
          key={clip.id}
          clip={clip}
          src={resolveSrc(clip.path)}
          currentTime={currentTime}
          isPlaying={isPlaying}
          volume={volume}
        />
      ))}
    </div>
  )
}
