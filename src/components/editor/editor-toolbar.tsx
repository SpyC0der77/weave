import { useRef, useState } from "react"
import {
  Clapperboard,
  Download,
  Loader2,
  RotateCcw,
  Settings,
  Terminal,
  Upload,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Slider } from "@/components/ui/slider"
import { Textarea } from "@/components/ui/textarea"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import {
  DEFAULT_X264_PRESET,
  NO_SERVER,
  RENDER_BACKEND_OPTIONS,
  X264_PRESETS,
  formatFfmpegArgs,
  parseFfmpegArgs,
  type RenderBackend,
  type RenderRequestOptions,
  type X264Preset,
} from "@/lib/render-api"

import type { ViewportResolution } from "./resolutions"

type EditorToolbarProps = {
  resolution: ViewportResolution
  rendering?: boolean
  resetting?: boolean
  onOpenSettings: () => void
  onImport: (file: File) => void
  onExport: () => void
  onRender: (options: RenderRequestOptions) => void
  onFetchPlan: (preset: X264Preset) => Promise<string[]>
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
  onFetchPlan,
  onResetProject,
}: EditorToolbarProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [popoverOpen, setPopoverOpen] = useState(false)
  const [backend, setBackend] = useState<RenderBackend>("wasm")
  const [preset, setPreset] = useState<X264Preset>(DEFAULT_X264_PRESET)
  const [customArgs, setCustomArgs] = useState<string[] | null>(null)

  const [commandOpen, setCommandOpen] = useState(false)
  const [commandText, setCommandText] = useState("")
  const [commandLoading, setCommandLoading] = useState(false)
  const [commandError, setCommandError] = useState<string | null>(null)

  const busy = rendering || resetting
  const presetIndex = X264_PRESETS.indexOf(preset)
  const hasCustomCommand = Boolean(customArgs?.length)
  const effectiveBackend =
    NO_SERVER && backend === "native" ? "wasm" : backend
  const backendOption =
    RENDER_BACKEND_OPTIONS.find((option) => option.value === effectiveBackend) ??
    RENDER_BACKEND_OPTIONS[0]!

  const startRender = () => {
    setPopoverOpen(false)
    onRender({
      backend: effectiveBackend,
      preset,
      ...(customArgs?.length ? { customArgs } : {}),
    })
  }

  const openCommandDialog = async () => {
    setPopoverOpen(false)
    setCommandOpen(true)
    setCommandError(null)
    if (customArgs?.length) {
      setCommandText(formatFfmpegArgs(customArgs))
      return
    }
    setCommandLoading(true)
    try {
      const args = await onFetchPlan(preset)
      setCommandText(formatFfmpegArgs(args))
    } catch (err) {
      setCommandError(
        err instanceof Error ? err.message : "Failed to build ffmpeg plan"
      )
      setCommandText("")
    } finally {
      setCommandLoading(false)
    }
  }

  const saveCommand = () => {
    const parsed = parseFfmpegArgs(commandText)
    if (parsed.length === 0) {
      setCommandError("Command is empty")
      return
    }
    setCustomArgs(parsed)
    setCommandOpen(false)
  }

  const resetCommand = () => {
    setCustomArgs(null)
    setCommandError(null)
    setCommandOpen(false)
  }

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

        <Popover open={popoverOpen} onOpenChange={setPopoverOpen}>
          <PopoverTrigger
            render={
              <Button size="sm" className="gap-1.5" disabled={busy} />
            }
          >
            {rendering ? (
              <Loader2 data-icon="inline-start" className="animate-spin" />
            ) : (
              <Clapperboard data-icon="inline-start" />
            )}
            {rendering ? "Rendering…" : "Render"}
          </PopoverTrigger>
          <PopoverContent align="end" className="w-80 gap-3 p-3">
            <PopoverHeader>
              <PopoverTitle>Render</PopoverTitle>
              <PopoverDescription>
                Choose quality, backend, then start.
              </PopoverDescription>
            </PopoverHeader>

            <div
              className={
                hasCustomCommand ? "flex flex-col gap-2 opacity-50" : "flex flex-col gap-2"
              }
            >
              <div className="flex items-baseline justify-between gap-2">
                <Label className="text-[0.6875rem]">x264 preset</Label>
                <span className="font-mono text-[0.6875rem] text-foreground">
                  {preset}
                </span>
              </div>
              <Slider
                min={0}
                max={X264_PRESETS.length - 1}
                step={1}
                disabled={hasCustomCommand}
                value={[Math.max(0, presetIndex)]}
                onValueChange={(value) => {
                  if (hasCustomCommand) return
                  const index = Array.isArray(value) ? value[0] : value
                  if (typeof index !== "number") return
                  const next = X264_PRESETS[index]
                  if (!next) return
                  setPreset(next)
                }}
              />
              <div className="flex justify-between font-mono text-[0.5625rem] text-muted-foreground">
                <span>ultrafast</span>
                <span>veryslow</span>
              </div>
              {hasCustomCommand ? (
                <p className="text-[0.5625rem] text-muted-foreground">
                  Preset locked while using a custom ffmpeg command. Reset to
                  change it.
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="render-backend" className="text-[0.6875rem]">
                Render using
              </Label>
              <Select
                value={effectiveBackend}
                onValueChange={(value) => {
                  if (
                    value === "wasm" ||
                    value === "wasm-mt" ||
                    value === "native"
                  ) {
                    if (value === "native" && NO_SERVER) return
                    setBackend(value)
                  }
                }}
              >
                <SelectTrigger id="render-backend" className="w-full" size="sm">
                  <SelectValue>{() => backendOption.label}</SelectValue>
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false} align="start">
                  {RENDER_BACKEND_OPTIONS.map((option) => (
                    <SelectItem
                      key={option.value}
                      value={option.value}
                      disabled={option.disabled}
                      description={option.description}
                    >
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-w-0 flex-1 justify-start gap-1.5"
                onClick={() => void openCommandDialog()}
                disabled={busy}
              >
                <Terminal data-icon="inline-start" />
                <span className="truncate">Edit ffmpeg command</span>
                {hasCustomCommand ? (
                  <span className="ml-auto shrink-0 text-[0.5625rem] text-muted-foreground">
                    customized
                  </span>
                ) : null}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="shrink-0"
                onClick={resetCommand}
                disabled={busy || !hasCustomCommand}
              >
                Reset
              </Button>
            </div>

            <Button
              type="button"
              size="sm"
              className="w-full gap-1.5"
              onClick={startRender}
              disabled={busy}
            >
              <Clapperboard data-icon="inline-start" />
              Start render
            </Button>
          </PopoverContent>
        </Popover>
      </div>

      <Dialog open={commandOpen} onOpenChange={setCommandOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Edit ffmpeg command</DialogTitle>
          </DialogHeader>

          {commandLoading ? (
            <div className="flex items-center gap-2 py-8 text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              Building plan…
            </div>
          ) : (
            <Textarea
              value={commandText}
              onChange={(event) => {
                setCommandText(event.target.value)
                setCommandError(null)
              }}
              spellCheck={false}
              className="h-72 max-h-72 min-h-72 resize-none overflow-y-auto field-sizing-fixed font-mono text-[0.75rem] leading-relaxed"
              placeholder={"ffmpeg\n-y\n-i\nmedia/clip.mp4\n…\nfinal.mp4"}
            />
          )}

          {commandError ? (
            <p className="text-[0.6875rem] text-destructive">{commandError}</p>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={resetCommand}
              disabled={commandLoading || !customArgs}
            >
              Use generated
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setCommandOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={saveCommand}
              disabled={commandLoading || !commandText.trim()}
            >
              Save command
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </header>
  )
}
