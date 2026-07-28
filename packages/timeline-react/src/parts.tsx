import {
  useEffect,
  useRef,
  type HTMLAttributes,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react"

import { renderWithSlot, type WithAsChild } from "./slot"
import { useTimeline } from "./root"
import { usePlaybackTime } from "./playback-clock"
import { useTimelineInteractionOptional } from "./interaction"

type DivProps = HTMLAttributes<HTMLDivElement> &
  WithAsChild &
  Record<string, unknown>

export function TimelineViewport({ asChild, ...props }: DivProps) {
  const interaction = useTimelineInteractionOptional()
  const localRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    interaction?.setInteractionRoot(localRef.current)
    return () => interaction?.setInteractionRoot(null)
  }, [interaction])

  return renderWithSlot(asChild, {
    ...props,
    ref: (node: HTMLDivElement | null) => {
      localRef.current = node
      interaction?.setInteractionRoot(node)
    },
    "data-timeline-viewport": "",
  })
}

export function TimelineRuler({ asChild, ...props }: DivProps) {
  return renderWithSlot(asChild, { ...props, "data-timeline-ruler": "" })
}

export function TimelinePlayhead({
  asChild,
  className,
  style,
  ...props
}: DivProps) {
  const { pixelsPerSecond } = useTimeline()
  const time = usePlaybackTime()
  return renderWithSlot(asChild, {
    ...props,
    className,
    "data-timeline-playhead": "",
    style: {
      ...(typeof style === "object" && style ? style : {}),
      transform: `translateX(${time * pixelsPerSecond}px)`,
    },
  })
}

export function TimelineTrackList({ asChild, ...props }: DivProps) {
  return renderWithSlot(asChild, { ...props, "data-timeline-track-list": "" })
}

export function TimelineTrack({
  trackId,
  asChild,
  ...props
}: DivProps & { trackId: string }) {
  const { document } = useTimeline()
  const track = document.tracks.find((t) => t.id === trackId)
  return renderWithSlot(asChild, {
    ...props,
    "data-timeline-track": "",
    "data-track-id": trackId,
    "data-track-type": track?.type,
    "data-locked": track?.config?.locked ? "" : undefined,
  })
}

export function TimelineTrackHeader({ asChild, ...props }: DivProps) {
  return renderWithSlot(asChild, {
    ...props,
    "data-timeline-track-header": "",
  })
}

export function TimelineLane({ asChild, ...props }: DivProps) {
  return renderWithSlot(asChild, { ...props, "data-timeline-lane": "" })
}

export function TimelineClip({
  clipId,
  asChild,
  style,
  onPointerDown,
  movable = true,
  ...props
}: DivProps & {
  clipId: string
  /** When true (default), pointer-drag moves the clip WYSIWYG. */
  movable?: boolean
}) {
  const { document, selection, pixelsPerSecond } = useTimeline()
  const interaction = useTimelineInteractionOptional()
  const source =
    interaction?.displayClips.find((c) => c.id === clipId) ??
    document.clips.find((c) => c.id === clipId)
  const selected = selection.clipIds.includes(clipId)
  const moving = interaction?.movingClipIds?.includes(clipId) ?? false
  if (!source) return null

  function handlePointerDown(event: ReactPointerEvent<HTMLElement>) {
    ;(onPointerDown as ((e: ReactPointerEvent<HTMLElement>) => void) | undefined)?.(
      event
    )
    if (event.defaultPrevented) return
    if (!movable || !interaction) return
    interaction.beginClipMove(clipId, event)
  }

  return renderWithSlot(asChild, {
    ...props,
    onPointerDown: handlePointerDown,
    "data-timeline-clip": "",
    "data-clip-id": clipId,
    "data-selected": selected ? "" : undefined,
    "data-dragging": moving ? "" : undefined,
    "data-media-type": source.type,
    style: {
      ...(typeof style === "object" && style ? style : {}),
      left: source.start * pixelsPerSecond,
      width: source.duration * pixelsPerSecond,
    },
  })
}

export function TimelineToolbar({
  children,
  ...props
}: HTMLAttributes<HTMLDivElement> & { children?: ReactNode }) {
  return (
    <div data-timeline-toolbar="" {...props}>
      {children}
    </div>
  )
}
