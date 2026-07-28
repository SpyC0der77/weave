import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react"
import {
  applyClipMoves,
  computeMovePreviews,
  mergeClipPreviews,
  type ClipPreview,
  type MoveDragSession,
  type TimelineClip,
  type TimelineDocument,
} from "@media-timeline/timeline-core"

import { useTimeline } from "./root"
import type { PlaybackClock } from "./playback-clock"

function scrollParentOf(el: HTMLElement | null): HTMLElement | null {
  let node: HTMLElement | null = el
  while (node) {
    const { overflow, overflowX } = getComputedStyle(node)
    if (
      /(auto|scroll|overlay)/.test(overflowX) ||
      /(auto|scroll|overlay)/.test(overflow)
    ) {
      return node
    }
    node = node.parentElement
  }
  return el
}

function labelWidthIn(root: HTMLElement | null): number {
  if (!root) return 72
  const header = root.querySelector(
    "[data-timeline-track-header]"
  ) as HTMLElement | null
  if (header) return header.getBoundingClientRect().width
  const raw = getComputedStyle(root).getPropertyValue(
    "--timeline-track-label-width"
  )
  const parsed = Number.parseFloat(raw)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 72
}

function trackIdFromClientY(root: HTMLElement | null, clientY: number) {
  if (!root) return null
  const tracks = Array.from(
    root.querySelectorAll<HTMLElement>("[data-timeline-track]")
  )
  for (const el of tracks) {
    const rect = el.getBoundingClientRect()
    if (clientY >= rect.top && clientY < rect.bottom) {
      return el.dataset.trackId ?? null
    }
  }
  return null
}

export type TimelineInteractionContextValue = {
  displayClips: TimelineClip[]
  isDragging: boolean
  movingClipIds: string[] | null
  setInteractionRoot: (el: HTMLElement | null) => void
  beginClipMove: (
    clipId: string,
    event: ReactPointerEvent<HTMLElement>
  ) => void
}

const TimelineInteractionContext =
  createContext<TimelineInteractionContextValue | null>(null)

