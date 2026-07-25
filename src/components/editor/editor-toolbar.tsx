import { useRef } from "react"
import {
  ChevronDown,
  Clapperboard,
  Cpu,
  Download,
  Loader2,
  RotateCcw,
  Server,
  Settings,
  Upload,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Separator } from "@/components/ui/separator"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import type { RenderBackend } from "@/lib/render-api"

import type { ViewportResolution } from "./resolutions"

type EditorToolbarProps = {
  resolution: ViewportResolution
  rendering?: boolean
  resetting?: boolean
  onOpenSettings: () => void
  onImport: (file: File) => void
  onExport: () => void
  onRender: (backend: RenderBackend) => void
  onResetProject: () => void
}

export function EditorToolbar({
  resolution,
  rendering = false,
  resetting = false,
  onOpenSettings,
  onImport,
  onExport,
  onRender,
  onResetProject,
}: EditorToolbarProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const busy = rendering || resetting

  return (
    <header className="flex h-10 shrink-0 items-center gap-2 border-b border-border bg-background px-3">
      <div className="flex min-w-0 items-center gap-2">
        <span className="text-sm font-semibold tracking-tight">Weave</span>
        <Separator orientation="vertical" className="mx-1 h-4" />
        <span className="hidden font-mono text-[0.625rem] text-muted-foreground sm:inline">
          {resolution.width}×{resolution.height}
        </span>
      </div>

      <div className="ml-auto flex items-center gap-1">
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Settings"
                onClick={onOpenSettings}
              />
            }
          >
            <Settings />
          </TooltipTrigger>
          <TooltipContent>Settings</TooltipContent>
        </Tooltip>
        <Button
          size="sm"
          variant="outline"
          className="gap-1.5"
          onClick={onResetProject}
          disabled={busy}
        >
          {resetting ? (
            <Loader2 data-icon="inline-start" className="animate-spin" />
          ) : (
            <RotateCcw data-icon="inline-start" />
          )}
          {resetting ? "Resetting…" : "Reset project"}
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ""
            if (file) onImport(file)
          }}
        />
        <Button
          size="sm"
          variant="outline"
          className="gap-1.5"
          onClick={() => fileInputRef.current?.click()}
          disabled={busy}
        >
          <Upload data-icon="inline-start" />
          Import JSON
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="gap-1.5"
          onClick={onExport}
          disabled={busy}
        >
          <Download data-icon="inline-start" />
          Export JSON
        </Button>

        <div className="flex items-center">
          <Button
            size="sm"
            className="gap-1.5 rounded-r-none"
            onClick={() => onRender("server")}
            disabled={busy}
          >
            {rendering ? (
              <Loader2 data-icon="inline-start" className="animate-spin" />
            ) : (
              <Clapperboard data-icon="inline-start" />
            )}
            {rendering ? "Rendering…" : "Render"}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  size="sm"
                  className="rounded-l-none border-l border-l-primary-foreground/20 px-1.5"
                  disabled={busy}
                  aria-label="Render options"
                />
              }
            >
              <ChevronDown className="size-3.5" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-56">
              <DropdownMenuItem onClick={() => onRender("server")}>
                <Server />
                Render with server
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onRender("wasm")}>
                <Cpu />
                Render with ffmpeg.wasm
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  )
}
