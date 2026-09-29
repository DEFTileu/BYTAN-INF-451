import { useCallback, useState } from 'react'

/**
 * A pane size the student dragged to, remembered in this browser.
 *
 * `null` means "never resized": the layout's own CSS default applies, so a fresh visitor gets the
 * designed layout rather than a number frozen from someone else's screen. A per-browser convenience
 * only — losing it (private window, cleared site data) just restores that default, so every storage
 * access is guarded and never throws.
 */
export function useStoredSize(key: string): [number | null, (size: number | null) => void] {
  const [size, setSize] = useState<number | null>(() => {
    try {
      const stored = Number(window.localStorage.getItem(key))
      return Number.isFinite(stored) && stored > 0 ? stored : null
    } catch {
      return null
    }
  })

  const update = useCallback(
    (next: number | null) => {
      setSize(next)
      try {
        if (next === null) window.localStorage.removeItem(key)
        else window.localStorage.setItem(key, String(Math.round(next)))
      } catch {
        // Not remembered, but still applied for this visit.
      }
    },
    [key],
  )

  return [size, update]
}
