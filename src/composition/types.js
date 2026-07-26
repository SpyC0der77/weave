 function _nullishCoalesce(lhs, rhsFn) { if (lhs != null) { return lhs; } else { return rhsFn(); } } function _optionalChain(ops) { let lastAccessLHS = undefined; let value = ops[0]; let i = 1; while (i < ops.length) { const op = ops[i]; const fn = ops[i + 1]; i += 2; if ((op === 'optionalAccess' || op === 'optionalCall') && value == null) { return undefined; } if (op === 'access' || op === 'optionalAccess') { lastAccessLHS = value; value = fn(value); } else if (op === 'call' || op === 'optionalCall') { value = fn((...args) => value.call(lastAccessLHS, ...args)); lastAccessLHS = undefined; } } return value; }










 











































/** Ease-in-out cubic. Input/output in 0…1. */
export function easeInOutCubic(p) {
  const t = Math.min(1, Math.max(0, p))
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
}

/** Apply optional transition easing. Defaults on (only explicit false is linear). */
export function easeTransitionProgress(p, ease) {
  const t = Math.min(1, Math.max(0, p))
  return ease === false ? t : easeInOutCubic(t)
}

/** Optional alpha mask applied inside the clip layout box. */
 






































/** Resolve per-clip volume to 0–1 (default 1). */
export function resolveClipVolume(clip) {
  const v = clip.volume
  if (typeof v !== "number" || !Number.isFinite(v)) return 1
  return Math.min(1, Math.max(0, v))
}

 


















/** Clips active at a given playhead time (inclusive start, exclusive end). */
export function getActiveClipsAtTime(
  composition,
  currentTime
) {
  const active =
    []

  for (const layer of composition.layers) {
    for (const clip of layer.clips) {
      if (currentTime >= clip.start && currentTime < clip.end) {
        active.push({
          ...clip,
          layerId: layer.id,
          zIndex: layer.zIndex,
        })
      }
    }
  }

  // Match the translator: lower layer z first, then earlier start under later
  // start so same-track crossfades paint the incoming clip on top.
  return active.sort((a, b) => {
    if (a.zIndex !== b.zIndex) return a.zIndex - b.zIndex
    if (a.start !== b.start) return a.start - b.start
    return a.id.localeCompare(b.id)
  })
}

/**
 * Paint order for preview: layer z-index, then timeline start within a layer.
 * Later-starting clips (crossfade incoming) must sit above earlier ones.
 */
export function previewStackZIndex(
  clip,
  orderedActive
) {
  const index = orderedActive.findIndex((c) => c.id === clip.id)
  return clip.zIndex * 1000 + (index >= 0 ? index : 0)
}

export function compositionClipDuration(clip) {
  return Math.max(0, clip.end - clip.start)
}

/** Fade durations. Crossfade boosts incoming fade-in; spatial transitions do not. */
export function effectiveCompositionFades(
  clip,
  siblings
) {
  let fadeIn = _nullishCoalesce(clip.fadeIn, () => ( 0))
  const fadeOut = _nullishCoalesce(clip.fadeOut, () => ( 0))
  const incoming = siblings.find((c) => _optionalChain([c, 'access', _ => _.transitionOut, 'optionalAccess', _2 => _2.toClipId]) === clip.id)
  if (_optionalChain([incoming, 'optionalAccess', _3 => _3.transitionOut, 'optionalAccess', _4 => _4.type]) === "crossfade") {
    fadeIn = Math.max(fadeIn, incoming.transitionOut.duration)
  }
  return { fadeIn, fadeOut }
}

/**
 * Audio fade durations from `audioFadeIn` / `audioFadeOut`. Unlike visual
 * crossfade (incoming alpha only), audio fades both sides of any overlapping
 * transition so levels don't stack.
 */
export function effectiveAudioFades(
  clip,
  siblings
) {
  let fadeIn = _nullishCoalesce(clip.audioFadeIn, () => ( 0))
  let fadeOut = _nullishCoalesce(clip.audioFadeOut, () => ( 0))
  const incoming = siblings.find((c) => _optionalChain([c, 'access', _5 => _5.transitionOut, 'optionalAccess', _6 => _6.toClipId]) === clip.id)
  if (_optionalChain([incoming, 'optionalAccess', _7 => _7.transitionOut]) && incoming.transitionOut.duration > 0) {
    fadeIn = Math.max(fadeIn, incoming.transitionOut.duration)
  }
  if (clip.transitionOut && clip.transitionOut.duration > 0) {
    fadeOut = Math.max(fadeOut, clip.transitionOut.duration)
  }
  return { fadeIn, fadeOut }
}

