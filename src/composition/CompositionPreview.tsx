import { useEffect, useMemo, useRef, type CSSProperties } from "react"

import { cn } from "@/lib/utils"

import { ClipEqSvgFilters } from "./ClipEqSvgFilters"
import {
  clipEqFilterId,
  isDefaultClipEq,
} from "./eq"
import {
  compositionClipAudioGain,
  compositionClipInSlideOverlap,
  compositionClipOpacity,
  compositionClipRevealMask,
  compositionClipSlideOffset,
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
  /** Master volume 0–1 for video and audio clips. */
  volume?: number
  /**
   * Resolve a relative composition path (e.g. "media/1.mp4") to a URL the
   * browser can load. Defaults to using the path as-is.
   */
  resolveSrc?: (path: string) => string
  /** Click a visible clip to select; click empty stage to clear. */
  onSelectClip?: (clipId: string | null) => void
  className?: string
  /** Extra class for the stage (aspect-ratio box). */
  stageClassName?: string
}

type StackedClip = CompositionClip & { layerId: string; zIndex: number }

function isClipActive(clip: CompositionClip, currentTime: number): boolean {
  return currentTime >= clip.start && currentTime < clip.end
}

/**
 * Media clock for a clip. Outside its range, park at the in/out edge so the
 * element stays decoded and ready for the next cut / crossfade.
 */
function mediaLocalTime(clip: CompositionClip, currentTime: number): number {
  if (currentTime < clip.start) return clip.in
  if (currentTime >= clip.end) {
    return Math.max(clip.in, clip.out - 0.001)
  }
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
  opacity: number,
  siblings: CompositionClip[],
  currentTime: number
): CSSProperties {
  const layout = resolveClipLayout(clip, compositionWidth, compositionHeight)
  const reveal = compositionClipRevealMask(clip, currentTime, siblings)
  const slide = compositionClipSlideOffset(
    clip,
    currentTime,
    siblings,
    compositionWidth,
    compositionHeight
  )
  // Position via left/top (not transform) so both slide participants stay
  // locked to the same overlap clock without compositor lag.
  const x = layout.x + slide.x
  const y = layout.y + slide.y
  return {
    position: "absolute",
    left: `${(x / compositionWidth) * 100}%`,
    top: `${(y / compositionHeight) * 100}%`,
    width: `${(layout.width / compositionWidth) * 100}%`,
    height: `${(layout.height / compositionHeight) * 100}%`,
    zIndex,
    objectFit: objectFitFor(layout.fit),
    opacity,
    ...(clip.mask?.type === "circle"
      ? { clipPath: "circle(closest-side at 50% 50%)" }
      : {}),
    ...(reveal
      ? {
          ...reveal,
          maskSize: "100% 100%",
          WebkitMaskSize: "100% 100%",
          maskRepeat: "no-repeat",
          WebkitMaskRepeat: "no-repeat",
        }
      : {}),
    ...(!isDefaultClipEq(clip.eq)
      ? { filter: `url(#${clipEqFilterId(clip.id)})` }
      : {}),
  }
}

function PreviewVideo({
  clip,
  src,
  currentTime,
  shouldPlay,
  zIndex,
  compositionWidth,
  compositionHeight,
  opacity,
  volume,
  siblings,
  interactive,
  onSelect,
}: {
  clip: CompositionClip
  src: string
  currentTime: number
  shouldPlay: boolean
  zIndex: number
  compositionWidth: number
  compositionHeight: number
  opacity: number
  volume: number
  siblings: CompositionClip[]
  interactive?: boolean
  onSelect?: () => void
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
    el.volume = Math.min(1, Math.max(0, volume))
    el.muted = volume <= 0
  }, [volume])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (shouldPlay) {
      void el.play().catch(() => undefined)
    } else {
      el.pause()
    }
  }, [shouldPlay, src])

  return (
    <video
      ref={ref}
      data-clip-id={clip.id}
      data-layer-z={zIndex}
      src={src}
      className={cn(
        interactive ? "cursor-pointer" : "pointer-events-none"
      )}
      style={layoutStyle(
        clip,
        compositionWidth,
        compositionHeight,
        zIndex,
        opacity,
        siblings,
        currentTime
      )}
      playsInline
      preload="auto"
      onPointerDown={
        interactive
          ? (event) => {
              event.stopPropagation()
              onSelect?.()
            }
          : undefined
      }
    />
  )
}

