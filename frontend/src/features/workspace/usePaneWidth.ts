import { useCallback, useEffect, useState } from 'react'

// Storage can be blocked (private windows, disabled site data); the pane then keeps its default width.
function read(key: string): number | null {
  try {
    const n = Number(window.localStorage.getItem(key))
    return Number.isFinite(n) && n > 0 ? n : null
  } catch {
    return null
  }
}

/** A pane width in px that survives a reload and never leaves [min, max]. */
export function usePaneWidth(key: string, initial: number, min: number, max: number) {
  const clamp = useCallback((w: number) => Math.min(max, Math.max(min, Math.round(w))), [min, max])
  const [width, setWidth] = useState(() => clamp(read(key) ?? initial))

  useEffect(() => {
    try {
      window.localStorage.setItem(key, String(width))
    } catch {
      // The resize still works for this visit.
    }
  }, [key, width])

  const set = useCallback((w: number) => setWidth(clamp(w)), [clamp])
  const reset = useCallback(() => setWidth(clamp(initial)), [clamp, initial])
  return { width, set, reset, min, max }
}
