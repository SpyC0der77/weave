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
  const anim = "2s linear infinite"

  if (type === "crossfade") {
    return (
      <div
        data-incoming
        className={common}
        style={{ animation: `weave-thumb-xfade ${anim}` }}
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
      <Panel letter="A" tone="blue" />
      <IncomingLayer type={type} />
    </div>
  )
}
