/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Public — Vite ships anything VITE_* to the browser. Never put a secret here. */
  readonly VITE_API_BASE_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
