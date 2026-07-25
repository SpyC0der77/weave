/** Types sibling for translate-composition.mjs (NodeNext / bundler). */

export function normalizeX264Preset(value: unknown): string

export function buildSinglePassJob(
  doc: unknown,
  mediaRoot: string,
  outPath: string,
  options?: Record<string, unknown>
): {
  id: string
  kind: string
  output: string
  args: string[]
  meta: Record<string, unknown>
}

export function translateComposition(
  doc: unknown,
  options: Record<string, unknown>
): {
  duration: number
  width: number
  height: number
  meta: Record<string, unknown>
  jobs: Array<{
    id: string
    kind: string
    output: string
    args: string[]
    meta: Record<string, unknown>
  }>
}

export function buildRenderPlan(
  doc: unknown,
  options?: {
    outPath?: string
    relativeInputs?: boolean
    skipExists?: boolean
    audioPaths?: string[] | Set<string>
    preset?: string
    resolveMediaPath?: (rel: string) => string
    mediaExists?: (path: string) => boolean
    mediaHasAudio?: (path: string) => boolean
  }
): {
  args: string[]
  output: string
  mediaPaths: string[]
  meta: Record<string, unknown>
}
