import { useState, type ReactNode } from "react"
import { ChevronDown, Circle, Minus } from "lucide-react"

import {
  CLIP_EQ_LIMITS,
  isDefaultClipEq,
  resolveClipEq,
  type CompositionClipEq,
} from "@/composition"
import { Button } from "@/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Slider } from "@/components/ui/slider"
import { Switch } from "@/components/ui/switch"
import { cn } from "@/lib/utils"

import { CIRCLE_MASK, NONE_MASK, type MaskType } from "./masks"
import { FRAME_DURATION, snapToFrame } from "./timeline-snap"
import {
  DEFAULT_FADE_DURATION,
  MAX_FADE_DURATION,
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
  onSetClipFades: (payload: {
    clipId: string
    fadeIn?: number
    fadeOut?: number
  }) => void
  onTransitionDurationChange: (fromClipId: string, duration: number) => void
  onTransitionDirectionChange: (
    fromClipId: string,
    direction: WipeDirection
  ) => void
  onRemoveTransition: (fromClipId: string) => void
}

function EffectsSection({
  title,
  defaultOpen = true,
  headerAction,
  contentClassName,
  children,
}: {
  title: string
  defaultOpen?: boolean
  headerAction?: ReactNode
  contentClassName?: string
  children: ReactNode
}) {
  return (
    <Collapsible defaultOpen={defaultOpen} className="space-y-2">
      <div className="flex items-center gap-1">
        <CollapsibleTrigger className="group/section flex min-w-0 flex-1 items-center gap-1.5 rounded-sm py-0.5 text-left outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring/30">
          <ChevronDown className="size-3 shrink-0 -rotate-90 text-muted-foreground transition-transform group-data-panel-open/section:rotate-0" />
          <h3 className="text-[0.625rem] font-medium tracking-wide text-muted-foreground uppercase">
            {title}
          </h3>
        </CollapsibleTrigger>
        {headerAction}
      </div>
      <CollapsibleContent className={cn(contentClassName)}>
        {children}
      </CollapsibleContent>
    </Collapsible>
  )
}

