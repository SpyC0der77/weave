import { cn } from "@/lib/utils"

import { transitionLabel, type TransitionType } from "./transitions"

type TransitionOverlapControlProps = {
  fromClipId: string
  type: TransitionType
  duration: number
  leftPx: number
  widthPx: number
  selected: boolean
  onSelect: (fromClipId: string) => void
}

export function TransitionOverlapControl({
  fromClipId,
  type,
  duration,
  leftPx,
  widthPx,
  selected,
  onSelect,
}: TransitionOverlapControlProps) {
  const label = transitionLabel(type)

  return (
    <button
      type="button"
      aria-label={`${label} ${duration}s`}
      aria-pressed={selected}
      data-transition
      title={`${label} ${duration}s`}
      className={cn(
        "absolute top-1 bottom-1 z-25 cursor-pointer border border-dashed outline-none",
        "bg-[repeating-linear-gradient(-45deg,transparent,transparent_3px,rgba(255,255,255,0.28)_3px,rgba(255,255,255,0.28)_6px)]",
        "shadow-[inset_0_0_0_1px_rgba(0,0,0,0.25)] hover:brightness-110",
        "focus-visible:ring-2 focus-visible:ring-ring/50",
        selected
          ? "border-sky-300 ring-2 ring-sky-400/70 brightness-110"
          : "border-white/80"
      )}
      style={{
        left: leftPx,
        width: Math.max(widthPx, 8),
      }}
      onPointerDown={(event) => {
        event.stopPropagation()
        event.preventDefault()
        onSelect(fromClipId)
      }}
    />
  )
}
