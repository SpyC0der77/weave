import { useEffect, useRef, type ReactNode } from "react"

import { useTimelineOptional } from "./root"

export type HotkeyMap = Partial<
  Record<"cut" | "copy" | "paste" | "delete" | "split", string | false>
>

const DEFAULT_HOTKEYS: HotkeyMap = {
  cut: "mod+x",
  copy: "mod+c",
  paste: "mod+v",
  delete: "delete",
  split: "s",
}

function matchesChord(event: KeyboardEvent, chord: string): boolean {
  const parts = chord.toLowerCase().split("+")
  const key = parts[parts.length - 1]!
  const needMod =
    parts.includes("mod") || parts.includes("ctrl") || parts.includes("meta")
  const needShift = parts.includes("shift")
  const needAlt = parts.includes("alt")

  const modPressed = event.metaKey || event.ctrlKey
  if (needMod !== modPressed) return false
  if (needShift !== event.shiftKey) return false
  if (needAlt !== event.altKey) return false

  if (key === "delete") {
    return event.key === "Delete" || event.key === "Backspace"
  }
  if (key.length === 1) {
    return (
      event.key.toLowerCase() === key ||
      event.code === `Key${key.toUpperCase()}`
    )
  }
  return event.key.toLowerCase() === key
}

/**
 * Default cut/copy/paste/delete/split hotkeys. Pass `map` to remap or
 * set an entry to `false` to disable.
 *
 * Clipboard chords always call `preventDefault` so the browser does not
 * steal Ctrl/Cmd+C/X/V from the timeline.
 */
export function TimelineHotkeys({
  map,
  enabled = true,
}: {
  map?: HotkeyMap
  enabled?: boolean
}): ReactNode {
  const timeline = useTimelineOptional()
  const runRef = useRef(timeline?.run)
  runRef.current = timeline?.run

  useEffect(() => {
    if (!enabled || !timeline) return
    const chords = { ...DEFAULT_HOTKEYS, ...map }
    const playback = timeline.playback

    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return
      }

      const run = runRef.current
      if (!run) return

      if (chords.cut && matchesChord(event, chords.cut)) {
        event.preventDefault()
        run("cut")
        return
      }
      if (chords.copy && matchesChord(event, chords.copy)) {
        event.preventDefault()
        run("copy")
        return
      }
      if (chords.paste && matchesChord(event, chords.paste)) {
        event.preventDefault()
        run("paste")
        return
      }
      if (chords.delete && matchesChord(event, chords.delete)) {
        if (run("delete-selection")) event.preventDefault()
        return
      }
      if (chords.split && matchesChord(event, chords.split)) {
        if (run("split-at-playhead")) {
          playback?.pause()
          event.preventDefault()
        }
      }
    }

    // Capture so we beat browser clipboard shortcuts.
    window.addEventListener("keydown", onKeyDown, true)
    return () => window.removeEventListener("keydown", onKeyDown, true)
  }, [enabled, map, timeline])

  return null
}
