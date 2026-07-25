import path from 'path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

import { weaveRenderApi } from './server/vite-render-plugin.ts'
import { weaveMediaApi } from './server/vite-media-plugin.ts'

/**
 * Host / native ffmpeg is OFF by default (static deploys, Cloudflare, plain
 * `vite build`). Opt in only for local Vite with the render API:
 *
 *   vite --mode with-server   # used by `pnpm run dev`
 */
export default defineConfig(({ mode }) => {
  const withServer =
    mode === 'with-server' || process.argv.includes('--with-server')
  const noServer = !withServer

  return {
    define: {
      __NO_SERVER__: JSON.stringify(noServer),
    },
    plugins: [react(), tailwindcss(), weaveRenderApi(), weaveMediaApi()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    // Browser OPFS is the media source of truth; defaults are seeded from
    // public/media/. Ignore media/output writes so large assets don't thrash HMR.
    // COOP/COEP enable ffmpeg.wasm (SharedArrayBuffer).
    server: {
      headers: {
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': 'require-corp',
      },
      watch: {
        ignored: ['**/media/**', '**/public/media/**', '**/output/**'],
      },
    },
    optimizeDeps: {
      exclude: ['@ffmpeg/ffmpeg', '@ffmpeg/util'],
    },
  }
})
