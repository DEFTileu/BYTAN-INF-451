import { useEffect, useRef, useState } from 'react'

/** Passing the pointer over a row must not ask the server for every row it crosses. */
export const HOVER_MS = 150

/**
 * When a section is previewed: after a short hover or focus, at once on the explicit toggle (the
 * only way on a touch screen). A toggled-on preview holds until it is toggled off; leaving the
 * panel always drops it.
 */
export function usePreviewTrigger(request: ((sectionId: string | null) => void) | undefined) {
  const [locked, setLocked] = useState<string | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const latest = useRef(request)
  useEffect(() => {
    latest.current = request
  })
  useEffect(
    () => () => {
      window.clearTimeout(timer.current)
      latest.current?.(null)
    },
    [],
  )

  const hover = (id: string | null) => {
    window.clearTimeout(timer.current)
    if (locked) return
    timer.current = window.setTimeout(() => latest.current?.(id), HOVER_MS)
  }
  const toggle = (id: string) => {
    window.clearTimeout(timer.current)
    const next = locked === id ? null : id
    setLocked(next)
    latest.current?.(next)
  }
  const reset = () => {
    window.clearTimeout(timer.current)
    setLocked(null)
    latest.current?.(null)
  }
  return { locked, hover, toggle, reset }
}
