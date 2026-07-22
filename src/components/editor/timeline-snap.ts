/** Matches the translator / preview frame rate. */
export const TIMELINE_FPS = 30

export const FRAME_DURATION = 1 / TIMELINE_FPS

/** Quantize a time to the nearest frame. */
export function snapToFrame(time: number, fps = TIMELINE_FPS): number {
  if (!Number.isFinite(time)) return 0
  return Math.max(0, Math.round(time * fps) / fps)
}

/** Snap to the closest target within `threshold` seconds, otherwise keep `time`. */
export function snapToNearest(
  time: number,
  targets: number[],
  threshold: number
): number {
  if (threshold <= 0 || targets.length === 0) return time
  let best = time
  let bestDist = threshold
  for (const target of targets) {
    if (!Number.isFinite(target)) continue
    const dist = Math.abs(target - time)
    if (dist <= bestDist) {
      best = target
      bestDist = dist
    }
  }
  return best
}

/**
 * Magnetic snap for a clip's start time: frame grid + nearby edges / playhead.
 * `thresholdPx` is converted with `pixelsPerSecond`.
 */
export function snapClipStart({
  rawStart,
  duration,
  currentTime,
  edgeTimes,
  pixelsPerSecond,
  thresholdPx = 10,
}: {
  rawStart: number
  duration: number
  currentTime: number
  /** Other clip edge times (starts and ends) to snap against */
  edgeTimes: number[]
  pixelsPerSecond: number
  thresholdPx?: number
}): number {
  const framed = snapToFrame(rawStart)
  const threshold = Math.max(
    FRAME_DURATION * 2,
    thresholdPx / Math.max(1, pixelsPerSecond)
  )

  const targets = new Set<number>([
    0,
    snapToFrame(currentTime),
    snapToFrame(currentTime - duration),
  ])
  for (const edge of edgeTimes) {
    const e = snapToFrame(edge)
    targets.add(e)
    targets.add(snapToFrame(e - duration))
  }

  return snapToFrame(
    snapToNearest(
      framed,
      [...targets].filter((t) => t >= 0),
      threshold
    )
  )
}
