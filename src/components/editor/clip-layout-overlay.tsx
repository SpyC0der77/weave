import { useCallback, useRef, type PointerEvent as ReactPointerEvent } from "react"

import { resolveClipLayout } from "@/composition"
import type { CompositionClipLayout, CompositionDocument } from "@/composition"

import {
  clampLayout,
  resizeLayoutWithAspect,
} from "./clip-layout"

type Handle = "move" | "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw"

type ClipLayoutOverlayProps = {
  composition: CompositionDocument
  clipId: string
  /** width / height of the source media */
  aspectRatio: number
  onLayoutChange: (clipId: string, layout: CompositionClipLayout) => void
}

function findClip(
  composition: CompositionDocument,
  clipId: string
): CompositionDocument["layers"][number]["clips"][number] | null {
  for (const layer of composition.layers) {
    const clip = layer.clips.find((c) => c.id === clipId)
    if (clip && (clip.type === "video" || clip.type === "image")) {
      return clip
    }
  }
  return null
}

export function ClipLayoutOverlay({
  composition,
  clipId,
  aspectRatio,
  onLayoutChange,
}: ClipLayoutOverlayProps) {
  const stageRef = useRef<HTMLDivElement>(null)
  const clip = findClip(composition, clipId)
  const layout = clip
    ? resolveClipLayout(clip, composition.width, composition.height)
    : null

  const clientToComposition = useCallback(
    (clientX: number, clientY: number) => {
      const stage = stageRef.current
      if (!stage) return { x: 0, y: 0 }
      const rect = stage.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 }
      return {
        x: ((clientX - rect.left) / rect.width) * composition.width,
        y: ((clientY - rect.top) / rect.height) * composition.height,
      }
    },
    [composition.height, composition.width]
  )

  const beginDrag = useCallback(
    (handle: Handle, event: ReactPointerEvent) => {
      if (!clip || !layout) return
      event.preventDefault()
      event.stopPropagation()

      const origin = clientToComposition(event.clientX, event.clientY)
      const startLayout = { ...layout }
      const pointerId = event.pointerId
      const target = event.currentTarget as HTMLElement
      target.setPointerCapture(pointerId)

      const commit = (ev: PointerEvent) => {
        const point = clientToComposition(ev.clientX, ev.clientY)
        const dx = point.x - origin.x
        const dy = point.y - origin.y
        const next =
          handle === "move"
            ? {
                ...startLayout,
                x: startLayout.x + dx,
                y: startLayout.y + dy,
              }
            : resizeLayoutWithAspect(
                startLayout,
                handle,
                dx,
                dy,
                aspectRatio
              )
        onLayoutChange(
          clip.id,
          clampLayout(
            next,
            composition.width,
            composition.height,
            aspectRatio
          )
        )
      }

      const onMove = (ev: PointerEvent) => {
        commit(ev)
      }

      const onUp = (ev: PointerEvent) => {
        target.releasePointerCapture(pointerId)
        window.removeEventListener("pointermove", onMove)
        window.removeEventListener("pointerup", onUp)
        commit(ev)
      }

      window.addEventListener("pointermove", onMove)
      window.addEventListener("pointerup", onUp)
    },
    [
      aspectRatio,
      clientToComposition,
      clip,
      composition.height,
      composition.width,
      layout,
      onLayoutChange,
    ]
  )

  if (!clip || !layout) return null

  const isCircleMask = clip.mask?.type === "circle"
  const left = (layout.x / composition.width) * 100
  const top = (layout.y / composition.height) * 100
  const width = (layout.width / composition.width) * 100
  const height = (layout.height / composition.height) * 100

  const handles: Array<{ id: Exclude<Handle, "move">; className: string }> = [
    { id: "nw", className: "left-0 top-0 -translate-x-1/2 -translate-y-1/2 cursor-nwse-resize" },
    { id: "n", className: "left-1/2 top-0 -translate-x-1/2 -translate-y-1/2 cursor-ns-resize" },
    { id: "ne", className: "right-0 top-0 translate-x-1/2 -translate-y-1/2 cursor-nesw-resize" },
    { id: "e", className: "right-0 top-1/2 translate-x-1/2 -translate-y-1/2 cursor-ew-resize" },
    { id: "se", className: "right-0 bottom-0 translate-x-1/2 translate-y-1/2 cursor-nwse-resize" },
    { id: "s", className: "bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2 cursor-ns-resize" },
    { id: "sw", className: "bottom-0 left-0 -translate-x-1/2 translate-y-1/2 cursor-nesw-resize" },
    { id: "w", className: "left-0 top-1/2 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize" },
  ]

  return (
    <div
      ref={stageRef}
      className="pointer-events-none absolute inset-0 z-[10000] overflow-visible"
    >
      <div
        className={
          isCircleMask
            ? "pointer-events-auto absolute cursor-move rounded-full border border-sky-400/90 shadow-[0_0_0_1px_rgba(0,0,0,0.35)]"
            : "pointer-events-auto absolute cursor-move border border-sky-400/90 shadow-[0_0_0_1px_rgba(0,0,0,0.35)]"
        }
        style={{
          left: `${left}%`,
          top: `${top}%`,
          width: `${width}%`,
          height: `${height}%`,
        }}
        onPointerDown={(event) => beginDrag("move", event)}
      >
        {handles.map((handle) => (
          <button
            key={handle.id}
            type="button"
            aria-label={`Resize ${handle.id}`}
            className={`absolute size-2.5 rounded-sm border border-sky-300 bg-white shadow ${handle.className}`}
            onPointerDown={(event) => beginDrag(handle.id, event)}
          />
        ))}
      </div>
    </div>
  )
}
