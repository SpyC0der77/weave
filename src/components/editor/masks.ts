import type { CompositionClipMask } from "@/composition"

export type MaskType = "circle" | "none"

export const CIRCLE_MASK = {
  id: "mask-circle",
  type: "circle" as const,
  label: "Circle",
  description: "Round picture-in-picture mask",
}

export const NONE_MASK = {
  id: "mask-none",
  type: "none" as const,
  label: "None",
  description: "No shape mask",
}

export function maskFromType(
  type: MaskType
): CompositionClipMask | undefined {
  if (type === "circle") return { type: "circle" }
  return undefined
}
