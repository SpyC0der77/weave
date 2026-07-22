import type { ReactNode } from "react"
import { Square } from "lucide-react"

import {
  CLIP_EQ_LIMITS,
  isDefaultClipEq,
  resolveClipEq,
  type CompositionClipEq,
} from "@/composition"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Slider } from "@/components/ui/slider"
import { cn } from "@/lib/utils"

import { CIRCLE_MASK, NONE_MASK, type MaskType } from "./masks"
import { FRAME_DURATION, snapToFrame } from "./timeline-snap"
import {
  transitionLabel,
  usesWipeDirection,
  WIPE_DIRECTIONS,
  type TransitionType,
  type WipeDirection,
} from "./transitions"
import type { TimelineClip } from "./types"

export type SelectedTransition = {
  fromClipId: string
  toClipId: string
  type: TransitionType
  duration: number
  direction?: WipeDirection
  maxDuration: number
  fromName: string
  toName: string
}

type EffectsPanelProps = {
  clip: TimelineClip | null
  transition: SelectedTransition | null
  onMaskChange: (maskType: MaskType) => void
  onEqChange: (eq: CompositionClipEq | undefined) => void
  onTransitionDurationChange: (fromClipId: string, duration: number) => void
  onTransitionDirectionChange: (
    fromClipId: string,
    direction: WipeDirection
  ) => void
  onRemoveTransition: (fromClipId: string) => void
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

function EqSliderRow({
  label,
  value,
  min,
  max,
  step,
  disabled,
  onChange,
  format = (n) => n.toFixed(2),
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  disabled?: boolean
  onChange: (value: number) => void
  format?: (n: number) => string
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <Label className="text-[0.6875rem] font-medium">{label}</Label>
        <span className="tabular-nums text-[0.625rem] text-muted-foreground">
          {format(value)}
        </span>
      </div>
      <Slider
        min={min}
        max={max}
        step={step}
        value={[value]}
        disabled={disabled}
        onValueChange={(next) => {
          const v = Array.isArray(next) ? next[0] : next
          if (typeof v === "number") onChange(v)
        }}
      />
    </div>
  )
}

function TransitionEffects({
  transition,
  onDurationChange,
  onDirectionChange,
  onRemove,
}: {
  transition: SelectedTransition
  onDurationChange: (fromClipId: string, duration: number) => void
  onDirectionChange: (fromClipId: string, direction: WipeDirection) => void
  onRemove: (fromClipId: string) => void
}) {
  const showDirection = usesWipeDirection(transition.type)

  return (
    <div className="space-y-4">
      <section className="space-y-2">
        <h3 className="text-[0.625rem] font-medium tracking-wide text-muted-foreground uppercase">
          Transition
        </h3>
        <p className="text-[0.6875rem] font-medium">
          {transitionLabel(transition.type)}
        </p>
        <p className="text-[0.625rem] text-muted-foreground">
          {transition.fromName} → {transition.toName}
        </p>
      </section>

      <section className="space-y-2">
        <Label
          htmlFor="transition-duration"
          className="text-[0.625rem] font-medium tracking-wide text-muted-foreground uppercase"
        >
          Duration
        </Label>
        <div className="flex items-center gap-2">
          <Input
            id="transition-duration"
            type="number"
            min={FRAME_DURATION}
            max={transition.maxDuration}
            step={FRAME_DURATION}
            value={transition.duration}
            className="h-7 font-mono text-xs"
            onChange={(e) => {
              const next = snapToFrame(Number(e.target.value))
              if (!Number.isFinite(next)) return
              onDurationChange(
                transition.fromClipId,
                Math.min(
                  transition.maxDuration,
                  Math.max(FRAME_DURATION, next)
                )
              )
            }}
          />
          <span className="text-[0.625rem] text-muted-foreground">sec</span>
        </div>
        <EqSliderRow
          label="Overlap"
          value={transition.duration}
          min={FRAME_DURATION}
          max={Math.max(FRAME_DURATION, transition.maxDuration)}
          step={FRAME_DURATION}
          onChange={(duration) =>
            onDurationChange(transition.fromClipId, duration)
          }
          format={(n) => `${n.toFixed(2)}s`}
        />
      </section>

      {showDirection ? (
        <section className="space-y-2">
          <Label
            htmlFor="transition-direction"
            className="text-[0.625rem] font-medium tracking-wide text-muted-foreground uppercase"
          >
            Direction
          </Label>
          <select
            id="transition-direction"
            className="h-7 w-full rounded-md border border-input bg-input/20 px-2 text-xs outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30"
            value={transition.direction ?? "left"}
            onChange={(e) =>
              onDirectionChange(
                transition.fromClipId,
                e.target.value as WipeDirection
              )
            }
          >
            {WIPE_DIRECTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </section>
      ) : null}

      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="w-full text-destructive"
        onClick={() => onRemove(transition.fromClipId)}
      >
        Remove transition
      </Button>
    </div>
  )
}

function ClipEffects({
  clip,
  onMaskChange,
  onEqChange,
}: {
  clip: TimelineClip | null
  onMaskChange: (maskType: MaskType) => void
  onEqChange: (eq: CompositionClipEq | undefined) => void
}) {
  const canEdit = clip != null && clip.type !== "audio"
  const maskValue: MaskType =
    canEdit && clip.mask?.type === "circle" ? "circle" : "none"
  const eq = resolveClipEq(clip?.eq)
  const eqIsDefault = isDefaultClipEq(clip?.eq)

  function patchEq(partial: Partial<CompositionClipEq>) {
    const next = resolveClipEq({ ...eq, ...partial })
    onEqChange(
      isDefaultClipEq(next)
        ? undefined
        : {
            contrast: next.contrast,
            brightness: next.brightness,
            saturation: next.saturation,
            gamma: next.gamma,
          }
    )
  }

  return (
    <div className="space-y-5">
      <section className="space-y-2">
        <h3 className="text-[0.625rem] font-medium tracking-wide text-muted-foreground uppercase">
          Mask
        </h3>
        {!canEdit ? (
          <p className="text-[0.625rem] text-muted-foreground">
            {clip?.type === "audio"
              ? "Effects apply to video and image clips only."
              : "Select a video or image clip to edit effects."}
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

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[0.625rem] font-medium tracking-wide text-muted-foreground uppercase">
            Equalizer
          </h3>
          {canEdit && !eqIsDefault ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 px-2 text-[0.625rem]"
              onClick={() => onEqChange(undefined)}
            >
              Reset
            </Button>
          ) : null}
        </div>
        {!canEdit ? (
          <p className="text-[0.625rem] text-muted-foreground">
            Select a video or image clip to adjust color.
          </p>
        ) : (
          <div className="space-y-3">
            <EqSliderRow
              label="Contrast"
              value={eq.contrast}
              min={CLIP_EQ_LIMITS.contrast.min}
              max={CLIP_EQ_LIMITS.contrast.max}
              step={CLIP_EQ_LIMITS.contrast.step}
              onChange={(contrast) => patchEq({ contrast })}
            />
            <EqSliderRow
              label="Brightness"
              value={eq.brightness}
              min={CLIP_EQ_LIMITS.brightness.min}
              max={CLIP_EQ_LIMITS.brightness.max}
              step={CLIP_EQ_LIMITS.brightness.step}
              onChange={(brightness) => patchEq({ brightness })}
            />
            <EqSliderRow
              label="Saturation"
              value={eq.saturation}
              min={CLIP_EQ_LIMITS.saturation.min}
              max={CLIP_EQ_LIMITS.saturation.max}
              step={CLIP_EQ_LIMITS.saturation.step}
              onChange={(saturation) => patchEq({ saturation })}
            />
            <EqSliderRow
              label="Gamma"
              value={eq.gamma}
              min={CLIP_EQ_LIMITS.gamma.min}
              max={CLIP_EQ_LIMITS.gamma.max}
              step={CLIP_EQ_LIMITS.gamma.step}
              onChange={(gamma) => patchEq({ gamma })}
            />
            <p className="text-[0.625rem] text-muted-foreground">
              Matches FFmpeg <code className="text-[0.6rem]">eq</code> in the
              final render. Preview uses SVG filters.
            </p>
          </div>
        )}
      </section>
    </div>
  )
}

export function EffectsPanel({
  clip,
  transition,
  onMaskChange,
  onEqChange,
  onTransitionDurationChange,
  onTransitionDirectionChange,
  onRemoveTransition,
}: EffectsPanelProps) {
  const subtitle = transition
    ? `${transitionLabel(transition.type)} · ${transition.duration.toFixed(2)}s`
    : clip
      ? clip.type === "audio"
        ? `${clip.name} · audio`
        : clip.name
      : "Select a clip or transition"

  return (
    <aside className="flex h-full min-h-0 flex-col bg-sidebar text-sidebar-foreground">
      <div className="border-b border-sidebar-border px-3 py-2">
        <p className="text-xs font-medium">Effects</p>
        <p className="mt-0.5 truncate text-[0.625rem] text-muted-foreground">
          {subtitle}
        </p>
      </div>

      <ScrollArea className="min-h-0 flex-1">
        <div className="p-3">
          {transition ? (
            <TransitionEffects
              transition={transition}
              onDurationChange={onTransitionDurationChange}
              onDirectionChange={onTransitionDirectionChange}
              onRemove={onRemoveTransition}
            />
          ) : (
            <ClipEffects
              clip={clip}
              onMaskChange={onMaskChange}
              onEqChange={onEqChange}
            />
          )}
        </div>
      </ScrollArea>
    </aside>
  )
}
