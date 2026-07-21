export type MediaType = "video" | "audio" | "image"

export type MediaItem = {
  id: string
  name: string
  type: MediaType
  duration: number
  /** Relative path for composition JSON (e.g. "media/1.mp4") */
  path: string
  /** Browser-resolvable URL for previews / scrubbing */
  src: string
  thumbnail?: string
}

export type TimelineClip = {
  id: string
  mediaId: string
  trackId: string
  name: string
  type: MediaType
  /** Relative media path written into composition JSON */
  path: string
  start: number
  duration: number
  /** In-point within source media */
  mediaIn: number
  /** Full source media length in seconds (trim limit) */
  sourceDuration: number
  color: string
}

export type TimelineTrack = {
  id: string
  name: string
  type: "video" | "audio"
}
