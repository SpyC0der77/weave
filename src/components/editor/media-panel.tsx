import { useMemo, useState } from "react"
import { Film, Image, Music2, Search, Upload } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { setMediaDragData } from "@/lib/media-library"
import { cn } from "@/lib/utils"

import type { MediaItem, MediaType } from "./types"
import { formatDuration } from "./utils"

type MediaPanelProps = {
  items: MediaItem[]
  loading?: boolean
  selectedId: string | null
  onSelect: (id: string) => void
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
  return (
    <div className="relative aspect-video overflow-hidden rounded-md bg-muted">
      {item.type === "video" && item.src ? (
        <video
          src={item.src}
          muted
          playsInline
          preload="metadata"
          className="size-full object-cover"
        />
      ) : item.type === "image" && item.src ? (
        <img
          src={item.src}
          alt=""
          className="size-full object-cover"
          draggable={false}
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

export function MediaPanel({
  items,
  loading = false,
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
    <aside className="flex h-full min-h-0 flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex items-center justify-between border-b border-sidebar-border px-3 py-2">
        <h2 className="text-xs font-medium">Media</h2>
        <Button variant="ghost" size="icon-xs" aria-label="Import media">
          <Upload />
        </Button>
      </div>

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
              className="mt-0 min-h-0 overflow-hidden p-0"
            >
              <ScrollArea className="h-full">
                {loading ? (
                  <p className="p-3 text-xs text-muted-foreground">
                    Loading media…
                  </p>
                ) : filtered.length === 0 ? (
                  <p className="p-3 text-xs text-muted-foreground">
                    No media files in <span className="font-mono">media/</span>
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
                          "group flex cursor-grab flex-col gap-1.5 rounded-lg border border-transparent p-1.5 text-left transition-colors outline-none active:cursor-grabbing hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-sidebar-ring",
                          selectedId === item.id &&
                            "border-sidebar-border bg-sidebar-accent"
                        )}
                      >
                        <MediaThumb item={item} />
                        <div className="min-w-0 px-0.5">
                          <p className="truncate text-[0.6875rem] font-medium leading-tight">
                            {item.name}
                          </p>
                          <p className="text-[0.625rem] capitalize text-muted-foreground">
                            {item.type}
                          </p>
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
    </aside>
  )
}
