/**
 * The theme preference: what the student chose, and what the app is therefore painted in.
 *
 * Two different things, deliberately named apart:
 *
 * * **preference** — `'light' | 'dark' | 'system'`, the stored choice. `'system'` is a real,
 *   persisted answer ("follow my device"), not the absence of one.
 * * **resolved** — `'light' | 'dark'`, what is actually on screen. Equal to the preference unless
 *   it is `'system'`, in which case it is read from `prefers-color-scheme` and follows it live.
 *
 * Only this module writes `data-theme` on `<html>`; `src/index.css` has the matching
 * `:root[data-theme='dark']` layer. Not React — the same code runs from the inline script in
 * `index.html` before the first paint, which is what stops a light flash before the bundle boots.
 */

export type ThemePreference = 'light' | 'dark' | 'system'
export type ResolvedTheme = 'light' | 'dark'

export const THEME_STORAGE_KEY = 'bytan.theme'

const PREFERENCES: readonly ThemePreference[] = ['light', 'dark', 'system']

const DARK_QUERY = '(prefers-color-scheme: dark)'

export function isThemePreference(value: unknown): value is ThemePreference {
  return typeof value === 'string' && (PREFERENCES as readonly string[]).includes(value)
}

/**
 * The stored choice, or `'system'` when there is none.
 *
 * Reads defensively: Safari in private mode throws on `localStorage` access rather than returning
 * null, and the key could hold anything a previous version or a curious student put there. Either
 * way the app must still render, so an unreadable or unrecognised value is simply "no preference".
 */
export function readStoredPreference(): ThemePreference {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY)
    return isThemePreference(stored) ? stored : 'system'
  } catch {
    return 'system'
  }
}

export function storePreference(preference: ThemePreference): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, preference)
  } catch {
    // Storage is unavailable or full. The choice still applies for this page — losing it on the
    // next load is a far better outcome than refusing to switch the theme at all.
  }
}

/** What `prefers-color-scheme` says right now. `'light'` where `matchMedia` is missing (jsdom). */
export function systemTheme(): ResolvedTheme {
  if (typeof window.matchMedia !== 'function') return 'light'
  return window.matchMedia(DARK_QUERY).matches ? 'dark' : 'light'
}

export function resolveTheme(preference: ThemePreference): ResolvedTheme {
  return preference === 'system' ? systemTheme() : preference
}

/**
 * Put the resolved theme on `<html>`.
 *
 * The attribute is always written, `light` included, rather than only being set for dark. An
 * explicit value means the DOM states which theme is in effect instead of leaving it implied by
 * the absence of an attribute — which is what a test, or anyone reading the element, has to work
 * from.
 */
export function applyTheme(resolved: ResolvedTheme): void {
  document.documentElement.setAttribute('data-theme', resolved)
}

/**
 * Run a theme change as one cross-fade of the whole page, rather than a hard cut.
 *
 * A View Transition snapshots the page, applies `update`, and fades between the two — one
 * compositor animation instead of transitioning `color`/`background` on every element, which would
 * restyle the whole tree for 250ms. Its timing lives in `src/index.css` (`::view-transition-*`).
 *
 * Skipped outright under `prefers-reduced-motion`, and where the API is missing the change simply
 * applies at once — the fade is a courtesy, never a precondition for switching.
 */
export function withThemeTransition(update: () => void): void {
  const reduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (reduced || typeof document.startViewTransition !== 'function') {
    update()
    return
  }
  document.startViewTransition(update)
}

/** Call an effect whenever the device's colour scheme changes. Returns the unsubscribe. */
export function subscribeToSystemTheme(onChange: () => void): () => void {
  if (typeof window.matchMedia !== 'function') return () => {}
  const list = window.matchMedia(DARK_QUERY)
  list.addEventListener('change', onChange)
  return () => list.removeEventListener('change', onChange)
}

/*
 * The live store: who is listening, and the two global listeners that keep the page painted.
 *
 * It lives here, not in `useTheme`, because following the device is the *page's* job, not a
 * component's. Attached from a hook, it only ran on screens that happened to mount a theme reader
 * (the account menu), so under `system` an OS switch to dark was ignored on `/login`, `/register`,
 * `/profile` and `/settings` — which the old `@media` CSS had followed everywhere. `initTheme()`
 * runs once at bootstrap (`main.tsx`); `subscribeToTheme` goes through the same guard, so the
 * listeners are attached exactly once whichever runs first.
 */

const themeListeners = new Set<() => void>()
let globalsAttached = false

/** Repaint from whatever is stored now, then tell every subscriber to re-read. */
export function refreshTheme(): void {
  applyTheme(resolveTheme(readStoredPreference()))
  themeListeners.forEach((listener) => listener())
}

/**
 * Paint the stored theme and start following the device and other tabs. Idempotent: a second call
 * attaches nothing.
 */
export function initTheme(): void {
  if (globalsAttached) return
  globalsAttached = true
  // The device's scheme only changes what is painted while the preference is `'system'`, but
  // listening unconditionally means switching back to it is already correct.
  subscribeToSystemTheme(refreshTheme)
  // Fires in the *other* tabs when one of them writes — never in the tab that did.
  window.addEventListener('storage', refreshTheme)
  applyTheme(resolveTheme(readStoredPreference()))
}

/** For `useSyncExternalStore`: be told when the preference or the painted theme may have changed. */
export function subscribeToTheme(listener: () => void): () => void {
  initTheme()
  themeListeners.add(listener)
  return () => {
    themeListeners.delete(listener)
  }
}
