/**
 * Shared composition document schema.
 *
 * The timeline editor produces this JSON. CompositionPreview (and later the
 * server) consume it. Paths are relative project paths (e.g. "media/1.mp4").
 */

export type CompositionMediaType = "video" | "audio" | "image"

export type CompositionClip = {
  id: string
  type: CompositionMediaType
  /** Relative media path for server processing */
  path: string
  /** Display label (usually file stem) */
  label: string
  /** Timeline start time in seconds */
  start: number
  /** Timeline end time in seconds */
  end: number
  /** In-point within the source media (seconds) */
  in: number
  /** Out-point within the source media (seconds) */
  out: number
}

export type CompositionLayer = {
  id: string
  name: string
  /** Higher values render above lower values */
  zIndex: number
  /** "video" layers hold video/image; "audio" holds audio */
  kind: "video" | "audio"
  clips: CompositionClip[]
}

export type CompositionDocument = {
  version: 1
  width: number
  height: number
  /** Total composition length in seconds */
  duration: number
  layers: CompositionLayer[]
}

/** Clips active at a given playhead time (inclusive start, exclusive end). */
export function getActiveClipsAtTime(
  composition: CompositionDocument,
  currentTime: number
): Array<CompositionClip & { layerId: string; zIndex: number }> {
  const active: Array<CompositionClip & { layerId: string; zIndex: number }> =
    []

  for (const layer of composition.layers) {
    for (const clip of layer.clips) {
      if (currentTime >= clip.start && currentTime < clip.end) {
        active.push({
          ...clip,
          layerId: layer.id,
          zIndex: layer.zIndex,
        })
      }
    }
  }

  return active.sort((a, b) => a.zIndex - b.zIndex)
}

export function compositionClipDuration(clip: CompositionClip): number {
  return Math.max(0, clip.end - clip.start)
}
