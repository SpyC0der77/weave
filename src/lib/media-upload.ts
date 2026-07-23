export type MediaUploadResponse = {
  ok: boolean
  error?: string
  name?: string
  path?: string
  type?: "video" | "audio" | "image"
  src?: string
  thumbnail?: string
}

export type MediaUploadProgress = {
  /** Bytes are still going to the server. */
  phase: "upload" | "process"
  /** 0–1 while phase is upload; 1 once the server is generating thumbs. */
  ratio: number
}

/** Upload a media file into ./media and generate thumbs (dev server). */
export function uploadMediaFile(
  file: File,
  options?: {
    onProgress?: (progress: MediaUploadProgress) => void
  }
): Promise<MediaUploadResponse> {
  const onProgress = options?.onProgress

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open("POST", "/api/media/upload")
    xhr.setRequestHeader(
      "Content-Type",
      file.type || "application/octet-stream"
    )
    xhr.setRequestHeader("X-Filename", encodeURIComponent(file.name))

    xhr.upload.onprogress = (event) => {
      if (!event.lengthComputable || event.total <= 0) return
      onProgress?.({
        phase: "upload",
        ratio: Math.min(1, event.loaded / event.total),
      })
    }

    xhr.upload.onload = () => {
      // Body finished; server may still be generating thumbs.
      onProgress?.({ phase: "process", ratio: 1 })
    }

    xhr.onerror = () => {
      reject(new Error("Upload failed (network error)"))
    }

    xhr.onload = () => {
      let payload: MediaUploadResponse
      try {
        payload = JSON.parse(xhr.responseText) as MediaUploadResponse
      } catch {
        reject(new Error(`Upload failed (${xhr.status})`))
        return
      }

      if (xhr.status < 200 || xhr.status >= 300 || !payload.ok) {
        reject(
          new Error(payload.error || `Upload failed (${xhr.status})`)
        )
        return
      }

      resolve(payload)
    }

    onProgress?.({ phase: "upload", ratio: 0 })
    xhr.send(file)
  })
}
