import { cn } from "@/lib/utils"

import type { TransitionType } from "./transitions"

function Panel({
  letter,
  tone,
}: {
  letter: "A" | "B"
  tone: "blue" | "orange"
}) {
  return (
    <div
      className={cn(
        "absolute inset-0 flex items-center justify-center text-[0.7rem] font-semibold tracking-wide text-white",
        tone === "blue" ? "bg-blue-600" : "bg-orange-500"
      )}
    >
      {letter}
    </div>
  )
}

function IncomingLayer({ type }: { type: TransitionType }) {
  const common = "absolute inset-0"
  // Match preview/render ease-in-out cubic (defaults on for spatial transitions).
  const anim = "2s cubic-bezier(0.65, 0, 0.35, 1) infinite"

  if (type === "crossfade") {
    return (
      <div
        data-incoming
        className={common}
        style={{ animation: "weave-thumb-xfade 2s linear infinite" }}
      >
        <Panel letter="B" tone="orange" />
      </div>
    )
  }

  if (type === "slide") {
    return (
      <div
        data-incoming
        className={common}
        style={{ animation: `weave-thumb-slide-in ${anim}` }}
      >
        <Panel letter="B" tone="orange" />
      </div>
    )
  }

  if (type === "wipe") {
    return (
      <div
        data-incoming
        className={common}
        style={{ animation: `weave-thumb-wipe ${anim}` }}
      >
        <Panel letter="B" tone="orange" />
      </div>
    )
  }

  if (type === "smoothwipe") {
    return (
      <div
        data-incoming
        className={common}
        style={{
          animation: `weave-thumb-smoothwipe ${anim}`,
          WebkitMaskImage:
            "linear-gradient(to right, #000 35%, transparent 65%)",
          maskImage: "linear-gradient(to right, #000 35%, transparent 65%)",
          WebkitMaskSize: "250% 100%",
          maskSize: "250% 100%",
          WebkitMaskRepeat: "no-repeat",
          maskRepeat: "no-repeat",
        }}
      >
        <Panel letter="B" tone="orange" />
      </div>
    )
  }

  if (type === "clockwipe") {
    return (
      <div
        data-incoming
        className={cn(common, "weave-thumb-clockwipe")}
        style={{
          animation: `weave-thumb-clockwipe ${anim}`,
          WebkitMaskImage:
            "conic-gradient(from 0deg at 50% 50%, #000 0deg, #000 var(--clock-angle), transparent var(--clock-angle))",
          maskImage:
            "conic-gradient(from 0deg at 50% 50%, #000 0deg, #000 var(--clock-angle), transparent var(--clock-angle))",
        }}
      >
        <Panel letter="B" tone="orange" />
      </div>
    )
  }

  return (
    <div
      data-incoming
      className={common}
      style={{ animation: `weave-thumb-iris ${anim}` }}
    >
      <Panel letter="B" tone="orange" />
    </div>
  )
}

function OutgoingLayer({ type }: { type: TransitionType }) {
  if (type === "slide") {
    return (
      <div
        data-outgoing
        className="absolute inset-0"
        style={{
          animation:
            "weave-thumb-slide-out 2s cubic-bezier(0.65, 0, 0.35, 1) infinite",
        }}
      >
        <Panel letter="A" tone="blue" />
      </div>
    )
  }

  return <Panel letter="A" tone="blue" />
}

/** Looping A→B preview thumb for the transitions gallery. */
export function TransitionThumb({
  type,
  className,
}: {
  type: TransitionType
  className?: string
}) {
  return (
    <div
      className={cn(
        "weave-transition-thumb relative size-12 shrink-0 overflow-hidden rounded-md ring-1 ring-black/10",
        className
      )}
      aria-hidden
    >
      <OutgoingLayer type={type} />
      <IncomingLayer type={type} />
    </div>
  )
}
