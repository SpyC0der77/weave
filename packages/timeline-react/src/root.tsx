import {
  createContext,
  useCallback,
  useContext,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from "react"
import {
  buildOpContext,
  createBuiltinOperations,
  runCommand,
  type BuiltinCommand,
  type TimelineClipboard,
  type TimelineDocument,
  type TimelineOperations,
  type TimelineOpResult,
  type TimelineSelection,
} from "@media-timeline/timeline-core"

import { TimelineInteractionProvider } from "./interaction"
import {
  usePlaybackClockOptional,
  type PlaybackClock,
} from "./playback-clock"

export type TimelineRootHandle = {
  run: (command: string) => boolean
  can: (command: string) => boolean
  cut: () => boolean
  copy: () => boolean
  paste: () => boolean
  getDocument: () => TimelineDocument
  getSelection: () => TimelineSelection
  getClipboard: () => TimelineClipboard | null
}

export type TimelineContextValue = {
  document: TimelineDocument
  setDocument: (next: TimelineDocument) => void
  selection: TimelineSelection
  setSelection: (next: TimelineSelection) => void
  clipboard: TimelineClipboard | null
  setClipboard: (next: TimelineClipboard | null) => void
  operations: Partial<TimelineOperations> | undefined
  operationsRef: React.MutableRefObject<Partial<TimelineOperations> | undefined>
  builtins: Partial<TimelineOperations>
  canBuiltin: (command: BuiltinCommand, playhead: number) => boolean
  run: (command: string, playhead?: number) => boolean
  can: (command: string, playhead?: number) => boolean
  pixelsPerSecond: number
  setPixelsPerSecond: (pps: number) => void
  playback: PlaybackClock | null
}

const TimelineContext = createContext<TimelineContextValue | null>(null)

export type TimelineRootProps = {
  document: TimelineDocument
  onDocumentChange: (document: TimelineDocument) => void
  selection?: TimelineSelection
  defaultSelection?: TimelineSelection
  onSelectionChange?: (selection: TimelineSelection) => void
  operations?: Partial<TimelineOperations>
  /** Live-updatable operations map (toolbar / hot-swap). */
  operationsRef?: React.MutableRefObject<Partial<TimelineOperations> | undefined>
  pixelsPerSecond?: number
  defaultPixelsPerSecond?: number
  onPixelsPerSecondChange?: (pps: number) => void
  /** When false, built-in cut/copy/paste are omitted (removable defaults). */
  enableClipboard?: boolean
  timelineRef?: Ref<TimelineRootHandle | null>
  children?: ReactNode
}

const EMPTY_SELECTION: TimelineSelection = { clipIds: [], transitionId: null }

export function TimelineRoot({
  document,
  onDocumentChange,
  selection: controlledSelection,
  defaultSelection,
  onSelectionChange,
  operations,
  operationsRef: operationsRefProp,
  pixelsPerSecond: controlledPps,
  defaultPixelsPerSecond = 48,
  onPixelsPerSecondChange,
  enableClipboard = true,
  timelineRef,
  children,
}: TimelineRootProps) {
  const [uncontrolledSelection, setUncontrolledSelection] =
    useState<TimelineSelection>(defaultSelection ?? EMPTY_SELECTION)
  const selection = controlledSelection ?? uncontrolledSelection
  const setSelection = useCallback(
    (next: TimelineSelection) => {
      onSelectionChange?.(next)
      if (controlledSelection === undefined) setUncontrolledSelection(next)
    },
    [controlledSelection, onSelectionChange]
  )

  const [uncontrolledPps, setUncontrolledPps] = useState(
    defaultPixelsPerSecond
  )
  const pixelsPerSecond = controlledPps ?? uncontrolledPps
  const setPixelsPerSecond = useCallback(
    (pps: number) => {
      onPixelsPerSecondChange?.(pps)
      if (controlledPps === undefined) setUncontrolledPps(pps)
    },
    [controlledPps, onPixelsPerSecondChange]
  )

  const [clipboard, setClipboard] = useState<TimelineClipboard | null>(null)
  const internalOpsRef = useRef<Partial<TimelineOperations> | undefined>(
    operations
  )
  internalOpsRef.current = operationsRefProp?.current ?? operations
  if (operationsRefProp) operationsRefProp.current = operations

  const playbackSafe = usePlaybackClockOptional()

  const { operations: builtinOps, can: canBuiltinRaw } = useMemo(
    () => createBuiltinOperations(() => playbackSafe?.getTime() ?? 0),
    [playbackSafe]
  )

  const builtins = useMemo(() => {
    if (enableClipboard) return builtinOps
    const { cut: _cut, copy: _copy, paste: _paste, ...rest } = builtinOps
    void _cut
    void _copy
    void _paste
    return rest
  }, [builtinOps, enableClipboard])

  const applyResult = useCallback(
    (result: TimelineOpResult) => {
      if (result.document) onDocumentChange(result.document)
      if (result.selection) setSelection(result.selection)
      if (result.clipboard !== undefined) setClipboard(result.clipboard)
    },
    [onDocumentChange, setSelection]
  )

  const run = useCallback(
    (command: string, playhead?: number) => {
      const time = playhead ?? playbackSafe?.getTime() ?? 0
      const ctx = buildOpContext({
        document,
        selection,
        clipboard,
        playhead: time,
      })
      const result = runCommand(
        command,
        ctx,
        internalOpsRef.current,
        builtins
      )
      if (!result) return false
      applyResult(result)
      return true
    },
    [applyResult, builtins, clipboard, document, playbackSafe, selection]
  )

  const can = useCallback(
    (command: string, playhead?: number) => {
      const time = playhead ?? playbackSafe?.getTime() ?? 0
      if (
        command === "cut" ||
        command === "copy" ||
        command === "paste" ||
        command === "delete-selection" ||
        command === "split-at-playhead"
      ) {
        const ctx = buildOpContext({
          document,
          selection,
          clipboard,
          playhead: time,
        })
        return canBuiltinRaw(command as BuiltinCommand, ctx)
      }
      const track =
        selection.clipIds.length === 1
          ? document.tracks.find(
              (t) =>
                t.id ===
                document.clips.find((c) => c.id === selection.clipIds[0])
                  ?.trackId
            )
          : undefined
      return Boolean(
        track?.config?.operations?.[command] ??
          internalOpsRef.current?.[command] ??
          builtins[command]
      )
    },
    [builtins, canBuiltinRaw, clipboard, document, playbackSafe, selection]
  )

  const canBuiltin = useCallback(
    (command: BuiltinCommand, playhead: number) => {
      const ctx = buildOpContext({
        document,
        selection,
        clipboard,
        playhead,
      })
      return canBuiltinRaw(command, ctx)
    },
    [canBuiltinRaw, clipboard, document, selection]
  )

  useImperativeHandle(
    timelineRef,
    () => ({
      run,
      can,
      cut: () => run("cut"),
      copy: () => run("copy"),
      paste: () => run("paste"),
      getDocument: () => document,
      getSelection: () => selection,
      getClipboard: () => clipboard,
    }),
    [can, clipboard, document, run, selection]
  )

  const value = useMemo<TimelineContextValue>(
    () => ({
      document,
      setDocument: onDocumentChange,
      selection,
      setSelection,
      clipboard,
      setClipboard,
      operations,
      operationsRef: internalOpsRef,
      builtins,
      canBuiltin,
      run,
      can,
      pixelsPerSecond,
      setPixelsPerSecond,
      playback: playbackSafe,
    }),
    [
      builtins,
      can,
      canBuiltin,
      clipboard,
      document,
      onDocumentChange,
      operations,
      pixelsPerSecond,
      playbackSafe,
      run,
      selection,
      setPixelsPerSecond,
      setSelection,
    ]
  )

  return (
    <TimelineContext.Provider value={value}>
      <TimelineInteractionProvider>{children}</TimelineInteractionProvider>
    </TimelineContext.Provider>
  )
}

export function useTimeline(): TimelineContextValue {
  const ctx = useContext(TimelineContext)
  if (!ctx) throw new Error("useTimeline requires Timeline.Root")
  return ctx
}

export function useTimelineOptional(): TimelineContextValue | null {
  return useContext(TimelineContext)
}
