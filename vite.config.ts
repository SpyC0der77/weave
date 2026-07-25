import path from 'path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

import { weaveRenderApi } from './server/vite-render-plugin.ts'
import { weaveMediaApi } from './server/vite-media-plugin.ts'

import { cloudflare } from "@cloudflare/vite-plugin";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), weaveRenderApi(), weaveMediaApi(), cloudflare()],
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
})