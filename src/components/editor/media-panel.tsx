import { useMemo, useRef, useState } from "react"
import { Film, Image, Loader2, Music2, Search, Upload } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { setMediaDragData, mediaThumbUrl } from "@/lib/media-library"
import { cn } from "@/lib/utils"

import { TransitionThumb } from "./transition-thumb"
import {
  setTransitionDragData,
  TRANSITION_GALLERY,
} from "./transitions"
import type { MediaItem, MediaType } from "./types"
import { formatDuration } from "./utils"

type MediaPanelProps = {
  items: MediaItem[]
  loading?: boolean
  uploading?: boolean
  selectedId: string | null
  onSelect: (id: string) => void
  onUploadFiles?: (files: File[]) => void
}

const TYPE_FILTERS: Array<{ value: "all" | MediaType; label: string }> = [
  { value: "all", label: "All" },
  { value: "video", label: "Video" },
  { value: "audio", label: "Audio" },
  { value: "image", label: "Image" },
]

function MediaIcon({ type }: { type: MediaType }) {
  if (type === "audio") return <Music2 className="size-4" />
  if (type === "image") return <Image className="size-4" />
  return <Film className="size-4" />
}

function MediaThumb({ item }: { item: MediaItem }) {
  const [thumbFailed, setThumbFailed] = useState(false)
  // Prefer bundled thumb; otherwise derive from filename (same layout as the script).
  const thumbSrc =
    item.thumbnail ?? mediaThumbUrl(item.name) ?? undefined

  return (
    <div className="relative aspect-video overflow-hidden rounded-md bg-muted">
      {thumbSrc && !thumbFailed ? (
        <img
          src={thumbSrc}
          alt=""
          className="size-full object-cover"
          draggable={false}
          onError={() => setThumbFailed(true)}
        />
      ) : (
        <div className="flex size-full items-center justify-center text-muted-foreground">
          <MediaIcon type={item.type} />
        </div>
      )}
      <Badge
        variant="secondary"
        className="absolute right-1 bottom-1 bg-black/60 text-white"
      >
        {formatDuration(item.duration)}
      </Badge>
    </div>
  )
}

function MediaLibrary({
  items,
  loading,
  selectedId,
  onSelect,
}: MediaPanelProps) {
  const [query, setQuery] = useState("")

  const searched = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return items
    return items.filter((item) => item.name.toLowerCase().includes(q))
  }, [items, query])

  return (
    <>
      <div className="border-b border-sidebar-border px-3 py-2">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search media…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="h-7 bg-background/50 pl-7"
          />
        </div>
      </div>

      <Tabs defaultValue="all" className="flex min-h-0 flex-1 flex-col gap-0">
        <div className="px-3 pt-2">
          <TabsList className="w-full">
            {TYPE_FILTERS.map((filter) => (
              <TabsTrigger key={filter.value} value={filter.value}>
                {filter.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        {TYPE_FILTERS.map((filter) => {
          const filtered =
            filter.value === "all"
              ? searched
              : searched.filter((item) => item.type === filter.value)

          return (
            <TabsContent
              key={filter.value}
              value={filter.value}
              className="mt-0 min-h-0 flex-1 overflow-hidden p-0"
            >
              <ScrollArea className="h-full">
                {loading ? (
                  <p className="px-3 py-6 text-center text-xs text-muted-foreground">
                    Loading media…
                  </p>
                ) : filtered.length === 0 ? (
                  <p className="px-3 py-6 text-center text-xs text-muted-foreground">
                    No media found
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-2 p-3">
                    {filtered.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        draggable
                        onDragStart={(e) => setMediaDragData(e, item.id)}
                        onClick={() => onSelect(item.id)}
                        className={cn(
                          "rounded-lg border p-1.5 text-left transition-colors outline-none",
                          selectedId === item.id
                            ? "border-sidebar-ring bg-sidebar-accent"
                            : "border-transparent hover:bg-sidebar-accent/60"
                        )}
                      >
                        <MediaThumb item={item} />
                        <div className="mt-1.5 truncate px-0.5 text-[0.625rem] font-medium">
                          {item.name}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </ScrollArea>
            </TabsContent>
          )
        })}
      </Tabs>
    </>
  )
}

function TransitionsLibrary() {
  return (
    <ScrollArea className="min-h-0 flex-1">
      <div className="space-y-2 p-3">
        <p className="text-[0.625rem] text-muted-foreground">
          Drag onto a clip junction to add, or onto an existing transition to
          replace it (overlap stays the same).
        </p>
        {TRANSITION_GALLERY.map((item) => (
          <button
            key={item.id}
            type="button"
            draggable
            onDragStart={(e) =>
              setTransitionDragData(e, {
                type: item.type,
                duration: item.duration,
                ...(item.direction ? { direction: item.direction } : {}),
              })
            }
            className="flex w-full cursor-grab items-center gap-3 rounded-lg border border-sidebar-border bg-sidebar-accent/40 p-2.5 text-left transition-colors outline-none active:cursor-grabbing hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-sidebar-ring"
          >
            <TransitionThumb type={item.type} />
            <p className="min-w-0 text-[0.6875rem] font-medium leading-tight">
              {item.label}
            </p>
          </button>
        ))}
      </div>
    </ScrollArea>
  )
}

export function MediaPanel({
  items,
  loading = false,
  uploading = false,
  selectedId,
  onSelect,
  onUploadFiles,
}: MediaPanelProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)

  return (
    <aside className="flex h-full min-h-0 flex-col bg-sidebar text-sidebar-foreground">
      <Tabs defaultValue="media" className="flex min-h-0 flex-1 flex-col gap-0">
        <div className="flex items-center justify-between gap-2 border-b border-sidebar-border px-3 py-2">
          <TabsList className="h-7">
            <TabsTrigger value="media" className="px-2.5 text-xs">
              Media
            </TabsTrigger>
            <TabsTrigger value="transitions" className="px-2.5 text-xs">
              Transitions
            </TabsTrigger>
          </TabsList>
          <input
            ref={fileInputRef}
            type="file"
            accept="video/*,audio/*,image/*,.mp4,.webm,.mov,.mp3,.wav,.ogg,.png,.jpg,.jpeg,.webp,.gif"
            multiple
            className="sr-only"
            onChange={(event) => {
              const list = event.target.files
              event.target.value = ""
              if (!list?.length || !onUploadFiles) return
              onUploadFiles(Array.from(list))
            }}
          />
          <Button
            variant="ghost"
            size="sm"
            className="h-7 gap-1.5 px-2 text-xs"
            aria-label="Import media"
            disabled={uploading || !onUploadFiles}
            onClick={() => fileInputRef.current?.click()}
          >
            {uploading ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Upload className="size-3.5" />
            )}
            Import Media
          </Button>
        </div>

        <TabsContent
          value="media"
          className="mt-0 flex min-h-0 flex-1 flex-col overflow-hidden p-0"
        >
          <MediaLibrary
            items={items}
            loading={loading}
            selectedId={selectedId}
            onSelect={onSelect}
          />
        </TabsContent>

        <TabsContent
          value="transitions"
          className="mt-0 flex min-h-0 flex-1 flex-col overflow-hidden p-0"
        >
          <TransitionsLibrary />
        </TabsContent>
      </Tabs>
    </aside>
  )
}
