/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Origin for chat WebSockets, e.g. wss://api-bytan.javazhan.tech. Public: shipped to the browser. */
  readonly VITE_SOCKET_ORIGIN?: string
  /** 'true' puts the semester plan pane (real plan API) and the v2 chat in the workspace. Off in production. */
  readonly VITE_PLANNER_V2?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
