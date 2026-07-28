import type { DragEvent } from "react"

export const MEDIA_DRAG_MIME = "application/x-media-timeline-media"

export function getMediaDragId(event: DragEvent): string | null {
  return (
    event.dataTransfer.getData(MEDIA_DRAG_MIME) ||
    event.dataTransfer.getData("text/plain") ||
    null
  )
}
