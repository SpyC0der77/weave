import { useRef } from "react"
import {
  Clapperboard,
  Download,
  Loader2,
  Redo2,
  Settings,
  Undo2,
  Upload,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"

import type { ViewportResolution } from "./resolutions"

type EditorToolbarProps = {
  projectName: string
  resolution: ViewportResolution
  rendering?: boolean
  onOpenSettings: () => void
  onImport: (file: File) => void
  onExport: () => void
  onRender: () => void
}

export function EditorToolbar({
  projectName,
  resolution,
  rendering = false,
  onOpenSettings,
  onImport,
  onExport,
  onRender,
}: EditorToolbarProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)

  return (
    <header className="flex h-10 shrink-0 items-center gap-2 border-b border-border bg-background px-3">
      <div className="flex min-w-0 items-center gap-2">
        <span className="text-sm font-semibold tracking-tight">Weave</span>
        <Separator orientation="vertical" className="mx-1 h-4" />
        <span className="truncate text-xs text-muted-foreground">
          {projectName}
        </span>
        <span className="hidden font-mono text-[0.625rem] text-muted-foreground sm:inline">
          {resolution.width}×{resolution.height}
        </span>
      </div>

      <div className="ml-auto flex items-center gap-1">
        <Tooltip>
          <TooltipTrigger
            render={<Button variant="ghost" size="icon-sm" aria-label="Undo" />}
          >
            <Undo2 />
          </TooltipTrigger>
          <TooltipContent>Undo</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger
            render={<Button variant="ghost" size="icon-sm" aria-label="Redo" />}
          >
            <Redo2 />
          </TooltipTrigger>
          <TooltipContent>Redo</TooltipContent>
        </Tooltip>
        <Separator orientation="vertical" className="mx-1 h-4" />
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
          disabled={rendering}
        >
          <Upload data-icon="inline-start" />
          Import JSON
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="gap-1.5"
          onClick={onExport}
          disabled={rendering}
        >
          <Download data-icon="inline-start" />
          Export JSON
        </Button>
        <Button
          size="sm"
          className="gap-1.5"
          onClick={onRender}
          disabled={rendering}
        >
          {rendering ? (
            <Loader2 data-icon="inline-start" className="animate-spin" />
          ) : (
            <Clapperboard data-icon="inline-start" />
          )}
          {rendering ? "Rendering…" : "Render"}
        </Button>
      </div>
    </header>
  )
}
