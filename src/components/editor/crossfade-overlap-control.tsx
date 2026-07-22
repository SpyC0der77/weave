import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover"

import { FRAME_DURATION, snapToFrame } from "./timeline-snap"

type CrossfadeOverlapControlProps = {
  fromClipId: string
  duration: number
  maxDuration: number
  leftPx: number
  widthPx: number
  onChangeDuration: (fromClipId: string, duration: number) => void
  onRemove: (fromClipId: string) => void
}

export function CrossfadeOverlapControl({
  fromClipId,
  duration,
  maxDuration,
  leftPx,
  widthPx,
  onChangeDuration,
  onRemove,
}: CrossfadeOverlapControlProps) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(String(duration))

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) setDraft(String(duration))
      }}
    >
      <PopoverTrigger
        type="button"
        aria-label={`Edit crossfade ${duration}s`}
        title={`Crossfade ${duration}s — click to edit`}
        className="absolute top-1 bottom-1 z-25 cursor-pointer border border-dashed border-white/80 bg-[repeating-linear-gradient(-45deg,transparent,transparent_3px,rgba(255,255,255,0.28)_3px,rgba(255,255,255,0.28)_6px)] shadow-[inset_0_0_0_1px_rgba(0,0,0,0.25)] outline-none hover:brightness-110 focus-visible:ring-2 focus-visible:ring-ring/50"
        style={{
          left: leftPx,
          width: Math.max(widthPx, 8),
        }}
        onPointerDown={(event) => {
          // Don't start clip drag / seek when interacting with the transition.
          event.stopPropagation()
        }}
      />
      <PopoverContent align="center" side="top" className="w-56 gap-3 p-3">
        <PopoverHeader>
          <PopoverTitle>Crossfade</PopoverTitle>
          <PopoverDescription>
            Overlap duration between the two clips.
          </PopoverDescription>
        </PopoverHeader>
        <div className="flex items-center gap-2">
          <Input
            type="number"
            min={FRAME_DURATION}
            max={maxDuration}
            step={FRAME_DURATION}
            value={draft}
            className="h-7 font-mono text-xs"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return
              const next = snapToFrame(Number(draft))
              if (!Number.isFinite(next)) return
              onChangeDuration(fromClipId, next)
              setOpen(false)
            }}
          />
          <span className="text-[0.625rem] text-muted-foreground">sec</span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <Button
            variant="ghost"
            size="xs"
            className="text-destructive"
            onClick={() => {
              onRemove(fromClipId)
              setOpen(false)
            }}
          >
            Remove
          </Button>
          <Button
            size="xs"
            onClick={() => {
              const next = snapToFrame(Number(draft))
              if (!Number.isFinite(next)) return
              onChangeDuration(fromClipId, next)
              setOpen(false)
            }}
          >
            Apply
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
