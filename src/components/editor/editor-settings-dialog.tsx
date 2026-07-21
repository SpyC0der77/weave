import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

import {
  VIEWPORT_RESOLUTIONS,
  type ViewportResolution,
} from "./resolutions"

type EditorSettingsDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  resolution: ViewportResolution
  onResolutionChange: (resolution: ViewportResolution) => void
}

export function EditorSettingsDialog({
  open,
  onOpenChange,
  resolution,
  onResolutionChange,
}: EditorSettingsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Project settings</DialogTitle>
          <DialogDescription>
            Configure the preview viewport resolution for this project.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-2 py-1">
          <Label htmlFor="viewport-resolution">Viewport resolution</Label>
          <Select
            value={resolution.id}
            onValueChange={(value) => {
              const next = VIEWPORT_RESOLUTIONS.find((r) => r.id === value)
              if (next) onResolutionChange(next)
            }}
          >
            <SelectTrigger id="viewport-resolution" className="w-full">
              <SelectValue>{() => resolution.label}</SelectValue>
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false} align="start">
              {VIEWPORT_RESOLUTIONS.map((option) => (
                <SelectItem key={option.id} value={option.id}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <DialogFooter showCloseButton />
      </DialogContent>
    </Dialog>
  )
}
