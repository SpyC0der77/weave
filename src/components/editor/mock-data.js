const MAX_VIDEO_TRACKS = 4;
const MAX_AUDIO_TRACKS = 4;
const DEFAULT_TRACKS = [
  { id: "v1", name: "V1", type: "video" },
  { id: "a1", name: "A1", type: "audio" }
];
function createDefaultTracks() {
  return DEFAULT_TRACKS.map((track) => ({ ...track }));
}
function countTracksByType(tracks, type) {
  return tracks.filter((track) => track.type === type).length;
}
function canAddVideoTrack(tracks) {
  return countTracksByType(tracks, "video") < MAX_VIDEO_TRACKS;
}
function canAddAudioTrack(tracks) {
  return countTracksByType(tracks, "audio") < MAX_AUDIO_TRACKS;
}
function canRemoveTrack(tracks, trackId) {
  const track = tracks.find((t) => t.id === trackId);
  if (!track) return false;
  return countTracksByType(tracks, track.type) > 1;
}
function normalizeTrackOrder(tracks) {
  return [
    ...tracks.filter((track) => track.type === "video"),
    ...tracks.filter((track) => track.type === "audio")
  ];
}
function nextTrackIdentity(tracks, type) {
  const prefix = type === "video" ? "v" : "a";
  const label = type === "video" ? "V" : "A";
  const used = new Set(tracks.map((track) => track.id));
  let n = 1;
  while (used.has(`${prefix}${n}`)) n += 1;
  return { id: `${prefix}${n}`, name: `${label}${n}` };
}
function remapClipTrackIds(clips, idMap) {
  if (idMap.size === 0) return clips;
  let changed = false;
  const next = clips.map((clip) => {
    const trackId = idMap.get(clip.trackId);
    if (!trackId) return clip;
    changed = true;
    return { ...clip, trackId };
  });
  return changed ? next : clips;
}
function removeTrack(tracks, trackId) {
  if (!canRemoveTrack(tracks, trackId)) return tracks;
  return normalizeTrackOrder(tracks.filter((track) => track.id !== trackId));
}
function appendVideoTrack(tracks) {
  if (!canAddVideoTrack(tracks)) return tracks;
  const videoCount = countTracksByType(tracks, "video");
  const identity = nextTrackIdentity(tracks, "video");
  const result = [...tracks];
  result.splice(videoCount, 0, { ...identity, type: "video" });
  return normalizeTrackOrder(result);
}
function appendAudioTrack(tracks) {
  if (!canAddAudioTrack(tracks)) return tracks;
  const identity = nextTrackIdentity(tracks, "audio");
  return normalizeTrackOrder([
    ...tracks,
    { ...identity, type: "audio" }
  ]);
}
function reorderTrack(tracks, trackId, toIndexWithinType) {
  const track = tracks.find((t) => t.id === trackId);
  if (!track) return tracks;
  const videos = tracks.filter((t) => t.type === "video");
  const audios = tracks.filter((t) => t.type === "audio");
  const lane = track.type === "video" ? [...videos] : [...audios];
  const fromIndex = lane.findIndex((t) => t.id === trackId);
  if (fromIndex < 0) return tracks;
  const toIndex = Math.max(0, Math.min(lane.length - 1, toIndexWithinType));
  if (fromIndex === toIndex) return tracks;
  const [moved] = lane.splice(fromIndex, 1);
  lane.splice(toIndex, 0, moved);
  return track.type === "video" ? [...lane, ...audios] : [...videos, ...lane];
}
function renameTrack(tracks, trackId, name) {
  const trimmed = name.trim();
  if (!trimmed) return tracks;
  let changed = false;
  const next = tracks.map((track) => {
    if (track.id !== trackId || track.name === trimmed) return track;
    changed = true;
    return { ...track, name: trimmed };
  });
  return changed ? next : tracks;
}
function tracksFromCompositionLayers(layers) {
  const videoLayers = layers.filter((layer) => layer.kind === "video").sort((a, b) => b.zIndex - a.zIndex).slice(0, MAX_VIDEO_TRACKS);
  const audioLayers = layers.filter((layer) => layer.kind === "audio").sort((a, b) => b.zIndex - a.zIndex).slice(0, MAX_AUDIO_TRACKS);
  const layerIdMap = /* @__PURE__ */ new Map();
  const usedIds = /* @__PURE__ */ new Set();
  function allocateId(preferred, type, index) {
    const fallback = type === "video" ? `v${index + 1}` : `a${index + 1}`;
    let id = preferred || fallback;
    if (usedIds.has(id)) id = fallback;
    let n = 1;
    while (usedIds.has(id)) {
      id = `${type === "video" ? "v" : "a"}${n}`;
      n += 1;
    }
    usedIds.add(id);
    return id;
  }
  const videoTracks = videoLayers.length > 0 ? videoLayers.map((layer, index) => {
    const id = allocateId(layer.id, "video", index);
    layerIdMap.set(layer.id, id);
    return {
      id,
      name: layer.name.trim() || `V${index + 1}`,
      type: "video"
    };
  }) : [{ id: "v1", name: "V1", type: "video" }];
  if (videoLayers.length === 0) usedIds.add("v1");
  const audioTracks = audioLayers.length > 0 ? audioLayers.map((layer, index) => {
    const id = allocateId(layer.id, "audio", index);
    layerIdMap.set(layer.id, id);
    return {
      id,
      name: layer.name.trim() || `A${index + 1}`,
      type: "audio"
    };
  }) : [{ id: "a1", name: "A1", type: "audio" }];
  return { tracks: [...videoTracks, ...audioTracks], layerIdMap };
}
const MIN_TIMELINE_DURATION = 20;
const CLIP_COLORS = {
  video: "oklch(0.55 0.12 250)",
  audio: "oklch(0.55 0.1 320)",
  image: "oklch(0.58 0.14 145)"
};
function clipColorFor(type) {
  return CLIP_COLORS[type];
}
function clipDisplayName(fileName) {
  return fileName.replace(/\.[^.]+$/, "");
}
function computeContentDuration(clips) {
  if (clips.length === 0) return 0;
  return Math.max(...clips.map((clip) => clip.start + clip.duration));
}
function computeTimelineDuration(clips) {
  if (clips.length === 0) return MIN_TIMELINE_DURATION;
  return Math.max(MIN_TIMELINE_DURATION, computeContentDuration(clips) + 2);
}
function defaultTrackIdFor(type, tracks = DEFAULT_TRACKS) {
  const kind = type === "audio" ? "audio" : "video";
  return tracks.find((track) => track.type === kind)?.id ?? (kind === "audio" ? "a1" : "v1");
}
export {
  DEFAULT_TRACKS,
  MAX_AUDIO_TRACKS,
  MAX_VIDEO_TRACKS,
  MIN_TIMELINE_DURATION,
  appendAudioTrack,
  appendVideoTrack,
  canAddAudioTrack,
  canAddVideoTrack,
  canRemoveTrack,
  clipColorFor,
  clipDisplayName,
  computeContentDuration,
  computeTimelineDuration,
  countTracksByType,
  createDefaultTracks,
  defaultTrackIdFor,
  nextTrackIdentity,
  normalizeTrackOrder,
  remapClipTrackIds,
  removeTrack,
  renameTrack,
  reorderTrack,
  tracksFromCompositionLayers
};
