import { useTimeline } from "@media-timeline/timeline-react"

import { Button } from "@/components/ui/button"

export type EditorSkin = "pro" | "sheet"

export function EditorChrome({
  skin,
  onSkinChange,
  jsonPreview,
  onExportJson,
  onHideJson,
}: {
  skin: EditorSkin
  onSkinChange: (skin: EditorSkin) => void
  jsonPreview: string | null
  onExportJson: () => void
  onHideJson: () => void
}) {
  const { run } = useTimeline()

  return (
    <>
      <div className="flex items-center gap-2 border-b px-3 py-2">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          onClick={() => run("demo-highlight")}
        >
          Custom op
        </Button>
        <Button type="button" size="sm" variant="secondary" onClick={onExportJson}>
          Export JSON
        </Button>
        {jsonPreview ? (
          <Button type="button" size="sm" variant="ghost" onClick={onHideJson}>
            Hide JSON
          </Button>
        ) : null}
        <div className="ml-auto flex items-center gap-1 rounded-md border p-0.5">
          <Button
            type="button"
            size="sm"
            variant={skin === "pro" ? "default" : "ghost"}
            className="h-7 px-2"
            onClick={() => onSkinChange("pro")}
          >
            Pro UI
          </Button>
          <Button
            type="button"
            size="sm"
            variant={skin === "sheet" ? "default" : "ghost"}
            className="h-7 px-2"
            onClick={() => onSkinChange("sheet")}
          >
            Primitives
          </Button>
        </div>
      </div>
      {jsonPreview ? (
        <pre className="max-h-40 overflow-auto border-b bg-muted/40 p-3 text-xs">
          {jsonPreview}
        </pre>
      ) : null}
    </>
  )
}
