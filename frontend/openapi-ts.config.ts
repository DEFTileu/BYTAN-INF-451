import { defineConfig } from '@hey-api/openapi-ts'

// Reads the schema the backend exports (`python -m app.scripts.export_openapi`), so the client can
// be regenerated without the server running — and so CI can tell whether the committed client has
// drifted from the schema.
export default defineConfig({
  input: '../backend/openapi.json',
  output: {
    path: './src/api/generated',
    postProcess: ['prettier'],
  },
  plugins: ['@hey-api/client-fetch'],
})
