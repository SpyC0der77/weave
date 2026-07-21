export type MediaType = "video" | "audio" | "image"

export type MediaItem = {
  id: string
  name: string
  type: MediaType
  duration: number
  src?: string
  thumbnail?: string
}

export type TimelineClip = {
  id: string
  mediaId: string
  trackId: string
  name: string
  type: MediaType
  start: number
  duration: number
  color: string
}

export type TimelineTrack = {
  id: string
  name: string
  type: "video" | "audio"
}
