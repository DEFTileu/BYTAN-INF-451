import { useCallback, useMemo, useSyncExternalStore } from 'react'

/**
 * Subscribes to a CSS media query from JavaScript.
 *
 * For the handful of decisions that cannot be made in CSS — here, whether the account menu's
 * submenu is a side flyout or an inline disclosure, which changes the *markup*, not just its
 * styling. Anything a class can express stays a Tailwind responsive variant.
 *
 * `(prefers-reduced-motion: reduce)` is the one query that is read here despite being expressible
 * in CSS, and only ever to withhold motion the global rule in index.css would otherwise flatten.
 * That carve-out and the test it has to pass are in docs/design-system.md, under Motion.
 *
 * `matchMedia` is absent in jsdom, so the hook reports `false` rather than throwing: a test
 * environment gets the mobile/light branch unless it stubs `window.matchMedia` itself.
 */
export function useMediaQuery(query: string): boolean {
  const list = useMemo(
    () => (typeof window.matchMedia === 'function' ? window.matchMedia(query) : null),
    [query],
  )

  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!list) return () => {}
      list.addEventListener('change', onChange)
      return () => list.removeEventListener('change', onChange)
    },
    [list],
  )

  return useSyncExternalStore(
    subscribe,
    () => list?.matches ?? false,
    // Server snapshot: no viewport to ask, so the same answer as a missing `matchMedia`.
    () => false,
  )
}