/**
 * Linear gain 0–1 at `currentTime` from per-clip volume, audio fades, and
 * transition overlaps.
 */
export function compositionClipAudioGain(
  clip,
  currentTime,
  siblings
) {
  const dur = compositionClipDuration(clip)
  if (dur <= 0) return 0
  const t = currentTime - clip.start
  if (t < 0 || t >= dur) return 0
  const { fadeIn, fadeOut } = effectiveAudioFades(clip, siblings)
  let gain = resolveClipVolume(clip)
  if (fadeIn > 0 && t < fadeIn) {
    gain *= t / fadeIn
  }
  if (fadeOut > 0 && t > dur - fadeOut) {
    gain *= (dur - t) / fadeOut
  }
  return Math.min(1, Math.max(0, gain))
}

/** Transition that reveals this clip (incoming side). */
export function incomingTransitionFor(
  clip,
  siblings
) {
  const from = siblings.find((c) => _optionalChain([c, 'access', _8 => _8.transitionOut, 'optionalAccess', _9 => _9.toClipId]) === clip.id)
  return _nullishCoalesce(_optionalChain([from, 'optionalAccess', _10 => _10.transitionOut]), () => ( null))
}

/** Opacity 0–1 at `currentTime` from fade in/out / crossfade. */
export function compositionClipOpacity(
  clip,
  currentTime,
  siblings
) {
  const dur = compositionClipDuration(clip)
  if (dur <= 0) return 0
  const t = currentTime - clip.start
  if (t < 0 || t >= dur) return 0
  const { fadeIn, fadeOut } = effectiveCompositionFades(clip, siblings)
  let opacity = 1
  if (fadeIn > 0 && t < fadeIn) {
    opacity = Math.min(opacity, t / fadeIn)
  }
  if (fadeOut > 0 && t > dur - fadeOut) {
    opacity = Math.min(opacity, (dur - t) / fadeOut)
  }
  return Math.min(1, Math.max(0, opacity))
}

/** Shared time window for a slide between two linked clips. */
function slideOverlapWindow(
  clip,
  siblings
)





 {
  if (_optionalChain([clip, 'access', _11 => _11.transitionOut, 'optionalAccess', _12 => _12.type]) === "slide") {
    const to = siblings.find((c) => c.id === clip.transitionOut.toClipId)
    if (!to || !(clip.transitionOut.duration > 0)) return null
    const overlapStart = Math.max(clip.start, to.start)
    const overlapEnd = Math.min(clip.end, to.end)
    if (overlapEnd - overlapStart <= 0) return null
    const dir = clip.transitionOut.direction
    return {
      overlapStart,
      overlapEnd,
      direction:
        dir === "left" || dir === "right" || dir === "up" || dir === "down"
          ? dir
          : "left",
      role: "out",
      ease: clip.transitionOut.ease !== false,
    }
  }

  const from = siblings.find((c) => _optionalChain([c, 'access', _13 => _13.transitionOut, 'optionalAccess', _14 => _14.toClipId]) === clip.id)
  if (!_optionalChain([from, 'optionalAccess', _15 => _15.transitionOut]) || from.transitionOut.type !== "slide") return null
  if (!(from.transitionOut.duration > 0)) return null
  const overlapStart = Math.max(from.start, clip.start)
  const overlapEnd = Math.min(from.end, clip.end)
  if (overlapEnd - overlapStart <= 0) return null
  const dir = from.transitionOut.direction
  return {
    overlapStart,
    overlapEnd,
    direction:
      dir === "left" || dir === "right" || dir === "up" || dir === "down"
        ? dir
        : "left",
    role: "in",
    ease: from.transitionOut.ease !== false,
  }
}

/** True while this clip is inside a slide overlap window. */
export function compositionClipInSlideOverlap(
  clip,
  currentTime,
  siblings
) {
  const win = slideOverlapWindow(clip, siblings)
  if (!win) return false
  return currentTime >= win.overlapStart && currentTime < win.overlapEnd
}

/**
 * Pixel offset for slide transitions (push). Both clips share the same
 * overlap progress so they move together (not one-then-the-other).
 */
export function compositionClipSlideOffset(
  clip,
  currentTime,
  siblings,
  compositionWidth,
  compositionHeight
) {
  const win = slideOverlapWindow(clip, siblings)
  if (!win) return { x: 0, y: 0 }
  const p = easeTransitionProgress(
    slideProgress(currentTime, win.overlapStart, win.overlapEnd),
    win.ease
  )
  return slideOffsetForProgress(
    win.direction,
    p,
    win.role,
    compositionWidth,
    compositionHeight
  )
}

