 function _nullishCoalesce(lhs, rhsFn) { if (lhs != null) { return lhs; } else { return rhsFn(); } } function _optionalChain(ops) { let lastAccessLHS = undefined; let value = ops[0]; let i = 1; while (i < ops.length) { const op = ops[i]; const fn = ops[i + 1]; i += 2; if ((op === 'optionalAccess' || op === 'optionalCall') && value == null) { return undefined; } if (op === 'access' || op === 'optionalAccess') { lastAccessLHS = value; value = fn(value); } else if (op === 'call' || op === 'optionalCall') { value = fn((...args) => value.call(lastAccessLHS, ...args)); lastAccessLHS = undefined; } } return value; }/**
 * Clip color equalizer — matches FFmpeg `eq` (contrast, brightness,
 * saturation, gamma). Preview uses SVG filters; render uses vf_eq.
 *
 * FFmpeg LUT order (approx): gamma → contrast/brightness; saturation separate.
 * SVG mirrors that: feComponentTransfer(gamma) → linear(contrast/brightness)
 * → feColorMatrix(saturate).
 */

 










export const DEFAULT_CLIP_EQ = {
  contrast: 1,
  brightness: 0,
  saturation: 1,
  gamma: 1,
}

export const CLIP_EQ_LIMITS = {
  contrast: { min: 0, max: 2, step: 0.01 },
  brightness: { min: -1, max: 1, step: 0.01 },
  saturation: { min: 0, max: 3, step: 0.01 },
  gamma: { min: 0.1, max: 3, step: 0.01 },
} 

export function resolveClipEq(
  eq
) {
  return {
    contrast: clampNum(
      _nullishCoalesce(_optionalChain([eq, 'optionalAccess', _ => _.contrast]), () => ( DEFAULT_CLIP_EQ.contrast)),
      CLIP_EQ_LIMITS.contrast.min,
      CLIP_EQ_LIMITS.contrast.max
    ),
    brightness: clampNum(
      _nullishCoalesce(_optionalChain([eq, 'optionalAccess', _2 => _2.brightness]), () => ( DEFAULT_CLIP_EQ.brightness)),
      CLIP_EQ_LIMITS.brightness.min,
      CLIP_EQ_LIMITS.brightness.max
    ),
    saturation: clampNum(
      _nullishCoalesce(_optionalChain([eq, 'optionalAccess', _3 => _3.saturation]), () => ( DEFAULT_CLIP_EQ.saturation)),
      CLIP_EQ_LIMITS.saturation.min,
      CLIP_EQ_LIMITS.saturation.max
    ),
    gamma: clampNum(
      _nullishCoalesce(_optionalChain([eq, 'optionalAccess', _4 => _4.gamma]), () => ( DEFAULT_CLIP_EQ.gamma)),
      CLIP_EQ_LIMITS.gamma.min,
      CLIP_EQ_LIMITS.gamma.max
    ),
  }
}

export function isDefaultClipEq(eq) {
  if (!eq) return true
  const r = resolveClipEq(eq)
  return (
    nearly(r.contrast, DEFAULT_CLIP_EQ.contrast) &&
    nearly(r.brightness, DEFAULT_CLIP_EQ.brightness) &&
    nearly(r.saturation, DEFAULT_CLIP_EQ.saturation) &&
    nearly(r.gamma, DEFAULT_CLIP_EQ.gamma)
  )
}

/** Drop default fields; return undefined when everything is default. */
export function compactClipEq(
  eq
) {
  if (!eq || isDefaultClipEq(eq)) return undefined
  const r = resolveClipEq(eq)
  const out = {}
  if (!nearly(r.contrast, DEFAULT_CLIP_EQ.contrast)) out.contrast = r.contrast
  if (!nearly(r.brightness, DEFAULT_CLIP_EQ.brightness))
    out.brightness = r.brightness
  if (!nearly(r.saturation, DEFAULT_CLIP_EQ.saturation))
    out.saturation = r.saturation
  if (!nearly(r.gamma, DEFAULT_CLIP_EQ.gamma)) out.gamma = r.gamma
  return Object.keys(out).length ? out : undefined
}

/** Stable SVG/CSS filter id for a clip. */
export function clipEqFilterId(clipId) {
  return `weave-eq-${clipId.replace(/[^a-zA-Z0-9_-]/g, "_")}`
}

/**
 * SVG transfer params mirroring FFmpeg eq mid-gray contrast + additive brightness:
 * out = contrast * (in - 0.5) + 0.5 + brightness
 *    = contrast * in + (0.5 * (1 - contrast) + brightness)
 */
export function clipEqLinearParams(eq)



 {
  return {
    slope: eq.contrast,
    intercept: 0.5 * (1 - eq.contrast) + eq.brightness,
    gammaExponent: 1 / Math.max(0.001, eq.gamma),
  }
}

function clampNum(n, min, max) {
  if (!Number.isFinite(n)) return min
  return Math.min(max, Math.max(min, n))
}

function nearly(a, b, eps = 0.0005) {
  return Math.abs(a - b) < eps
}
