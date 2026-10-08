import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, MemoryRouter, Route, Routes, useSearchParams } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AccountMenu } from '@/components/AccountMenu'

const EMAIL = 'student@sdu.edu.kz'
const CREATED_AT = '2026-01-14T09:30:00Z'

/**
 * Stands in for `ProfileDialogHost`: names the panel the URL asks for, so a test can see that
 * `Profile` or `Settings` opened it without mounting the dialog and everything it fetches.
 */
function PanelProbe() {
  const [params] = useSearchParams()
  const panel = params.get('panel')
  if (panel === 'profile') return <h1>Profile page</h1>
  if (panel === 'settings') return <h1>Settings page</h1>
  return null
}

/**
 * `Profile` and `Settings` are real `<Link>`s — search-only ones that open the profile dialog over
 * the current screen — so the menu needs a router in scope.
 */
function renderMenu({ isLoggingOut = false, onLogout = vi.fn(), isAdmin = false } = {}) {
  render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route
          path="/"
          element={
            <>
              <AccountMenu
                trigger="navbar"
                email={EMAIL}
                createdAt={CREATED_AT}
                onLogout={onLogout}
                isLoggingOut={isLoggingOut}
                isAdmin={isAdmin}
              />
              <PanelProbe />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  )
  return { onLogout }
}

/**
 * A second route element carrying a link *outside* the menu, for the route-change close. It is
 * activated by keyboard on purpose: clicking it would be an outside pointer event, which is a
 * different dismissal path with a different focus rule.
 */
function renderMenuWithSibling() {
  render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route
          path="/"
          element={
            <>
              <AccountMenu
                trigger="navbar"
                email={EMAIL}
                createdAt={CREATED_AT}
                onLogout={vi.fn()}
              />
              <Link to="/profile">Elsewhere</Link>
            </>
          }
        />
        <Route path="/profile" element={<h1>Profile page</h1>} />
      </Routes>
    </MemoryRouter>,
  )
}

/** The assistant sidebar's variant: a different trigger, a different anchor, a narrower panel. */
function renderWorkspaceMenu() {
  render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route
          path="/"
          element={
            <AccountMenu
              trigger="workspace"
              email={EMAIL}
              createdAt={CREATED_AT}
              onLogout={vi.fn()}
            />
          }
        />
        <Route path="/profile" element={<h1>Profile page</h1>} />
      </Routes>
    </MemoryRouter>,
  )
}

function getTrigger() {
  return screen.getByRole('button', { name: /Your account/ })
}

/** Renders the navbar variant and opens it — the starting point of most of these tests. */
async function openMenu(options?: Parameters<typeof renderMenu>[0]) {
  const user = userEvent.setup()
  renderMenu(options)
  await user.click(getTrigger())
  return user
}

/**
 * Replaces jsdom's (absent) `matchMedia` for one test.
 *
 * `desktop` drives the `min-width` query that decides flyout vs inline disclosure — which changes
 * the markup, not just the styling — and `dark` drives `prefers-color-scheme`.
 */
function stubMatchMedia({ desktop = false, dark = false } = {}) {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        matches: query.includes('min-width') ? desktop : query.includes('dark') ? dark : false,
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList,
  )
}

