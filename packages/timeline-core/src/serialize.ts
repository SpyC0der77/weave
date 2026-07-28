import type { TimelineClip, TimelineDocument, TimelineTrack } from "./types"
import { TIMELINE_FPS } from "./snap"
import { reconcileTransitions } from "./transitions"

export type ParseDocumentResult = {
  document: TimelineDocument
  warnings: string[]
}

function isTrack(value: unknown): value is TimelineTrack {
  if (!value || typeof value !== "object") return false
  const t = value as Record<string, unknown>
  return (
    typeof t.id === "string" &&
    typeof t.name === "string" &&
    (t.type === "video" || t.type === "audio")
  )
}

function isClip(value: unknown): value is TimelineClip {
  if (!value || typeof value !== "object") return false
  const c = value as Record<string, unknown>
  return (
    typeof c.id === "string" &&
    typeof c.mediaId === "string" &&
    typeof c.trackId === "string" &&
    typeof c.start === "number" &&
    typeof c.duration === "number"
  )
}

/** Plain JSON object for persistence (no selection/clipboard/viewport). */
export function serializeDocument(document: TimelineDocument): TimelineDocument {
  return {
    schemaVersion: 1,
    fps: document.fps,
    tracks: document.tracks.map((track) => ({
      id: track.id,
      name: track.name,
      type: track.type,
      // Runtime TrackConfig (operations fns) is not serializable — omit.
    })),
    clips: document.clips.map((clip) => ({ ...clip })),
  }
}

export function parseDocument(json: unknown): ParseDocumentResult {
  const warnings: string[] = []

  if (!json || typeof json !== "object") {
    return {
      document: {
        schemaVersion: 1,
        fps: TIMELINE_FPS,
        tracks: [],
        clips: [],
      },
      warnings: ["Invalid document: expected object"],
    }
  }

  const raw = json as Record<string, unknown>
  const schemaVersion = raw.schemaVersion === 1 ? 1 : 1
  if (raw.schemaVersion != null && raw.schemaVersion !== 1) {
    warnings.push(`Unknown schemaVersion ${String(raw.schemaVersion)}; treating as v1`)
  }

  const fps =
    typeof raw.fps === "number" && raw.fps > 0 ? raw.fps : TIMELINE_FPS

  const tracks = Array.isArray(raw.tracks)
    ? raw.tracks.filter(isTrack)
    : []
  if (Array.isArray(raw.tracks) && tracks.length !== raw.tracks.length) {
    warnings.push("Some tracks were invalid and dropped")
  }

  const trackIds = new Set(tracks.map((t) => t.id))
  let clips = Array.isArray(raw.clips) ? raw.clips.filter(isClip) : []
  if (Array.isArray(raw.clips) && clips.length !== raw.clips.length) {
    warnings.push("Some clips were invalid and dropped")
  }

  const before = clips.length
  clips = clips.filter((c) => {
    if (!trackIds.has(c.trackId)) {
      return false
    }
    if (c.start < 0 || c.duration <= 0) return false
    return true
  })
  if (clips.length !== before) {
    warnings.push("Some clips referenced missing tracks or had invalid times")
  }

  const document: TimelineDocument = {
    schemaVersion,
    fps,
    tracks,
    clips: reconcileTransitions(clips, tracks),
  }

  return { document, warnings }
}

export function documentToJson(document: TimelineDocument): string {
  return JSON.stringify(serializeDocument(document), null, 2)
}

export function documentFromJson(text: string): ParseDocumentResult {
  try {
    return parseDocument(JSON.parse(text) as unknown)
  } catch {
    return {
      document: {
        schemaVersion: 1,
        fps: TIMELINE_FPS,
        tracks: [],
        clips: [],
      },
      warnings: ["Invalid JSON"],
    }
  }
}
