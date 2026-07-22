import type { ReactNode } from "react"
import { Square } from "lucide-react"

import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { ScrollArea } from "@/components/ui/scroll-area"
import { cn } from "@/lib/utils"

import { CIRCLE_MASK, NONE_MASK, type MaskType } from "./masks"
import type { TimelineClip } from "./types"

type EffectsPanelProps = {
  clip: TimelineClip | null
  onMaskChange: (maskType: MaskType) => void
}

function MaskOption({
  value,
  label,
  description,
  icon,
}: {
  value: MaskType
  label: string
  description: string
  icon: ReactNode
}) {
  const id = `mask-${value}`
  return (
    <Label
      htmlFor={id}
      className={cn(
        "flex cursor-pointer items-start gap-3 rounded-lg border border-sidebar-border bg-sidebar-accent/30 p-2.5 transition-colors",
        "hover:bg-sidebar-accent/60 has-data-checked:border-sidebar-ring has-data-checked:bg-sidebar-accent"
      )}
    >
      <RadioGroupItem value={value} id={id} className="mt-0.5" />
      <div className="flex min-w-0 flex-1 items-start gap-2.5">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-md bg-muted">
          {icon}
        </div>
        <div className="min-w-0">
          <p className="text-[0.6875rem] font-medium leading-tight">{label}</p>
          <p className="mt-0.5 text-[0.625rem] font-normal text-muted-foreground">
            {description}
          </p>
        </div>
      </div>
    </Label>
  )
}

export function EffectsPanel({ clip, onMaskChange }: EffectsPanelProps) {
  const canEditMask = clip != null && clip.type !== "audio"
  const maskValue: MaskType =
    canEditMask && clip.mask?.type === "circle" ? "circle" : "none"

  return (
    <aside className="flex h-full min-h-0 flex-col bg-sidebar text-sidebar-foreground">
      <div className="border-b border-sidebar-border px-3 py-2">
        <p className="text-xs font-medium">Effects</p>
        <p className="mt-0.5 truncate text-[0.625rem] text-muted-foreground">
          {clip
            ? clip.type === "audio"
              ? `${clip.name} · audio`
              : clip.name
            : "Select a clip on the timeline"}
        </p>
      </div>

      <ScrollArea className="min-h-0 flex-1">
        <div className="space-y-4 p-3">
          <section className="space-y-2">
            <h3 className="text-[0.625rem] font-medium tracking-wide text-muted-foreground uppercase">
              Mask
            </h3>
            {!canEditMask ? (
              <p className="text-[0.625rem] text-muted-foreground">
                {clip?.type === "audio"
                  ? "Masks apply to video and image clips only."
                  : "Select a video or image clip to edit its mask."}
              </p>
            ) : (
              <RadioGroup
                value={maskValue}
                onValueChange={(value) => onMaskChange(value as MaskType)}
                className="gap-2"
              >
                <MaskOption
                  value={NONE_MASK.type}
                  label={NONE_MASK.label}
                  description={NONE_MASK.description}
                  icon={<Square className="size-4 text-muted-foreground" />}
                />
                <MaskOption
                  value={CIRCLE_MASK.type}
                  label={CIRCLE_MASK.label}
                  description={CIRCLE_MASK.description}
                  icon={
                    <div className="size-5 overflow-hidden rounded-full bg-[linear-gradient(135deg,oklch(0.55_0.12_250),oklch(0.55_0.1_320))]" />
                  }
                />
              </RadioGroup>
            )}
          </section>
        </div>
      </ScrollArea>
    </aside>
  )
}
