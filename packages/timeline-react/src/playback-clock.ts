import {
  createContext,
  createElement,
  useContext,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react"

type Listener = () => void

/**
 * External playhead clock. Time advances via rAF without React state on the
 * editor tree; subscribers opt in with useSyncExternalStore / subscribe.
 */
export type PlaybackClock = {
  getTime: () => number
  getIsPlaying: () => boolean
  subscribe: (listener: Listener) => () => void
  seek: (time: number) => void
  skip: (delta: number) => void
  setSeekMax: (max: number) => void
  setContentDuration: (duration: number) => void
  play: () => void
  pause: () => void
  toggle: () => void
}

export function createPlaybackClock(initialTime = 0): PlaybackClock {
  let time = initialTime
  let isPlaying = false
  let seekMax = Number.POSITIVE_INFINITY
  let contentDuration = 0
  let frame = 0
  let last = 0
  const listeners = new Set<Listener>()

  const emit = () => {
    for (const listener of listeners) listener()
  }

  const stopRaf = () => {
    if (frame) cancelAnimationFrame(frame)
    frame = 0
  }

  const clampSeek = (value: number) =>
    Math.min(Math.max(value, 0), seekMax)

  const tick = (now: number) => {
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

export const PlaybackClockContext = createContext<PlaybackClock | null>(null)

export function PlaybackClockProvider({
  clock,
  children,
}: {
  clock: PlaybackClock
  children: ReactNode
}) {
  return createElement(
    PlaybackClockContext.Provider,
    { value: clock },
    children
  )
}

export function usePlaybackClockOptional(): PlaybackClock | null {
  return useContext(PlaybackClockContext)
}

export function usePlaybackClock(): PlaybackClock {
  const clock = useContext(PlaybackClockContext)
  if (!clock) {
    throw new Error("usePlaybackClock requires PlaybackClockProvider")
  }
  return clock
}

export function usePlaybackTime(): number {
  const clock = usePlaybackClock()
  return useSyncExternalStore(clock.subscribe, clock.getTime, clock.getTime)
}

export function useIsPlaying(): boolean {
  const clock = usePlaybackClock()
  return useSyncExternalStore(
    clock.subscribe,
    clock.getIsPlaying,
    () => false
  )
}

export function usePlaybackClockInstance(): PlaybackClock {
  return useMemo(() => createPlaybackClock(), [])
}