function PreviewImage({
  clip,
  src,
  currentTime,
  zIndex,
  compositionWidth,
  compositionHeight,
  opacity,
  siblings,
  interactive,
  onSelect,
}: {
  clip: CompositionClip
  src: string
  currentTime: number
  zIndex: number
  compositionWidth: number
  compositionHeight: number
  opacity: number
  siblings: CompositionClip[]
  interactive?: boolean
  onSelect?: () => void
}) {
  return (
    <img
      data-clip-id={clip.id}
      data-layer-z={zIndex}
      src={src}
      alt={clip.label}
      className={cn(
        interactive ? "cursor-pointer" : "pointer-events-none"
      )}
      style={layoutStyle(
        clip,
        compositionWidth,
        compositionHeight,
        zIndex,
        opacity,
        siblings,
        currentTime
      )}
      draggable={false}
      onPointerDown={
        interactive
          ? (event) => {
              event.stopPropagation()
              onSelect?.()
            }
          : undefined
      }
    />
  )
}

function PreviewAudio({
  clip,
  src,
  currentTime,
  shouldPlay,
  volume,
}: {
  clip: CompositionClip
  src: string
  currentTime: number
  shouldPlay: boolean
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
    el.muted = volume <= 0
  }, [volume])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (shouldPlay) {
      void el.play().catch(() => undefined)
    } else {
      el.pause()
    }
  }, [shouldPlay, src])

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

function collectStackedClips(
  composition: CompositionDocument,
  kind: "video" | "audio"
): StackedClip[] {
  const clips: StackedClip[] = []
  for (const layer of composition.layers) {
    if (layer.kind !== kind) continue
    for (const clip of layer.clips) {
      if (kind === "video" && clip.type !== "video" && clip.type !== "image") {
        continue
      }
      if (kind === "audio" && clip.type !== "audio") continue
      clips.push({
        ...clip,
        layerId: layer.id,
        zIndex: layer.zIndex,
      })
    }
  }
  return clips.sort((a, b) => {
    if (a.zIndex !== b.zIndex) return a.zIndex - b.zIndex
    if (a.start !== b.start) return a.start - b.start
    return a.id.localeCompare(b.id)
  })
}

/**
 * Reusable frontend preview: keeps every visual/audio clip mounted so media
 * stays decoded across cuts and crossfades. Inactive clips are paused at
 * opacity 0 (parked at their in/out edge).
 */
export function CompositionPreview({
  composition,
  currentTime,
  isPlaying = false,
  volume = 1,
  resolveSrc = (path) => path,
  onSelectClip,
  className,
  stageClassName,
}: CompositionPreviewProps) {
  const allVisual = useMemo(
    () => collectStackedClips(composition, "video"),
    [composition]
  )
  const allAudio = useMemo(
    () => collectStackedClips(composition, "audio"),
    [composition]
  )
  const selectable = typeof onSelectClip === "function"

  return (
    <div
      className={cn(
        "relative size-full overflow-hidden bg-black",
        className,
        stageClassName
      )}
      data-composition-width={composition.width}
      data-composition-height={composition.height}
      onPointerDown={
        selectable
          ? () => {
              onSelectClip(null)
            }
          : undefined
      }
    >
      <ClipEqSvgFilters clips={allVisual} />
      {allVisual.map((clip) => {
        const src = resolveSrc(clip.path)
        const inSlide = compositionClipInSlideOverlap(
          clip,
          currentTime,
          allVisual
        )
        const activeNow = isClipActive(clip, currentTime) || inSlide
        // Slide keeps both clips fully opaque while they move together.
        const opacity = !activeNow
          ? 0
          : inSlide
            ? 1
            : compositionClipOpacity(clip, currentTime, allVisual)
        const audioGain = activeNow
          ? compositionClipAudioGain(clip, currentTime, allVisual)
          : 0
        const stackZ = previewStackZIndex(clip, allVisual)
        const interactive = selectable && activeNow && opacity > 0.02
        if (clip.type === "image") {
          return (
            <PreviewImage
              key={clip.id}
              clip={clip}
              src={src}
              currentTime={currentTime}
              zIndex={stackZ}
              compositionWidth={composition.width}
              compositionHeight={composition.height}
              opacity={opacity}
              siblings={allVisual}
              interactive={interactive}
              onSelect={() => onSelectClip?.(clip.id)}
            />
          )
        }
        return (
          <PreviewVideo
            key={clip.id}
            clip={clip}
            src={src}
            currentTime={currentTime}
            shouldPlay={isPlaying && activeNow}
            zIndex={stackZ}
            compositionWidth={composition.width}
            compositionHeight={composition.height}
            opacity={opacity}
            volume={volume * audioGain}
            siblings={allVisual}
            interactive={interactive}
            onSelect={() => onSelectClip?.(clip.id)}
          />
        )
      })}

      {allAudio.map((clip) => {
        const activeNow = isClipActive(clip, currentTime)
        const audioGain = activeNow
          ? compositionClipAudioGain(clip, currentTime, allAudio)
          : 0
        return (
          <PreviewAudio
            key={clip.id}
            clip={clip}
            src={resolveSrc(clip.path)}
            currentTime={currentTime}
            shouldPlay={isPlaying && activeNow}
            volume={volume * audioGain}
          />
        )
      })}
    </div>
  )
}
