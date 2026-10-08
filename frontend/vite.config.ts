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
    strictPort: true,
    // One origin in dev, so CORS and cookies behave as they would behind a reverse proxy.
    proxy: {
      '/api': {
        // No VITE_ prefix: proxy overrides stay out of the client bundle.
        target:
          process.env.BYTAN_API_PROXY ||
          loadEnv(mode, fileURLToPath(new URL('.', import.meta.url)), '').BYTAN_API_PROXY_TARGET ||
          'https://api-bytan.javazhan.tech',
        changeOrigin: true,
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
