/**
 * Vite middleware: POST /api/render runs the composition→ffmpeg translator.
 * GET  /api/output/<file> serves files from ./output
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
import type { Plugin } from "vite"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, "..")
const outputDir = path.join(root, "output")
const scriptPath = path.join(root, "scripts", "translate-composition.mjs")

let rendering = false

function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    req.on("data", (chunk: Buffer) => chunks.push(chunk))
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8")
        resolve(raw ? JSON.parse(raw) : null)
      } catch (err) {
        reject(err)
      }
    })
    req.on("error", reject)
  })
}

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

function contentTypeFor(filePath: string) {
  const ext = path.extname(filePath).toLowerCase()
  if (ext === ".mp4") return "video/mp4"
  if (ext === ".json") return "application/json"
  if (ext === ".ps1" || ext === ".sh") return "text/plain; charset=utf-8"
  return "application/octet-stream"
}

function runRender(compositionPath: string) {
  return new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [
        scriptPath,
        compositionPath,
        "--run",
        "--media",
        root,
        "--out",
        outputDir,
      ],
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
            `Render failed (exit ${code})${stderr ? `: ${stderr.slice(-500)}` : ""}`
          )
        )
      }
    })
  })
}

export function weaveRenderApi(): Plugin {
  return {
    name: "weave-render-api",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = req.url?.split("?")[0] ?? ""

        if (url === "/api/render" && req.method === "POST") {
          if (rendering) {
            sendJson(res, 409, {
              ok: false,
              error: "A render is already in progress",
            })
            return
          }

          try {
            const composition = (await readJsonBody(req)) as {
              version?: number
            } | null
            if (!composition || composition.version !== 1) {
              sendJson(res, 400, {
                ok: false,
                error: "Body must be a composition document (version: 1)",
              })
              return
            }

            mkdirSync(outputDir, { recursive: true })
            const compositionPath = path.join(
              outputDir,
              "composition.live.json"
            )
            writeFileSync(
              compositionPath,
              JSON.stringify(composition, null, 2),
              "utf8"
            )

            rendering = true
            const started = Date.now()
            console.log("\n[weave] Starting render…")
            await runRender(compositionPath)
            const elapsedMs = Date.now() - started
            const finalPath = path.join(outputDir, "final.mp4")

            sendJson(res, 200, {
              ok: true,
              output: "output/final.mp4",
              url: "/api/output/final.mp4",
              elapsedMs,
              exists: existsSync(finalPath),
            })
          } catch (err) {
            console.error("[weave] Render error:", err)
            sendJson(res, 500, {
              ok: false,
              error: err instanceof Error ? err.message : String(err),
            })
          } finally {
            rendering = false
          }
          return
        }

        if (url.startsWith("/api/output/") && req.method === "GET") {
          const rel = decodeURIComponent(url.slice("/api/output/".length))
          if (!rel || rel.includes("..") || path.isAbsolute(rel)) {
            sendJson(res, 400, { ok: false, error: "Invalid path" })
            return
          }
          const filePath = path.join(outputDir, rel)
          if (!existsSync(filePath) || !statSync(filePath).isFile()) {
            sendJson(res, 404, { ok: false, error: "Not found" })
            return
          }
          res.statusCode = 200
          res.setHeader("Content-Type", contentTypeFor(filePath))
          res.setHeader(
            "Content-Disposition",
            `inline; filename="${path.basename(filePath)}"`
          )
          createReadStream(filePath).pipe(res)
          return
        }

        next()
      })
    },
  }
}