export function TimelineInteractionProvider({
  children,
}: {
  children?: ReactNode
}) {
  const {
    document,
    setDocument,
    selection,
    setSelection,
    pixelsPerSecond,
    playback,
  } = useTimeline()

  const rootRef = useRef<HTMLElement | null>(null)
  const documentRef = useRef(document)
  documentRef.current = document
  const [previews, setPreviews] = useState<ClipPreview[] | null>(null)
  const previewsRef = useRef<ClipPreview[] | null>(null)
  const dragRef = useRef<MoveDragSession | null>(null)
  const [drag, setDrag] = useState<MoveDragSession | null>(null)
  const clipsRef = useRef(document.clips)
  clipsRef.current = document.clips
  const tracksRef = useRef(document.tracks)
  tracksRef.current = document.tracks
  const selectionRef = useRef(selection)
  selectionRef.current = selection
  const ppsRef = useRef(pixelsPerSecond)
  ppsRef.current = pixelsPerSecond
  const playbackRef = useRef<PlaybackClock | null>(playback)
  playbackRef.current = playback

  const displayClips = useMemo(
    () => mergeClipPreviews(document.clips, previews),
    [document.clips, previews]
  )

  const setInteractionRoot = useCallback((el: HTMLElement | null) => {
    rootRef.current = el
  }, [])

  const beginClipMove = useCallback(
    (clipId: string, event: ReactPointerEvent<HTMLElement>) => {
      if (event.button !== 0) return
      event.preventDefault()
      event.stopPropagation()

      const clips = clipsRef.current
      const clip = clips.find((c) => c.id === clipId)
      if (!clip) return

      const toggle = event.metaKey || event.ctrlKey
      let nextIds: string[]
      const selected = selectionRef.current.clipIds
      if (toggle) {
        nextIds = selected.includes(clipId)
          ? selected.filter((id) => id !== clipId)
          : [...selected, clipId]
        setSelection({ clipIds: nextIds, transitionId: null })
        if (!nextIds.includes(clipId)) return
      } else if (selected.includes(clipId)) {
        nextIds = selected
        setSelection({ clipIds: selected, transitionId: null })
      } else {
        nextIds = [clipId]
        setSelection({ clipIds: nextIds, transitionId: null })
      }

      const movingIds = nextIds.filter((id) => clips.some((c) => c.id === id))
      if (movingIds.length === 0) return

      const origins: MoveDragSession["origins"] = {}
      for (const id of movingIds) {
        const c = clips.find((item) => item.id === id)
        if (!c) continue
        origins[id] = { start: c.start, trackId: c.trackId }
      }

      const root = rootRef.current
      const scrollEl = scrollParentOf(root) ?? root
      if (!scrollEl || !root) return
      const rect = scrollEl.getBoundingClientRect()
      const labelW = labelWidthIn(root)
      const clipLeft =
        labelW + clip.start * ppsRef.current - scrollEl.scrollLeft + rect.left

      const session: MoveDragSession = {
        clipId,
        movingIds,
        origins,
        originTrackId: clip.trackId,
        pointerOffsetX: event.clientX - clipLeft,
      }
      dragRef.current = session
      setDrag(session)
      setPreviews(
        movingIds.map((id) => {
          const c = clips.find((item) => item.id === id)!
          return {
            clipId: id,
            start: c.start,
            trackId: c.trackId,
            duration: c.duration,
            mediaIn: c.mediaIn,
          }
        })
      )
    },
    [setSelection]
  )

  useEffect(() => {
    if (!drag) return

    const compute = (clientX: number, clientY: number): ClipPreview[] | null => {
      const session = dragRef.current
      if (!session) return null
      const root = rootRef.current
      const scrollEl = scrollParentOf(root) ?? root
      if (!root || !scrollEl) return null
      const rect = scrollEl.getBoundingClientRect()
      const labelW = labelWidthIn(root)
      const x =
        clientX -
        rect.left +
        scrollEl.scrollLeft -
        labelW -
        session.pointerOffsetX
      const rawStart = Math.max(0, x / ppsRef.current)
      const desiredTrackId =
        trackIdFromClientY(root, clientY) ?? session.originTrackId
      return computeMovePreviews(
        clipsRef.current,
        tracksRef.current,
        session,
        rawStart,
        desiredTrackId,
        playbackRef.current?.getTime() ?? 0,
        ppsRef.current
      )
    }

    const onMove = (event: PointerEvent) => {
      const next = compute(event.clientX, event.clientY)
      if (!next) return
      previewsRef.current = next
      setPreviews(next)
    }

    const onUp = (event: PointerEvent) => {
      const session = dragRef.current
      const final =
        compute(event.clientX, event.clientY) ?? previewsRef.current
      dragRef.current = null
      setDrag(null)
      setPreviews(null)
      previewsRef.current = null
      if (!session || !final || final.length === 0) return

      const stackUnderTrackId = final.find(
        (p) => p.stackUnderTrackId
      )?.stackUnderTrackId
      const moves = final
        .map((p) => {
          const original = clipsRef.current.find((c) => c.id === p.clipId)
          if (!original) return null
          if (
            !stackUnderTrackId &&
            original.trackId === p.trackId &&
            Math.abs(original.start - p.start) < 1e-6
          ) {
            return null
          }
          return {
            clipId: p.clipId,
            trackId: p.trackId,
            start: p.start,
          }
        })
        .filter((m): m is NonNullable<typeof m> => m != null)

      if (moves.length === 0) return
      const next: TimelineDocument = applyClipMoves(
        documentRef.current,
        moves,
        stackUnderTrackId ? { stackUnderTrackId } : undefined
      )
      setDocument(next)
    }

    window.addEventListener("pointermove", onMove)
    window.addEventListener("pointerup", onUp)
    window.addEventListener("pointercancel", onUp)
    return () => {
      window.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerup", onUp)
      window.removeEventListener("pointercancel", onUp)
    }
  }, [drag, setDocument])

  const value = useMemo<TimelineInteractionContextValue>(
    () => ({
      displayClips,
      isDragging: drag != null,
      movingClipIds: drag?.movingIds ?? null,
      setInteractionRoot,
      beginClipMove,
    }),
    [beginClipMove, displayClips, drag, setInteractionRoot]
  )

  return (
    <TimelineInteractionContext.Provider value={value}>
      {children}
    </TimelineInteractionContext.Provider>
  )
}

export function useTimelineInteraction(): TimelineInteractionContextValue {
  const ctx = useContext(TimelineInteractionContext)
  if (!ctx) {
    throw new Error(
      "useTimelineInteraction requires Timeline.Interaction (under Timeline.Root)"
    )
  }
  return ctx
}

export function useTimelineInteractionOptional(): TimelineInteractionContextValue | null {
  return useContext(TimelineInteractionContext)
}

/** Clips for a track from a display list (includes live drag previews). */
export function clipsOnTrack(
  clips: TimelineClip[],
  trackId: string
): TimelineClip[] {
  return clips.filter((clip) => clip.trackId === trackId)
}
