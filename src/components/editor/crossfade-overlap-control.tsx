import { Blend } from "lucide-react"

import { cn } from "@/lib/utils"

import {
  getTransitionDragPayload,
  isTransitionDrag,
  transitionLabel,
  type TransitionDirection,
  type TransitionType,
} from "./transitions"

type TransitionOverlapControlProps = {
  fromClipId: string
  trackId: string
  type: TransitionType
  duration: number
  leftPx: number
  widthPx: number
  selected: boolean
  onSelect: (fromClipId: string) => void
  /** Drop a gallery transition on this overlap to replace type (keep duration). */
  onDropTransition?: (payload: {
    type: TransitionType
    duration: number
    direction?: TransitionDirection
    trackId: string
    time: number
  }) => void
  /** Timeline time at the center of the overlap (for junction lookup). */
  overlapMidTime: number
}

export function TransitionOverlapControl({
  fromClipId,
  trackId,
  type,
  duration,
  leftPx,
  widthPx,
  selected,
  onSelect,
  onDropTransition,
  overlapMidTime,
}: TransitionOverlapControlProps) {
  const label = transitionLabel(type)
  const width = Math.max(widthPx, 8)
  const showCaption = width >= 36

  return (
    <button
      type="button"
      aria-label={`${label} ${duration}s`}
      aria-pressed={selected}
      data-transition
      title={`${label} ${duration}s — drop a transition to replace`}
      className={cn(
        "absolute top-1 bottom-1 z-25 flex cursor-pointer flex-col items-center justify-center gap-0.5 overflow-hidden border outline-none",
        "bg-linear-to-br from-zinc-500/85 via-zinc-600/80 to-zinc-700/85",
        "shadow-[inset_0_0_0_1px_rgba(0,0,0,0.25)] hover:brightness-110",
        "focus-visible:ring-2 focus-visible:ring-ring/50",
        selected
          ? "border-sky-300 ring-2 ring-sky-400/70 brightness-110"
          : "border-white/50"
      )}
      style={{
        left: leftPx,
        width,
      }}
      onPointerDown={(event) => {
        event.stopPropagation()
        event.preventDefault()
        onSelect(fromClipId)
      }}
      onDragOver={(event) => {
        if (!isTransitionDrag(event) || !onDropTransition) return
        event.preventDefault()
        event.stopPropagation()
        event.dataTransfer.dropEffect = "copy"
      }}
      onDrop={(event) => {
        if (!onDropTransition) return
        const payload = getTransitionDragPayload(event)
        if (!payload) return
        event.preventDefault()
        event.stopPropagation()
        onDropTransition({
          type: payload.type,
          duration: payload.duration,
          direction: payload.direction,
          trackId,
          time: overlapMidTime,
        })
      }}
    >
      <Blend
        className={cn(
          "shrink-0 text-white drop-shadow-sm",
          showCaption ? "size-3.5" : "size-3"
        )}
        aria-hidden
      />
      {showCaption ? (
        <span className="max-w-full truncate px-0.5 text-center text-[0.5625rem] font-semibold leading-tight text-white drop-shadow-sm">
          {label}
        </span>
      ) : null}
    </button>
  )
}
