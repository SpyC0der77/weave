#!/usr/bin/env node
/**
 * Node CLI host for the shared Weave translator.
 *
 * Graph building lives in src/lib/translate-composition.mjs (browser-safe,
 * also used by the frontend and Vite render plugin). This file only adds
 * filesystem / ffprobe / ffmpeg host bindings.
 *
 * Usage:
 *   node scripts/translate-composition-cli.mjs path/to/composition.json
 *   node scripts/translate-composition-cli.mjs composition.json --run
 *   node scripts/translate-composition-cli.mjs composition.json --out ./render --media .
 *
 * Requires ffmpeg on PATH (and ffprobe when not passing --audio-paths).
 */

import { spawn, spawnSync } from "node:child_process"
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  existsSync,
} from "node:fs"
import path from "node:path"
import process from "node:process"
import { fileURLToPath } from "node:url"

import {
  buildRenderPlan,
  normalizeX264Preset,
  translateComposition,
} from "../src/lib/translate-composition.mjs"

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

function printHelp() {
  console.log(`Usage:
  node scripts/translate-composition-cli.mjs <composition.json> [options]

Options:
  --out <dir>       Output directory (default: ./output)
  --media <dir>     Root for relative media paths (default: cwd)
  --preset <name>   libx264 preset (default: medium)
  --run             Execute the generated ffmpeg command
  --print           Print the full ffmpeg command
  --help            Show help

Note: without --run this only writes the plan/script (no video is encoded).
`)
}

function parseArgs(argv) {
  const args = {
    compositionPath: null,
    outDir: path.resolve("output"),
    mediaRoot: process.cwd(),
    run: false,
    print: false,
    /** Emit job JSON on stdout (for tooling / wasm-style relative paths). */
    planStdout: false,
    /** Use composition-relative paths in -i args (MEMFS / staged tree). */
    relativeInputs: false,
    /** Comma-separated media paths that have audio (skip ffprobe). */
    audioPaths: null,
    /** Skip existsSync checks (plan-only / wasm). */
    skipExists: false,
    /** libx264 -preset */
    preset: "medium",
  }

  const positional = []
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === "--help" || arg === "-h") {
      printHelp()
      process.exit(0)
    }
    if (arg === "--run") {
      args.run = true
      continue
    }
    if (arg === "--print") {
      args.print = true
      continue
    }
    if (arg === "--plan-stdout") {
      args.planStdout = true
      args.relativeInputs = true
      args.skipExists = true
      continue
    }
    if (arg === "--relative-inputs") {
      args.relativeInputs = true
      continue
    }
    if (arg === "--skip-exists") {
      args.skipExists = true
      continue
    }
    if (arg === "--audio-paths") {
      args.audioPaths = String(argv[++i] ?? "")
        .split(",")
        .map((p) => p.trim().replace(/\\/g, "/"))
        .filter(Boolean)
      continue
    }
    if (arg === "--preset") {
      args.preset = normalizeX264Preset(argv[++i] ?? "medium")
      continue
    }
    if (arg === "--out") {
      args.outDir = path.resolve(argv[++i] ?? "output")
      continue
    }
    if (arg === "--media") {
      args.mediaRoot = path.resolve(argv[++i] ?? ".")
      continue
    }
    if (arg.startsWith("-")) {
      console.error(`Unknown option: ${arg}`)
      printHelp()
      process.exit(1)
    }
    positional.push(arg)
  }

  if (positional.length === 0) {
    printHelp()
    process.exit(1)
  }

  args.compositionPath = path.resolve(positional[0])
  return args
}

// ---------------------------------------------------------------------------
// Host bindings
// ---------------------------------------------------------------------------

function shellQuote(value) {
  if (process.platform === "win32") {
    if (/[\s"&|;<>()[\]{}^%$']/u.test(value) || value.includes(",")) {
      return `"${value.replaceAll('"', '`"')}"`
    }
    return value
  }
  if (/[^a-zA-Z0-9_@%+=:,./-]/u.test(value)) {
    return `'${value.replaceAll("'", `'\\''`)}'`
  }
  return value
}

function ensureDir(dir) {
  mkdirSync(dir, { recursive: true })
}

/** True when the media file has at least one audio stream. */
function mediaHasAudio(mediaPath) {
  const result = spawnSync(
    "ffprobe",
    [
      "-v",
      "error",
      "-select_streams",
      "a:0",
      "-show_entries",
      "stream=codec_type",
      "-of",
      "csv=p=0",
      mediaPath,
    ],
    { encoding: "utf8" }
  )
  if (result.status !== 0) return false
  return String(result.stdout ?? "").trim().length > 0
}

function formatCommand(args) {
  return ["ffmpeg", ...args].map(shellQuote).join(" ")
}

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", args, { stdio: "inherit" })
    child.on("error", (err) => {
      if (err.code === "ENOENT") {
        reject(new Error("ffmpeg not found on PATH"))
      } else {
        reject(err)
      }
    })
    child.on("exit", (code) => {
      if (code === 0) resolve()
      else reject(new Error(`ffmpeg exited with code ${code}`))
    })
  })
}