describe('AccountMenu', () => {
  it.each(['Synthetic Student', null, ' '])(
    'uses the real workspace name with email fallback (%s)',
    (fullName) => {
      render(
        <MemoryRouter>
          <AccountMenu
            trigger="workspace"
            email={EMAIL}
            fullName={fullName}
            createdAt={CREATED_AT}
            onLogout={vi.fn()}
          />
        </MemoryRouter>,
      )
      const trigger = screen.getByRole('button', { name: /Your account/ })
      expect(trigger).toHaveTextContent(fullName?.trim() || EMAIL)
      expect(trigger).toHaveTextContent(EMAIL)
      expect(trigger).not.toHaveTextContent('Your account')
    },
  )
  beforeEach(() => {
    // The theme store reads `localStorage` and writes `<html data-theme>`, and both outlive a
    // single test in the same file. Reset them, or one test's choice becomes the next one's
    // starting state.
    window.localStorage.clear()
    document.documentElement.removeAttribute('data-theme')
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })
  it('lists Admin only for an admin', async () => {
    await openMenu({ isAdmin: true })
    expect(screen.getByRole('menuitem', { name: 'Admin' })).toHaveAttribute('href', '/?panel=admin')
  })

  it('hides Admin from a student', async () => {
    await openMenu()
    expect(screen.queryByRole('menuitem', { name: 'Admin' })).not.toBeInTheDocument()
  })

  it('closed by default: the trigger carries the email and no panel exists', () => {
    renderMenu()

    const trigger = getTrigger()
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu')
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByText(EMAIL)).toBeInTheDocument()
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('open: shows the account header and the four items, Profile first', async () => {
    await openMenu()

    const menu = screen.getByRole('menu')
    expect(getTrigger()).toHaveAttribute('aria-expanded', 'true')
    // The email heads the panel, and the one other real field says when the account was made.
    expect(within(menu).getByText('Account created 14 January 2026')).toBeInTheDocument()
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => item.textContent),
    ).toEqual(['Profile', 'Settings', 'Theme', expect.stringContaining('Log out')])
  })

  it('opened by the mouse, it hides the focus ring until the first key press', async () => {
    const user = userEvent.setup()
    renderMenu()

    await user.click(getTrigger())
    const menu = screen.getByRole('menu')
    // Focus is there for the keyboard's sake — just not drawn as if the student had chosen it.
    expect(screen.getByRole('menuitem', { name: 'Profile' })).toHaveFocus()
    expect(menu).toHaveAttribute('data-pointer-opened')

    await user.keyboard('{ArrowDown}')
    expect(menu).not.toHaveAttribute('data-pointer-opened')
  })

  it('a key pressed inside the Theme submenu brings the ring back too', async () => {
    const user = userEvent.setup()
    renderMenu()

    await user.click(getTrigger())
    await user.click(screen.getByRole('menuitem', { name: 'Theme' }))
    expect(screen.getAllByRole('menu')[0]).toHaveAttribute('data-pointer-opened')

    // The submenu stops these keys from bubbling; the panel still has to hear them.
    await user.keyboard('{ArrowDown}')
    expect(screen.getAllByRole('menu')[0]).not.toHaveAttribute('data-pointer-opened')
  })

  it('opened with ArrowDown on the trigger, the ring shows at once', async () => {
    const user = userEvent.setup()
    renderMenu()

    getTrigger().focus()
    await user.keyboard('{ArrowDown}')

    expect(screen.getByRole('menu')).not.toHaveAttribute('data-pointer-opened')
  })

  it('opened from the keyboard, the ring shows at once', async () => {
    const user = userEvent.setup()
    renderMenu()

    getTrigger().focus()
    await user.keyboard('{Enter}')

    expect(screen.getByRole('menuitem', { name: 'Profile' })).toHaveFocus()
    expect(screen.getByRole('menu')).not.toHaveAttribute('data-pointer-opened')
  })

  it('opens on click with focus on Profile, and on ArrowUp with focus on Log out', async () => {
    const user = userEvent.setup()
    renderMenu()

    await user.click(getTrigger())
    expect(screen.getByRole('menuitem', { name: 'Profile' })).toHaveFocus()

    await user.keyboard('{Escape}')
    getTrigger().focus()
    await user.keyboard('{ArrowUp}')
    expect(screen.getByRole('menuitem', { name: 'Log out' })).toHaveFocus()
  })

  /**
   * The regression the suite missed: the panel is `visibility: hidden` until it has been measured,
   * and a browser refuses focus to a hidden element — so the menu opened with focus stranded on the
   * trigger and every key in the panel's handler was unreachable. jsdom focuses hidden elements
   * happily, so `toHaveFocus()` alone cannot see this. These two tests cover both halves: that
   * focus is only moved once the panel can accept it, and that the trigger keeps the menu operable
   * for as long as focus is still on it.
   */
  it('moves focus into the panel only once the panel is visible, and without scrolling', async () => {
    const realFocus = HTMLElement.prototype.focus
    const focusCalls: { visibility: string; preventScroll: boolean }[] = []
    const spy = vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(function (
      this: HTMLElement,
      options?: FocusOptions,
    ) {
      const panel = this.closest('[role="menu"]')
      if (panel instanceof HTMLElement) {
        focusCalls.push({
          visibility: panel.style.visibility || 'visible',
          // `preventScroll` is not a detail: the browser's scroll-into-view fires a scroll
          // event, and this menu dismisses itself on any ancestor scroll. jsdom neither scrolls
          // nor refuses focus to a hidden element, so both halves have to be asserted here.
          preventScroll: options?.preventScroll === true,
        })
      }
      realFocus.call(this, options)
    })

    try {
      const user = userEvent.setup()
      renderMenu()

      await user.click(getTrigger())

      expect(focusCalls).toEqual([{ visibility: 'visible', preventScroll: true }])
      expect(screen.getByRole('menuitem', { name: 'Profile' })).toHaveFocus()
    } finally {
      spy.mockRestore()
    }
  })

  it('stays keyboard-operable while focus is still on the trigger', async () => {
    const user = userEvent.setup()
    renderMenu()
    await user.click(getTrigger())

    // The state WAI-ARIA allows after a pointer open, and the one a browser lands in whenever the
    // panel cannot take focus: menu open, focus on the trigger. Every key must still work.
    getTrigger().focus()
    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('menuitem', { name: 'Profile' })).toHaveFocus()

    getTrigger().focus()
    await user.keyboard('{ArrowUp}')
    expect(screen.getByRole('menuitem', { name: 'Log out' })).toHaveFocus()

    getTrigger().focus()
    await user.keyboard('{End}')
    expect(screen.getByRole('menuitem', { name: 'Log out' })).toHaveFocus()

    getTrigger().focus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(getTrigger()).toHaveFocus()
  })

  it('arrow keys move through every item, Settings included, and wrap at both ends', async () => {
    const user = await openMenu()

    await user.keyboard('{ArrowDown}')
    // Settings is a live link now, so it takes focus in its turn.
    expect(screen.getByRole('menuitem', { name: 'Settings' })).toHaveFocus()

    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('menuitem', { name: 'Theme' })).toHaveFocus()

    await user.keyboard('{ArrowDown}{ArrowDown}')
    expect(screen.getByRole('menuitem', { name: 'Profile' })).toHaveFocus()

    await user.keyboard('{ArrowUp}')
    expect(screen.getByRole('menuitem', { name: 'Log out' })).toHaveFocus()

    await user.keyboard('{Home}')
    expect(screen.getByRole('menuitem', { name: 'Profile' })).toHaveFocus()

    await user.keyboard('{End}')
    expect(screen.getByRole('menuitem', { name: 'Log out' })).toHaveFocus()
  })

  it('Escape closes the menu and returns focus to the trigger', async () => {
    const user = await openMenu()

    await user.keyboard('{Escape}')

    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(getTrigger()).toHaveFocus()
    expect(getTrigger()).toHaveAttribute('aria-expanded', 'false')
  })

  it('a click outside closes it and returns focus to the trigger', async () => {
    const user = await openMenu()

    await user.click(document.body)

    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(getTrigger()).toHaveFocus()
  })

  it('Tab and Shift+Tab close the menu — it is a single tab stop', async () => {
    const user = await openMenu()
    await user.keyboard('{Tab}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()

    await user.click(getTrigger())
    await user.keyboard('{Shift>}{Tab}{/Shift}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('a scroll of an ancestor closes it, but a scroll of the panel itself does not', async () => {
    await openMenu()
    const panel = screen.getByRole('menu')

    // Below `sm` the panel scrolls itself when it is taller than the viewport. That is not the
    // page moving under it, so it must survive.
    fireEvent.scroll(panel)
    expect(screen.getByRole('menu')).toBeInTheDocument()

    fireEvent.scroll(window)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(getTrigger()).toHaveFocus()
  })

  it('a viewport resize closes it — the panel is measured once and does not follow', async () => {
    await openMenu()

    fireEvent.resize(window)

    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(getTrigger()).toHaveFocus()
  })

  it('a route change closes it and deliberately does not return focus', async () => {
    const user = userEvent.setup()
    renderMenuWithSibling()
    await user.click(getTrigger())

    // Activated from the keyboard so this is a pure navigation, not an outside click.
    screen.getByRole('link', { name: 'Elsewhere' }).focus()
    await user.keyboard('{Enter}')

    expect(await screen.findByRole('heading', { name: 'Profile page' })).toBeInTheDocument()
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    // Focus belongs to the page that was just loaded, not to a trigger that no longer exists.
    expect(screen.queryByRole('button', { name: /Your account/ })).not.toBeInTheDocument()
  })

  it('Settings is a live link to the settings tab, with no disabled reason, and opens it', async () => {
    const user = await openMenu()

    const settings = screen.getByRole('menuitem', { name: 'Settings' })
    expect(settings).not.toHaveAttribute('aria-disabled')
    // Search-only: it keeps the current path, so the screen underneath stays mounted.
    expect(settings).toHaveAttribute('href', '/?panel=settings')
    expect(settings).not.toHaveTextContent('No settings to change yet')

    await user.click(settings)

    expect(await screen.findByRole('heading', { name: 'Settings page' })).toBeInTheDocument()
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('Settings is reachable by keyboard: ArrowDown then Enter opens the settings tab', async () => {
    const user = await openMenu()

    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('menuitem', { name: 'Settings' })).toHaveFocus()
    await user.keyboard('{Enter}')

    expect(await screen.findByRole('heading', { name: 'Settings page' })).toBeInTheDocument()
  })

  it('Profile opens the profile tab and the menu closes with it', async () => {
    const user = await openMenu()

    await user.click(screen.getByRole('menuitem', { name: 'Profile' }))

    expect(await screen.findByRole('heading', { name: 'Profile page' })).toBeInTheDocument()
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  describe('the Theme submenu', () => {
    it('offers three choices and ticks System, which is the default', async () => {
      const user = await openMenu()

      await user.click(screen.getByRole('menuitem', { name: 'Theme' }))

      const theme = screen.getByRole('menuitem', { name: 'Theme' })
      expect(theme).toHaveAttribute('aria-expanded', 'true')
      const submenu = screen.getByRole('menu', { name: 'Theme' })

      // Order is part of the design: the two explicit choices, then the one that defers.
      const labels = within(submenu)
        .getAllByRole('menuitemradio')
        .map((option) => option.textContent ?? '')
      expect(labels).toHaveLength(3)
      expect(labels[0]).toMatch(/^Light/)
      expect(labels[1]).toMatch(/^Dark/)
      expect(labels[2]).toMatch(/^System/)
      // Nothing is stored, so the student has not chosen — System is the standing answer, not the
      // absence of one, and it is ticked rather than leaving all three blank.
      expect(within(submenu).getByRole('menuitemradio', { name: /^System/ })).toHaveAttribute(
        'aria-checked',
        'true',
      )
      for (const name of ['Light', 'Dark']) {
        const option = within(submenu).getByRole('menuitemradio', { name: new RegExp(`^${name}`) })
        expect(option).toHaveAttribute('aria-checked', 'false')
        // The point of this whole change: these are live controls now.
        expect(option).not.toHaveAttribute('aria-disabled', 'true')
      }
    })

    it('System says which theme it currently resolves to', async () => {
      const user = await openMenu()

      await user.click(screen.getByRole('menuitem', { name: 'Theme' }))

      // The default stub answers "no" to every query, so this is the light branch; the desktop
      // block below drives the dark one.
      expect(
        within(screen.getByRole('menu', { name: 'Theme' })).getByRole('menuitemradio', {
          name: /^System/,
        }),
      ).toHaveTextContent('Follows your device · currently light')
    })

    it('choosing Dark paints the document, stores it, and moves the tick', async () => {
      const user = await openMenu()

      await user.click(screen.getByRole('menuitem', { name: 'Theme' }))
      await user.click(
        within(screen.getByRole('menu', { name: 'Theme' })).getByRole('menuitemradio', {
          name: /^Dark/,
        }),
      )

      expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
      expect(window.localStorage.getItem('bytan.theme')).toBe('dark')

      // The submenu stays open so the change is visible under it, and the tick has moved.
      const submenu = screen.getByRole('menu', { name: 'Theme' })
      expect(within(submenu).getByRole('menuitemradio', { name: /^Dark/ })).toHaveAttribute(
        'aria-checked',
        'true',
      )
      expect(within(submenu).getByRole('menuitemradio', { name: /^System/ })).toHaveAttribute(
        'aria-checked',
        'false',
      )
    })

    it('System reports what the device would give, not what is currently painted', async () => {
      // The row describes the option, not the screen. With Light chosen on a dark-set laptop the
      // screen is light while System still means dark — reporting "currently light" there would
      // misdescribe the very choice the student is deciding about.
      window.localStorage.setItem('bytan.theme', 'light')
      stubMatchMedia({ dark: true })
      const user = await openMenu()

      await user.click(screen.getByRole('menuitem', { name: 'Theme' }))

      expect(document.documentElement).toHaveAttribute('data-theme', 'light')
      expect(
        within(screen.getByRole('menu', { name: 'Theme' })).getByRole('menuitemradio', {
          name: /^System/,
        }),
      ).toHaveTextContent('Follows your device · currently dark')
    })

    it('choosing Light paints light even when the device prefers dark', async () => {
      stubMatchMedia({ dark: true })
      const user = await openMenu()

      await user.click(screen.getByRole('menuitem', { name: 'Theme' }))
      await user.click(
        within(screen.getByRole('menu', { name: 'Theme' })).getByRole('menuitemradio', {
          name: /^Light/,
        }),
      )

      // An explicit choice overrides the device — that is the whole reason it is a choice.
      expect(document.documentElement).toHaveAttribute('data-theme', 'light')
      expect(window.localStorage.getItem('bytan.theme')).toBe('light')
    })

    it('going back to System hands control to the device again', async () => {
      window.localStorage.setItem('bytan.theme', 'light')
      stubMatchMedia({ dark: true })
      const user = await openMenu()

      await user.click(screen.getByRole('menuitem', { name: 'Theme' }))
      await user.click(
        within(screen.getByRole('menu', { name: 'Theme' })).getByRole('menuitemradio', {
          name: /^System/,
        }),
      )

      expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
      expect(window.localStorage.getItem('bytan.theme')).toBe('system')
    })

    it('a stored preference is honoured on first render', async () => {
      window.localStorage.setItem('bytan.theme', 'dark')
      const user = await openMenu()

      await user.click(screen.getByRole('menuitem', { name: 'Theme' }))

      expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
      expect(
        within(screen.getByRole('menu', { name: 'Theme' })).getByRole('menuitemradio', {
          name: /^Dark/,
        }),
      ).toHaveAttribute('aria-checked', 'true')
    })

    it('unreadable storage falls back to System rather than failing to render', async () => {
      // Safari in private mode throws on localStorage rather than returning null.
      vi.spyOn(window.localStorage, 'getItem').mockImplementation(() => {
        throw new Error('storage disabled')
      })
      const user = await openMenu()

      await user.click(screen.getByRole('menuitem', { name: 'Theme' }))

      expect(
        within(screen.getByRole('menu', { name: 'Theme' })).getByRole('menuitemradio', {
          name: /^System/,
        }),
      ).toHaveAttribute('aria-checked', 'true')
    })

    it('arrow keys walk the three choices, and ArrowLeft returns to Theme', async () => {
      const user = await openMenu()

      // Profile → Settings → Theme: Settings is a live item now, so Theme is two steps down.
      await user.keyboard('{ArrowDown}{ArrowDown}{ArrowRight}')

      const submenu = screen.getByRole('menu', { name: 'Theme' })
      expect(within(submenu).getByRole('menuitemradio', { name: /^Light/ })).toHaveFocus()

      await user.keyboard('{ArrowDown}')
      expect(within(submenu).getByRole('menuitemradio', { name: /^Dark/ })).toHaveFocus()
      await user.keyboard('{ArrowDown}')
      expect(within(submenu).getByRole('menuitemradio', { name: /^System/ })).toHaveFocus()

      await user.keyboard('{ArrowLeft}')
      expect(screen.getByRole('menuitem', { name: 'Theme' })).toHaveFocus()
      // Only the submenu closed — the account menu itself is still open.
      expect(screen.getByRole('menu')).toBeInTheDocument()
      expect(screen.queryByRole('menu', { name: 'Theme' })).not.toBeInTheDocument()
    })

    it('a theme can be chosen by keyboard alone', async () => {
      const user = await openMenu()

      await user.keyboard('{ArrowDown}{ArrowDown}{ArrowRight}{ArrowDown}{Enter}')

      expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
      expect(window.localStorage.getItem('bytan.theme')).toBe('dark')
    })

    it('Escape in the submenu closes only the submenu', async () => {
      const user = await openMenu()

      await user.keyboard('{ArrowDown}{ArrowDown}{ArrowRight}{Escape}')

      expect(screen.queryByRole('menu', { name: 'Theme' })).not.toBeInTheDocument()
      expect(screen.getByRole('menuitem', { name: 'Theme' })).toHaveFocus()
    })
  })

  /**
   * Everything above runs on the mobile branch, because the `matchMedia` stub answers "no" to
   * every query. That is how two browser-only bugs survived a green suite: at `sm` and up the
   * theme submenu is a hover-driven flyout instead of an inline disclosure, and none of that code
   * had ever executed in a test.
   */
  describe('at desktop width, with a dark device theme', () => {
    beforeEach(() => {
      stubMatchMedia({ desktop: true, dark: true })
    })

    it('reports the dark device theme it is actually painted in', async () => {
      const user = await openMenu()

      await user.click(screen.getByRole('menuitem', { name: 'Theme' }))

      expect(
        within(screen.getByRole('menu', { name: 'Theme' })).getByRole('menuitemradio', {
          name: /^System/,
        }),
      ).toHaveTextContent('Follows your device · currently dark')
      expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
    })

    it('opens the flyout on hover, without moving focus', async () => {
      const user = await openMenu()
      const theme = screen.getByRole('menuitem', { name: 'Theme' })

      await user.pointer({ target: theme })

      await waitFor(() => expect(screen.getByRole('menu', { name: 'Theme' })).toBeInTheDocument())
      // Hover shows; it never steals the keyboard's place in the menu.
      expect(screen.getByRole('menuitem', { name: 'Profile' })).toHaveFocus()
    })

    it('a click pins the submenu: the pointer wandering off does not close it', async () => {
      const user = await openMenu()
      const theme = screen.getByRole('menuitem', { name: 'Theme' })

      // Hover opens it first; the click on the item then means "keep this", not "close it again".
      await user.hover(theme)
      await waitFor(() => expect(screen.getByRole('menu', { name: 'Theme' })).toBeInTheDocument())
      await user.click(theme)
      expect(screen.getByRole('menu', { name: 'Theme' })).toBeInTheDocument()
      // Pinning is a commitment, so focus moves into the submenu as a click-open would.
      expect(
        within(screen.getByRole('menu', { name: 'Theme' })).getByRole('menuitemradio', {
          name: /^Light/,
        }),
      ).toHaveFocus()

      await user.pointer({ target: screen.getByRole('menuitem', { name: 'Profile' }) })
      await new Promise((resolve) => setTimeout(resolve, 250))
      expect(screen.getByRole('menu', { name: 'Theme' })).toBeInTheDocument()

      // A second click on the item is the deliberate close.
      await user.click(theme)
      expect(screen.queryByRole('menu', { name: 'Theme' })).not.toBeInTheDocument()
    })

    it('picking a theme keeps the submenu open, so a second pick needs no reopening', async () => {
      const user = await openMenu()
      // Opened by hover only — nothing pinned it yet. This is the original bug's path.
      await user.hover(screen.getByRole('menuitem', { name: 'Theme' }))
      await waitFor(() => expect(screen.getByRole('menu', { name: 'Theme' })).toBeInTheDocument())
      const sub = () => within(screen.getByRole('menu', { name: 'Theme' }))

      await user.click(sub().getByRole('menuitemradio', { name: /^Dark/ }))
      // The theme cross-fade can move the pointer "off" the submenu; the pick itself pinned it.
      await user.pointer({ target: screen.getByRole('menuitem', { name: 'Profile' }) })
      await new Promise((resolve) => setTimeout(resolve, 250))

      await user.click(sub().getByRole('menuitemradio', { name: /^Light/ }))
      expect(document.documentElement).toHaveAttribute('data-theme', 'light')
    })

    it('hovering away from a keyboard-opened submenu never strands focus on <body>', async () => {
      const user = await openMenu()
      const theme = screen.getByRole('menuitem', { name: 'Theme' })

      // Keyboard-opened, so focus is inside the submenu but nothing pinned it…
      await user.pointer({ target: theme })
      theme.focus()
      await user.keyboard('{ArrowRight}')
      const firstChoice = within(screen.getByRole('menu', { name: 'Theme' })).getByRole(
        'menuitemradio',
        { name: /^Light/ },
      )
      expect(firstChoice).toHaveFocus()

      // …and now the pointer wanders off it. Unmounting the submenu under the focused element
      // dropped focus to <body>, from where neither the portalled panel nor the trigger receives a
      // key: the whole menu became keyboard-dead until you clicked outside it.
      await user.pointer({ target: screen.getByRole('menuitem', { name: 'Profile' }) })

      await waitFor(() =>
        expect(screen.queryByRole('menu', { name: 'Theme' })).not.toBeInTheDocument(),
      )
      expect(theme).toHaveFocus()
      expect(document.body).not.toHaveFocus()
    })

    it('opens by touch and stays open', async () => {
      const user = await openMenu()

      // A touch pointer fires enter → down → up → leave → click, because the finger stops existing
      // at lift-off. Unguarded, the leave armed a close timer that shut the submenu 150ms after
      // the tap opened it — so it could not be opened by touch at all above `sm`.
      await user.pointer({
        keys: '[TouchA]',
        target: screen.getByRole('menuitem', { name: 'Theme' }),
      })

      const submenu = await screen.findByRole('menu', { name: 'Theme' })
      await new Promise((resolve) => setTimeout(resolve, 250))
      expect(submenu).toBeInTheDocument()
      expect(screen.getByRole('menu', { name: 'Theme' })).toBeInTheDocument()
    })
  })

  describe('Log out', () => {
    it('calls onLogout without closing the menu', async () => {
      const onLogout = vi.fn()
      const user = await openMenu({ onLogout })

      await user.click(screen.getByRole('menuitem', { name: 'Log out' }))

      expect(onLogout).toHaveBeenCalledTimes(1)
      // Closing here would leave the student on a screen with no feedback at all.
      expect(screen.getByRole('menu')).toBeInTheDocument()
    })

    it('in flight: announces itself and makes every other item inert', async () => {
      const user = await openMenu({ isLoggingOut: true })

      const loggingOut = screen.getByRole('menuitem', { name: 'Logging out…' })
      expect(loggingOut).toHaveAttribute('aria-busy', 'true')
      expect(loggingOut).not.toHaveAttribute('aria-disabled')

      // The session is already gone client-side, so navigating to Profile mid-flight is meaningless.
      const profile = screen.getByRole('menuitem', { name: 'Profile' })
      expect(profile).toHaveAttribute('aria-disabled', 'true')
      expect(screen.getByRole('menuitem', { name: 'Theme' })).toHaveAttribute(
        'aria-disabled',
        'true',
      )

      await user.click(profile)
      expect(screen.queryByRole('heading', { name: 'Profile page' })).not.toBeInTheDocument()
    })
  })

  it('the workspace trigger is a button whose menu still reaches the profile', async () => {
    const user = userEvent.setup()
    renderWorkspaceMenu()

    // The row stopped being a `<Link to="/profile">` and became the menu's trigger.
    expect(screen.queryByRole('link', { name: /Your account/ })).not.toBeInTheDocument()
    await user.click(getTrigger())

    expect(screen.getByRole('menuitem', { name: 'Profile' })).toHaveAttribute(
      'href',
      '/?panel=profile',
    )
  })

  /**
   * BYTAN-56. The two surfaces get two panel widths, and the width is the whole point of the
   * change, so it needs a test — but jsdom applies no Tailwind stylesheet, so a computed
   * `getBoundingClientRect()` here would be 0 whatever the class says. The class is therefore the
   * only handle, and asserting on it is asserting on the one thing this change decides. The real
   * geometry — panel right edge inside the rail's — is verified in a browser, which is where a
   * layout claim belongs.
   */
  describe('panel width per surface', () => {
    it('the workspace panel is 16rem, so it fits inside the 18rem history rail', async () => {
      const user = userEvent.setup()
      renderWorkspaceMenu()
      await user.click(getTrigger())

      const panel = screen.getByRole('menu')
      expect(panel.className).toContain('sm:w-64')
      expect(panel.className).not.toContain('sm:w-72')
    })

    it('the navbar panel stays 18rem — a header trigger has nothing to overhang', async () => {
      await openMenu()

      const panel = screen.getByRole('menu')
      expect(panel.className).toContain('sm:w-72')
      expect(panel.className).not.toContain('sm:w-64')
    })

    it('below `sm` neither width applies — the panel is the foreground surface', async () => {
      const user = userEvent.setup()
      renderWorkspaceMenu()
      await user.click(getTrigger())

      // The mobile width is unconditional and unchanged by BYTAN-56: full viewport minus the 8px
      // gutters, capped at 20rem, which is wider than either desktop panel on purpose.
      expect(screen.getByRole('menu').className).toContain('w-[min(calc(100vw-1rem),20rem)]')
    })
  })
})
