import type { MediaItem, TimelineClip, TimelineTrack } from "./types"

export const MEDIA_ITEMS: MediaItem[] = [
  {
    id: "m1",
    name: "Intro_Shot_01.mp4",
    type: "video",
    duration: 8.4,
    src: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4",
  },
  {
    id: "m2",
    name: "B_Roll_City.mp4",
    type: "video",
    duration: 12.0,
    src: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4",
  },
  {
    id: "m3",
    name: "Interview_A.mp4",
    type: "video",
    duration: 24.5,
    src: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoyrides.mp4",
  },
  {
    id: "m4",
    name: "Logo_Reveal.png",
    type: "image",
    duration: 3.0,
  },
  {
    id: "m5",
    name: "Title_Card.png",
    type: "image",
    duration: 4.0,
  },
  {
    id: "m6",
    name: "Ambient_Bed.wav",
    type: "audio",
    duration: 45.0,
  },
  {
    id: "m7",
    name: "Voiceover_Take2.wav",
    type: "audio",
    duration: 18.2,
  },
  {
    id: "m8",
    name: "Whoosh_SFX.wav",
    type: "audio",
    duration: 1.2,
  },
]

export const TRACKS: TimelineTrack[] = [
  { id: "v1", name: "V1", type: "video" },
  { id: "v2", name: "V2", type: "video" },
  { id: "a1", name: "A1", type: "audio" },
  { id: "a2", name: "A2", type: "audio" },
]

export const INITIAL_CLIPS: TimelineClip[] = [
  {
    id: "c1",
    mediaId: "m1",
    trackId: "v1",
    name: "Intro_Shot_01",
    type: "video",
    start: 0,
    duration: 6.5,
    color: "oklch(0.55 0.12 250)",
  },
  {
    id: "c2",
    mediaId: "m2",
    trackId: "v1",
    name: "B_Roll_City",
    type: "video",
    start: 6.5,
    duration: 5.0,
    color: "oklch(0.55 0.12 200)",
  },
  {
    id: "c3",
    mediaId: "m4",
    trackId: "v2",
    name: "Logo_Reveal",
    type: "image",
    start: 10.5,
    duration: 3.0,
    color: "oklch(0.58 0.14 145)",
  },
  {
    id: "c4",
    mediaId: "m6",
    trackId: "a1",
    name: "Ambient_Bed",
    type: "audio",
    start: 0,
    duration: 16.0,
    color: "oklch(0.55 0.1 320)",
  },
  {
    id: "c5",
    mediaId: "m7",
    trackId: "a2",
    name: "Voiceover_Take2",
    type: "audio",
    start: 1.5,
    duration: 12.0,
    color: "oklch(0.58 0.12 50)",
  },
]

export const PROJECT_DURATION = 18
