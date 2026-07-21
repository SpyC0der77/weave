import {
  Download,
  Redo2,
  Settings,
  Undo2,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"

type EditorToolbarProps = {
  projectName: string
}

export function EditorToolbar({ projectName }: EditorToolbarProps) {
  return (
    <header className="flex h-10 shrink-0 items-center gap-2 border-b border-border bg-background px-3">
      <div className="flex items-center gap-2">
        <span className="text-sm font-semibold tracking-tight">Weave</span>
        <Separator orientation="vertical" className="mx-1 h-4" />
        <span className="text-xs text-muted-foreground">{projectName}</span>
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
              <Button variant="ghost" size="icon-sm" aria-label="Settings" />
            }
          >
            <Settings />
          </TooltipTrigger>
          <TooltipContent>Settings</TooltipContent>
        </Tooltip>
        <Button size="sm" className="gap-1.5">
          <Download data-icon="inline-start" />
          Export
        </Button>
      </div>
    </header>
  )
}
