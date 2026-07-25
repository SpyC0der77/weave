/**
 * Vite middleware:
 *   POST /api/render/stage  — upload one media file into the render workspace
 *   POST /api/render/plan   — composition → ffmpeg args (relative paths, for wasm)
 *   POST /api/render        — run native ffmpeg against staged media
 *   GET  /api/output/<file> — serve files from ./output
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
/** Staged browser media for server-side ffmpeg (`media/<file>` under here). */
const stageDir = path.join(outputDir, "stage")
const scriptPath = path.join(root, "scripts", "translate-composition.mjs")

let rendering = false

function readRawBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    req.on("data", (chunk: Buffer) => chunks.push(chunk))
    req.on("end", () => resolve(Buffer.concat(chunks)))
    req.on("error", reject)
  })
}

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

/** Basename-only media path under stage/media/. */
function sanitizeStagePath(raw: string): string {
  const normalized = raw.replace(/\\/g, "/").replace(/^\/+/, "")
  if (!normalized.startsWith("media/")) {
    throw new Error('Media path must start with "media/"')
  }
  const base = path.basename(normalized)
  if (!base || base === "." || base === "..") {
    throw new Error("Invalid media path")
  }
  return `media/${base}`
}

function runChild(
  command: string,
  args: string[],
  cwd: string
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      stdio: ["ignore", "pipe", "pipe"],
      env: process.env,
    })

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
    child.on("close", (code) => {
      if (code === 0) resolve({ stdout, stderr })
      else {
        reject(
          new Error(
            `${command} exited with code ${code}\n${stderr.slice(-2000)}`
          )
        )
      }
    })
  })
}

function runRender(compositionPath: string, preset = "medium") {
  return runChild(
    process.execPath,
    [
      scriptPath,
      compositionPath,
      "--run",
      "--media",
      stageDir,
      "--out",
      outputDir,
      "--preset",
      preset,
    ],
    root
  )
}

/** Run a user-edited ffmpeg argv against staged media (cwd = stage). */
function runCustomFfmpeg(customArgs: string[]) {
  const args = customArgs[0] === "ffmpeg" ? customArgs.slice(1) : [...customArgs]
  // Ensure output lands in output/ even if the plan used a relative final.mp4.
  if (args.length > 0) {
    const last = args[args.length - 1]!
    if (last === "final.mp4" || last.endsWith("/final.mp4") || last.endsWith("\\final.mp4")) {
      args[args.length - 1] = path.join(outputDir, "final.mp4")
    }
  }
  return runChild("ffmpeg", args, stageDir)
}

