import type {
  CompositionClip,
  CompositionDocument,
  CompositionLayer,
} from "@/composition"
import { compactClipEq } from "@/composition"
import {
  clipColorFor,
  computeContentDuration,
} from "@/components/editor/mock-data"
import { FRAME_DURATION } from "@/components/editor/timeline-snap"
import {
  VIEWPORT_RESOLUTIONS,
  type ViewportResolution,
} from "@/components/editor/resolutions"
import {
  normalizeTransitionDirection,
  normalizeTransitionType,
  transitionEaseEnabled,
  usesClockDirection,
  usesTransitionDirection,
  usesTransitionEase,
  usesWipeDirection,
  type ClipTransitionOut,
  type ClockWipeDirection,
  type WipeDirection,
} from "@/components/editor/transitions"
import type {
  MediaItem,
  MediaType,
  TimelineClip,
  TimelineTrack,
} from "@/components/editor/types"

type BuildCompositionInput = {
  clips: TimelineClip[]
  tracks: TimelineTrack[]
  width: number
  height: number
}

export type ImportCompositionResult = {
  clips: TimelineClip[]
  resolution: ViewportResolution
  missingPaths: string[]
  warnings: string[]
}

/**
 * Serialize editor timeline state into the shared composition JSON document.
 * Layer order matches the timeline list: earlier tracks render above later ones
 * (V1 above V2).
 */
export function buildCompositionDocument({
  clips,
  tracks,
  width,
  height,
}: BuildCompositionInput): CompositionDocument {
  const videoTracks = tracks.filter((t) => t.type === "video")
  const audioTracks = tracks.filter((t) => t.type === "audio")

  const layers: CompositionLayer[] = [
    ...videoTracks.map((track, index) => ({
      id: track.id,
      name: track.name,
      kind: "video" as const,
      zIndex: videoTracks.length - 1 - index,
      clips: clips
        .filter((c) => c.trackId === track.id)
        .map((c) => toCompositionClip(c)),
    })),
    ...audioTracks.map((track, index) => ({
      id: track.id,
      name: track.name,
      kind: "audio" as const,
      zIndex: audioTracks.length - 1 - index,
      clips: clips
        .filter((c) => c.trackId === track.id)
        .map((c) => toCompositionClip(c)),
    })),
  ]

  return {
    version: 1,
    width,
    height,
    duration: Math.max(computeContentDuration(clips), FRAME_DURATION),
    layers,
  }
}

function toCompositionClip(clip: TimelineClip) {
  return {
    id: clip.id,
    type: clip.type,
    path: clip.path,
    label: clip.name,
    start: clip.start,
    end: clip.start + clip.duration,
    in: clip.mediaIn,
    out: clip.mediaIn + clip.duration,
    ...(clip.layout && clip.type !== "audio" ? { layout: clip.layout } : {}),
    ...(clip.fadeIn && clip.fadeIn > 0 ? { fadeIn: clip.fadeIn } : {}),
    ...(clip.fadeOut && clip.fadeOut > 0 ? { fadeOut: clip.fadeOut } : {}),
    ...(typeof clip.volume === "number" &&
    Number.isFinite(clip.volume) &&
    Math.abs(clip.volume - 1) > 0.0005
      ? { volume: Math.min(1, Math.max(0, clip.volume)) }
      : {}),
    ...(clip.audioFadeIn && clip.audioFadeIn > 0
      ? { audioFadeIn: clip.audioFadeIn }
      : {}),
    ...(clip.audioFadeOut && clip.audioFadeOut > 0
      ? { audioFadeOut: clip.audioFadeOut }
      : {}),
    ...(clip.transitionOut ? { transitionOut: clip.transitionOut } : {}),
    ...(clip.mask ? { mask: clip.mask } : {}),
    ...(() => {
      const eq = compactClipEq(clip.eq)
      return eq ? { eq } : {}
    })(),
  }
}

