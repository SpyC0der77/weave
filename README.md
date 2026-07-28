# media-timeline

Bun monorepo for an unstyled, Radix-inspired **media timeline** library for video editors.

```
media-timeline/
├── packages/timeline-core/    # @media-timeline/timeline-core — document, ops, JSON
├── packages/timeline-react/   # @media-timeline/timeline-react — React primitives
└── apps/demo/                 # Styled host showing full editor parity
```

## Quick start

```bash
bun install
bun run dev
```

## Packages

### `@media-timeline/timeline-core`

Pure TypeScript (no React): timeline document, placement/snap/transitions, clipboard, command dispatcher, plain JSON serialize/parse.

```ts
import {
  createEmptyDocument,
  documentToJson,
  documentFromJson,
  runCommand,
  createBuiltinOperations,
} from "@media-timeline/timeline-core"
```

**Document JSON** (persistable — no selection, clipboard, or viewport):

```json
{
  "schemaVersion": 1,
  "fps": 30,
  "tracks": [{ "id": "v1", "name": "V1", "type": "video" }],
  "clips": [{
    "id": "c1",
    "mediaId": "m1",
    "trackId": "v1",
    "name": "clip",
    "type": "video",
    "path": "media/clip.mp4",
    "start": 0,
    "duration": 3.5,
    "mediaIn": 0,
    "sourceDuration": 12,
    "color": "oklch(0.55 0.12 250)"
  }]
}
```

### `@media-timeline/timeline-react`

Radix-style composition API, playback clock, hotkeys, filmstrip helper.

```tsx
import {
  Timeline,
  PlaybackClockProvider,
  usePlaybackClockInstance,
} from "@media-timeline/timeline-react"

const clock = usePlaybackClockInstance()

<PlaybackClockProvider clock={clock}>
  <Timeline.Root
    document={doc}
    onDocumentChange={setDoc}
    operations={{ "remove-bg": myRemoveBg }}
    enableClipboard // cut/copy/paste defaults (set false to remove)
  >
    <Timeline.Hotkeys />
    <Timeline.Viewport>
      <Timeline.Ruler />
      <Timeline.Playhead />
      <Timeline.TrackList>
        {doc.tracks.map((t) => (
          <Timeline.Track key={t.id} trackId={t.id}>
            <Timeline.Lane>
              {doc.clips
                .filter((c) => c.trackId === t.id)
                .map((c) => (
                  <Timeline.Clip key={c.id} clipId={c.id} asChild>
                    <MyFilmstripClip />
                  </Timeline.Clip>
                ))}
            </Timeline.Lane>
          </Timeline.Track>
        ))}
      </Timeline.TrackList>
    </Timeline.Viewport>
  </Timeline.Root>
</PlaybackClockProvider>
```

## Operations config

- **Timeline-level** `operations` on `Timeline.Root`
- **Track-level** (one config object max per track): `track.config.operations`
- Resolution for a clip command: **track → timeline → built-in default**

Built-in (removable via `enableClipboard={false}` or by overriding): `cut`, `copy`, `paste`, `delete-selection`, `split-at-playhead`.

Hosts register extra keys as function refs (e.g. `remove-bg`, `ai-split`) — the library does not implement them.

```ts
tracks: [{
  id: "v2",
  name: "V2",
  type: "video",
  config: {
    operations: {
      "demo-highlight": (ctx) => { /* track-only */ return null }
    }
  }
}]
```

## Scripts

| Script | Description |
|--------|-------------|
| `bun run dev` | Demo Vite app |
| `bun run build` | Build packages + demo |
| `bun run build:packages` | Build `@media-timeline/timeline-*` only |
| `bun test` | Core unit tests |

## Demo

The demo keeps a styled Tailwind/shadcn timeline shell with full interaction parity (move, trim, split, marquee, transitions, filmstrips, playback) on top of the packages — plus Cut/Copy/Paste, a custom operation, track-scoped config on V2, and **Export JSON**.
