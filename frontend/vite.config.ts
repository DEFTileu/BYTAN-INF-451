import { fileURLToPath, URL } from 'node:url'

import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { loadEnv } from 'vite'
// vitest/config re-exports vite's defineConfig with the `test` block typed.
import { defineConfig } from 'vitest/config'

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 5173,
    // One origin in dev, so CORS and cookies behave as they would behind a reverse proxy.
    proxy: {
      '/api': {
        // No VITE_ prefix: the target stays out of the client bundle. Set it in frontend/.env
        // to run the local UI against the deployed API (see .env.example).
        target:
          loadEnv(mode, fileURLToPath(new URL('.', import.meta.url)), '').BYTAN_API_PROXY_TARGET ||
          'http://localhost:8000',
        changeOrigin: true,
        ws: true,
        // changeOrigin rewrites Host, and the server checks a socket's Origin against the original host.
        configure: (proxy) =>
          proxy.on('proxyReqWs', (proxyReq, req) =>
            proxyReq.setHeader('x-forwarded-host', req.headers.host ?? ''),
          ),
      },
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: true,
  },
}))
