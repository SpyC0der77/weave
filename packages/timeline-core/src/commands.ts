import type {
  TimelineDocument,
  TimelineOperations,
  TimelineOpContext,
  TimelineOpResult,
  TimelineSelection,
  TimelineTrack,
} from "./types"
import { cutSelection, copySelection, pasteAt } from "./clipboard"
import { canSplitClipAtTime, splitClipAtTime } from "./placement"
import { clearTransitionsInvolving, reconcileTransitions } from "./transitions"

export type BuiltinCommand =
  | "cut"
  | "copy"
  | "paste"
  | "delete-selection"
  | "split-at-playhead"

/**
 * Resolve operation handler for a clip on a track.
 * Track config wins → timeline operations → builtin default.
 */
export function resolveOperation(
  command: string,
  track: TimelineTrack | undefined,
  timelineOperations: Partial<TimelineOperations> | undefined,
  builtins: Partial<TimelineOperations>
): TimelineOperations[string] | undefined {
  return (
    track?.config?.operations?.[command] ??
    timelineOperations?.[command] ??
    builtins[command]
  )
}

export function createBuiltinOperations(getPlayhead: () => number): {
  operations: Partial<TimelineOperations>
  can: (command: BuiltinCommand, ctx: TimelineOpContext) => boolean
} {
  const operations: Partial<TimelineOperations> = {
    copy: (ctx) => {
      const clipboard = copySelection(ctx.document, ctx.selection)
      if (!clipboard) return null
      return { clipboard }
    },
    cut: (ctx) => {
      const result = cutSelection(ctx.document, ctx.selection)
      if (!result.clipboard) return null
      return {
        document: result.document,
        clipboard: result.clipboard,
        selection: result.selection,
      }
    },
    paste: (ctx) => {
      const result = pasteAt(ctx.document, ctx.clipboard, ctx.playhead)
      if (result.error) return null
      return {
        document: result.document,
        selection: result.selection,
      }
    },
    "delete-selection": (ctx) => {
      if (ctx.clipIds.length === 0) return null
      const idSet = new Set(ctx.clipIds)
      let clips = ctx.document.clips
      for (const id of idSet) clips = clearTransitionsInvolving(clips, id)
      clips = clips.filter((c) => !idSet.has(c.id))
      return {
        document: {
          ...ctx.document,
          clips: reconcileTransitions(clips, ctx.document.tracks),
        },
        selection: { clipIds: [], transitionId: null },
      }
    },
    "split-at-playhead": (ctx) => {
      const clipId = ctx.clipIds[0]
      if (!clipId) return null
      const clip = ctx.document.clips.find((c) => c.id === clipId)
      if (!canSplitClipAtTime(clip, ctx.playhead)) return null
      const result = splitClipAtTime(
        ctx.document.clips,
        clipId,
        ctx.playhead
      )
      if (result.error) return null
      return {
        document: {
          ...ctx.document,
          clips: reconcileTransitions(result.clips, ctx.document.tracks),
        },
      }
    },
  }

  function can(command: BuiltinCommand, ctx: TimelineOpContext): boolean {
    switch (command) {
      case "copy":
      case "cut":
      case "delete-selection":
        return ctx.clipIds.length > 0
      case "paste":
        return (ctx.clipboard?.clips.length ?? 0) > 0
      case "split-at-playhead": {
        const clipId = ctx.clipIds[0]
        if (!clipId || ctx.clipIds.length !== 1) return false
        const clip = ctx.document.clips.find((c) => c.id === clipId)
        return canSplitClipAtTime(clip, ctx.playhead)
      }
      default:
        return false
    }
  }

  // getPlayhead reserved for future context builders
  void getPlayhead

  return { operations, can }
}

export function buildOpContext(args: {
  document: TimelineDocument
  selection: TimelineSelection
  clipboard: TimelineOpContext["clipboard"]
  playhead: number
  clipIds?: string[]
}): TimelineOpContext {
  const clipIds = args.clipIds ?? args.selection.clipIds
  const primary = args.document.clips.find((c) => c.id === clipIds[0])
  return {
    document: args.document,
    selection: args.selection,
    clipboard: args.clipboard,
    playhead: args.playhead,
    clipIds,
    trackId: primary?.trackId,
  }
}

/**
 * Run a command with track → timeline → builtin resolution.
 * When multiple clips span tracks, timeline-level ops are used
 * (track override only when all clips share one track).
 */
export function runCommand(
  command: string,
  ctx: TimelineOpContext,
  timelineOperations: Partial<TimelineOperations> | undefined,
  builtins: Partial<TimelineOperations>
): TimelineOpResult | null {
  const tracks = new Set(
    ctx.clipIds
      .map((id) => ctx.document.clips.find((c) => c.id === id)?.trackId)
      .filter(Boolean) as string[]
  )
  const track =
    tracks.size === 1
      ? ctx.document.tracks.find((t) => t.id === [...tracks][0])
      : undefined

  const handler = resolveOperation(
    command,
    track,
    timelineOperations,
    builtins
  )
  if (!handler) return null
  const result = handler(ctx)
  if (result === undefined || result === null) return null
  return result as TimelineOpResult
}
