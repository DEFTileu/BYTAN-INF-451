import { useCallback, useState } from 'react'

const KEY = 'bytan.tourSeen'

function seen(): boolean {
  try {
    return window.localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

/** Opens once for a new visitor; `start` replays it. */
export function useOnboarding() {
  const [open, setOpen] = useState(() => !seen())
  const start = useCallback(() => setOpen(true), [])
  const finish = useCallback(() => {
    setOpen(false)
    try {
      window.localStorage.setItem(KEY, '1')
    } catch {
      // Blocked storage: the tour shows again next visit, nothing worse.
    }
  }, [])
  return { open, start, finish }
}
