import type { MediaSpriteSheet, TimelineClip, TimelineTrack } from "@media-timeline/timeline-core"

/** Demo tracks + clips shown on first load. */
export const PRELOAD_TRACKS: TimelineTrack[] = [
  { id: "v1", name: "V1", type: "video" },
  { id: "v2", name: "V2", type: "video" },
  { id: "a1", name: "A1", type: "audio" },
]

const VIDEO_COLOR = "oklch(0.55 0.12 250)"
const AUDIO_COLOR = "oklch(0.55 0.1 320)"
const IMAGE_COLOR = "oklch(0.58 0.14 145)"

export const PRELOAD_CLIPS: TimelineClip[] = [
  {
    id: "clip-bunny",
    mediaId: "media-bunny",
    trackId: "v1",
    name: "big_buck_bunny_30s",
    type: "video",
    path: "media/big_buck_bunny_30s.mp4",
    start: 0,
    duration: 12,
    mediaIn: 0,
    sourceDuration: 30,
    color: VIDEO_COLOR,
    sourceWidth: 1280,
    sourceHeight: 720,
  },
  {
    id: "clip-butterfly",
    mediaId: "media-butterfly",
    trackId: "v2",
    name: "butterfly",
    type: "video",
    path: "media/butterfly.mp4",
    start: 8,
    duration: 10,
    mediaIn: 0,
    sourceDuration: 30,
    color: VIDEO_COLOR,
    sourceWidth: 1920,
    sourceHeight: 1080,
    transitionOut: {
      type: "crossfade",
      duration: 1,
      toClipId: "clip-smiley",
    },
  },
  {
    id: "clip-smiley",
    mediaId: "media-smiley",
    trackId: "v2",
    name: "smiley",
    type: "image",
    path: "media/smiley.png",
    start: 17,
    duration: 5,
    mediaIn: 0,
    sourceDuration: 5,
    color: IMAGE_COLOR,
    sourceWidth: 512,
    sourceHeight: 512,
  },
  {
    id: "clip-audio",
    mediaId: "media-carefree",
    trackId: "a1",
    name: "carefree_1min",
    type: "audio",
    path: "media/carefree_1min.mp3",
    start: 0,
    duration: 22,
    mediaIn: 0,
    sourceDuration: 60,
    color: AUDIO_COLOR,
    volume: 0.85,
  },
]

/** Filmstrip sprites keyed by composition media path. */
export const PRELOAD_SPRITES: Map<string, MediaSpriteSheet> = new Map([
  [
    "media/big_buck_bunny_30s.mp4",
    {
      url: "/media/_thumbs/big_buck_bunny_30s.mp4/sprite.webp",
      tileWidth: 160,
      tileHeight: 90,
      frameCount: 30,
      columns: 30,
      interval: 1,
    },
  ],
  [
    "media/butterfly.mp4",
    {
      url: "/media/_thumbs/butterfly.mp4/sprite.webp",
      tileWidth: 160,
      tileHeight: 90,
      frameCount: 30,
      columns: 30,
      interval: 1,
    },
  ],
])

export const PRELOAD_THUMBS: Map<string, string> = new Map([
  ["media/smiley.png", "/media/_thumbs/smiley.png/thumb.webp"],
  [
    "media/big_buck_bunny_30s.mp4",
    "/media/_thumbs/big_buck_bunny_30s.mp4/thumb.webp",
  ],
  ["media/butterfly.mp4", "/media/_thumbs/butterfly.mp4/thumb.webp"],
])

export const PRELOAD_ASPECTS: Map<string, number> = new Map([
  ["media/smiley.png", 1],
  ["media/big_buck_bunny_30s.mp4", 1280 / 720],
  ["media/butterfly.mp4", 1920 / 1080],
])
