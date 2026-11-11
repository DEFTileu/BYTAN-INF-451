import { useCallback, useState } from 'react'

const KEY = 'bytan.sidebarCollapsed'

// Storage can be blocked (private windows, disabled site data); the sidebar then just starts open.
function read(): boolean {
  try {
    return window.localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

export function useSidebarCollapsed(): [boolean, () => void] {
  const [collapsed, setCollapsed] = useState(read)
  const toggle = useCallback(() => {
    setCollapsed((c) => {
      const next = !c
      try {
        window.localStorage.setItem(KEY, next ? '1' : '0')
      } catch {
        // The toggle still works for this visit.
      }
      return next
    })
  }, [])
  return [collapsed, toggle]
}
