export const MEDIA_DRAG_MIME = "application/x-media-timeline-media"

export function getMediaDragId(dataTransfer: DataTransfer): string | null {
  return (
    dataTransfer.getData(MEDIA_DRAG_MIME) ||
    dataTransfer.getData("text/plain") ||
    null
  )
}
