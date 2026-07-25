/// <reference types="vite/client" />

/**
 * Compile-time flag from vite.config.ts.
 * `true` by default; `false` only for `vite --mode with-server` (pnpm run dev).
 */
declare const __NO_SERVER__: boolean
