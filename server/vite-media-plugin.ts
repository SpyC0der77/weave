/**
 * Vite middleware: POST /api/media/upload writes into ./media and runs thumbs.
 * GET  /api/media/file/<name> serves uploaded (and existing) media files.
 * GET  /api/media/thumb/<name>/… serves generated thumb/sprite assets.
 */
import { spawn } from "node:child_process"
import {
  createReadStream,
  existsSync,
  mkdirSync,
  statSync,
  writeFileSync,
} from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import type { IncomingMessage, ServerResponse } from "node:http"
import type { Plugin, ViteDevServer } from "vite"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, "..")
const mediaDir = path.join(root, "media")
const thumbsDir = path.join(mediaDir, "_thumbs")
const thumbsScript = path.join(root, "scripts", "generate-media-thumbs.mjs")

const VIDEO_EXT = new Set([".mp4", ".webm", ".mov"])
const AUDIO_EXT = new Set([".mp3", ".wav", ".ogg"])
const IMAGE_EXT = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif"])
const ALLOWED_EXT = new Set([...VIDEO_EXT, ...AUDIO_EXT, ...IMAGE_EXT])

let uploading = false

function sendJson(
  res: ServerResponse,
  status: number,
  payload: Record<string, unknown>
) {
  const body = JSON.stringify(payload)
  res.statusCode = status
  res.setHeader("Content-Type", "application/json")
  res.setHeader("Content-Length", Buffer.byteLength(body))
  res.end(body)
}

function readRawBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    req.on("data", (chunk: Buffer) => chunks.push(chunk))
    req.on("end", () => resolve(Buffer.concat(chunks)))
    req.on("error", reject)
  })
}

function contentTypeFor(filePath: string) {
  const ext = path.extname(filePath).toLowerCase()
  if (ext === ".mp4") return "video/mp4"
  if (ext === ".webm") return "video/webm"
  if (ext === ".mov") return "video/quicktime"
  if (ext === ".mp3") return "audio/mpeg"
  if (ext === ".wav") return "audio/wav"
  if (ext === ".ogg") return "audio/ogg"
  if (ext === ".png") return "image/png"
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg"
  if (ext === ".webp") return "image/webp"
  if (ext === ".gif") return "image/gif"
  if (ext === ".vtt") return "text/vtt; charset=utf-8"
  return "application/octet-stream"
}

function mediaKind(
  ext: string
): "video" | "audio" | "image" | null {
  if (VIDEO_EXT.has(ext)) return "video"
  if (AUDIO_EXT.has(ext)) return "audio"
  if (IMAGE_EXT.has(ext)) return "image"
  return null
}

/** Basename only; strip path tricks and odd characters. */
function sanitizeFileName(raw: string): string {
  const base = path.basename(raw).trim()
  const cleaned = base.replace(/[^\w.\- ()[\]]+/g, "_")
  if (!cleaned || cleaned === "." || cleaned === "..") {
    throw new Error("Invalid filename")
  }
  const ext = path.extname(cleaned).toLowerCase()
  if (!ALLOWED_EXT.has(ext)) {
    throw new Error(
      `Unsupported file type (${ext || "none"}). Use video, audio, or image.`
    )
  }
  return cleaned
}

function uniqueMediaPath(fileName: string): string {
  const ext = path.extname(fileName)
  const stem = path.basename(fileName, ext)
  let candidate = fileName
  let n = 1
  while (existsSync(path.join(mediaDir, candidate))) {
    candidate = `${stem}-${n}${ext}`
    n += 1
  }
  return candidate
}

function runThumbs(fileName: string) {
  return new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [thumbsScript, "--media", mediaDir, "--only", fileName],
      {
        cwd: root,
        stdio: ["ignore", "pipe", "pipe"],
        env: process.env,
      }
    )
    let stdout = ""
    let stderr = ""
    child.stdout?.on("data", (d: Buffer) => {
      const text = d.toString()
      stdout += text
      process.stdout.write(text)
    })
    child.stderr?.on("data", (d: Buffer) => {
      const text = d.toString()
      stderr += text
      process.stderr.write(text)
    })
    child.on("error", reject)
    child.on("exit", (code) => {
      if (code === 0) resolve({ stdout, stderr })
      else {
        reject(
          new Error(
            `Thumbnail generation failed (exit ${code})${
              stderr ? `: ${stderr.slice(-500)}` : ""
            }`
          )
        )
      }
    })
  })
}

