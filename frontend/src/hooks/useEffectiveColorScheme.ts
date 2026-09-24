import { useMediaQuery } from '@/hooks/useMediaQuery'

/**
 * The colour scheme the app is *actually* painted in right now.
 *
 * Read straight from `prefers-color-scheme`, because that is the whole of BYTAN's theming today:
 * `index.css` has one `@media (prefers-color-scheme: dark)` block and nothing in `src/` sets a
 * `data-theme` override. So this reports a fact about the browser — it is not a stored preference,
 * and there is nothing here that writes one (docs/design/account-menu.md, `Theme`).
 *
 * It updates live: the account menu's "Currently: Dark" line moves when the student flips their OS
 * theme with the menu open. When a real theme switcher lands, this is the hook it reads the
 * "system" branch from.
 */
export function useEffectiveColorScheme(): 'light' | 'dark' {
  return useMediaQuery('(prefers-color-scheme: dark)') ? 'dark' : 'light'
}
