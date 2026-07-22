import type { CompositionDocument, CompositionLayer } from "@/composition"
import { compactClipEq } from "@/composition"
import { computeTimelineDuration } from "@/components/editor/mock-data"
import type { TimelineClip, TimelineTrack } from "@/components/editor/types"

type BuildCompositionInput = {
  clips: TimelineClip[]
  tracks: TimelineTrack[]
  width: number
  height: number
}

/**
 * Serialize editor timeline state into the shared composition JSON document.
 * Layer order matches the timeline list: earlier tracks render above later ones
 * (V1 above V2).
 */
export function buildCompositionDocument({
  clips,
  tracks,
  width,
  height,
}: BuildCompositionInput): CompositionDocument {
  const videoTracks = tracks.filter((t) => t.type === "video")
  const audioTracks = tracks.filter((t) => t.type === "audio")

  const layers: CompositionLayer[] = [
    ...videoTracks.map((track, index) => ({
      id: track.id,
      name: track.name,
      kind: "video" as const,
      zIndex: videoTracks.length - 1 - index,
      clips: clips
        .filter((c) => c.trackId === track.id)
        .map((c) => toCompositionClip(c)),
    })),
    ...audioTracks.map((track, index) => ({
      id: track.id,
      name: track.name,
      kind: "audio" as const,
      zIndex: audioTracks.length - 1 - index,
      clips: clips
        .filter((c) => c.trackId === track.id)
        .map((c) => toCompositionClip(c)),
    })),
  ]

  return {
    version: 1,
    width,
    height,
    duration: computeTimelineDuration(clips),
    layers,
  }
}

function toCompositionClip(clip: TimelineClip) {
  return {
    id: clip.id,
    type: clip.type,
    path: clip.path,
    label: clip.name,
    start: clip.start,
    end: clip.start + clip.duration,
    in: clip.mediaIn,
    out: clip.mediaIn + clip.duration,
    ...(clip.layout && clip.type !== "audio" ? { layout: clip.layout } : {}),
    ...(clip.fadeIn && clip.fadeIn > 0 ? { fadeIn: clip.fadeIn } : {}),
    ...(clip.fadeOut && clip.fadeOut > 0 ? { fadeOut: clip.fadeOut } : {}),
    ...(clip.transitionOut ? { transitionOut: clip.transitionOut } : {}),
    ...(clip.mask ? { mask: clip.mask } : {}),
    ...(() => {
      const eq = compactClipEq(clip.eq)
      return eq ? { eq } : {}
    })(),
  }
}

export function downloadCompositionJson(
  composition: CompositionDocument,
  filename = "composition.json"
) {
  const blob = new Blob([JSON.stringify(composition, null, 2)], {
    type: "application/json",
  })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
