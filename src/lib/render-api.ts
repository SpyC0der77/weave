import type { CompositionDocument } from "@/composition"

export type RenderResponse = {
  ok: boolean
  error?: string
  output?: string
  url?: string
  elapsedMs?: number
}

export async function requestCompositionRender(
  composition: CompositionDocument
): Promise<RenderResponse> {
  const res = await fetch("/api/render", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(composition),
  })

  let payload: RenderResponse
  try {
    payload = (await res.json()) as RenderResponse
  } catch {
    throw new Error(`Render failed (${res.status})`)
  }

  if (!res.ok || !payload.ok) {
    throw new Error(payload.error || `Render failed (${res.status})`)
  }

  return payload
}
