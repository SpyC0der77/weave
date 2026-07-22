import type { CompositionClipEq } from "./eq"
import {
  clipEqFilterId,
  clipEqLinearParams,
  isDefaultClipEq,
  resolveClipEq,
} from "./eq"

/** Hidden SVG defs — one filter per clip with a non-default equalizer. */
export function ClipEqSvgFilters({
  clips,
}: {
  clips: Array<{ id: string; eq?: CompositionClipEq }>
}) {
  const active = clips.filter((c) => !isDefaultClipEq(c.eq))
  if (active.length === 0) return null

  return (
    <svg
      aria-hidden
      width={0}
      height={0}
      className="pointer-events-none absolute overflow-hidden"
      style={{ width: 0, height: 0 }}
    >
      <defs>
        {active.map((clip) => (
          <ClipEqFilter key={clip.id} clipId={clip.id} eq={clip.eq} />
        ))}
      </defs>
    </svg>
  )
}

function ClipEqFilter({
  clipId,
  eq,
}: {
  clipId: string
  eq?: CompositionClipEq
}) {
  const resolved = resolveClipEq(eq)
  const { slope, intercept, gammaExponent } = clipEqLinearParams(resolved)
  const id = clipEqFilterId(clipId)
  const needsGamma = Math.abs(resolved.gamma - 1) > 0.0005
  const needsContrast =
    Math.abs(resolved.contrast - 1) > 0.0005 ||
    Math.abs(resolved.brightness) > 0.0005
  const needsSat = Math.abs(resolved.saturation - 1) > 0.0005

  // Chain mirrors FFmpeg eq LUT: gamma → contrast/brightness → saturation
  const gammaIn = "SourceGraphic"
  const contrastIn = needsGamma ? "eqGamma" : "SourceGraphic"
  const satIn = needsContrast
    ? "eqContrast"
    : needsGamma
      ? "eqGamma"
      : "SourceGraphic"

  return (
    <filter
      id={id}
      x="0%"
      y="0%"
      width="100%"
      height="100%"
      colorInterpolationFilters="sRGB"
    >
      {needsGamma ? (
        <feComponentTransfer in={gammaIn} result="eqGamma">
          <feFuncR
            type="gamma"
            amplitude="1"
            exponent={gammaExponent}
            offset="0"
          />
          <feFuncG
            type="gamma"
            amplitude="1"
            exponent={gammaExponent}
            offset="0"
          />
          <feFuncB
            type="gamma"
            amplitude="1"
            exponent={gammaExponent}
            offset="0"
          />
          <feFuncA type="identity" />
        </feComponentTransfer>
      ) : null}
      {needsContrast ? (
        <feComponentTransfer in={contrastIn} result="eqContrast">
          <feFuncR type="linear" slope={slope} intercept={intercept} />
          <feFuncG type="linear" slope={slope} intercept={intercept} />
          <feFuncB type="linear" slope={slope} intercept={intercept} />
          <feFuncA type="identity" />
        </feComponentTransfer>
      ) : null}
      {needsSat ? (
        <feColorMatrix
          in={satIn}
          type="saturate"
          values={String(resolved.saturation)}
        />
      ) : null}
    </filter>
  )
}
