import type {
  TimelineClipboard,
  TimelineClip,
  TimelineDocument,
  TimelineSelection,
} from "./types"
import { resolveNonOverlappingStart } from "./placement"
import { snapToFrame } from "./snap"
import { reconcileTransitions } from "./transitions"

function newClipId(): string {
  return `clip-${crypto.randomUUID()}`
}

/** Snapshot selected clips into clipboard with relative starts. */
export function copySelection(
  document: TimelineDocument,
  selection: TimelineSelection
): TimelineClipboard | null {
  const idSet = new Set(selection.clipIds)
  const clips = document.clips.filter((c) => idSet.has(c.id))
  if (clips.length === 0) return null
  const originStart = Math.min(...clips.map((c) => c.start))
  return {
    originStart,
    clips: clips.map((clip) => ({
      ...clip,
      transitionOut: undefined,
    })),
  }
}

/** Copy then delete selection. */
export function cutSelection(
  document: TimelineDocument,
  selection: TimelineSelection
): {
  document: TimelineDocument
  clipboard: TimelineClipboard | null
  selection: TimelineSelection
} {
  const clipboard = copySelection(document, selection)
  if (!clipboard) {
    return {
      document,
      clipboard: null,
      selection,
    }
  }
  const idSet = new Set(selection.clipIds)
  const clips = document.clips.filter((c) => !idSet.has(c.id))
  return {
    document: {
      ...document,
      clips: reconcileTransitions(clips, document.tracks),
    },
    clipboard,
    selection: { clipIds: [], transitionId: null },
  }
}

/**
 * Paste clipboard clips at `time`, remapping tracks when needed and
 * avoiding overlaps via resolveNonOverlappingStart.
 */
export function pasteAt(
  document: TimelineDocument,
  clipboard: TimelineClipboard | null,
  time: number
): {
  document: TimelineDocument
  selection: TimelineSelection
  error?: string
} {
  if (!clipboard || clipboard.clips.length === 0) {
    return {
      document,
      selection: { clipIds: [] },
      error: "Clipboard is empty",
    }
  }

  const pasteTime = snapToFrame(Math.max(0, time))
  const delta = pasteTime - clipboard.originStart
  const trackIds = new Set(document.tracks.map((t) => t.id))

  let nextClips = [...document.clips]
  const pastedIds: string[] = []

  // Paste in original start order so overlap resolution is stable.
  const ordered = [...clipboard.clips].sort(
    (a, b) => a.start - b.start || a.id.localeCompare(b.id)
  )

  for (const source of ordered) {
    const track =
      document.tracks.find((t) => t.id === source.trackId) ??
      document.tracks.find((t) =>
        source.type === "audio" ? t.type === "audio" : t.type === "video"
      )
    if (!track || !trackIds.has(track.id)) continue
    if (track.config?.locked) continue

    const desiredStart = snapToFrame(source.start + delta)
    const start = resolveNonOverlappingStart(
      nextClips,
      track.id,
      source.duration,
      desiredStart,
      undefined,
      document.tracks
    )

    const clip: TimelineClip = {
      ...source,
      id: newClipId(),
      trackId: track.id,
      start,
      transitionOut: undefined,
    }
    nextClips = [...nextClips, clip]
    pastedIds.push(clip.id)
  }

  if (pastedIds.length === 0) {
    return {
      document,
      selection: { clipIds: [] },
      error: "Nothing to paste",
    }
  }

  return {
    document: {
      ...document,
      clips: reconcileTransitions(nextClips, document.tracks),
    },
    selection: { clipIds: pastedIds, transitionId: null },
  }
}
