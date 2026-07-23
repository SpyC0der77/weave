import path from 'path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

import { weaveRenderApi } from './server/vite-render-plugin.ts'
import { weaveMediaApi } from './server/vite-media-plugin.ts'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), weaveRenderApi(), weaveMediaApi()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  // Media + thumbs writes during upload would HMR-reload the editor and abort
  // the in-flight request. Uploaded files are merged via /api/media instead.
  server: {
    watch: {
      ignored: ['**/media/**'],
    },
  },
})
