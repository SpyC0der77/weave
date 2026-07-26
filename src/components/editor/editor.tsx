import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"

import type {
  CompositionClipEq,
  CompositionClipLayout,
  CompositionClipMask,
} from "@/composition"
import { compactClipEq } from "@/composition"
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable"
import { TooltipProvider } from "@/components/ui/tooltip"
import {
  createMediaSrcResolver,
  loadMediaLibrary,
  resetMediaLibrary,
} from "@/lib/media-library"
import { importMediaFile } from "@/lib/media-import"
import { deleteStoredMedia } from "@/lib/media-store"
import {
  fetchRenderPlan,
  requestCompositionRender,
  type RenderProgress,
  type RenderRequestOptions,
  type X264Preset,
} from "@/lib/render-api"

import {
  buildCompositionDocument,
  downloadCompositionJson,
  readCompositionFile,
  timelineFromComposition,
} from "./build-composition"
import { fittedLayout, restoreLayoutFromAspect, scaleLayout, squareLayoutForCircleMask, clampLayout } from "./clip-layout"
import { resolveNonOverlappingStart, splitClipAtTime } from "./clip-placement"
import { EditorSettingsDialog } from "./editor-settings-dialog"
import { EditorToolbar } from "./editor-toolbar"
import { EffectsPanel } from "./effects-panel"
import { MediaPanel } from "./media-panel"
import {
  appendAudioTrack,
  appendVideoTrack,
  canAddAudioTrack,
  canAddVideoTrack,
  canRemoveTrack,
  clipColorFor,
  clipDisplayName,
  computeTimelineDuration,
  createDefaultTracks,
  defaultTrackIdFor,
  removeTrack,
  renameTrack,
  reorderTrack,
  tracksFromCompositionLayers,
} from "./mock-data"
import { maskFromType, type MaskType } from "./masks"
import { DEFAULT_RESOLUTION, type ViewportResolution } from "./resolutions"
import { snapToFrame } from "./timeline-snap"
import { Timeline } from "./timeline"
import {
  applyTransition,
  clearTransitionsInvolving,
  findTransitionJunction,
  reconcileTransitions,
  removeCrossfade,
  replaceTransitionType,
  transitionLabel,
  updateCrossfadeDuration,
  updateTransitionDirection,
  updateTransitionEase,
  transitionEaseEnabled,
  type TransitionDirection,
  type TransitionType,
} from "./transitions"
import type { MediaItem, TimelineClip } from "./types"
import {
  PlaybackClockProvider,
  usePlaybackClockInstance,
} from "./playback-clock"
import { VideoPreview } from "./video-preview"

/** Self-contained render toast — avoids Sonner description width blowout. */
function showRenderProgressToast(
  toastId: string | number,
  progress: RenderProgress
) {
  if (progress.phase === "done") return
  const pct = Math.round(Math.min(1, Math.max(0, progress.ratio ?? 0)) * 100)
  toast.custom(
    () => (
      <div className="flex w-[356px] max-w-[calc(100vw-2rem)] items-start gap-3 rounded-lg border border-border bg-popover p-3.5 text-popover-foreground shadow-lg">
        <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin text-muted-foreground" />
        <div className="min-w-0 flex-1 overflow-hidden">
          <p className="truncate text-sm font-medium leading-snug">
            {progress.message}
          </p>
          <div className="mt-2 flex min-w-0 items-center gap-2">
            <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-150 ease-out"
                style={{ width: `${pct}%` }}
              />
            </div>
            <span className="w-8 shrink-0 text-right tabular-nums text-[0.625rem] text-muted-foreground">
              {pct}%
            </span>
          </div>
          {progress.log ? (
            <p
              className="mt-1.5 font-mono text-[0.625rem] leading-tight text-muted-foreground"
              title={progress.log}
            >
              {progress.log}
            </p>
          ) : null}
        </div>
      </div>
    ),
    {
      id: toastId,
      duration: Infinity,
      // Transparent host; margin gives the floating close control room.
      className:
        "relative mt-3 ml-3 overflow-visible border-0 bg-transparent p-0 shadow-none",
    }
  )
}

