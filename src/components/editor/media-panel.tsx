import { useState } from "react"
import { Film, Image, Loader2, Music2, Trash2, Upload } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/components/ui/context-menu"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { setMediaDragData, mediaThumbUrl } from "@/lib/media-library"
import { pickMediaFiles } from "@/lib/pick-media-files"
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
  onDeleteMedia?: (item: MediaItem) => void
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
      {item.type !== "image" ? (
        <Badge
          variant="secondary"
          className="absolute right-1 bottom-1 bg-black/60 text-white"
        >
          {formatDuration(item.duration)}
        </Badge>
      ) : null}
    </div>
  )
}

function MediaLibrary({
  items,
  loading,
  selectedId,
  onSelect,
  onDeleteMedia,
}: MediaPanelProps) {
  return (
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
            ? items
            : items.filter((item) => item.type === filter.value)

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
                    <ContextMenu key={item.id}>
                      <ContextMenuTrigger
                        render={
                          <button
                            type="button"
                            draggable
                            onDragStart={(e) => setMediaDragData(e, item.id)}
                            onClick={() => onSelect(item.id)}
                            className={cn(
                              "w-full rounded-lg border p-1.5 text-left transition-colors outline-none",
                              selectedId === item.id
                                ? "border-sidebar-ring bg-sidebar-accent"
                                : "border-transparent hover:bg-sidebar-accent/60"
                            )}
                          />
                        }
                      >
                        <MediaThumb item={item} />
                        <div className="mt-1.5 truncate px-0.5 text-[0.625rem] font-medium">
                          {item.name}
                        </div>
                      </ContextMenuTrigger>
                      <ContextMenuContent>
                        <ContextMenuItem
                          variant="destructive"
                          disabled={!onDeleteMedia}
                          onClick={() => onDeleteMedia?.(item)}
                        >
                          <Trash2 />
                          Delete
                        </ContextMenuItem>
                      </ContextMenuContent>
                    </ContextMenu>
                  ))}
                </div>
              )}
            </ScrollArea>
          </TabsContent>
        )
      })}
    </Tabs>
  )
}

function TransitionsLibrary() {
  return (
    <ScrollArea className="min-h-0 flex-1">
      <div className="space-y-2 p-3">
        <p className="text-[0.625rem] text-muted-foreground">
          Drag onto a clip junction to add or replace an existing transition.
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
  onDeleteMedia,
}: MediaPanelProps) {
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
          <Button
            variant="ghost"
            size="sm"
            className="h-7 gap-1.5 px-2 text-xs"
            aria-label="Import media"
            disabled={uploading || !onUploadFiles}
            onClick={() => {
              if (!onUploadFiles) return
              void pickMediaFiles()
                .then((files) => {
                  if (files?.length) onUploadFiles(files)
                })
                .catch((err) => {
                  console.error("[weave] Media picker failed:", err)
                })
            }}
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
            onDeleteMedia={onDeleteMedia}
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
