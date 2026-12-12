import { useCallback, useEffect, useState } from 'react'

const KEY = 'bytan.tourSeen'

function seen(): boolean {
  try {
    return window.localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

const booted = () => document.documentElement.dataset.boot === 'done'

/** Opens once for a new visitor, after the boot intro has left the screen; `start` replays it. */
export function useOnboarding() {
  const [open, setOpen] = useState(() => !seen() && booted())

  useEffect(() => {
    if (seen() || booted()) return
    const watch = new MutationObserver(() => {
      if (!booted()) return
      watch.disconnect()
      setOpen(true)
    })
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-boot'] })
    return () => watch.disconnect()
  }, [])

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
