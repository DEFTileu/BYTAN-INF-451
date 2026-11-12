/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Origin for chat WebSockets, e.g. wss://api-bytan.javazhan.tech. Public: shipped to the browser. */
  readonly VITE_SOCKET_ORIGIN?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
