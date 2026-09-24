import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AccountMenu } from '@/components/AccountMenu'

const EMAIL = 'student@sdu.edu.kz'
const CREATED_AT = '2026-01-14T09:30:00Z'

/**
 * `Profile` is a real `<Link>`, so the menu needs a router — and a `/profile` route, because the
 * spec's dismissal rule for a route change is part of what this component promises.
 */
function renderMenu({ isLoggingOut = false, onLogout = vi.fn() } = {}) {
  render(
    <MemoryRouter initialEntries={['/assistant']}>
      <Routes>
        <Route
          path="/assistant"
          element={
            <AccountMenu
              trigger="navbar"
              email={EMAIL}
              createdAt={CREATED_AT}
              onLogout={onLogout}
              isLoggingOut={isLoggingOut}
            />
          }
        />
        <Route path="/profile" element={<h1>Profile page</h1>} />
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
    <MemoryRouter initialEntries={['/assistant']}>
      <Routes>
        <Route
          path="/assistant"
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

describe('AccountMenu', () => {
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
    ).toEqual([
      'Profile',
      'SettingsNo settings to change yet',
      'Theme',
      expect.stringContaining('Log out'),
    ])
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

  it('arrow keys skip the disabled Settings row, and wrap at both ends', async () => {
    const user = await openMenu()

    await user.keyboard('{ArrowDown}')
    // Settings is aria-disabled, so Theme is next.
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

  it('Settings is disabled, says why in its own text, and is not activatable', async () => {
    const user = await openMenu()

    const settings = screen.getByRole('menuitem', { name: /Settings/ })
    expect(settings).toHaveAttribute('aria-disabled', 'true')
    // The reason is part of the item, not a tooltip — so it is announced with the row.
    expect(settings).toHaveTextContent('No settings to change yet')

    await user.click(settings)
    expect(screen.getByRole('menu')).toBeInTheDocument()
  })

  it('Profile navigates and the menu closes with it', async () => {
    const user = await openMenu()

    await user.click(screen.getByRole('menuitem', { name: 'Profile' }))

    expect(await screen.findByRole('heading', { name: 'Profile page' })).toBeInTheDocument()
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  describe('the Theme submenu', () => {
    it('reports the effective scheme and marks the alternatives unavailable', async () => {
      const user = await openMenu()

      await user.click(screen.getByRole('menuitem', { name: 'Theme' }))

      const theme = screen.getByRole('menuitem', { name: 'Theme' })
      expect(theme).toHaveAttribute('aria-expanded', 'true')
      const submenu = screen.getByRole('menu', { name: 'Theme' })

      const following = within(submenu).getByRole('menuitemradio', {
        name: /Following your device/,
      })
      expect(following).toHaveAttribute('aria-checked', 'true')
      // The default stub answers "no" to every query, so this is the light branch; the desktop
      // block below drives the dark one.
      expect(following).toHaveTextContent('Currently: Light')

      for (const name of ['Light', 'Dark']) {
        const option = within(submenu).getByRole('menuitemradio', { name: new RegExp(`^${name}`) })
        expect(option).toHaveAttribute('aria-checked', 'false')
        expect(option).toHaveAttribute('aria-disabled', 'true')
        expect(option).toHaveTextContent('Not available yet — BYTAN follows your device setting')
      }
    })

    it('arrow keys reach the disabled options too, and ArrowLeft returns to Theme', async () => {
      const user = await openMenu()

      await user.keyboard('{ArrowDown}{ArrowRight}')

      const submenu = screen.getByRole('menu', { name: 'Theme' })
      expect(
        within(submenu).getByRole('menuitemradio', { name: /Following your device/ }),
      ).toHaveFocus()

      // The deliberate exception to "arrows skip disabled": a student has to be able to land on
      // Light to hear why it is unavailable.
      await user.keyboard('{ArrowDown}')
      expect(within(submenu).getByRole('menuitemradio', { name: /^Light/ })).toHaveFocus()
      await user.keyboard('{ArrowDown}')
      expect(within(submenu).getByRole('menuitemradio', { name: /^Dark/ })).toHaveFocus()

      await user.keyboard('{ArrowLeft}')
      expect(screen.getByRole('menuitem', { name: 'Theme' })).toHaveFocus()
      // Only the submenu closed — the account menu itself is still open.
      expect(screen.getByRole('menu')).toBeInTheDocument()
      expect(screen.queryByRole('menu', { name: 'Theme' })).not.toBeInTheDocument()
    })

    it('Escape in the submenu closes only the submenu', async () => {
      const user = await openMenu()

      await user.keyboard('{ArrowDown}{ArrowRight}{Escape}')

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
      vi.spyOn(window, 'matchMedia').mockImplementation(
        (query: string) =>
          ({
            matches: query.includes('min-width') || query.includes('dark'),
            media: query,
            onchange: null,
            addEventListener: () => {},
            removeEventListener: () => {},
            addListener: () => {},
            removeListener: () => {},
            dispatchEvent: () => false,
          }) as MediaQueryList,
      )
    })

    afterEach(() => {
      vi.restoreAllMocks()
    })

    it('reports the dark device theme it is actually painted in', async () => {
      const user = await openMenu()

      await user.click(screen.getByRole('menuitem', { name: 'Theme' }))

      expect(
        within(screen.getByRole('menu', { name: 'Theme' })).getByRole('menuitemradio', {
          name: /Following your device/,
        }),
      ).toHaveTextContent('Currently: Dark')
    })

    it('opens the flyout on hover, without moving focus', async () => {
      const user = await openMenu()
      const theme = screen.getByRole('menuitem', { name: 'Theme' })

      await user.pointer({ target: theme })

      await waitFor(() => expect(screen.getByRole('menu', { name: 'Theme' })).toBeInTheDocument())
      // Hover shows; it never steals the keyboard's place in the menu.
      expect(screen.getByRole('menuitem', { name: 'Profile' })).toHaveFocus()
    })

    it('hovering away never strands focus on <body>', async () => {
      const user = await openMenu()
      const theme = screen.getByRole('menuitem', { name: 'Theme' })

      // Opened by click, so focus is inside the submenu…
      await user.click(theme)
      const following = within(screen.getByRole('menu', { name: 'Theme' })).getByRole(
        'menuitemradio',
        { name: /Following your device/ },
      )
      expect(following).toHaveFocus()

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

  it('the workspace trigger is a button whose menu still reaches /profile', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/assistant']}>
        <Routes>
          <Route
            path="/assistant"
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

    // The row stopped being a `<Link to="/profile">` and became the menu's trigger.
    expect(screen.queryByRole('link', { name: /Your account/ })).not.toBeInTheDocument()
    await user.click(getTrigger())

    expect(screen.getByRole('menuitem', { name: 'Profile' })).toHaveAttribute('href', '/profile')
  })
})