/** 0 before overlap, 0→1 during, 1 after — shared by both slide participants. */
function slideProgress(
  currentTime,
  overlapStart,
  overlapEnd
) {
  const span = overlapEnd - overlapStart
  if (span <= 0) return 0
  if (currentTime <= overlapStart) return 0
  if (currentTime >= overlapEnd) return 1
  return (currentTime - overlapStart) / span
}

function slideOffsetForProgress(
  direction,
  p,
  role,
  compositionWidth,
  compositionHeight
) {
  // Push: outgoing exits in `direction`, incoming enters from the opposite side.
  const axis =
    direction === "left" || direction === "right"
      ? compositionWidth
      : compositionHeight
  const signed = role === "out" ? -p : 1 - p
  if (direction === "left") return { x: signed * axis, y: 0 }
  if (direction === "right") return { x: -signed * axis, y: 0 }
  if (direction === "up") return { x: 0, y: signed * axis }
  return { x: 0, y: -signed * axis }
}

/**
 * CSS mask for wipe / smoothwipe / iris / clockwipe on the incoming clip
 * during the overlap. Empty after the transition window (fully revealed).
 */
export function compositionClipRevealMask(
  clip,
  currentTime,
  siblings
) {
  const transition = incomingTransitionFor(clip, siblings)
  if (
    !transition ||
    transition.type === "crossfade" ||
    transition.type === "slide"
  ) {
    return null
  }

  const t = currentTime - clip.start
  if (t < 0) return null
  if (t >= transition.duration) return null

  const p = easeTransitionProgress(
    Math.min(1, Math.max(0, t / transition.duration)),
    transition.ease
  )
  /** Soft band width as a fraction of the wipe axis (smoothwipe). */
  const soft = 0.08
  let maskImage

  if (transition.type === "iris" || transition.type === "radial") {
    // Hard edge; farthest-corner so p=1 reaches the box corners (full frame).
    const r = p * 100
    maskImage = `radial-gradient(circle farthest-corner at 50% 50%, #000 ${r}%, transparent ${r}%)`
  } else if (transition.type === "clockwipe") {
    // CSS conic-gradient: 0deg = 12 o'clock, positive angles clockwise.
    const angle = p * 360
    const cw = transition.direction !== "counterclockwise"
    maskImage = cw
      ? `conic-gradient(from 0deg at 50% 50%, #000 0deg ${angle}deg, transparent ${angle}deg 360deg)`
      : `conic-gradient(from 0deg at 50% 50%, transparent 0deg ${360 - angle}deg, #000 ${360 - angle}deg 360deg)`
  } else {
    const dir = _nullishCoalesce(transition.direction, () => ( "left"))
    const hard = transition.type === "wipe"
    const softPct = soft * 100
    // Smoothwipe: soft band starts fully off-screen (p=0) and finishes fully
    // past the far edge (p=1) so the feather never sits on-frame at the ends.
    const edge = hard
      ? p * 100
      : -softPct + p * (100 + 2 * softPct)
    const a = hard ? edge : edge - softPct
    const b = hard ? edge : edge + softPct
    if (dir === "left") {
      maskImage = `linear-gradient(to right, #000 ${a}%, transparent ${b}%)`
    } else if (dir === "right") {
      maskImage = `linear-gradient(to left, #000 ${a}%, transparent ${b}%)`
    } else if (dir === "up") {
      maskImage = `linear-gradient(to bottom, #000 ${a}%, transparent ${b}%)`
    } else {
      maskImage = `linear-gradient(to top, #000 ${a}%, transparent ${b}%)`
    }
  }

  return { maskImage, WebkitMaskImage: maskImage }
}

 







/** Resolve a clip's layout, defaulting to the full composition frame. */
export function resolveClipLayout(
  clip,
  compositionWidth,
  compositionHeight
) {
  const layout = clip.layout
  const base = !layout
    ? {
        x: 0,
        y: 0,
        width: compositionWidth,
        height: compositionHeight,
        fit: "contain",
      }
    : {
        x: layout.x,
        y: layout.y,
        width: Math.max(1, layout.width),
        height: Math.max(1, layout.height),
        fit: _nullishCoalesce(layout.fit, () => ( "contain")),
      }

  // Circle masks fill a square: shrink to min side, keep center.
  // Use cover so media fills the circle (no letterbox crescents).
  if (_optionalChain([clip, 'access', _16 => _16.mask, 'optionalAccess', _17 => _17.type]) === "circle") {
    const side = Math.min(base.width, base.height)
    const cx = base.x + base.width / 2
    const cy = base.y + base.height / 2
    return {
      ...base,
      x: cx - side / 2,
      y: cy - side / 2,
      width: side,
      height: side,
      fit: "cover",
    }
  }

  return base
}