export function Editor() {
  const playback = usePlaybackClockInstance()
  const [mediaItems, setMediaItems] = useState<MediaItem[]>([])
  const [mediaLoading, setMediaLoading] = useState(true)
  const [mediaUploading, setMediaUploading] = useState(false)
  const [selectedMediaId, setSelectedMediaId] = useState<string | null>(null)
  /** Multi-select; effects / split / preview overlay use a single id only. */
  const [selectedClipIds, setSelectedClipIds] = useState<string[]>([])
  const selectedClipId =
    selectedClipIds.length === 1 ? selectedClipIds[0]! : null
  const [selectedTransitionId, setSelectedTransitionId] = useState<
    string | null
  >(null)
  const [clips, setClips] = useState<TimelineClip[]>([])
  const [tracks, setTracks] = useState(() => createDefaultTracks())
  const [pixelsPerSecond, setPixelsPerSecond] = useState(48)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [rendering, setRendering] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [resolution, setResolution] =
    useState<ViewportResolution>(DEFAULT_RESOLUTION)
  const previousResolutionRef = useRef(resolution)

  useEffect(() => {
    let cancelled = false
    setMediaLoading(true)
    void loadMediaLibrary().then((items) => {
      if (cancelled) return
      setMediaItems(items)
      setSelectedMediaId(items[0]?.id ?? null)
      setMediaLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const handleUploadMedia = useCallback(async (files: File[]) => {
    if (files.length === 0 || mediaUploading) return
    setMediaUploading(true)
    const toastId = toast.loading(
      files.length === 1
        ? `Importing ${files[0]!.name}…`
        : `Importing 1/${files.length}…`
    )
    try {
      const added: Awaited<ReturnType<typeof importMediaFile>>[] = []
      for (let i = 0; i < files.length; i++) {
        const file = files[i]!
        const label =
          files.length === 1
            ? file.name
            : `${file.name} (${i + 1}/${files.length})`

        toast.loading(`Saving ${label}…`, { id: toastId })

        const item = await importMediaFile(file, {
          onProgress: ({ phase }) => {
            if (phase === "store") {
              toast.loading(`Saving ${label} to browser storage…`, {
                id: toastId,
              })
              return
            }
            if (phase === "thumbs") {
              toast.loading(`Generating thumbnails for ${label}…`, {
                id: toastId,
              })
            }
          },
        })
        added.push(item)
      }

      setMediaItems((prev) => {
        const byPath = new Map(prev.map((item) => [item.path, item]))
        for (const item of added) byPath.set(item.path, item)
        return [...byPath.values()].sort((a, b) =>
          a.name.localeCompare(b.name)
        )
      })
      const last = added[added.length - 1]
      if (last) setSelectedMediaId(last.id)

      toast.success(
        added.length === 1
          ? `Added ${added[0]!.name}`
          : `Added ${added.length} media files`,
        { id: toastId }
      )
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Import failed", {
        id: toastId,
      })
    } finally {
      setMediaUploading(false)
    }
  }, [mediaUploading])

  const handleResetProject = useCallback(async () => {
    if (rendering || resetting || mediaUploading) return
    const ok = window.confirm(
      "Reset project?\n\nThis will clear the timeline and delete all media from browser storage, then reload the default media."
    )
    if (!ok) return

    setResetting(true)
    const toastId = toast.loading("Resetting project…")
    try {
      setClips([])
      setTracks(createDefaultTracks())
      setSelectedClipIds([])
      setSelectedTransitionId(null)
      setSelectedMediaId(null)
      previousResolutionRef.current = DEFAULT_RESOLUTION
      setResolution(DEFAULT_RESOLUTION)
      setPixelsPerSecond(48)
      playback.pause()
      playback.seek(0)

      const items = await resetMediaLibrary()
      setMediaItems(items)
      setSelectedMediaId(items[0]?.id ?? null)

      toast.success("Project reset", {
        id: toastId,
        description: "Default media restored",
      })
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not reset project",
        { id: toastId }
      )
    } finally {
      setResetting(false)
    }
  }, [mediaUploading, playback, rendering, resetting])

  const handleDeleteMedia = useCallback(
    async (item: MediaItem) => {
      const toastId = toast.loading(`Deleting ${item.name}…`)
      try {
        await deleteStoredMedia(item.path)

        const remaining = mediaItems.filter((m) => m.id !== item.id)
        setMediaItems(remaining)
        setSelectedMediaId((sel) =>
          sel === item.id ? (remaining[0]?.id ?? null) : sel
        )
        setClips((prev) => {
          const next = prev.filter((clip) => clip.mediaId !== item.id)
          return next.length === prev.length
            ? prev
            : reconcileTransitions(next)
        })

        toast.success(`Deleted ${item.name}`, { id: toastId })
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : "Could not delete media",
          { id: toastId }
        )
      }
    },
    [mediaItems]
  )

  useEffect(() => {
    const prev = previousResolutionRef.current
    if (
      prev.width === resolution.width &&
      prev.height === resolution.height
    ) {
      return
    }
    previousResolutionRef.current = resolution
    setClips((clipsPrev) =>
      clipsPrev.map((clip) => {
        if (clip.type === "audio" || !clip.layout) return clip
        const aspect =
          clip.sourceWidth && clip.sourceHeight
            ? clip.sourceWidth / clip.sourceHeight
            : clip.layout.width / Math.max(1, clip.layout.height)
        return {
          ...clip,
          layout: scaleLayout(
            clip.layout,
            prev.width,
            prev.height,
            resolution.width,
            resolution.height,
            aspect
          ),
        }
      })
    )
  }, [resolution])

  /** Timeline is the producer — composition JSON is derived from it. */
  const composition = useMemo(
    () =>
      buildCompositionDocument({
        clips,
        tracks,
        width: resolution.width,
        height: resolution.height,
      }),
    [clips, resolution.height, resolution.width, tracks]
  )

  const resolveSrc = useMemo(
    () => createMediaSrcResolver(mediaItems),
    [mediaItems]
  )

  const spritesByPath = useMemo(() => {
    const map = new Map<string, NonNullable<MediaItem["sprite"]>>()
    for (const item of mediaItems) {
      if (item.sprite) map.set(item.path, item.sprite)
    }
    return map
  }, [mediaItems])

  const thumbsByPath = useMemo(() => {
    const map = new Map<string, string>()
    for (const item of mediaItems) {
      if (item.thumbnail) map.set(item.path, item.thumbnail)
    }
    return map
  }, [mediaItems])

  const aspectsByPath = useMemo(() => {
    const map = new Map<string, number>()
    for (const item of mediaItems) {
      if (item.width && item.height && item.height > 0) {
        map.set(item.path, item.width / item.height)
      }
    }
    return map
  }, [mediaItems])

  /** Composition / preview / render length = end of last clip. */
  const contentDuration = composition.duration
  /** Padded workspace so the timeline stays droppable past the last clip. */
  const timelineDuration = useMemo(
    () => computeTimelineDuration(clips),
    [clips]
  )

  useEffect(() => {
    playback.setSeekMax(timelineDuration)
  }, [playback, timelineDuration])

  useEffect(() => {
    playback.setContentDuration(contentDuration)
  }, [contentDuration, playback])

  const resolveTrackId = useCallback(
    (mediaType: MediaItem["type"], trackId: string) => {
      const track = tracks.find((t) => t.id === trackId)
      const compatible =
        track &&
        ((mediaType === "audio" && track.type === "audio") ||
          (mediaType !== "audio" && track.type === "video"))
      return compatible ? trackId : defaultTrackIdFor(mediaType, tracks)
    },
    [tracks]
  )

  const handleAddVideoTrack = useCallback(() => {
    setTracks((prev) => appendVideoTrack(prev))
  }, [])

  const handleAddAudioTrack = useCallback(() => {
    setTracks((prev) => appendAudioTrack(prev))
  }, [])

  const handleDeleteTrack = useCallback(
    (trackId: string) => {
      if (!canRemoveTrack(tracks, trackId)) return

      const removedClipIds = new Set(
        clips
          .filter((clip) => clip.trackId === trackId)
          .map((clip) => clip.id)
      )

      setTracks(removeTrack(tracks, trackId))
      setClips((prev) => {
        let next = prev
        for (const id of removedClipIds) {
          next = clearTransitionsInvolving(next, id)
        }
        return next.filter((clip) => clip.trackId !== trackId)
      })
      if (removedClipIds.size > 0) {
        setSelectedClipIds((current) =>
          current.filter((id) => !removedClipIds.has(id))
        )
      }
      setSelectedTransitionId((current) =>
        current && removedClipIds.has(current) ? null : current
      )
    },
    [clips, tracks]
  )

  const handleReorderTrack = useCallback(
    (trackId: string, toIndexWithinType: number) => {
      setTracks((prev) => reorderTrack(prev, trackId, toIndexWithinType))
    },
    []
  )

  const handleRenameTrack = useCallback(
    (trackId: string, name: string) => {
      setTracks((prev) => renameTrack(prev, trackId, name))
    },
    []
  )

  const constrainPlacement = useCallback(
    ({
      clipId,
      excludeClipIds,
      trackId,
      start,
      duration: clipDuration,
      mediaType,
    }: {
      clipId?: string
      excludeClipIds?: string[]
      trackId: string
      start: number
      duration: number
      mediaType: MediaItem["type"]
    }) => {
      const resolvedTrackId = resolveTrackId(mediaType, trackId)
      return {
        trackId: resolvedTrackId,
        start: resolveNonOverlappingStart(
          clips,
          resolvedTrackId,
          clipDuration,
          start,
          excludeClipIds ?? clipId
        ),
      }
    },
    [clips, resolveTrackId]
  )

  const handleDropMedia = useCallback(
    ({
      mediaId,
      trackId,
    }: {
      mediaId: string
      trackId: string
      start: number
    }) => {
      const media = mediaItems.find((item) => item.id === mediaId)
      if (!media) return

      // Pack new clips to the furthest-left free slot on the track.
      const placement = constrainPlacement({
        trackId,
        start: 0,
        duration: media.duration,
        mediaType: media.type,
      })

      const clipId = `clip-${crypto.randomUUID()}`
      const sourceWidth = media.width
      const sourceHeight = media.height
      const aspect =
        sourceWidth && sourceHeight
          ? sourceWidth / sourceHeight
          : resolution.width / resolution.height
      const clip: TimelineClip = {
        id: clipId,
        mediaId: media.id,
        trackId: placement.trackId,
        name: clipDisplayName(media.name),
        type: media.type,
        path: media.path,
        start: placement.start,
        duration: media.duration,
        mediaIn: 0,
        sourceDuration: media.duration,
        color: clipColorFor(media.type),
        ...(media.type !== "audio"
          ? {
              sourceWidth,
              sourceHeight,
              layout: fittedLayout(
                resolution.width,
                resolution.height,
                aspect
              ),
            }
          : {}),
      }

      setClips((prev) => reconcileTransitions([...prev, clip]))
      setSelectedClipIds([clipId])
      setSelectedMediaId(media.id)
      playback.pause()
      playback.seek(clip.start)
    },
    [
      constrainPlacement,
      mediaItems,
      playback,
      resolution.height,
      resolution.width,
    ]
  )

  const handleClipLayoutChange = useCallback(
    (clipId: string, layout: CompositionClipLayout) => {
      setClips((prev) =>
        prev.map((clip) =>
          clip.id === clipId && clip.type !== "audio"
            ? { ...clip, layout }
            : clip
        )
      )
    },
    []
  )

  const selectedClipAspectRatio = useMemo(() => {
    const clip = clips.find((c) => c.id === selectedClipId)
    if (!clip || clip.type === "audio") return null
    // Circle masks fill a square layout box — lock resize to 1:1.
    if (clip.mask?.type === "circle") return 1
    if (clip.sourceWidth && clip.sourceHeight) {
      return clip.sourceWidth / clip.sourceHeight
    }
    if (clip.layout) {
      return clip.layout.width / Math.max(1, clip.layout.height)
    }
    return resolution.width / resolution.height
  }, [clips, resolution.height, resolution.width, selectedClipId])

  const handleMoveClips = useCallback(
    (
      moves: Array<{
        clipId: string
        trackId: string
        start: number
      }>
    ) => {
      if (moves.length === 0) return
      setClips((prev) => {
        const byId = new Map(moves.map((m) => [m.clipId, m]))
        let changed = false
        const moved = prev.map((clip) => {
          const m = byId.get(clip.id)
          if (!m) return clip
          const trackId = resolveTrackId(clip.type, m.trackId)
          const start = snapToFrame(m.start)
          if (trackId === clip.trackId && Math.abs(start - clip.start) < 1e-6) {
            return clip
          }
          changed = true
          return { ...clip, start, trackId }
        })
        return changed ? reconcileTransitions(moved) : prev
      })
    },
    [resolveTrackId]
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
      setClips((prev) => {
        const current = prev.find((clip) => clip.id === clipId)
        if (!current) return prev
        if (
          current.start === start &&
          current.duration === nextDuration &&
          current.mediaIn === mediaIn
        ) {
          return prev
        }
        const trimmed = prev.map((clip) =>
          clip.id === clipId
            ? {
                ...clip,
                start,
                duration: nextDuration,
                mediaIn,
              }
            : clip
        )
        return reconcileTransitions(trimmed)
      })
    },
    []
  )

  const handleDeleteClips = useCallback((clipIds: string[]) => {
    if (clipIds.length === 0) return
    const idSet = new Set(clipIds)
    setClips((prev) => {
      let next = prev
      for (const id of idSet) {
        next = clearTransitionsInvolving(next, id)
      }
      return next.filter((clip) => !idSet.has(clip.id))
    })
    setSelectedClipIds((current) => current.filter((id) => !idSet.has(id)))
  }, [])

  const handleSplitClip = useCallback(() => {
    if (!selectedClipId) {
      toast.error("Select a clip to split")
      return
    }
    const result = splitClipAtTime(clips, selectedClipId, playback.getTime())
    if (result.error) {
      toast.error(result.error)
      return
    }
    setClips(reconcileTransitions(result.clips))
    playback.pause()
  }, [clips, playback, selectedClipId])

  const handleDropTransition = useCallback(
    ({
      type,
      duration: transitionDuration,
      direction,
      trackId,
      time,
    }: {
      type: TransitionType
      duration: number
      direction?: TransitionDirection
      trackId: string
      time: number
    }) => {
      const threshold = Math.max(0.35, 20 / pixelsPerSecond)
      const junction = findTransitionJunction(clips, trackId, time, threshold)
      if (!junction) {
        toast.error("Drop a transition between two adjacent video/image clips")
        return
      }

      const existing =
        junction.from.transitionOut?.toClipId === junction.to.id
          ? junction.from.transitionOut
          : null

      if (existing) {
        const result = replaceTransitionType(
          clips,
          junction.from.id,
          type,
          direction
        )
        if (result.error) {
          toast.error(result.error)
          return
        }
        setClips(result.clips)
        setSelectedClipIds([])
        setSelectedTransitionId(junction.from.id)
        toast.success(`${transitionLabel(type)} applied`)
        return
      }

      const result = applyTransition(
        clips,
        junction.from.id,
        junction.to.id,
        transitionDuration,
        type,
        direction
      )
      if (result.error) {
        toast.error(result.error)
        return
      }
      setClips(result.clips)
      setSelectedClipIds([])
      setSelectedTransitionId(junction.from.id)
      toast.success(
        `${transitionLabel(type)} ${snapToFrame(transitionDuration)}s applied`
      )
    },
    [clips, pixelsPerSecond]
  )

  const handleReplaceTransitionType = useCallback(
    ({
      fromClipId,
      type,
      direction,
    }: {
      fromClipId: string
      type: TransitionType
      direction?: TransitionDirection
    }) => {
      setClips((prev) => {
        const result = replaceTransitionType(prev, fromClipId, type, direction)
        if (result.error) {
          toast.error(result.error)
          return prev
        }
        return result.clips
      })
    },
    []
  )

  const handleUpdateTransitionDirection = useCallback(
    ({
      fromClipId,
      direction,
    }: {
      fromClipId: string
      direction: TransitionDirection
    }) => {
      setClips((prev) => updateTransitionDirection(prev, fromClipId, direction))
    },
    []
  )

  const handleUpdateTransitionEase = useCallback(
    ({ fromClipId, ease }: { fromClipId: string; ease: boolean }) => {
      setClips((prev) => updateTransitionEase(prev, fromClipId, ease))
    },
    []
  )

  const handleApplyMask = useCallback(
    (clipId: string, mask: CompositionClipMask | undefined) => {
      if (!clipId) return
      const clip = clips.find((c) => c.id === clipId)
      if (!clip || clip.type === "audio") return
      const sourceAspect =
        clip.sourceWidth && clip.sourceHeight
          ? clip.sourceWidth / clip.sourceHeight
          : resolution.width / resolution.height

      setClips((prev) =>
        prev.map((c) => {
          if (c.id !== clipId) return c
          if (mask) {
            const baseLayout =
              c.layout ??
              fittedLayout(resolution.width, resolution.height, sourceAspect)
            return {
              ...c,
              mask,
              // Keep the pre-mask rect so "None" can restore it exactly.
              layoutBeforeMask: c.layoutBeforeMask ?? { ...baseLayout },
              layout: {
                ...squareLayoutForCircleMask(
                  baseLayout,
                  resolution.width,
                  resolution.height
                ),
                fit: "cover",
              },
            }
          }

          const restored = (() => {
            if (c.layoutBeforeMask && c.layout) {
              const prev = c.layoutBeforeMask
              const cx = c.layout.x + c.layout.width / 2
              const cy = c.layout.y + c.layout.height / 2
              const aspect =
                prev.width / Math.max(1, prev.height) || sourceAspect
              return clampLayout(
                {
                  ...prev,
                  x: cx - prev.width / 2,
                  y: cy - prev.height / 2,
                  fit: "contain",
                },
                resolution.width,
                resolution.height,
                aspect
              )
            }
            if (c.layout) {
              return restoreLayoutFromAspect(
                c.layout,
                sourceAspect,
                resolution.width,
                resolution.height
              )
            }
            return fittedLayout(
              resolution.width,
              resolution.height,
              sourceAspect
            )
          })()

          const next = {
            ...c,
            layout: restored,
          }
          delete next.mask
          delete next.layoutBeforeMask
          return next
        })
      )
      setSelectedClipIds([clipId])
    },
    [clips, resolution.height, resolution.width]
  )

  const handleMaskRadioChange = useCallback(
    (maskType: MaskType) => {
      if (!selectedClipId) return
      handleApplyMask(selectedClipId, maskFromType(maskType))
    },
    [handleApplyMask, selectedClipId]
  )

  const handleEqChange = useCallback(
    (eq: CompositionClipEq | undefined) => {
      if (!selectedClipId) return
      const compact = compactClipEq(eq)
      setClips((prev) =>
        prev.map((c) => {
          if (c.id !== selectedClipId || c.type === "audio") return c
          if (!compact) {
            const next = { ...c }
            delete next.eq
            return next
          }
          return { ...c, eq: compact }
        })
      )
    },
    [selectedClipId]
  )

  const selectedClip = useMemo(
    () => clips.find((c) => c.id === selectedClipId) ?? null,
    [clips, selectedClipId]
  )

  const selectedTransition = useMemo(() => {
    if (!selectedTransitionId) return null
    const from = clips.find((c) => c.id === selectedTransitionId)
    const transition = from?.transitionOut
    if (!from || !transition) return null
    const to = clips.find((c) => c.id === transition.toClipId)
    if (!to) return null
    return {
      fromClipId: from.id,
      toClipId: to.id,
      type: transition.type,
      duration: transition.duration,
      direction: transition.direction,
      ease: transitionEaseEnabled(transition.ease),
      maxDuration: Math.min(from.duration * 0.5, to.duration * 0.5),
      fromName: from.name,
      toName: to.name,
    }
  }, [clips, selectedTransitionId])

  // Drop stale transition selection if the link was removed.
  useEffect(() => {
    if (!selectedTransitionId) return
    const from = clips.find((c) => c.id === selectedTransitionId)
    if (!from?.transitionOut) {
      setSelectedTransitionId(null)
    }
  }, [clips, selectedTransitionId])

  // Drop stale clip selection if clips were removed.
  useEffect(() => {
    setSelectedClipIds((ids) => {
      const next = ids.filter((id) => clips.some((c) => c.id === id))
      return next.length === ids.length ? ids : next
    })
  }, [clips])

  const selectClips = useCallback((ids: string[]) => {
    setSelectedClipIds(ids)
    if (ids.length > 0) setSelectedTransitionId(null)
  }, [])

  const selectClip = useCallback((id: string | null) => {
    selectClips(id ? [id] : [])
  }, [selectClips])

  const selectTransition = useCallback((fromClipId: string | null) => {
    setSelectedTransitionId(fromClipId)
    if (fromClipId) setSelectedClipIds([])
  }, [])

  const handleRemoveTransition = useCallback((fromClipId: string) => {
    setClips((prev) => removeCrossfade(prev, fromClipId))
    setSelectedTransitionId((current) =>
      current === fromClipId ? null : current
    )
  }, [])

  const handleUpdateTransitionDuration = useCallback(
    ({
      fromClipId,
      duration: nextDuration,
    }: {
      fromClipId: string
      duration: number
    }) => {
      const result = updateCrossfadeDuration(clips, fromClipId, nextDuration)
      if (result.error) {
        toast.error(result.error)
        return
      }
      setClips(result.clips)
    },
    [clips]
  )

  const handleSetClipFades = useCallback(
    ({
      clipId,
      fadeIn,
      fadeOut,
    }: {
      clipId: string
      fadeIn?: number
      fadeOut?: number
    }) => {
      setClips((prev) =>
        prev.map((clip) => {
          if (clip.id !== clipId) return clip
          if (clip.type === "audio") return clip
          return {
            ...clip,
            fadeIn:
              fadeIn && fadeIn > 0 ? snapToFrame(fadeIn) : undefined,
            fadeOut:
              fadeOut && fadeOut > 0 ? snapToFrame(fadeOut) : undefined,
          }
        })
      )
    },
    []
  )

  const handleSetClipAudioFades = useCallback(
    ({
      clipId,
      fadeIn,
      fadeOut,
    }: {
      clipId: string
      fadeIn?: number
      fadeOut?: number
    }) => {
      setClips((prev) =>
        prev.map((clip) => {
          if (clip.id !== clipId) return clip
          if (clip.type === "image") return clip
          return {
            ...clip,
            audioFadeIn:
              fadeIn && fadeIn > 0 ? snapToFrame(fadeIn) : undefined,
            audioFadeOut:
              fadeOut && fadeOut > 0 ? snapToFrame(fadeOut) : undefined,
          }
        })
      )
    },
    []
  )

  const handleSetClipVolume = useCallback(
    ({ clipId, volume }: { clipId: string; volume: number }) => {
      setClips((prev) =>
        prev.map((clip) => {
          if (clip.id !== clipId) return clip
          if (clip.type === "image") return clip
          const next = Math.min(1, Math.max(0, volume))
          return {
            ...clip,
            volume: Math.abs(next - 1) > 0.0005 ? next : undefined,
          }
        })
      )
    },
    []
  )

  const handleRender = useCallback(
    async (options: RenderRequestOptions) => {
      if (rendering) return
      if (clips.length === 0) {
        toast.error("Add at least one clip to the timeline before rendering")
        return
      }

      setRendering(true)
      const label =
        options.backend === "native"
          ? "native ffmpeg"
          : options.backend === "wasm-mt"
            ? "ffmpeg.wasm mt"
            : "ffmpeg.wasm"
      const toastId = "weave-render"
      showRenderProgressToast(toastId, {
        phase: "plan",
        message: `Rendering with ${label}…`,
        ratio: 0,
      })
      try {
        const result = await requestCompositionRender(composition, {
          ...options,
          onProgress: (progress) => {
            showRenderProgressToast(toastId, progress)
          },
        })
        // Custom → success must dismiss first; reusing the id leaves the
        // progress card nested inside Sonner's success chrome.
        toast.dismiss(toastId)
        const seconds = ((result.elapsedMs ?? 0) / 1000).toFixed(1)
        toast.success(`Render finished in ${seconds}s`, {
          description:
            result.backend === "native"
              ? (result.output ?? "output/final.mp4")
              : "Download ready",
          action: result.url
            ? {
                label: "Open",
                onClick: () => window.open(result.url, "_blank"),
              }
            : result.blobUrl
              ? {
                  label: "Download",
                  onClick: () => {
                    const a = document.createElement("a")
                    a.href = result.blobUrl!
                    a.download = "final.mp4"
                    a.click()
                  },
                }
              : undefined,
        })
      } catch (err) {
        toast.dismiss(toastId)
        toast.error(err instanceof Error ? err.message : "Render failed")
      } finally {
        setRendering(false)
      }
    },
    [clips.length, composition, rendering]
  )

  const handleFetchPlan = useCallback(
    async (preset: X264Preset) => {
      if (clips.length === 0) {
        throw new Error("Add at least one clip before editing the command")
      }
      const plan = await fetchRenderPlan(composition, { preset })
      return plan.args
    },
    [clips.length, composition]
  )

  const handleImportComposition = useCallback(
    async (file: File) => {
      if (rendering) return
      const toastId = toast.loading(`Importing ${file.name}…`)
      try {
        const document = await readCompositionFile(file)
        const { tracks: nextTracks, layerIdMap } =
          tracksFromCompositionLayers(document.layers)
        const remappedDocument = {
          ...document,
          layers: document.layers.map((layer) => ({
            ...layer,
            id: layerIdMap.get(layer.id) ?? layer.id,
          })),
        }
        const imported = timelineFromComposition(
          remappedDocument,
          mediaItems,
          nextTracks
        )
        previousResolutionRef.current = imported.resolution
        setResolution(imported.resolution)
        setTracks(nextTracks)
        setClips(reconcileTransitions(imported.clips))
        setSelectedClipIds([])
        setSelectedTransitionId(null)
        playback.pause()
        playback.seek(0)

        const clipCount = imported.clips.length
        const descriptionParts: string[] = []
        if (imported.missingPaths.length > 0) {
          descriptionParts.push(
            `Missing media: ${imported.missingPaths.join(", ")}`
          )
        }
        if (imported.warnings.length > 0) {
          descriptionParts.push(imported.warnings.slice(0, 3).join(" · "))
        }

        toast.success(
          `Imported ${clipCount} clip${clipCount === 1 ? "" : "s"}`,
          {
            id: toastId,
            description:
              descriptionParts.length > 0
                ? descriptionParts.join(" · ")
                : `${imported.resolution.width}×${imported.resolution.height}`,
          }
        )
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : "Could not import composition",
          { id: toastId }
        )
      }
    },
    [mediaItems, playback, rendering]
  )

  return (
    <PlaybackClockProvider clock={playback}>
      <TooltipProvider>
        <div className="flex h-svh flex-col overflow-hidden bg-background text-foreground">
        <EditorToolbar
          resolution={resolution}
          rendering={rendering}
          resetting={resetting}
          onOpenSettings={() => setSettingsOpen(true)}
          onImport={(file) => void handleImportComposition(file)}
          onExport={() => downloadCompositionJson(composition)}
          onRender={(options) => void handleRender(options)}
          onFetchPlan={handleFetchPlan}
          onResetProject={() => void handleResetProject()}
        />

        <ResizablePanelGroup orientation="vertical" className="min-h-0 flex-1">
          <ResizablePanel defaultSize="62" minSize="35" className="min-h-0">
            <ResizablePanelGroup
              orientation="horizontal"
              className="h-full min-h-0"
            >
              <ResizablePanel defaultSize="22" minSize="16" maxSize="36">
                <MediaPanel
                  items={mediaItems}
                  loading={mediaLoading}
                  uploading={mediaUploading}
                  selectedId={selectedMediaId}
                  onSelect={setSelectedMediaId}
                  onUploadFiles={handleUploadMedia}
                  onDeleteMedia={(item) => void handleDeleteMedia(item)}
                />
              </ResizablePanel>

              <ResizableHandle withHandle />

              <ResizablePanel defaultSize="56" minSize="30" className="min-h-0">
                <VideoPreview
                  composition={composition}
                  selectedClipId={selectedClipId}
                  selectedClipAspectRatio={selectedClipAspectRatio}
                  resolveSrc={resolveSrc}
                  onSelectClip={selectClip}
                  onClipLayoutChange={handleClipLayoutChange}
                  onDropMedia={(mediaId) =>
                    handleDropMedia({
                      mediaId,
                      trackId: defaultTrackIdFor("video", tracks),
                      start: playback.getTime(),
                    })
                  }
                />
              </ResizablePanel>

              <ResizableHandle withHandle />

              <ResizablePanel defaultSize="22" minSize="16" maxSize="36">
                <EffectsPanel
                  clip={selectedClip}
                  transition={selectedTransition}
                  onMaskChange={handleMaskRadioChange}
                  onEqChange={handleEqChange}
                  onSetClipFades={handleSetClipFades}
                  onSetClipAudioFades={handleSetClipAudioFades}
                  onSetClipVolume={handleSetClipVolume}
                  onTransitionDurationChange={(fromClipId, duration) =>
                    handleUpdateTransitionDuration({ fromClipId, duration })
                  }
                  onTransitionDirectionChange={(fromClipId, direction) =>
                    handleUpdateTransitionDirection({ fromClipId, direction })
                  }
                  onTransitionEaseChange={(fromClipId, ease) =>
                    handleUpdateTransitionEase({ fromClipId, ease })
                  }
                  onTransitionTypeChange={(fromClipId, type, direction) =>
                    handleReplaceTransitionType({
                      fromClipId,
                      type,
                      direction,
                    })
                  }
                  onRemoveTransition={handleRemoveTransition}
                />
              </ResizablePanel>
            </ResizablePanelGroup>
          </ResizablePanel>

          <ResizableHandle withHandle />

          <ResizablePanel defaultSize="38" minSize="22" className="min-h-0">
            <Timeline
              tracks={tracks}
              clips={clips}
              duration={timelineDuration}
              selectedClipIds={selectedClipIds}
              selectedTransitionId={selectedTransitionId}
              pixelsPerSecond={pixelsPerSecond}
              spritesByPath={spritesByPath}
              thumbsByPath={thumbsByPath}
              aspectsByPath={aspectsByPath}
              onSelectClips={selectClips}
              onSelectTransition={selectTransition}
              onZoomChange={(pps) =>
                setPixelsPerSecond(Math.min(120, Math.max(16, pps)))
              }
              onDropMedia={handleDropMedia}
              onDropTransition={handleDropTransition}
              onRemoveTransition={handleRemoveTransition}
              onMoveClips={handleMoveClips}
              onTrimClip={handleTrimClip}
              onDeleteClips={handleDeleteClips}
              onSplitClip={handleSplitClip}
              onAddVideoTrack={handleAddVideoTrack}
              onAddAudioTrack={handleAddAudioTrack}
              onDeleteTrack={handleDeleteTrack}
              onReorderTrack={handleReorderTrack}
              onRenameTrack={handleRenameTrack}
              canAddVideoTrack={canAddVideoTrack(tracks)}
              canAddAudioTrack={canAddAudioTrack(tracks)}
              canDeleteTrack={(trackId) => canRemoveTrack(tracks, trackId)}
              resolveTrackId={resolveTrackId}
            />
          </ResizablePanel>
        </ResizablePanelGroup>

          <EditorSettingsDialog
            open={settingsOpen}
            onOpenChange={setSettingsOpen}
            resolution={resolution}
            onResolutionChange={setResolution}
          />
        </div>
      </TooltipProvider>
    </PlaybackClockProvider>
  )
}
