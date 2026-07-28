import { describe, expect, test } from "bun:test"
import {
  applyTransition,
  appendVideoTrack,
  canAddVideoTrack,
  copySelection,
  createEmptyDocument,
  documentFromJson,
  documentToJson,
  insertTrackAfter,
  pasteAt,
  reconcileTransitions,
  resolveMovePlacement,
  runCommand,
  createBuiltinOperations,
  buildOpContext,
  type TimelineDocument,
} from "./index"

describe("serialize", () => {
  test("round-trips plain JSON", () => {
    const doc = createEmptyDocument()
    const json = documentToJson(doc)
    const { document, warnings } = documentFromJson(json)
    expect(warnings).toEqual([])
    expect(document.schemaVersion).toBe(1)
    expect(document.tracks.length).toBe(2)
  })
})

describe("clipboard", () => {
  test("copy and paste", () => {
    const doc: TimelineDocument = {
      schemaVersion: 1,
      fps: 30,
      tracks: [
        { id: "v1", name: "V1", type: "video" },
        { id: "a1", name: "A1", type: "audio" },
      ],
      clips: [
        {
          id: "c1",
          mediaId: "m1",
          trackId: "v1",
          name: "clip",
          type: "video",
          path: "x.mp4",
          start: 2,
          duration: 3,
          mediaIn: 0,
          sourceDuration: 10,
          color: "#000",
        },
      ],
    }
    const clipboard = copySelection(doc, { clipIds: ["c1"] })
    expect(clipboard?.originStart).toBe(2)
    const pasted = pasteAt(doc, clipboard, 10)
    expect(pasted.selection.clipIds.length).toBe(1)
    expect(pasted.document.clips.length).toBe(2)
    const neu = pasted.document.clips.find((c) => c.id !== "c1")
    expect(neu?.start).toBe(10)
  })
})

describe("commands", () => {
  test("delete-selection via dispatcher", () => {
    const doc: TimelineDocument = {
      schemaVersion: 1,
      fps: 30,
      tracks: [{ id: "v1", name: "V1", type: "video" }],
      clips: [
        {
          id: "c1",
          mediaId: "m1",
          trackId: "v1",
          name: "clip",
          type: "video",
          path: "x.mp4",
          start: 0,
          duration: 2,
          mediaIn: 0,
          sourceDuration: 5,
          color: "#000",
        },
      ],
    }
    const { operations } = createBuiltinOperations(() => 0)
    const ctx = buildOpContext({
      document: doc,
      selection: { clipIds: ["c1"] },
      clipboard: null,
      playhead: 0,
    })
    const result = runCommand("delete-selection", ctx, undefined, operations)
    expect(result?.document?.clips.length).toBe(0)
  })

  test("track operations override timeline", () => {
    let called = ""
    const doc: TimelineDocument = {
      schemaVersion: 1,
      fps: 30,
      tracks: [
        {
          id: "v1",
          name: "V1",
          type: "video",
          config: {
            operations: {
              ping: () => {
                called = "track"
                return null
              },
            },
          },
        },
      ],
      clips: [
        {
          id: "c1",
          mediaId: "m1",
          trackId: "v1",
          name: "clip",
          type: "video",
          path: "x.mp4",
          start: 0,
          duration: 2,
          mediaIn: 0,
          sourceDuration: 5,
          color: "#000",
        },
      ],
    }
    const ctx = buildOpContext({
      document: doc,
      selection: { clipIds: ["c1"] },
      clipboard: null,
      playhead: 0,
    })
    runCommand(
      "ping",
      ctx,
      {
        ping: () => {
          called = "timeline"
          return null
        },
      },
      {}
    )
    expect(called).toBe("track")
  })
})

describe("transitions", () => {
  test("reconcile clears orphan transition", () => {
    const clips = reconcileTransitions([
      {
        id: "a",
        mediaId: "m",
        trackId: "v1",
        name: "a",
        type: "video" as const,
        path: "a.mp4",
        start: 0,
        duration: 2,
        mediaIn: 0,
        sourceDuration: 5,
        color: "#000",
        transitionOut: {
          type: "crossfade",
          duration: 0.5,
          toClipId: "missing",
        },
      },
    ])
    expect(clips[0]?.transitionOut).toBeUndefined()
  })

  test("track config controls max overlap and autoLink", () => {
    const tracks: TimelineDocument["tracks"] = [
      {
        id: "v1",
        name: "V1",
        type: "video",
        config: {
          transitions: {
            maxOverlapRatio: 0.25,
            autoLink: false,
            defaultDuration: 1,
          },
        },
      },
    ]
    const overlapping = [
      {
        id: "a",
        mediaId: "m",
        trackId: "v1",
        name: "a",
        type: "video" as const,
        path: "a.mp4",
        start: 0,
        duration: 2,
        mediaIn: 0,
        sourceDuration: 5,
        color: "#000",
      },
      {
        id: "b",
        mediaId: "m",
        trackId: "v1",
        name: "b",
        type: "video" as const,
        path: "b.mp4",
        start: 1.5,
        duration: 2,
        mediaIn: 0,
        sourceDuration: 5,
        color: "#000",
      },
    ]
    // autoLink false → overlap alone does not create a transition
    const unlinked = reconcileTransitions(overlapping, tracks)
    expect(unlinked[0]?.transitionOut).toBeUndefined()

    const applied = applyTransition(
      overlapping,
      "a",
      "b",
      2,
      "crossfade",
      undefined,
      undefined,
      tracks
    )
    // Requested 2s, but maxOverlapRatio 0.25 → max 0.5s
    expect(applied.error).toBeUndefined()
    expect(applied.clips.find((c) => c.id === "a")?.transitionOut?.duration).toBe(
      0.5
    )
  })
})

