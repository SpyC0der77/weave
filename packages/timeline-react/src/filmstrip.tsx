import type { CSSProperties } from "react"
import type { MediaSpriteSheet } from "@media-timeline/timeline-core"

type ClipFilmstripProps = {
  mediaIn: number
  duration: number
  pixelsPerSecond: number
  clipHeight: number
  sprite?: MediaSpriteSheet
  stillUrl?: string
  stillAspect?: number
}

function cellPlan(
  clipWidthPx: number,
  clipHeightPx: number,
  aspect: number
): { count: number; cellWidth: number } {
  const cellWidth = Math.max(1, clipHeightPx * Math.max(0.1, aspect))
  const count = Math.max(1, Math.ceil(clipWidthPx / cellWidth))
  return { count, cellWidth }
}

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

/** Unstyled filmstrip helper — position/size via inline styles only. */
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

  const shellStyle: CSSProperties = {
    pointerEvents: "none",
    position: "absolute",
    inset: 0,
    overflow: "hidden",
  }
  const rowStyle: CSSProperties = {
    display: "flex",
    height: "100%",
    width: "100%",
  }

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
          style={{
            height: "100%",
            flexShrink: 0,
            width: cellWidth,
            backgroundColor: "rgba(0,0,0,0.4)",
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
      <div style={shellStyle}>
        <div style={rowStyle}>{cells}</div>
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
          style={{
            height: "100%",
            flexShrink: 0,
            width: cellWidth,
            backgroundColor: "rgba(0,0,0,0.4)",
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
      <div style={shellStyle}>
        <div style={rowStyle}>{cells}</div>
      </div>
    )
  }

  return null
}
