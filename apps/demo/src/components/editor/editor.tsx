import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  applyClipMoves,
  applyTransition,
  computeContentDuration,
  computeTimelineDuration,
  documentToJson,
  findTransitionJunction,
  reconcileTransitions,
  resolveTransitionConfig,
  type TimelineDocument,
  type TimelineOperations,
  type TimelineSelection,
  type TransitionDirection,
  type TransitionType,
} from "@media-timeline/timeline-core"
import {
  PlaybackClockProvider,
  Timeline,
  usePlaybackClockInstance,
  type TimelineRootHandle,
} from "@media-timeline/timeline-react"

import { TooltipProvider } from "@/components/ui/tooltip"

import { EditorChrome, type EditorSkin } from "./editor-chrome"
import {
  appendAudioTrack,
  appendVideoTrack,
  canAddAudioTrack,
  canAddVideoTrack,
  canRemoveTrack,
  defaultTrackIdFor,
  remapClipTrackIds,
  removeTrack,
} from "./mock-data"
import {
  PRELOAD_ASPECTS,
  PRELOAD_CLIPS,
  PRELOAD_SPRITES,
  PRELOAD_THUMBS,
  PRELOAD_TRACKS,
} from "./preload"
import { TimelineView } from "./timeline"
import { TimelineSheet } from "./timeline-sheet"
import {
  clearTransitionsInvolving,
  removeCrossfade,
} from "./transitions"
import type { TimelineClip } from "./types"

function buildInitialDocument(): TimelineDocument {
  const tracks = PRELOAD_TRACKS.map((t) => {
    if (t.type !== "video") return { ...t }
    const transitions = {
      // App-owned policy — not hardcoded in core beyond sensible defaults.
      defaultDuration: 0.5,
      maxOverlapRatio: 0.5,
      autoLink: true,
      defaultType: "crossfade" as const,
    }
    if (t.id === "v2") {
      return {
        ...t,
        // Example: track-level config (one max). Custom op only on V2.
        config: {
          transitions,
          operations: {
            "demo-highlight": () => {
              window.alert("Custom track op: Highlight on V2")
              return null
            },
          },
        },
      }
    }
    return { ...t, config: { transitions } }
  })
  return {
    schemaVersion: 1,
    fps: 30,
    tracks,
    clips: reconcileTransitions(
      PRELOAD_CLIPS.map((c) => ({ ...c })),
      tracks
    ),
  }
}