export function downloadCompositionJson(
  composition: CompositionDocument,
  filename = "composition.json"
) {
  const blob = new Blob([JSON.stringify(composition, null, 2)], {
    type: "application/json",
  })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isMediaType(value: unknown): value is MediaType {
  return value === "video" || value === "audio" || value === "image"
}

function isWipeDirection(value: unknown): value is WipeDirection {
  return (
    value === "left" ||
    value === "right" ||
    value === "up" ||
    value === "down"
  )
}

function isClockWipeDirection(value: unknown): value is ClockWipeDirection {
  return value === "clockwise" || value === "counterclockwise"
}

/**
 * Validate and narrow unknown JSON into a CompositionDocument.
 * Throws with a short message when the shape is invalid.
 */
export function parseCompositionDocument(raw: unknown): CompositionDocument {
  if (!isRecord(raw)) throw new Error("Composition must be a JSON object")
  if (raw.version !== 1) throw new Error("Unsupported composition version")
  if (typeof raw.width !== "number" || !(raw.width > 0)) {
    throw new Error("Composition width must be a positive number")
  }
  if (typeof raw.height !== "number" || !(raw.height > 0)) {
    throw new Error("Composition height must be a positive number")
  }
  if (typeof raw.duration !== "number" || !(raw.duration >= 0)) {
    throw new Error("Composition duration must be a non-negative number")
  }
  if (!Array.isArray(raw.layers)) {
    throw new Error("Composition layers must be an array")
  }

  const layers: CompositionLayer[] = raw.layers.map((layer, layerIndex) => {
    if (!isRecord(layer)) {
      throw new Error(`Layer ${layerIndex} must be an object`)
    }
    if (typeof layer.id !== "string" || !layer.id) {
      throw new Error(`Layer ${layerIndex} needs a string id`)
    }
    if (typeof layer.name !== "string") {
      throw new Error(`Layer ${layer.id} needs a string name`)
    }
    if (layer.kind !== "video" && layer.kind !== "audio") {
      throw new Error(`Layer ${layer.id} kind must be "video" or "audio"`)
    }
    if (typeof layer.zIndex !== "number") {
      throw new Error(`Layer ${layer.id} needs a numeric zIndex`)
    }
    if (!Array.isArray(layer.clips)) {
      throw new Error(`Layer ${layer.id} clips must be an array`)
    }

    const clips: CompositionClip[] = layer.clips.map((clip, clipIndex) => {
      if (!isRecord(clip)) {
        throw new Error(`Clip ${layer.id}[${clipIndex}] must be an object`)
      }
      if (typeof clip.id !== "string" || !clip.id) {
        throw new Error(`Clip ${layer.id}[${clipIndex}] needs a string id`)
      }
      if (!isMediaType(clip.type)) {
        throw new Error(`Clip ${clip.id} has an invalid type`)
      }
      if (typeof clip.path !== "string" || !clip.path) {
        throw new Error(`Clip ${clip.id} needs a media path`)
      }
      if (typeof clip.label !== "string") {
        throw new Error(`Clip ${clip.id} needs a string label`)
      }
      for (const key of ["start", "end", "in", "out"] as const) {
        if (typeof clip[key] !== "number" || !Number.isFinite(clip[key])) {
          throw new Error(`Clip ${clip.id} needs a numeric ${key}`)
        }
      }
      const start = clip.start as number
      const end = clip.end as number
      const mediaIn = clip.in as number
      const mediaOut = clip.out as number
      if (end < start) {
        throw new Error(`Clip ${clip.id} end is before start`)
      }
      return {
        ...(clip as CompositionClip),
        id: clip.id as string,
        type: clip.type,
        path: clip.path as string,
        label: clip.label as string,
        start,
        end,
        in: mediaIn,
        out: mediaOut,
      } satisfies CompositionClip
    })

    return {
      id: layer.id,
      name: layer.name,
      kind: layer.kind,
      zIndex: layer.zIndex,
      clips,
    }
  })

  return {
    version: 1,
    width: raw.width,
    height: raw.height,
    duration: raw.duration,
    layers,
  }
}

function resolutionForSize(width: number, height: number): ViewportResolution {
  const match = VIEWPORT_RESOLUTIONS.find(
    (r) => r.width === width && r.height === height
  )
  if (match) return match
  return {
    id: `${width}x${height}`,
    label: `${width} × ${height}`,
    width,
    height,
  }
}

function normalizePath(path: string): string {
  return path.replace(/\\/g, "/").replace(/^\.\//, "")
}

function transitionFromComposition(
  clip: CompositionClip,
  warnings: string[]
): ClipTransitionOut | undefined {
  const raw = clip.transitionOut
  if (!raw) return undefined
  const type = normalizeTransitionType(raw.type)
  if (!type) {
    warnings.push(`Clip ${clip.id}: dropped unknown transition "${raw.type}"`)
    return undefined
  }
  if (typeof raw.toClipId !== "string" || !raw.toClipId) {
    warnings.push(`Clip ${clip.id}: transition missing toClipId`)
    return undefined
  }
  if (typeof raw.duration !== "number" || !(raw.duration > 0)) {
    warnings.push(`Clip ${clip.id}: transition duration must be > 0`)
    return undefined
  }
  const transition: ClipTransitionOut = {
    type,
    duration: raw.duration,
    toClipId: raw.toClipId,
  }
  if (usesWipeDirection(type) && isWipeDirection(raw.direction)) {
    transition.direction = raw.direction
  } else if (usesClockDirection(type) && isClockWipeDirection(raw.direction)) {
    transition.direction = raw.direction
  } else if (usesTransitionDirection(type)) {
    transition.direction = normalizeTransitionDirection(type, raw.direction)
  }
  if (usesTransitionEase(type)) {
    transition.ease = transitionEaseEnabled(raw.ease)
  }
  return transition
}

/**
 * Hydrate editor timeline state from a composition document.
 * Matches media by relative path; missing assets are still placed but listed.
 */
export function timelineFromComposition(
  composition: CompositionDocument,
  mediaItems: MediaItem[],
  tracks: TimelineTrack[]
): ImportCompositionResult {
  const warnings: string[] = []
  const missingPaths = new Set<string>()
  const mediaByPath = new Map(
    mediaItems.map((item) => [normalizePath(item.path), item])
  )
  const trackById = new Map(tracks.map((t) => [t.id, t]))
  const videoTracks = tracks.filter((t) => t.type === "video")
  const audioTracks = tracks.filter((t) => t.type === "audio")

  const clips: TimelineClip[] = []

  for (const layer of composition.layers) {
    let track = trackById.get(layer.id)
    if (!track) {
      const fallback =
        layer.kind === "audio" ? audioTracks[0] : videoTracks[0]
      if (!fallback) {
        warnings.push(
          `Layer ${layer.id}: no ${layer.kind} track available; skipped`
        )
        continue
      }
      warnings.push(
        `Layer ${layer.id}: mapped to track ${fallback.id} (${fallback.name})`
      )
      track = fallback
    } else if (track.type !== layer.kind) {
      warnings.push(
        `Layer ${layer.id}: kind "${layer.kind}" does not match track type "${track.type}"`
      )
    }

    for (const clip of layer.clips) {
      if (layer.kind === "audio" && clip.type !== "audio") {
        warnings.push(
          `Clip ${clip.id}: non-audio clip on audio layer; skipped`
        )
        continue
      }
      if (layer.kind === "video" && clip.type === "audio") {
        warnings.push(
          `Clip ${clip.id}: audio clip on video layer; skipped`
        )
        continue
      }

      const path = normalizePath(clip.path)
      const media = mediaByPath.get(path)
      if (!media) missingPaths.add(path)

      const duration = Math.max(0, clip.end - clip.start)
      const mediaIn = Math.max(0, clip.in)
      const sourceDuration = Math.max(
        media?.duration ?? 0,
        clip.out,
        mediaIn + duration
      )

      const timelineClip: TimelineClip = {
        id: clip.id,
        mediaId: media?.id ?? path,
        trackId: track.id,
        name: clip.label || media?.name || path,
        type: clip.type,
        path,
        start: clip.start,
        duration,
        mediaIn,
        sourceDuration,
        color: clipColorFor(clip.type),
      }

      if (clip.type !== "audio") {
        if (media?.width) timelineClip.sourceWidth = media.width
        if (media?.height) timelineClip.sourceHeight = media.height
        if (clip.layout) timelineClip.layout = { ...clip.layout }
      }
      if (clip.fadeIn && clip.fadeIn > 0) timelineClip.fadeIn = clip.fadeIn
      if (clip.fadeOut && clip.fadeOut > 0) timelineClip.fadeOut = clip.fadeOut
      if (
        typeof clip.volume === "number" &&
        Number.isFinite(clip.volume) &&
        Math.abs(clip.volume - 1) > 0.0005
      ) {
        timelineClip.volume = Math.min(1, Math.max(0, clip.volume))
      }
      if (clip.audioFadeIn && clip.audioFadeIn > 0) {
        timelineClip.audioFadeIn = clip.audioFadeIn
      }
      if (clip.audioFadeOut && clip.audioFadeOut > 0) {
        timelineClip.audioFadeOut = clip.audioFadeOut
      }
      if (clip.mask) timelineClip.mask = { ...clip.mask }
      const eq = compactClipEq(clip.eq)
      if (eq) timelineClip.eq = eq
      const transitionOut = transitionFromComposition(clip, warnings)
      if (transitionOut) timelineClip.transitionOut = transitionOut

      clips.push(timelineClip)
    }
  }

  return {
    clips,
    resolution: resolutionForSize(composition.width, composition.height),
    missingPaths: [...missingPaths].sort(),
    warnings,
  }
}

/** Read a File as text and parse it as a composition document. */
export async function readCompositionFile(
  file: File
): Promise<CompositionDocument> {
  let text: string
  try {
    text = await file.text()
  } catch {
    throw new Error("Could not read the selected file")
  }
  let raw: unknown
  try {
    raw = JSON.parse(text) as unknown
  } catch {
    throw new Error("File is not valid JSON")
  }
  return parseCompositionDocument(raw)
}
