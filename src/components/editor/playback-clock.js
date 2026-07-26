import {
  createContext,
  createElement,
  useContext,
  useMemo,
  useSyncExternalStore,

} from "react"






















export function createPlaybackClock(initialTime = 0) {
  let time = initialTime
  let isPlaying = false
  let seekMax = Number.POSITIVE_INFINITY
  let contentDuration = 0
  let frame = 0
  let last = 0
  const listeners = new Set()

  const emit = () => {
    for (const listener of listeners) listener()
  }

  const stopRaf = () => {
    if (frame) cancelAnimationFrame(frame)
    frame = 0
  }

  const clampSeek = (value) =>
    Math.min(Math.max(value, 0), seekMax)

  const tick = (now) => {
    const delta = (now - last) / 1000
    last = now
    const next = time + delta
    if (next >= contentDuration) {
      time = contentDuration
      isPlaying = false
      stopRaf()
      emit()
      return
    }
    time = next
    emit()
    frame = requestAnimationFrame(tick)
  }

  const play = () => {
    if (isPlaying) return
    if (contentDuration <= 0) return
    if (time >= contentDuration) time = 0
    isPlaying = true
    last = performance.now()
    emit()
    frame = requestAnimationFrame(tick)
  }

  const pause = () => {
    if (!isPlaying) return
    isPlaying = false
    stopRaf()
    emit()
  }

  return {
    getTime: () => time,
    getIsPlaying: () => isPlaying,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    seek: (next) => {
      const clamped = clampSeek(next)
      if (clamped === time) return
      time = clamped
      emit()
    },
    skip: (delta) => {
      const clamped = clampSeek(time + delta)
      if (clamped === time) return
      time = clamped
      emit()
    },
    setSeekMax: (max) => {
      seekMax = Math.max(0, max)
      if (time > seekMax) {
        time = seekMax
        emit()
      }
    },
    setContentDuration: (duration) => {
      contentDuration = Math.max(0, duration)
    },
    play,
    pause,
    toggle: () => {
      if (isPlaying) pause()
      else play()
    },
  }
}

const PlaybackClockContext = createContext(null)

export function PlaybackClockProvider({
  clock,
  children,
}


) {
  return createElement(
    PlaybackClockContext.Provider,
    { value: clock },
    children
  )
}

export function usePlaybackClock() {
  const clock = useContext(PlaybackClockContext)
  if (!clock) {
    throw new Error("usePlaybackClock requires PlaybackClockProvider")
  }
  return clock
}

/** Re-renders on every playhead tick (preview, scrubber, timecode). */
export function usePlaybackTime() {
  const clock = usePlaybackClock()
  return useSyncExternalStore(clock.subscribe, clock.getTime, clock.getTime)
}

/** Re-renders only when play/pause flips. */
export function useIsPlaying() {
  const clock = usePlaybackClock()
  return useSyncExternalStore(
    clock.subscribe,
    clock.getIsPlaying,
    () => false
  )
}

/** Stable clock for an editor instance (create once per mount). */
export function usePlaybackClockInstance() {
  return useMemo(() => createPlaybackClock(), [])
}