export function Editor() {
  const playback = usePlaybackClockInstance()
  const timelineRef = useRef<TimelineRootHandle>(null)
  const [document, setDocument] = useState<TimelineDocument>(buildInitialDocument)
  const [selection, setSelection] = useState<TimelineSelection>({
    clipIds: [],
    transitionId: null,
  })
  const [pixelsPerSecond, setPixelsPerSecond] = useState(48)
  const [skin, setSkin] = useState<EditorSkin>("pro")
  const [jsonPreview, setJsonPreview] = useState<string | null>(null)

  const tracks = document.tracks
  const clips = document.clips
  const selectedClipIds = selection.clipIds
  const selectedTransitionId = selection.transitionId ?? null

  const contentDuration = useMemo(
    () => computeContentDuration(clips),
    [clips]
  )
  const timelineDuration = useMemo(
    () => computeTimelineDuration(clips),
    [clips]
  )

  const operations = useMemo<Partial<TimelineOperations>>(
    () => ({
      "demo-highlight": () => {
        window.alert("Custom timeline op: Highlight")
        return null
      },
    }),
    []
  )

  useEffect(() => {
    playback.setSeekMax(timelineDuration)
  }, [playback, timelineDuration])

  useEffect(() => {
    playback.setContentDuration(contentDuration)
  }, [contentDuration, playback])

  useEffect(() => {
    if (!selectedTransitionId) return
    const from = clips.find((c) => c.id === selectedTransitionId)
    if (!from?.transitionOut) {
      setSelection((s) => ({ ...s, transitionId: null }))
    }
  }, [clips, selectedTransitionId])

  useEffect(() => {
    setSelection((s) => {
      const next = s.clipIds.filter((id) => clips.some((c) => c.id === id))
      return next.length === s.clipIds.length ? s : { ...s, clipIds: next }
    })
  }, [clips])

  const updateClips = useCallback(
    (updater: (prev: TimelineClip[]) => TimelineClip[]) => {
      setDocument((doc) => ({ ...doc, clips: updater(doc.clips) }))
    },
    []
  )

  const resolveTrackId = useCallback(
    (mediaType: TimelineClip["type"], trackId: string) => {
      const track = tracks.find((t) => t.id === trackId)
      const compatible =
        track &&
        ((mediaType === "audio" && track.type === "audio") ||
          (mediaType !== "audio" && track.type === "video"))
      return compatible ? trackId : defaultTrackIdFor(mediaType, tracks)
    },
    [tracks]
  )

  const selectClips = useCallback((ids: string[]) => {
    setSelection({
      clipIds: ids,
      transitionId: ids.length > 0 ? null : undefined,
    })
  }, [])

  const selectTransition = useCallback((fromClipId: string | null) => {
    setSelection({
      clipIds: fromClipId ? [] : [],
      transitionId: fromClipId,
    })
  }, [])

  const handleMoveClips = useCallback(
    (
      moves: Array<{
        clipId: string
        trackId: string
        start: number
      }>,
      options?: { stackUnderTrackId?: string }
    ) => {
      if (moves.length === 0) return
      setDocument((doc) => applyClipMoves(doc, moves, options))
    },
    []
  )

  const handleTrimClip = useCallback(
    ({
      clipId,
      start,
      duration: nextDuration,
      mediaIn,
    }: {
      clipId: string
      start: number
      duration: number
      mediaIn: number
    }) => {
      setDocument((doc) => {
        const current = doc.clips.find((clip) => clip.id === clipId)
        if (!current) return doc
        if (
          current.start === start &&
          current.duration === nextDuration &&
          current.mediaIn === mediaIn
        ) {
          return doc
        }
        return {
          ...doc,
          clips: reconcileTransitions(
            doc.clips.map((clip) =>
              clip.id === clipId
                ? { ...clip, start, duration: nextDuration, mediaIn }
                : clip
            ),
            doc.tracks
          ),
        }
      })
    },
    []
  )

  const handleDeleteClips = useCallback(
    (clipIds: string[]) => {
      if (clipIds.length === 0) return
      const idSet = new Set(clipIds)
      updateClips((prev) => {
        let next = prev
        for (const id of idSet) next = clearTransitionsInvolving(next, id)
        return next.filter((clip) => !idSet.has(clip.id))
      })
      setSelection((s) => ({
        ...s,
        clipIds: s.clipIds.filter((id) => !idSet.has(id)),
      }))
    },
    [updateClips]
  )

  const handleSplitClip = useCallback(() => {
    timelineRef.current?.run("split-at-playhead")
    playback.pause()
  }, [playback])

  const handleRemoveTransition = useCallback(
    (fromClipId: string) => {
      updateClips((prev) => removeCrossfade(prev, fromClipId))
      setSelection((s) => ({
        ...s,
        transitionId: s.transitionId === fromClipId ? null : s.transitionId,
      }))
    },
    [updateClips]
  )

  const handleDropTransition = useCallback(
    (payload: {
      type: TransitionType
      duration: number
      direction?: TransitionDirection
      trackId: string
      time: number
    }) => {
      setDocument((doc) => {
        const junction = findTransitionJunction(
          doc.clips,
          payload.trackId,
          payload.time,
          0.5
        )
        if (!junction) return doc
        const track = doc.tracks.find((t) => t.id === junction.from.trackId)
        const { defaultDuration } = resolveTransitionConfig(track)
        const result = applyTransition(
          doc.clips,
          junction.from.id,
          junction.to.id,
          defaultDuration,
          payload.type,
          payload.direction,
          undefined,
          doc.tracks
        )
        if (result.error) return doc
        return { ...doc, clips: result.clips }
      })
    },
    []
  )

  const handleAddVideoTrack = useCallback(() => {
    setDocument((doc) => ({
      ...doc,
      tracks: appendVideoTrack(doc.tracks),
    }))
  }, [])

  const handleAddAudioTrack = useCallback(() => {
    setDocument((doc) => ({
      ...doc,
      tracks: appendAudioTrack(doc.tracks),
    }))
  }, [])

  const handleDeleteTrack = useCallback(
    (trackId: string) => {
      if (!canRemoveTrack(tracks, trackId)) return
      const removedClipIds = new Set(
        clips.filter((clip) => clip.trackId === trackId).map((clip) => clip.id)
      )
      const { tracks: nextTracks, idMap } = removeTrack(tracks, trackId)
      setDocument((doc) => {
        let next = doc.clips
        for (const id of removedClipIds) {
          next = clearTransitionsInvolving(next, id)
        }
        next = next.filter((clip) => clip.trackId !== trackId)
        return {
          ...doc,
          tracks: nextTracks,
          clips: remapClipTrackIds(next, idMap),
        }
      })
      if (removedClipIds.size > 0) {
        setSelection((s) => ({
          ...s,
          clipIds: s.clipIds.filter((id) => !removedClipIds.has(id)),
        }))
      }
      setSelection((s) => ({
        ...s,
        transitionId:
          s.transitionId && removedClipIds.has(s.transitionId)
            ? null
            : s.transitionId,
      }))
    },
    [clips, tracks]
  )

  return (
    <PlaybackClockProvider clock={playback}>
      <TooltipProvider>
        <Timeline.Root
          document={document}
          onDocumentChange={setDocument}
          selection={selection}
          onSelectionChange={setSelection}
          operations={operations}
          pixelsPerSecond={pixelsPerSecond}
          onPixelsPerSecondChange={setPixelsPerSecond}
          timelineRef={timelineRef}
          enableClipboard
        >
          <Timeline.Hotkeys />
          <div className="flex h-svh flex-col overflow-hidden bg-background text-foreground">
            <EditorChrome
              skin={skin}
              onSkinChange={setSkin}
              jsonPreview={jsonPreview}
              onExportJson={() => setJsonPreview(documentToJson(document))}
              onHideJson={() => setJsonPreview(null)}
            />
            {skin === "sheet" ? (
              <TimelineSheet />
            ) : (
              <TimelineView
                tracks={tracks}
                clips={clips}
                duration={timelineDuration}
                selectedClipIds={selectedClipIds}
                selectedTransitionId={selectedTransitionId}
                pixelsPerSecond={pixelsPerSecond}
                spritesByPath={PRELOAD_SPRITES}
                thumbsByPath={PRELOAD_THUMBS}
                aspectsByPath={PRELOAD_ASPECTS}
                onSelectClips={selectClips}
                onSelectTransition={selectTransition}
                onZoomChange={(pps) =>
                  setPixelsPerSecond(Math.min(120, Math.max(16, pps)))
                }
                onDropMedia={() => {}}
                onDropTransition={handleDropTransition}
                onRemoveTransition={handleRemoveTransition}
                onMoveClips={handleMoveClips}
                onTrimClip={handleTrimClip}
                onDeleteClips={handleDeleteClips}
                onSplitClip={handleSplitClip}
                onAddVideoTrack={handleAddVideoTrack}
                onAddAudioTrack={handleAddAudioTrack}
                onDeleteTrack={handleDeleteTrack}
                canAddVideoTrack={canAddVideoTrack(tracks)}
                canAddAudioTrack={canAddAudioTrack(tracks)}
                canDeleteTrack={(trackId) => canRemoveTrack(tracks, trackId)}
                resolveTrackId={resolveTrackId}
              />
            )}
          </div>
        </Timeline.Root>
      </TooltipProvider>
    </PlaybackClockProvider>
  )
}
