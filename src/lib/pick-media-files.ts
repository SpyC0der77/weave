/**
 * Open a multi-file media picker from a user gesture.
 * Chromium: window.showOpenFilePicker (reliable).
 * Firefox / others: hidden <input type="file"> click.
 */

const MEDIA_ACCEPT =
  "video/*,audio/*,image/*,.mp4,.webm,.mov,.mp3,.wav,.ogg,.png,.jpg,.jpeg,.webp,.gif"

const OPEN_PICKER_TYPES: FilePickerAcceptType[] = [
  {
    description: "Media",
    accept: {
      "video/*": [".mp4", ".webm", ".mov"],
      "audio/*": [".mp3", ".wav", ".ogg"],
      "image/*": [".png", ".jpg", ".jpeg", ".webp", ".gif"],
    },
  },
]

type ShowOpenFilePicker = (options?: {
  multiple?: boolean
  excludeAcceptAllOption?: boolean
  types?: FilePickerAcceptType[]
}) => Promise<FileSystemFileHandle[]>

type FilePickerAcceptType = {
  description?: string
  accept: Record<string, string[]>
}

function getShowOpenFilePicker(): ShowOpenFilePicker | undefined {
  const fn = (
    window as Window & { showOpenFilePicker?: ShowOpenFilePicker }
  ).showOpenFilePicker
  return typeof fn === "function" ? fn.bind(window) : undefined
}

function pickViaInputElement(): Promise<File[] | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input")
    input.type = "file"
    input.accept = MEDIA_ACCEPT
    input.multiple = true
    input.style.position = "fixed"
    input.style.left = "-9999px"
    input.style.opacity = "0"

    let settled = false
    const finish = (files: File[] | null) => {
      if (settled) return
      settled = true
      input.remove()
      resolve(files)
    }

    input.addEventListener("change", () => {
      const list = input.files
      finish(list?.length ? Array.from(list) : null)
    })
    // Chromium cancels without change; Firefox may fire focus back on window.
    window.addEventListener(
      "focus",
      () => {
        window.setTimeout(() => {
          if (!settled && !input.files?.length) finish(null)
        }, 300)
      },
      { once: true }
    )

    document.body.appendChild(input)
    input.click()
  })
}

/** Returns selected files, or null if the user cancelled. */
export async function pickMediaFiles(): Promise<File[] | null> {
  const showOpenFilePicker = getShowOpenFilePicker()
  if (showOpenFilePicker) {
    try {
      const handles = await showOpenFilePicker({
        multiple: true,
        excludeAcceptAllOption: false,
        types: OPEN_PICKER_TYPES,
      })
      const files = await Promise.all(handles.map((h) => h.getFile()))
      return files.length > 0 ? files : null
    } catch (err) {
      // User dismissed the dialog.
      if (err instanceof DOMException && err.name === "AbortError") {
        return null
      }
      throw err
    }
  }

  return pickViaInputElement()
}
