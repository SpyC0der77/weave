import type { ClipLayout } from "./types"

export const MIN_CLIP_LAYOUT_SIZE = 32

/** yuv420p / yuva420p need even dimensions — round to nearest even ≥ min. */
export function toEven(n: number, min = 0): number {
  const rounded = Math.round(n)
  const even = rounded - (rounded % 2)
  return Math.max(min, even)
}

/** Largest centered rect with `aspectRatio` (width/height) that fits the frame. */
export function fittedLayout(
  compositionWidth: number,
  compositionHeight: number,
  aspectRatio: number
): ClipLayout {
  const aspect = aspectRatio > 0 ? aspectRatio : compositionWidth / compositionHeight
  const frameAspect = compositionWidth / compositionHeight

  let width: number
  let height: number
  if (aspect > frameAspect) {
    width = compositionWidth
    height = width / aspect
  } else {
    height = compositionHeight
    width = height * aspect
  }

  return clampLayout(
    {
      x: (compositionWidth - width) / 2,
      y: (compositionHeight - height) / 2,
      width,
      height,
      fit: "contain",
    },
    compositionWidth,
    compositionHeight,
    aspect
  )
}

export function scaleLayout(
  layout: ClipLayout,
  fromWidth: number,
  fromHeight: number,
  toWidth: number,
  toHeight: number,
  aspectRatio: number
): ClipLayout {
  if (fromWidth <= 0 || fromHeight <= 0) return { ...layout }
  const sx = toWidth / fromWidth
  const sy = toHeight / fromHeight
  const scaled = {
    ...layout,
    x: layout.x * sx,
    y: layout.y * sy,
    width: layout.width * sx,
    height: layout.height * sy,
  }
  return clampLayout(scaled, toWidth, toHeight, aspectRatio)
}

/**
 * Clamp layout inside the composition while preserving aspect ratio
 * (width / height). Size and position are snapped to even pixels so
 * preview matches ffmpeg yuva420p constraints.
 */
export function clampLayout(
  layout: ClipLayout,
  compositionWidth: number,
  compositionHeight: number,
  aspectRatio: number
): ClipLayout {
  const aspect =
    aspectRatio > 0 ? aspectRatio : layout.width / Math.max(1, layout.height)

  let width = Math.max(MIN_CLIP_LAYOUT_SIZE, layout.width)
  let height = width / aspect

  if (height < MIN_CLIP_LAYOUT_SIZE) {
    height = MIN_CLIP_LAYOUT_SIZE
    width = height * aspect
  }

  if (width > compositionWidth) {
    width = compositionWidth
    height = width / aspect
  }
  if (height > compositionHeight) {
    height = compositionHeight
    width = height * aspect
  }

  // If the frame is smaller than the minimum in one axis, fit what we can.
  if (width > compositionWidth) {
    width = compositionWidth
    height = width / aspect
  }
  if (height > compositionHeight) {
    height = compositionHeight
    width = height * aspect
  }

  // Snap to even dims (encoder-safe), then re-fit if needed.
  width = toEven(width, MIN_CLIP_LAYOUT_SIZE)
  height = toEven(width / aspect, MIN_CLIP_LAYOUT_SIZE)
  width = toEven(height * aspect, MIN_CLIP_LAYOUT_SIZE)
  height = toEven(width / aspect, MIN_CLIP_LAYOUT_SIZE)

  if (width > compositionWidth) {
    width = toEven(compositionWidth, 2)
    height = toEven(width / aspect, 2)
  }
  if (height > compositionHeight) {
    height = toEven(compositionHeight, 2)
    width = toEven(height * aspect, 2)
  }

  const x = toEven(
    Math.min(
      Math.max(0, layout.x),
      Math.max(0, compositionWidth - width)
    ),
    0
  )
  const y = toEven(
    Math.min(
      Math.max(0, layout.y),
      Math.max(0, compositionHeight - height)
    ),
    0
  )

  return { ...layout, x, y, width, height, fit: layout.fit ?? "contain" }
}

type ResizeHandle = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw"

/** Resize while keeping width/height = aspectRatio. */
export function resizeLayoutWithAspect(
  start: ClipLayout,
  handle: ResizeHandle,
  dx: number,
  dy: number,
  aspectRatio: number
): ClipLayout {
  const aspect = aspectRatio > 0 ? aspectRatio : start.width / Math.max(1, start.height)
  const right = start.x + start.width
  const bottom = start.y + start.height

  let width = start.width
  let height = start.height
  let x = start.x
  let y = start.y

  if (handle === "e" || handle === "w") {
    width = handle === "e" ? start.width + dx : start.width - dx
    height = width / aspect
    y = start.y + (start.height - height) / 2
    if (handle === "w") x = right - width
  } else if (handle === "n" || handle === "s") {
    height = handle === "s" ? start.height + dy : start.height - dy
    width = height * aspect
    x = start.x + (start.width - width) / 2
    if (handle === "n") y = bottom - height
  } else {
    // Corners: prefer the axis with the larger relative change.
    const widthFromX = handle.includes("e")
      ? start.width + dx
      : start.width - dx
    const heightFromY = handle.includes("s")
      ? start.height + dy
      : start.height - dy
    const scaleX = widthFromX / start.width
    const scaleY = heightFromY / start.height
    const scale = Math.abs(scaleX - 1) >= Math.abs(scaleY - 1) ? scaleX : scaleY
    width = start.width * scale
    height = width / aspect

    if (handle.includes("w")) x = right - width
    if (handle.includes("n")) y = bottom - height
  }

  return { ...start, x, y, width, height }
}

/**
 * Shrink a layout box to a centered square using min(width, height).
 * Circle masks fill this square (diameter = side), matching ffmpeg.
 */
export function squareLayoutForCircleMask(
  layout: ClipLayout,
  compositionWidth: number,
  compositionHeight: number
): ClipLayout {
  const side = Math.min(layout.width, layout.height)
  const cx = layout.x + layout.width / 2
  const cy = layout.y + layout.height / 2
  return clampLayout(
    {
      ...layout,
      x: cx - side / 2,
      y: cy - side / 2,
      width: side,
      height: side,
    },
    compositionWidth,
    compositionHeight,
    1
  )
}

/**
 * Rebuild a layout at the current center using the source aspect ratio.
 * Uses the square's side as the shorter edge of the restored rect.
 */
export function restoreLayoutFromAspect(
  layout: ClipLayout,
  aspectRatio: number,
  compositionWidth: number,
  compositionHeight: number
): ClipLayout {
  const aspect =
    aspectRatio > 0 ? aspectRatio : layout.width / Math.max(1, layout.height)
  const side = Math.max(layout.width, layout.height)
  const cx = layout.x + layout.width / 2
  const cy = layout.y + layout.height / 2

  let width: number
  let height: number
  if (aspect >= 1) {
    height = side
    width = height * aspect
  } else {
    width = side
    height = width / aspect
  }

  return clampLayout(
    {
      ...layout,
      x: cx - width / 2,
      y: cy - height / 2,
      width,
      height,
      fit: "contain",
    },
    compositionWidth,
    compositionHeight,
    aspect
  )
}
