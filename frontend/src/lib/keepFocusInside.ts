import type { KeyboardEvent as ReactKeyboardEvent } from 'react'

const FOCUSABLE =
  'button:not(:disabled):not([tabindex="-1"]), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)'

/** Wraps Tab and Shift+Tab inside the dialog, so the page behind it is not reachable by keyboard. */
export function keepFocusInside(event: ReactKeyboardEvent<HTMLElement>, root: HTMLElement) {
  const items = root.querySelectorAll<HTMLElement>(FOCUSABLE)
  const first = items[0]
  const last = items[items.length - 1]
  if (!first || !last) return
  const active = document.activeElement
  if (event.shiftKey && (active === first || active === root)) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && active === last) {
    event.preventDefault()
    first.focus()
  }
}
