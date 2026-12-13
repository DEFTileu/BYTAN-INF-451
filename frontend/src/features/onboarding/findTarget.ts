/**
 * The visible element for a step: the first of its space-separated names that is on screen. The
 * collapsed sidebar keeps an inert copy of each control, and the phone has its own.
 */
export function findTarget(names: string | undefined): HTMLElement | null {
  for (const name of names?.split(' ') ?? []) {
    const all = document.querySelectorAll<HTMLElement>(`[data-tour="${name}"], #${name}`)
    const shown = [...all].find((el) => !el.closest('[inert]') && el.getClientRects().length > 0)
    if (shown) return shown
  }
  return null
}
