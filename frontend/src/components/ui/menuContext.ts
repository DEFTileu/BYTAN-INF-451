import { createContext, useContext } from 'react'

export interface MenuContextValue {
  /**
   * Closes the panel. `focusTrigger` is true everywhere except a route change: after `Profile` the
   * student is on a new page and focus belongs to that page, not to a trigger that may be gone.
   */
  close: (focusTrigger: boolean) => void
  /** Closes any open submenu — the parent's arrow keys take navigation back. */
  closeSubmenus: () => void
  /** A submenu tells the panel how to close it. Returns its own unregister. */
  registerSubmenu: (close: () => void) => () => void
  /** Below `sm` a submenu is an inline disclosure: a flyout at 360px has nowhere to fly. */
  inline: boolean
  /** An action started from this menu is in flight, so every other item is inert. */
  busy: boolean
}

/**
 * Split out of `Menu.tsx` so that file exports only components — React Fast Refresh warns about a
 * module that exports both (same reason as `features/auth/authContext.ts`).
 */
export const MenuContext = createContext<MenuContextValue | null>(null)

export function useMenuContext(): MenuContextValue {
  const context = useContext(MenuContext)
  if (!context) {
    throw new Error('Menu items must be rendered inside a <Menu>')
  }
  return context
}
