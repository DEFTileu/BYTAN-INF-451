import { useCallback, useEffect, useSyncExternalStore } from 'react'

import {
  applyTheme,
  readStoredPreference,
  refreshTheme,
  resolveTheme,
  storePreference,
  withThemeTransition,
  subscribeToTheme,
  systemTheme,
  type ResolvedTheme,
  type ThemePreference,
} from '@/lib/theme'

/**
 * The theme preference, as a store rather than component state.
 *
 * It is one value shared by everything that can show or change it: the account menu renders from
 * two different triggers, and a second tab is a third reader. `useState` inside the menu would let
 * those disagree with each other and with what is actually painted.
 *
 * `localStorage` *is* the store — the snapshot is read from it rather than mirrored into a module
 * variable. A cached copy would be one more thing that can fall out of step with the DOM, with
 * another tab, and (because a module holds it for the life of the process) with the next test.
 *
 * The store itself — subscribers and the device/other-tab listeners — is `src/lib/theme.ts`,
 * started once at bootstrap by `initTheme()`, so the page follows the device on every screen,
 * not only on screens that render this hook.
 */

/**
 * Three values, because the menu needs all three and they are not interchangeable:
 *
 * * `preference` — what the student chose; what the menu ticks.
 * * `resolved` — what is painted right now; what the `Theme` icon shows.
 * * `system` — what the device asks for; what the `System` option would give if picked. It is not
 *   the same as `resolved` the moment an explicit choice overrides it, and the `System` row has to
 *   describe itself, not the screen.
 */
export function useTheme(): {
  preference: ThemePreference
  resolved: ResolvedTheme
  system: ResolvedTheme
  setPreference: (next: ThemePreference) => void
} {
  const preference = useSyncExternalStore(
    subscribeToTheme,
    readStoredPreference,
    // No DOM to ask on the server: the same default the inline script in index.html assumes.
    () => 'system' as ThemePreference,
  )
  const resolved = useSyncExternalStore(
    subscribeToTheme,
    () => resolveTheme(readStoredPreference()),
    () => 'light' as ResolvedTheme,
  )

  const system = useSyncExternalStore(subscribeToTheme, systemTheme, () => 'light' as ResolvedTheme)

  // Keeps `<html data-theme>` in step on first mount. The inline script has already written the
  // same value, so this is normally a no-op write — it matters when the app is mounted into a
  // document that script never ran in.
  useEffect(() => {
    applyTheme(resolved)
  }, [resolved])

  const setPreference = useCallback((next: ThemePreference) => {
    const before = resolveTheme(readStoredPreference())
    storePreference(next)
    // Only fade when the screen actually changes: Light → System on a light device repaints
    // nothing, and a cross-fade between two identical frames would just be a 250ms stall.
    if (resolveTheme(next) === before) refreshTheme()
    else withThemeTransition(refreshTheme)
  }, [])

  return { preference, resolved, system, setPreference }
}
