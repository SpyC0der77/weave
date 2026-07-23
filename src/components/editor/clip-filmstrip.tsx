import type { MediaSpriteSheet } from "./types"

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
 * Pick how many filmstrip cells fit in the clip at ~native tile aspect.
 * Slightly stretch cells so they fill the clip edge-to-edge with no gaps.
 */
function cellPlan(
  clipWidthPx: number,
  clipHeightPx: number,
  aspect: number
): { count: number; cellWidth: number } {
  const naturalW = Math.max(1, clipHeightPx * Math.max(0.1, aspect))
  const count = Math.max(1, Math.round(clipWidthPx / naturalW))
  return { count, cellWidth: clipWidthPx / count }
}

/** Map a timeline slot to a sprite frame within the clip's media range. */
function frameForSlot(
  slot: number,
  count: number,
  mediaIn: number,
  duration: number,
  sprite: MediaSpriteSheet
): number {
  const u = count <= 1 ? 0.5 : (slot + 0.5) / count
  const t = mediaIn + u * duration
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
    const sheetDisplayWidth = sprite.frameCount * cellWidth

    const cells = []
    for (let i = 0; i < count; i++) {
      const frame = frameForSlot(i, count, mediaIn, duration, sprite)
      cells.push(
        <div
          key={`${i}-${frame}`}
          className="h-full shrink-0 bg-black/40"
          style={{
            width: cellWidth,
            backgroundImage: `url(${sprite.url})`,
            backgroundRepeat: "no-repeat",
            backgroundSize: `${sheetDisplayWidth}px 100%`,
            backgroundPosition: `-${frame * cellWidth}px 0`,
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