function serveFile(res: ServerResponse, filePath: string) {
  if (!existsSync(filePath) || !statSync(filePath).isFile()) {
    sendJson(res, 404, { ok: false, error: "Not found" })
    return
  }
  res.statusCode = 200
  res.setHeader("Content-Type", contentTypeFor(filePath))
  res.setHeader("Cache-Control", "no-cache")
  createReadStream(filePath).pipe(res)
}

function isPathInside(parent: string, child: string) {
  const rel = path.relative(parent, child)
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel)
}

export function weaveMediaApi(): Plugin {
  return {
    name: "weave-media-api",
    configureServer(server: ViteDevServer) {
      server.middlewares.use(async (req, res, next) => {
        const url = req.url?.split("?")[0] ?? ""

        if (url === "/api/media/upload" && req.method === "POST") {
          if (uploading) {
            sendJson(res, 409, {
              ok: false,
              error: "An upload is already in progress",
            })
            return
          }

          try {
            const rawName = req.headers["x-filename"]
            if (typeof rawName !== "string" || !rawName.trim()) {
              sendJson(res, 400, {
                ok: false,
                error: "Missing X-Filename header",
              })
              return
            }

            const decoded = decodeURIComponent(rawName)
            const safeName = sanitizeFileName(decoded)
            const kind = mediaKind(path.extname(safeName).toLowerCase())
            if (!kind) {
              sendJson(res, 400, { ok: false, error: "Unsupported file type" })
              return
            }

            const body = await readRawBody(req)
            if (!body.length) {
              sendJson(res, 400, { ok: false, error: "Empty file body" })
              return
            }

            mkdirSync(mediaDir, { recursive: true })
            const fileName = uniqueMediaPath(safeName)
            const dest = path.join(mediaDir, fileName)

            uploading = true
            console.log(`\n[weave] Uploading media → media/${fileName}`)
            writeFileSync(dest, body)

            // Audio has no thumb pipeline; videos/images get posters (+ sprites).
            if (kind === "video" || kind === "image") {
              console.log(`[weave] Generating thumbs for ${fileName}…`)
              await runThumbs(fileName)
            }

            // Do not full-reload here — writing thumbs would race the HTTP
            // response and abort the client upload. The editor merges the
            // returned /api/media URLs into the library instead.
            server.watcher.add(dest)

            sendJson(res, 200, {
              ok: true,
              name: fileName,
              path: `media/${fileName}`,
              type: kind,
              src: `/api/media/file/${encodeURIComponent(fileName)}`,
              thumbnail:
                kind === "audio"
                  ? undefined
                  : `/api/media/thumb/${encodeURIComponent(fileName)}/thumb.webp`,
            })
          } catch (err) {
            console.error("[weave] Upload error:", err)
            sendJson(res, 500, {
              ok: false,
              error: err instanceof Error ? err.message : String(err),
            })
          } finally {
            uploading = false
          }
          return
        }

        if (url.startsWith("/api/media/file/") && req.method === "GET") {
          const rel = decodeURIComponent(url.slice("/api/media/file/".length))
          if (!rel || rel.includes("..") || path.isAbsolute(rel)) {
            sendJson(res, 400, { ok: false, error: "Invalid path" })
            return
          }
          serveFile(res, path.join(mediaDir, path.basename(rel)))
          return
        }

        if (url.startsWith("/api/media/thumb/") && req.method === "GET") {
          const rel = decodeURIComponent(url.slice("/api/media/thumb/".length))
          if (!rel || rel.includes("..") || path.isAbsolute(rel)) {
            sendJson(res, 400, { ok: false, error: "Invalid path" })
            return
          }
          const filePath = path.join(thumbsDir, rel)
          if (!isPathInside(thumbsDir, filePath)) {
            sendJson(res, 400, { ok: false, error: "Invalid path" })
            return
          }
          serveFile(res, filePath)
          return
        }

        next()
      })
    },
  }
}
