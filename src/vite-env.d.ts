/// <reference types="vite/client" />

interface ImportMetaEnv {
  /**
   * When `"true"`, the deployment has no Vite render API / host ffmpeg.
   * Native render is disabled in the editor UI.
   */
  readonly VITE_NO_SERVER?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