function MaskOption({
  value,
  label,
  icon,
}: {
  value: MaskType
  label: string
  icon: ReactNode
}) {
  const id = `mask-${value}`
  return (
    <Label
      htmlFor={id}
      className={cn(
        "flex cursor-pointer items-center gap-3 rounded-lg border border-sidebar-border bg-sidebar-accent/30 p-2.5 transition-colors",
        "hover:bg-sidebar-accent/60 has-data-checked:border-sidebar-ring has-data-checked:bg-sidebar-accent"
      )}
    >
      <RadioGroupItem value={value} id={id} />
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-md bg-muted">
          {icon}
        </div>
        <p className="text-[0.6875rem] font-medium leading-tight">{label}</p>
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
      <EffectsSection title="Transition">
        <p className="text-[0.6875rem] font-medium">
          {transitionLabel(transition.type)}
        </p>
        <p className="text-[0.625rem] text-muted-foreground">
          {transition.fromName} → {transition.toName}
        </p>
      </EffectsSection>

      <EffectsSection title="Duration" contentClassName="space-y-2">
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
      </EffectsSection>

      {showDirection ? (
        <EffectsSection title="Direction">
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
        </EffectsSection>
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

function FadeRow({
  id,
  label,
  enabled,
  duration,
  onEnabledChange,
  onDurationChange,
}: {
  id: string
  label: string
  enabled: boolean
  duration: number
  onEnabledChange: (enabled: boolean) => void
  onDurationChange: (duration: number) => void
}) {
  return (
    <div
      className={cn(
        "rounded-lg border border-sidebar-border bg-sidebar-accent/20 px-2.5 py-2",
        enabled && "bg-sidebar-accent/40"
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id} className="text-[0.6875rem] font-medium">
          {label}
        </Label>
        <Switch
          id={id}
          checked={enabled}
          onCheckedChange={onEnabledChange}
          size="sm"
        />
      </div>
      <div
        className={cn(
          "mt-2 space-y-1.5",
          !enabled && "pointer-events-none opacity-40"
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[0.625rem] text-muted-foreground">
            Duration
          </span>
          <span className="tabular-nums text-[0.625rem] text-muted-foreground">
            {duration.toFixed(2)}s
          </span>
        </div>
        <Slider
          min={FRAME_DURATION}
          max={MAX_FADE_DURATION}
          step={FRAME_DURATION}
          disabled={!enabled}
          value={[Math.min(MAX_FADE_DURATION, Math.max(FRAME_DURATION, duration))]}
          aria-label={`${label} duration in seconds`}
          onValueChange={(next) => {
            const v = Array.isArray(next) ? next[0] : next
            if (typeof v !== "number") return
            onDurationChange(
              Math.min(MAX_FADE_DURATION, Math.max(FRAME_DURATION, snapToFrame(v)))
            )
          }}
        />
      </div>
    </div>
  )
}

function ClipFadeControls({
  clip,
  onSetClipFades,
}: {
  clip: TimelineClip
  onSetClipFades: (payload: {
    clipId: string
    fadeIn?: number
    fadeOut?: number
  }) => void
}) {
  const fadeInEnabled = (clip.fadeIn ?? 0) > 0
  const fadeOutEnabled = (clip.fadeOut ?? 0) > 0
  const [fadeInDuration, setFadeInDuration] = useState(() =>
    fadeInEnabled
      ? Math.min(MAX_FADE_DURATION, clip.fadeIn!)
      : DEFAULT_FADE_DURATION
  )
  const [fadeOutDuration, setFadeOutDuration] = useState(() =>
    fadeOutEnabled
      ? Math.min(MAX_FADE_DURATION, clip.fadeOut!)
      : DEFAULT_FADE_DURATION
  )

  return (
    <div className="grid gap-2">
      <FadeRow
        id="fade-in"
        label="Fade in"
        enabled={fadeInEnabled}
        duration={
          fadeInEnabled
            ? Math.min(MAX_FADE_DURATION, clip.fadeIn!)
            : fadeInDuration
        }
        onEnabledChange={(enabled) => {
          onSetClipFades({
            clipId: clip.id,
            fadeIn: enabled
              ? Math.min(MAX_FADE_DURATION, fadeInDuration)
              : 0,
            fadeOut: clip.fadeOut,
          })
        }}
        onDurationChange={(duration) => {
          const next = Math.min(MAX_FADE_DURATION, duration)
          setFadeInDuration(next)
          if (!fadeInEnabled) return
          onSetClipFades({
            clipId: clip.id,
            fadeIn: next,
            fadeOut: clip.fadeOut,
          })
        }}
      />
      <FadeRow
        id="fade-out"
        label="Fade out"
        enabled={fadeOutEnabled}
        duration={
          fadeOutEnabled
            ? Math.min(MAX_FADE_DURATION, clip.fadeOut!)
            : fadeOutDuration
        }
        onEnabledChange={(enabled) => {
          onSetClipFades({
            clipId: clip.id,
            fadeIn: clip.fadeIn,
            fadeOut: enabled
              ? Math.min(MAX_FADE_DURATION, fadeOutDuration)
              : 0,
          })
        }}
        onDurationChange={(duration) => {
          const next = Math.min(MAX_FADE_DURATION, duration)
          setFadeOutDuration(next)
          if (!fadeOutEnabled) return
          onSetClipFades({
            clipId: clip.id,
            fadeIn: clip.fadeIn,
            fadeOut: next,
          })
        }}
      />
    </div>
  )
}

function ClipEffects({
  clip,
  onMaskChange,
  onEqChange,
  onSetClipFades,
}: {
  clip: TimelineClip | null
  onMaskChange: (maskType: MaskType) => void
  onEqChange: (eq: CompositionClipEq | undefined) => void
  onSetClipFades: (payload: {
    clipId: string
    fadeIn?: number
    fadeOut?: number
  }) => void
}) {
  const canEdit = clip != null && clip.type !== "audio"

  if (!canEdit) {
    return (
      <p className="text-[0.6875rem] text-muted-foreground">
        {clip?.type === "audio"
          ? "Effects apply to video and image clips only."
          : "Select a video or image clip to edit effects."}
      </p>
    )
  }

  const maskValue: MaskType =
    clip.mask?.type === "circle" ? "circle" : "none"
  const eq = resolveClipEq(clip.eq)
  const eqIsDefault = isDefaultClipEq(clip.eq)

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
      <EffectsSection title="Fade" contentClassName="space-y-2">
        <ClipFadeControls
          key={clip.id}
          clip={clip}
          onSetClipFades={onSetClipFades}
        />
      </EffectsSection>

      <EffectsSection title="Mask" contentClassName="space-y-2">
        <RadioGroup
          value={maskValue}
          onValueChange={(value) => onMaskChange(value as MaskType)}
          className="gap-2"
        >
          <MaskOption
            value={NONE_MASK.type}
            label={NONE_MASK.label}
            icon={<Minus className="size-4 text-muted-foreground" />}
          />
          <MaskOption
            value={CIRCLE_MASK.type}
            label={CIRCLE_MASK.label}
            icon={<Circle className="size-4 text-muted-foreground" />}
          />
        </RadioGroup>
      </EffectsSection>

      <EffectsSection
        title="Equalizer"
        contentClassName="space-y-3"
        headerAction={
          !eqIsDefault ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 px-2 text-[0.625rem]"
              onClick={() => onEqChange(undefined)}
            >
              Reset
            </Button>
          ) : null
        }
      >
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
        </div>
      </EffectsSection>
    </div>
  )
}

export function EffectsPanel({
  clip,
  transition,
  onMaskChange,
  onEqChange,
  onSetClipFades,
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
              onSetClipFades={onSetClipFades}
            />
          )}
        </div>
      </ScrollArea>
    </aside>
  )
}
