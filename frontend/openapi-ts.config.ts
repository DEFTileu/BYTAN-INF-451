import { defineConfig } from '@hey-api/openapi-ts'

// Reads the schema the backend exports, so the client can be regenerated without the server
// running and CI can detect drift.
export default defineConfig({
  input: '../backend/openapi.json',
  output: {
    path: './src/api/generated',
    postProcess: ['prettier'],
  },
  plugins: ['@hey-api/client-fetch'],
})
