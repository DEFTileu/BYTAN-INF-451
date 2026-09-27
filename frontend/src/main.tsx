import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { App } from '@/App'
import '@/api/client'
import '@/index.css'
import { initTheme } from '@/lib/theme'

// Follow the device (under `system`) and other tabs on every screen, before anything renders —
// not only on screens that happen to mount a theme reader.
initTheme()

const container = document.getElementById('root')
if (!container) {
  throw new Error('#root is missing from index.html')
}

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
