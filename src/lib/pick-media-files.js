 function _optionalChain(ops) { let lastAccessLHS = undefined; let value = ops[0]; let i = 1; while (i < ops.length) { const op = ops[i]; const fn = ops[i + 1]; i += 2; if ((op === 'optionalAccess' || op === 'optionalCall') && value == null) { return undefined; } if (op === 'access' || op === 'optionalAccess') { lastAccessLHS = value; value = fn(value); } else if (op === 'call' || op === 'optionalCall') { value = fn((...args) => value.call(lastAccessLHS, ...args)); lastAccessLHS = undefined; } } return value; }/**
 * Open a multi-file media picker from a user gesture.
 * Chromium: window.showOpenFilePicker (reliable).
 * Firefox / others: hidden <input type="file"> click.
 */

const MEDIA_ACCEPT =
  "video/*,audio/*,image/*,.mp4,.webm,.mov,.mp3,.wav,.ogg,.png,.jpg,.jpeg,.webp,.gif"

const OPEN_PICKER_TYPES = [
  {
    description: "Media",
    accept: {
      "video/*": [".mp4", ".webm", ".mov"],
      "audio/*": [".mp3", ".wav", ".ogg"],
      "image/*": [".png", ".jpg", ".jpeg", ".webp", ".gif"],
    },
  },
]












function getShowOpenFilePicker() {
  const fn = (
    window 
  ).showOpenFilePicker
  return typeof fn === "function" ? fn.bind(window) : undefined
}

function pickViaInputElement() {
  return new Promise((resolve) => {
    const input = document.createElement("input")
    input.type = "file"
    input.accept = MEDIA_ACCEPT
    input.multiple = true
    input.style.position = "fixed"
    input.style.left = "-9999px"
    input.style.opacity = "0"

    let settled = false
    const finish = (files) => {
      if (settled) return
      settled = true
      input.remove()
      resolve(files)
    }

    input.addEventListener("change", () => {
      const list = input.files
      finish(_optionalChain([list, 'optionalAccess', _ => _.length]) ? Array.from(list) : null)
    })
    // Chromium cancels without change; Firefox may fire focus back on window.
    window.addEventListener(
      "focus",
      () => {
        window.setTimeout(() => {
          if (!settled && !_optionalChain([input, 'access', _2 => _2.files, 'optionalAccess', _3 => _3.length])) finish(null)
        }, 300)
      },
      { once: true }
    )

    document.body.appendChild(input)
    input.click()
  })
}

/** Returns selected files, or null if the user cancelled. */
export async function pickMediaFiles() {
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
