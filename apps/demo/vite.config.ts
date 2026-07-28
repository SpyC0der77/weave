import path from "path"
import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "@media-timeline/timeline-core": path.resolve(
        __dirname,
        "../../packages/timeline-core/src/index.ts"
      ),
      "@media-timeline/timeline-react": path.resolve(
        __dirname,
        "../../packages/timeline-react/src/index.ts"
      ),
    },
  },
  server: {
    watch: {
      ignored: ["**/public/media/**"],
    },
  },
})