function hostJobOptions(options) {
  const mediaRoot = options.mediaRoot
  return {
    relativeInputs: options.relativeInputs,
    skipExists: options.skipExists,
    audioPaths: options.audioPaths,
    preset: options.preset,
    resolveMediaPath: (rel) => path.resolve(mediaRoot, rel),
    mediaExists: (p) => existsSync(p),
    mediaHasAudio: (p) => mediaHasAudio(p),
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  const options = parseArgs(process.argv.slice(2))

  if (!existsSync(options.compositionPath)) {
    console.error(`Composition not found: ${options.compositionPath}`)
    process.exit(1)
  }

  const doc = JSON.parse(readFileSync(options.compositionPath, "utf8"))
  const jobOptions = hostJobOptions(options)

  if (options.planStdout) {
    const plan = buildRenderPlan(doc, {
      ...jobOptions,
      relativeInputs: true,
      skipExists: true,
      outPath: "final.mp4",
    })
    process.stdout.write(
      JSON.stringify({
        ok: true,
        args: plan.args,
        output: plan.output,
        mediaPaths: plan.mediaPaths,
        meta: plan.meta,
      })
    )
    return
  }

  const plan = translateComposition(doc, {
    outDir: options.outDir,
    mediaRoot: options.mediaRoot,
    ...jobOptions,
  })

  const job = plan.jobs[0]

  ensureDir(options.outDir)

  const planPath = path.join(options.outDir, "ffmpeg-plan.json")
  const scriptPath = path.join(
    options.outDir,
    process.platform === "win32" ? "render.ps1" : "render.sh"
  )

  const serializable = {
    composition: options.compositionPath,
    mediaRoot: options.mediaRoot,
    mode: "single-pass",
    duration: plan.duration,
    width: plan.width,
    height: plan.height,
    videoLayers: plan.meta.videoLayers,
    audioLayers: plan.meta.audioLayers,
    videoClips: plan.meta.videoClips,
    audioClips: plan.meta.audioClips,
    steps: [
      {
        id: job.id,
        kind: job.kind,
        output: job.output,
        command: formatCommand(job.args),
        args: job.args,
      },
    ],
  }

  writeFileSync(planPath, JSON.stringify(serializable, null, 2))

  if (process.platform === "win32") {
    const lines = [
      "$ErrorActionPreference = 'Stop'",
      `Write-Host ">> single-pass render"`,
      `& ffmpeg ${job.args.map((a) => shellQuote(a)).join(" ")}`,
      `Write-Host "Done: ${job.output}"`,
    ]
    writeFileSync(scriptPath, lines.join("\n") + "\n")
  } else {
    const lines = [
      "#!/usr/bin/env bash",
      "set -euo pipefail",
      `echo ">> single-pass render"`,
      formatCommand(job.args),
      `echo "Done: ${job.output}"`,
    ]
    writeFileSync(scriptPath, lines.join("\n") + "\n", { mode: 0o755 })
  }

  console.log(`Wrote plan:   ${planPath}`)
  console.log(`Wrote script: ${scriptPath}`)
  console.log(
    `Single-pass graph: ${plan.meta.videoClips} video clip(s), ${plan.meta.audioClips} audio clip(s) across ${plan.meta.videoLayers} video + ${plan.meta.audioLayers} audio layer(s)`
  )
  console.log(
    `Timeline: ${plan.duration.toFixed(2)}s @ ${plan.width}x${plan.height}`
  )
  console.log(`Output: ${job.output}`)
  console.log(
    `(translator: ${path.relative(process.cwd(), path.join(__dirname, "../src/lib/translate-composition.mjs"))})`
  )

  if (options.print || !options.run) {
    console.log("")
    console.log(`# ${job.id} (${job.kind})`)
    console.log(formatCommand(job.args))
  }

  if (!options.run) {
    console.log(
      "\nNo encode ran (plan only). To render:\n" +
        `  npm run render -- ${shellQuote(options.compositionPath)} --media ${shellQuote(options.mediaRoot)}`
    )
    return
  }

  console.log(`\n[1/1] single-pass → ${job.output}`)
  const started = Date.now()
  await runFfmpeg(job.args)
  const elapsed = ((Date.now() - started) / 1000).toFixed(1)
  console.log(`✓ finished in ${elapsed}s`)
  console.log(`\nFinal output: ${job.output}`)
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
