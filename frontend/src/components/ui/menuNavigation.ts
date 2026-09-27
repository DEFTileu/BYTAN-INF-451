/**
 * The arrow-key model shared by a menu and its submenus (docs/design/account-menu.md,
 * "Interaction contract").
 *
 * Split out of `Menu.tsx` so the panel and the submenu run the *same* traversal with one switch —
 * the submenu's only difference is that it includes disabled items, because a student has to be
 * able to reach `Light` to hear why it is unavailable. Two copies of this would drift on the first
 * change.
 *
 * Focus is read from and written to the DOM rather than mirrored in state: the items are the
 * source of truth for what is focusable, and `aria-disabled` can change between keystrokes (every
 * item goes inert while logout is in flight).
 */

const MENU_ITEM_SELECTOR = '[role="menuitem"],[role="menuitemradio"]'

/**
 * The items belonging to `menu` itself — not those of a submenu nested inside it, which is its own
 * `role="menu"` and runs its own traversal.
 */
export function menuItems(
  menu: HTMLElement | null,
  { includeDisabled = false }: { includeDisabled?: boolean } = {},
): HTMLElement[] {
  if (!menu) return []
  return Array.from(menu.querySelectorAll<HTMLElement>(MENU_ITEM_SELECTOR))
    .filter((item) => item.closest('[role="menu"]') === menu)
    .filter((item) => includeDisabled || item.getAttribute('aria-disabled') !== 'true')
}

/**
 * Moves focus for ArrowDown/ArrowUp (wrapping at both ends) and Home/End.
 *
 * Returns whether the key was consumed, so the caller can `preventDefault()` only then and leave
 * every other key to the browser.
 */
export function moveMenuFocus(key: string, items: HTMLElement[], active: Element | null): boolean {
  if (items.length === 0) return false
  // -1 when focus is on the panel itself (a click landed on the header) — ArrowDown then starts at
  // the top and ArrowUp at the bottom, which is what the trigger's own two keys already do.
  const current = active instanceof HTMLElement ? items.indexOf(active) : -1

  let next: number
  switch (key) {
    case 'ArrowDown':
      next = current < 0 ? 0 : (current + 1) % items.length
      break
    case 'ArrowUp':
      next = current < 0 ? items.length - 1 : (current - 1 + items.length) % items.length
      break
    case 'Home':
      next = 0
      break
    case 'End':
      next = items.length - 1
      break
    default:
      return false
  }

  items[next]?.focus()
  return true
}