function runPlan(
  compositionPath: string,
  audioPaths: string[],
  preset = "medium"
): Promise<{
  ok: boolean
  args: string[]
  output: string
  mediaPaths: string[]
  meta: Record<string, unknown>
}> {
  return new Promise((resolve, reject) => {
    const args = [
      scriptPath,
      compositionPath,
      "--plan-stdout",
      "--out",
      outputDir,
      "--preset",
      preset,
    ]
    if (audioPaths.length > 0) {
      args.push("--audio-paths", audioPaths.join(","))
    }

    const child = spawn(process.execPath, args, {
      cwd: root,
      stdio: ["ignore", "pipe", "pipe"],
      env: process.env,
    })

    let stdout = ""
    let stderr = ""
    child.stdout?.on("data", (d: Buffer) => {
      stdout += d.toString()
    })
    child.stderr?.on("data", (d: Buffer) => {
      const text = d.toString()
      stderr += text
      process.stderr.write(text)
    })
    child.on("error", reject)
    child.on("exit", (code) => {
      if (code !== 0) {
        reject(
          new Error(
            `Plan failed (exit ${code})${stderr ? `: ${stderr.slice(-500)}` : ""}`
          )
        )
        return
      }
      try {
        resolve(JSON.parse(stdout) as {
          ok: boolean
          args: string[]
          output: string
          mediaPaths: string[]
          meta: Record<string, unknown>
        })
      } catch (err) {
        reject(
          new Error(
            `Plan returned invalid JSON: ${err instanceof Error ? err.message : String(err)}`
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

        if (url === "/api/render/stage" && req.method === "POST") {
          try {
            const rawPath = req.headers["x-media-path"]
            if (typeof rawPath !== "string" || !rawPath.trim()) {
              sendJson(res, 400, {
                ok: false,
                error: "Missing X-Media-Path header (e.g. media/clip.mp4)",
              })
              return
            }
            const mediaPath = sanitizeStagePath(decodeURIComponent(rawPath))
            const body = await readRawBody(req)
            if (!body.length) {
              sendJson(res, 400, { ok: false, error: "Empty file body" })
              return
            }

            const dest = path.join(stageDir, mediaPath)
            mkdirSync(path.dirname(dest), { recursive: true })
            writeFileSync(dest, body)
            console.log(`[weave] Staged ${mediaPath} (${body.length} bytes)`)
            sendJson(res, 200, { ok: true, path: mediaPath })
          } catch (err) {
            console.error("[weave] Stage error:", err)
            sendJson(res, 500, {
              ok: false,
              error: err instanceof Error ? err.message : String(err),
            })
          }
          return
        }

        if (url === "/api/render/plan" && req.method === "POST") {
          try {
            const body = (await readJsonBody(req)) as {
              composition?: { version?: number }
              audioPaths?: string[]
              preset?: string
            } | null
            const composition = body?.composition
            if (!composition || composition.version !== 1) {
              sendJson(res, 400, {
                ok: false,
                error: "Body must include composition (version: 1)",
              })
              return
            }

            mkdirSync(outputDir, { recursive: true })
            const compositionPath = path.join(
              outputDir,
              "composition.plan.json"
            )
            writeFileSync(
              compositionPath,
              JSON.stringify(composition, null, 2),
              "utf8"
            )

            const audioPaths = Array.isArray(body?.audioPaths)
              ? body.audioPaths.map((p) => String(p).replace(/\\/g, "/"))
              : []
            const preset =
              typeof body?.preset === "string" && body.preset.trim()
                ? body.preset.trim()
                : "medium"

            const plan = await runPlan(compositionPath, audioPaths, preset)
            sendJson(res, 200, plan as unknown as Record<string, unknown>)
          } catch (err) {
            console.error("[weave] Plan error:", err)
            sendJson(res, 500, {
              ok: false,
              error: err instanceof Error ? err.message : String(err),
            })
          }
          return
        }

        if (url === "/api/render" && req.method === "POST") {
          if (rendering) {
            sendJson(res, 409, {
              ok: false,
              error: "A render is already in progress",
            })
            return
          }

          try {
            const body = (await readJsonBody(req)) as {
              version?: number
              composition?: { version?: number }
              preset?: string
              customArgs?: string[]
            } | null
            // Accept either bare composition or { composition, preset }.
            const composition =
              body && body.version === 1
                ? body
                : body?.composition && body.composition.version === 1
                  ? body.composition
                  : null
            if (!composition) {
              sendJson(res, 400, {
                ok: false,
                error: "Body must be a composition document (version: 1)",
              })
              return
            }
            const preset =
              body && typeof body.preset === "string" && body.preset.trim()
                ? body.preset.trim()
                : "medium"
            const customArgs = Array.isArray(body?.customArgs)
              ? body.customArgs.map((a) => String(a))
              : []

            mkdirSync(outputDir, { recursive: true })
            mkdirSync(path.join(stageDir, "media"), { recursive: true })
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
            if (customArgs.length > 0) {
              console.log(
                `\n[weave] Starting server render (custom ffmpeg, ${customArgs.length} args)…`
              )
              await runCustomFfmpeg(customArgs)
            } else {
              console.log(
                `\n[weave] Starting server render (staged media, preset=${preset})…`
              )
              await runRender(compositionPath, preset)
            }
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
