import type { MediaSpriteSheet } from "@media-timeline/timeline-core"

type ClipFilmstripProps = {
  /** Source in-point (seconds). */
  mediaIn: number
  /** Visible clip length (seconds). */
  duration: number
  pixelsPerSecond: number
  /** Visible filmstrip height in px (for aspect-fit cell sizing). */
  clipHeight: number
  /** Video sprite sheet (1fps). */
  sprite?: MediaSpriteSheet
  /** Single still repeated across the clip (images). */
  stillUrl?: string
  /** Still width/height; defaults to 16:9. */
  stillAspect?: number
}

/**
 * Pick filmstrip cells at native tile aspect. Cells are not stretched to fill
 * the clip — overflow is cropped at the trailing edge.
 */
function cellPlan(
  clipWidthPx: number,
  clipHeightPx: number,
  aspect: number
): { count: number; cellWidth: number } {
  const cellWidth = Math.max(1, clipHeightPx * Math.max(0.1, aspect))
  const count = Math.max(1, Math.ceil(clipWidthPx / cellWidth))
  return { count, cellWidth }
}

/**
 * Map a filmstrip cell to a sprite frame by media time from the clip in-point.
 * Cells are fixed-width in timeline px, so trimming the out-point only drops
 * trailing cells — earlier frames stay put.
 */
function frameForSlot(
  slot: number,
  cellWidthPx: number,
  pixelsPerSecond: number,
  mediaIn: number,
  sprite: MediaSpriteSheet
): number {
  const cellDur = cellWidthPx / Math.max(1e-6, pixelsPerSecond)
  const t = mediaIn + slot * cellDur
  const index = Math.floor(t / Math.max(1e-6, sprite.interval))
  return Math.min(sprite.frameCount - 1, Math.max(0, index))
}

/**
 * Filmstrip for a timeline clip: near-native aspect cells.
 * Zoomed out → fewer cells; zoomed in → more (repeat frames / still).
 */
export function ClipFilmstrip({
  mediaIn,
  duration,
  pixelsPerSecond,
  clipHeight,
  sprite,
  stillUrl,
  stillAspect = 16 / 9,
}: ClipFilmstripProps) {
  const clipWidthPx = Math.max(1, duration * pixelsPerSecond)
  if (!(clipWidthPx > 0) || !(clipHeight > 0)) return null

  if (sprite && sprite.frameCount > 0) {
    const aspect =
      sprite.tileWidth > 0 && sprite.tileHeight > 0
        ? sprite.tileWidth / sprite.tileHeight
        : 16 / 9
    const { count, cellWidth } = cellPlan(clipWidthPx, clipHeight, aspect)
    const columns = Math.max(1, sprite.columns || sprite.frameCount)
    const rows = Math.max(1, Math.ceil(sprite.frameCount / columns))
    const sheetDisplayWidth = columns * cellWidth
    const sheetDisplayHeight = rows * clipHeight

    const cells = []
    for (let i = 0; i < count; i++) {
      const frame = frameForSlot(
        i,
        cellWidth,
        pixelsPerSecond,
        mediaIn,
        sprite
      )
      const col = frame % columns
      const row = Math.floor(frame / columns)
      cells.push(
        <div
          key={i}
          className="h-full shrink-0 bg-black/40"
          style={{
            width: cellWidth,
            backgroundImage: `url(${sprite.url})`,
            backgroundRepeat: "no-repeat",
            backgroundSize: `${sheetDisplayWidth}px ${sheetDisplayHeight}px`,
            backgroundPosition: `-${col * cellWidth}px -${row * clipHeight}px`,
          }}
          aria-hidden
        />
      )
    }

    return (
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="flex h-full w-full">{cells}</div>
      </div>
    )
  }

  if (stillUrl) {
    const { count, cellWidth } = cellPlan(clipWidthPx, clipHeight, stillAspect)
    const cells = []
    for (let i = 0; i < count; i++) {
      cells.push(
        <div
          key={i}
          className="h-full shrink-0 bg-black/40"
          style={{
            width: cellWidth,
            backgroundImage: `url(${stillUrl})`,
            backgroundRepeat: "no-repeat",
            backgroundSize: "cover",
            backgroundPosition: "center",
          }}
          aria-hidden
        />
      )
    }

    return (
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="flex h-full w-full">{cells}</div>
      </div>
    )
  }

  return null
}