describe("stack on deep overlap", () => {
  const tracks: TimelineDocument["tracks"] = [
    { id: "v1", name: "V1", type: "video" },
    { id: "a1", name: "A1", type: "audio" },
  ]

  const baseClips = [
    {
      id: "a",
      mediaId: "m",
      trackId: "v1",
      name: "a",
      type: "video" as const,
      path: "a.mp4",
      start: 0,
      duration: 4,
      mediaIn: 0,
      sourceDuration: 10,
      color: "#000",
    },
    {
      id: "b",
      mediaId: "m",
      trackId: "v1",
      name: "b",
      type: "video" as const,
      path: "b.mp4",
      start: 6,
      duration: 4,
      mediaIn: 0,
      sourceDuration: 10,
      color: "#000",
    },
  ]

  test("insertTrackAfter places a lane under the target and renumbers", () => {
    const withV2 = appendVideoTrack(tracks)
    expect(withV2.map((t) => t.id)).toEqual(["v1", "v2", "a1"])
    const inserted = insertTrackAfter(withV2, "v1")
    expect(inserted).not.toBeNull()
    expect(inserted!.tracks.map((t) => t.id)).toEqual(["v1", "v2", "v3", "a1"])
    expect(inserted!.insertedTrackId).toBe("v2")
    expect(inserted!.idMap.get("v2")).toBe("v3")
  })

  test("legal fade overlap places on the same track", () => {
    // max overlap = 2s; place b starting at 3 → 1s overlap
    const result = resolveMovePlacement(baseClips, "b", "v1", 4, 3, tracks)
    expect(result).toEqual({ kind: "place", trackId: "v1", start: 3 })
  })

  test("too-deep overlap stacks under the drop track", () => {
    // place b starting at 1 → 3s overlap > 2s allowed
    const result = resolveMovePlacement(baseClips, "b", "v1", 4, 1, tracks)
    expect(result).toEqual({ kind: "stack", underTrackId: "v1", start: 1 })
  })

  test("reuses a clear track under the drop target instead of stacking", () => {
    const withV2 = appendVideoTrack(tracks)
    // Deep overlap on v1, but v2 is empty at that time
    const result = resolveMovePlacement(baseClips, "b", "v1", 4, 1, withV2)
    expect(result).toEqual({ kind: "place", trackId: "v2", start: 1 })
  })

  test("skips occupied under-tracks and stacks when none are clear", () => {
    const withV2 = appendVideoTrack(tracks)
    const clips = [
      ...baseClips,
      {
        id: "c",
        mediaId: "m",
        trackId: "v2",
        name: "c",
        type: "video" as const,
        path: "c.mp4",
        start: 0,
        duration: 4,
        mediaIn: 0,
        sourceDuration: 10,
        color: "#000",
      },
    ]
    const result = resolveMovePlacement(clips, "b", "v1", 4, 1, withV2)
    expect(result).toEqual({ kind: "stack", underTrackId: "v1", start: 1 })
  })

  test("snaps when under-tracks are full and the track cap is reached", () => {
    let capped = tracks
    while (canAddVideoTrack(capped)) capped = appendVideoTrack(capped)
    const videoIds = capped.filter((t) => t.type === "video").map((t) => t.id)
    const blockers = videoIds.slice(1).map((trackId, i) => ({
      id: `block-${i}`,
      mediaId: "m",
      trackId,
      name: `block-${i}`,
      type: "video" as const,
      path: "x.mp4",
      start: 0,
      duration: 4,
      mediaIn: 0,
      sourceDuration: 10,
      color: "#000",
    }))
    const result = resolveMovePlacement(
      [...baseClips, ...blockers],
      "b",
      "v1",
      4,
      1,
      capped
    )
    expect(result.kind).toBe("snap")
    expect(result.trackId).toBe("v1")
  })
})
