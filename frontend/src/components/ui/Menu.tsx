import { ChevronRight, Loader2, type LucideIcon } from 'lucide-react'
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation } from 'react-router-dom'

import { MenuContext, useMenuContext, type MenuContextValue } from '@/components/ui/menuContext'
import { menuItems, moveMenuFocus } from '@/components/ui/menuNavigation'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { cn } from '@/lib/cn'

/**
 * An overlay menu: a trigger, a portalled panel of items, and the keyboard model
 * docs/design/account-menu.md specifies. No domain knowledge, no fetching — `AccountMenu` is what
 * knows about accounts.
 *
 * Built rather than borrowed: there is no dropdown, popover or menu in `ui/` and no headless
 * dependency in `package.json`. It lives here rather than inside `AccountMenu` because the
 * keyboard model, the portal, the flip logic and the dismissal rules are the *primitive's*
 * contract; writing them beside their first caller guarantees a second, drifting copy the first
 * time anything else in BYTAN needs a menu.
 *
 * Why a portal: the assistant's sidebar is a `.workspace-island`, which sets `overflow: hidden`
 * and a `backdrop-filter` — the first clips an absolutely-positioned panel and the second creates
 * a containing block a nested fixed element cannot escape. So the panel renders into
 * `document.body`, `position: fixed`, positioned from the trigger's rect at open time.
 *
 * It is deliberately **not** a modal: no `aria-modal`, no focus trap, nothing behind it hidden.
 */
export interface MenuTriggerProps {
  ref: (node: HTMLButtonElement | null) => void
  id: string
  'aria-haspopup': 'menu'
  'aria-expanded': boolean
  'aria-controls': string | undefined
  onClick: (event: MouseEvent<HTMLButtonElement>) => void
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void
}

/**
 * Every focus move in this file is `preventScroll`.
 *
 * The panel is already positioned at its trigger, so there is nothing to scroll into view — but
 * the browser's default scroll-into-view fires a scroll event, and this menu closes on a scroll of
 * any ancestor. On the assistant's sidebar that raced: opening the menu scrolled the page by a few
 * pixels and the menu dismissed itself before the student saw it.
 */
const FOCUS_OPTIONS: FocusOptions = { preventScroll: true }

/** Gap between trigger and panel, and the minimum clearance from any viewport edge. */
const EDGE_GAP = 8

interface PanelPosition {
  top: number
  left: number
  /** The panel did not fit below the trigger, so it opened upward and enters from below. */
  above: boolean
}

export function Menu({
  trigger,
  children,
  align = 'end',
  busy = false,
  widthClassName,
}: {
  /** Render prop: the two surfaces' triggers look nothing alike, but both get these props. */
  trigger: (props: MenuTriggerProps) => ReactNode
  children: ReactNode
  /** Which trigger edge the panel lines up with — `end` in a navbar, `start` on a left-hand rail. */
  align?: 'start' | 'end'
  /** An action started from the menu is in flight (`Log out`), so every other item goes inert. */
  busy?: boolean
  /**
   * The panel's width **above `sm`**, as an `sm:w-*` utility — required, because there is no width
   * this primitive could pick that is right for every caller (BYTAN-56). How wide a product menu
   * should be depends on what surface it is anchored in: a menu on a left-hand rail has to fit
   * inside that rail, and a menu in a navbar has the whole page under it and nothing to overhang.
   * That is the caller's knowledge, not the primitive's — this file owns the keyboard model, the
   * portal and the placement. Below `sm` the panel is the foreground surface rather than a guest
   * inside one, so its width is fixed here and this class does not apply.
   */
  widthClassName: string
}) {
  const triggerId = useId()
  const panelId = useId()
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const panelRef = useRef<HTMLDivElement | null>(null)
  const submenusRef = useRef(new Set<() => void>())
  /** Set when this open should move focus into the panel; cleared once it has. */
  const pendingFocusRef = useRef(false)
  const [open, setOpen] = useState(false)
  const [landOn, setLandOn] = useState<'first' | 'last'>('first')
  // Opened by a pointer: focus still lands on the first item, so the keyboard can take over at
  // any moment, but the browser counts that programmatic focus as `:focus-visible` and draws a
  // ring on an item the student never chose. `data-pointer-opened` hides it (index.css) until the
  // first key press, which is exactly when a ring starts meaning something. `detail` also counts a
  // screen reader's or Voice Control's virtual click as a pointer one; their users get the ring
  // back on the first key they press, like everyone else.
  const [pointerOpened, setPointerOpened] = useState(false)
  const [position, setPosition] = useState<PanelPosition | null>(null)
  // The submenu's *markup* differs between the two forms, so this cannot be a Tailwind variant.
  const isDesktop = useMediaQuery('(min-width: 640px)')
  const { pathname } = useLocation()

  const close = useCallback((focusTrigger: boolean) => {
    // Focus moves before the panel unmounts, and synchronously — on Tab the browser's own default
    // action then continues from the trigger, which is what a single-tab-stop menu owes it.
    if (focusTrigger) triggerRef.current?.focus(FOCUS_OPTIONS)
    setOpen(false)
    setPosition(null)
  }, [])

  const closeSubmenus = useCallback(() => {
    submenusRef.current.forEach((closeSub) => closeSub())
  }, [])

  const registerSubmenu = useCallback((closeSub: () => void) => {
    submenusRef.current.add(closeSub)
    return () => {
      submenusRef.current.delete(closeSub)
    }
  }, [])

  const context = useMemo<MenuContextValue>(
    () => ({ close, closeSubmenus, registerSubmenu, inline: !isDesktop, busy }),
    [close, closeSubmenus, registerSubmenu, isDesktop, busy],
  )

  const place = useCallback(() => {
    const triggerEl = triggerRef.current
    const panel = panelRef.current
    if (!triggerEl || !panel) return

    const anchor = triggerEl.getBoundingClientRect()
    const { width, height } = panel.getBoundingClientRect()
    const fitsBelow = anchor.bottom + EDGE_GAP + height <= window.innerHeight - EDGE_GAP
    const rawLeft = align === 'end' ? anchor.right - width : anchor.left
    const maxLeft = Math.max(EDGE_GAP, window.innerWidth - width - EDGE_GAP)
    const next: PanelPosition = {
      top: fitsBelow
        ? anchor.bottom + EDGE_GAP
        : Math.max(EDGE_GAP, anchor.top - EDGE_GAP - height),
      left: Math.min(Math.max(EDGE_GAP, rawLeft), maxLeft),
      above: !fitsBelow,
    }
    // Compared, not just written: this also runs from a ResizeObserver, and a fresh object every
    // time would re-render on every observation.
    setPosition((current) =>
      current &&
      current.top === next.top &&
      current.left === next.left &&
      current.above === next.above
        ? current
        : next,
    )
  }, [align])

  // Measure the trigger, place the panel. A layout effect keeps this ahead of paint, so the panel
  // is never seen at the wrong coordinates.
  useLayoutEffect(() => {
    if (!open) return
    place()
  }, [open, place])

  // Re-place it whenever its own content changes height. An upward-opening panel is anchored by
  // its top, so expanding the `Theme` submenu used to push `Log out` off the bottom of a short
  // phone viewport — unreachable, because scrolling the page dismisses the menu.
  useEffect(() => {
    if (!open || typeof ResizeObserver === 'undefined') return
    const panel = panelRef.current
    if (!panel) return
    const observer = new ResizeObserver(() => place())
    observer.observe(panel)
    return () => observer.disconnect()
  }, [open, place])

  // Land focus on the panel — in a *separate* effect, one render after the measurement, because
  // until `position` exists the panel is still `visibility: hidden`, and a hidden element cannot
  // take focus in a browser. Focusing it in the measuring effect silently did nothing, which left
  // focus on the trigger and every key in the panel's handler unreachable. jsdom focuses a hidden
  // element happily, so only a real browser showed it.
  useLayoutEffect(() => {
    if (!open || !position || !pendingFocusRef.current) return
    pendingFocusRef.current = false
    const items = menuItems(panelRef.current)
    const target = landOn === 'last' ? items[items.length - 1] : items[0]
    target?.focus(FOCUS_OPTIONS)
  }, [open, position, landOn])

  // Dismissal that comes from outside the panel. Escape and Tab are handled on the panel itself,
  // which always holds focus while it is open.
  useEffect(() => {
    if (!open) return

    // `pointerup`, not `pointerdown`: the browser moves focus to whatever was pressed on
    // *mousedown*, which lands between the two. Closing on the way down would restore focus to the
    // trigger and then immediately lose it again, and focus return on an outside click is exactly
    // what this promises.
    function handlePointerUp(event: Event) {
      const target = event.target
      if (!(target instanceof Node)) return
      if (panelRef.current?.contains(target)) return
      // The trigger's own click toggles; handling it here too would close and immediately reopen.
      if (triggerRef.current?.contains(target)) return
      close(true)
    }
    function handleScroll(event: Event) {
      // The panel scrolls itself when it is taller than a phone viewport; that is not an ancestor
      // moving under it, so it must not dismiss.
      const target = event.target
      if (target instanceof Node && panelRef.current?.contains(target)) return
      close(true)
    }
    function handleDismiss() {
      close(true)
    }

    document.addEventListener('pointerup', handlePointerUp, true)
    // Capture, so a scroll in any ancestor counts — the panel does not follow its trigger.
    window.addEventListener('scroll', handleScroll, true)
    window.addEventListener('resize', handleDismiss)
    return () => {
      document.removeEventListener('pointerup', handlePointerUp, true)
      window.removeEventListener('scroll', handleScroll, true)
      window.removeEventListener('resize', handleDismiss)
    }
  }, [open, close])

  // A route change closes without returning focus: the destination page owns focus now.
  const seenPathname = useRef(pathname)
  useEffect(() => {
    if (pathname === seenPathname.current) return
    seenPathname.current = pathname
    setOpen(false)
    setPosition(null)
  }, [pathname])

  function openWith(landing: 'first' | 'last', viaPointer = false) {
    setPointerOpened(viaPointer)
    setLandOn(landing)
    pendingFocusRef.current = true
    setOpen(true)
  }

  function handleTriggerKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    setPointerOpened(false)
    if (!open) {
      // Enter and Space are not handled here: on a real <button> they already produce a click, and
      // clicking is specified to open on the first item — the same thing this would do, twice.
      if (event.key === 'ArrowDown') {
        event.preventDefault()
        openWith('first')
      } else if (event.key === 'ArrowUp') {
        event.preventDefault()
        openWith('last')
      }
      return
    }

    // The menu is open and focus is still here. WAI-ARIA allows a pointer-opened menu to leave
    // focus on its trigger, so the trigger has to keep driving the panel: without this, Escape and
    // the arrows reach no handler at all and the whole keyboard model is dead for a mouse user.
    if (event.key === 'Escape') {
      event.preventDefault()
      close(true)
      return
    }
    if (event.key === 'Tab') {
      // Already the focused element, so nothing to restore — just let the browser move on.
      close(false)
      return
    }
    // Focus is not in the item list, so ArrowDown/Home land on the first item and ArrowUp/End on
    // the last — which is exactly what the trigger's two opening keys promise.
    if (moveMenuFocus(event.key, menuItems(panelRef.current), document.activeElement)) {
      event.preventDefault()
      closeSubmenus()
    }
  }

  function handlePanelKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault()
      close(true)
      return
    }
    if (event.key === 'Tab') {
      // A menu is one tab stop. Close it and let the browser move on from the trigger.
      close(true)
      return
    }
    if (moveMenuFocus(event.key, menuItems(panelRef.current), document.activeElement)) {
      event.preventDefault()
      // Arrowing in the parent takes navigation back from a submenu opened by hover.
      closeSubmenus()
    }
  }

  return (
    <MenuContext.Provider value={context}>
      {trigger({
        ref: (node) => {
          triggerRef.current = node
        },
        id: triggerId,
        'aria-haspopup': 'menu',
        'aria-expanded': open,
        'aria-controls': open ? panelId : undefined,
        // `detail` counts pointer clicks; a click synthesised by Enter/Space on the button is 0.
        onClick: (event) => (open ? close(true) : openWith('first', event.detail > 0)),
        onKeyDown: handleTriggerKeyDown,
      })}

      {open
        ? createPortal(
            <>
              {/* Phone only: a tap anywhere dismisses, matching the assistant's drawer. Above `sm`
                  the outside-click listener is enough and a veil over the workspace would be noise. */}
              <div
                className="fixed inset-0 z-40 animate-veil bg-[var(--color-fg)]/20 sm:hidden"
                aria-hidden="true"
              />
              <div
                ref={panelRef}
                id={panelId}
                role="menu"
                aria-labelledby={triggerId}
                // Focusable so a click on the non-interactive account header keeps keystrokes in
                // the panel instead of dropping them on <body>.
                tabIndex={-1}
                data-pointer-opened={pointerOpened || undefined}
                // Capture, not bubble: `MenuSub` stops propagation for the keys it handles, so a
                // bubbling handler never heard an arrow pressed inside the Theme submenu and the
                // ring stayed hidden while the student was using the keyboard.
                onKeyDownCapture={() => setPointerOpened(false)}
                onKeyDown={handlePanelKeyDown}
                style={
                  {
                    top: position?.top ?? 0,
                    left: position?.left ?? 0,
                    // Measured before it is shown; one frame at the wrong coordinates is worse.
                    visibility: position ? undefined : 'hidden',
                    '--menu-enter-offset': position?.above ? '0.25rem' : '-0.25rem',
                  } as CSSProperties
                }
                // Full width minus the 8px gutter on a phone, capped; above `sm` whatever width the
                // caller asked for. A phone viewport can be shorter than the panel once `Theme` is
                // expanded, so below `sm` it scrolls itself. Above `sm` it must not: the theme
                // submenu is an absolutely-positioned flyout, and `overflow` here would clip it.
                className={cn(
                  'fixed z-50 max-h-[calc(100dvh-1rem)] w-[min(calc(100vw-1rem),20rem)] animate-menu overflow-y-auto rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] py-1 shadow-[var(--shadow-md)] sm:max-h-none sm:overflow-visible',
                  widthClassName,
                )}
              >
                {children}
              </div>
            </>,
            document.body,
          )
        : null}
    </MenuContext.Provider>
  )
}

/** The row shape every item shares: icon column, label (plus optional reason), trailing slot. */
function itemClassName({ disabled, indented }: { disabled: boolean; indented: boolean }): string {
  return cn(
    // 44px floor at every width — `.workspace-icon`'s touch target, applied to a menu row.
    'flex min-h-11 w-full items-start gap-3 px-3 py-2.5 text-left text-sm text-[var(--color-fg)]',
    indented && 'pl-8',
    disabled
      ? 'opacity-60'
      : 'cursor-pointer hover:bg-[var(--color-surface-muted)] focus-visible:bg-[var(--color-surface-muted)]',
  )
}

export function MenuItem({
  icon: Icon,
  label,
  reason,
  to,
  onSelect,
  disabled = false,
  busy = false,
  role = 'menuitem',
  checked,
  trailing,
  indented = false,
  closeOnSelect = true,
}: {
  icon?: LucideIcon
  label: string
  /**
   * The second line. For a disabled item this is *why* — in text beside the control, never a
   * tooltip, and part of the item's accessible name so it is announced with it.
   */
  reason?: string
  /** Given for a navigation item: it renders a `<Link>`, because it navigates. */
  to?: string
  onSelect?: () => void
  disabled?: boolean
  /** This item owns the in-flight action, so it stays live (and busy) while the rest go inert. */
  busy?: boolean
  role?: 'menuitem' | 'menuitemradio'
  checked?: boolean
  trailing?: ReactNode
  /** Inline submenu form: one indent step under its disclosure. */
  indented?: boolean
  /** False for an item that is not a destination — the theme rows, and logout while it runs. */
  closeOnSelect?: boolean
}) {
  const menu = useMenuContext()
  const inert = disabled || (menu.busy && !busy)

  function handleClick(event: MouseEvent<HTMLElement>) {
    if (inert) {
      // `aria-disabled` keeps the row in the tree and focusable, so the click has to be refused
      // here — including a `<Link>`'s navigation.
      event.preventDefault()
      return
    }
    onSelect?.()
    // A link's own navigation is the close: focus belongs to the page it lands on.
    if (closeOnSelect) menu.close(to === undefined)
  }

  const content = (
    <>
      <span className="mt-px grid size-4 shrink-0 place-items-center text-[var(--color-fg-muted)]">
        {busy ? (
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        ) : Icon ? (
          <Icon className="size-4" aria-hidden="true" />
        ) : null}
      </span>

      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{label}</span>
        {reason ? (
          // `--color-fg-subtle` clears 4.5:1 on `--color-surface` in both themes (5.4:1 light,
          // 4.8:1 dark) — checked on the panel, not assumed from the page background.
          <span className="mt-0.5 block text-xs leading-relaxed text-[var(--color-fg-subtle)]">
            {reason}
          </span>
        ) : null}
      </span>

      {trailing ? <span className="mt-px shrink-0">{trailing}</span> : null}
    </>
  )

  const shared = {
    role,
    // Focus moves by arrow key inside the panel; the trigger is the menu's only tab stop.
    tabIndex: -1,
    'aria-disabled': inert || undefined,
    'aria-checked': role === 'menuitemradio' ? Boolean(checked) : undefined,
    onClick: handleClick,
    className: itemClassName({ disabled: inert, indented }),
  }

  if (to !== undefined) {
    return (
      <Link to={to} {...shared}>
        {content}
      </Link>
    )
  }

  return (
    <button type="button" aria-busy={busy || undefined} {...shared}>
      {content}
    </button>
  )
}

export function MenuSeparator() {
  return <div role="separator" className="my-1 h-px bg-[var(--color-border)]" />
}

/**
 * A non-interactive block at the top of the panel — the account header.
 *
 * `role="presentation"` on purpose: it is not an item, so it must not land in the item count a
 * screen reader announces ("menu, four items").
 */
export function MenuLabel({ children }: { children: ReactNode }) {
  return (
    <div
      role="presentation"
      className="flex items-start gap-3 border-b border-[var(--color-border)] px-3 pt-2 pb-3"
    >
      {children}
    </div>
  )
}

/** Pointer dwell before a hover opens the submenu — long enough that passing over it does not. */
const HOVER_OPEN_MS = 150

export function MenuSub({
  icon: Icon,
  label,
  children,
}: {
  icon?: LucideIcon
  label: string
  children: ReactNode
}) {
  const menu = useMenuContext()
  const labelId = useId()
  const subId = useId()
  const itemRef = useRef<HTMLButtonElement | null>(null)
  const subRef = useRef<HTMLDivElement | null>(null)
  const hoverTimer = useRef<number | undefined>(undefined)
  const [open, setOpen] = useState(false)
  // Hover opens the submenu but never moves focus; the keyboard does both.
  const [landFocus, setLandFocus] = useState(false)
  const [flipped, setFlipped] = useState(false)
  const [raised, setRaised] = useState(false)
  // Pinned once the student commits to the submenu — a click on its item, or a pick inside it.
  // From then on only a deliberate act closes it; the pointer wandering off does not. Without this,
  // a click on a hover-opened `Theme` *closed* it (the click toggled what hover had just opened),
  // and picking a theme closed it too: the theme cross-fade lays a snapshot over the page, the
  // pointer "leaves" the wrapper, and the hover-close timer fired.
  const pinned = useRef(false)

  const inert = menu.busy
  const inline = menu.inline

  useEffect(() => () => window.clearTimeout(hoverTimer.current), [])

  useLayoutEffect(() => {
    if (!open) {
      pinned.current = false
      setFlipped(false)
      setRaised(false)
      return
    }
    const sub = subRef.current
    if (!sub) return

    if (!inline) {
      const { right, bottom, width } = sub.getBoundingClientRect()
      // A flyout that would leave the viewport opens on the other side instead.
      setFlipped(right > window.innerWidth - EDGE_GAP && width < window.innerWidth)
      // Theme sits near the bottom of a full-height rail, so the flyout hangs off the screen if it
      // keeps its top aligned with the item. Aligning its bottom instead is the vertical half of
      // the same rule.
      setRaised(bottom > window.innerHeight - EDGE_GAP)
    }
    if (landFocus) {
      // All three, disabled included: reaching `Light` is how a student hears why it is off.
      menuItems(sub, { includeDisabled: true })[0]?.focus(FOCUS_OPTIONS)
      setLandFocus(false)
    }
  }, [open, inline, landFocus])

  function handleItemClick() {
    if (inert) return
    // A deliberate click outranks any hover timer still pending: without this, coming back onto a
    // pinned `Theme` and clicking it closed the submenu, then the enter-timer reopened it unpinned.
    window.clearTimeout(hoverTimer.current)
    // Open but only by hover: the click means "keep this", not "close it again".
    if (open && !pinned.current) {
      pinned.current = true
      setLandFocus(true)
      return
    }
    pinned.current = !open
    setLandFocus(!open)
    setOpen(!open)
  }

  function handleItemKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    // Enter and Space arrive as a click on a <button>; ArrowRight does not.
    if (event.key !== 'ArrowRight' || inert) return
    event.preventDefault()
    event.stopPropagation()
    setLandFocus(true)
    setOpen(true)
  }

  function handleSubKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'ArrowLeft' || event.key === 'Escape') {
      // Stopped here, or Escape would close the whole menu instead of just this level.
      event.preventDefault()
      event.stopPropagation()
      setOpen(false)
      itemRef.current?.focus(FOCUS_OPTIONS)
      return
    }
    const items = menuItems(subRef.current, { includeDisabled: true })
    if (moveMenuFocus(event.key, items, document.activeElement)) {
      event.preventDefault()
      event.stopPropagation()
    }
  }

  /**
   * Closes the submenu without ever unmounting the element that holds focus.
   *
   * If focus is inside the submenu when it goes, it falls to `<body>` — and from there the menu is
   * keyboard-dead: the panel is portalled, so nothing reaches its handler, and focus is not on the
   * trigger either. Only a mouse click outside recovers it. Same move the ArrowLeft/Escape path
   * already makes, which is why that path never had the bug.
   */
  const closeSub = useCallback(() => {
    const sub = subRef.current
    if (sub && document.activeElement && sub.contains(document.activeElement)) {
      itemRef.current?.focus(FOCUS_OPTIONS)
    }
    setOpen(false)
  }, [])

  // The parent panel closes this when its own arrow keys take navigation back.
  useEffect(() => menu.registerSubmenu(closeSub), [menu, closeSub])

  // Hover is a mouse affordance. A touch pointer fires pointerenter → … → pointerleave → click,
  // because the finger stops existing at lift-off: unguarded, a tap on a touch laptop or tablet
  // (where the submenu is a flyout, not inline) armed the close timer, opened the submenu on
  // `click`, and shut it 150ms later. So the submenu was unopenable by touch at any width ≥ 640px.
  function handlePointerEnter(event: ReactPointerEvent<HTMLDivElement>) {
    if (inline || inert || event.pointerType !== 'mouse') return
    window.clearTimeout(hoverTimer.current)
    hoverTimer.current = window.setTimeout(() => setOpen(true), HOVER_OPEN_MS)
  }

  function handlePointerLeave(event: ReactPointerEvent<HTMLDivElement>) {
    if (inline || event.pointerType !== 'mouse' || pinned.current) return
    window.clearTimeout(hoverTimer.current)
    // Closes when the pointer leaves the item *and* the submenu — both are inside this wrapper.
    hoverTimer.current = window.setTimeout(closeSub, HOVER_OPEN_MS)
  }

  return (
    <div
      // Not a menu item, and `role="menu"` takes only items — `none` keeps this positioning
      // wrapper out of the tree instead of adding a stray child to the item count.
      role="none"
      className="relative"
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
    >
      <button
        ref={itemRef}
        id={labelId}
        type="button"
        role="menuitem"
        tabIndex={-1}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? subId : undefined}
        aria-disabled={inert || undefined}
        onClick={handleItemClick}
        onKeyDown={handleItemKeyDown}
        className={cn(
          itemClassName({ disabled: inert, indented: false }),
          // The item stays lit while its submenu is out, so the two read as one.
          open && 'bg-[var(--color-surface-muted)]',
        )}
      >
        <span className="mt-px grid size-4 shrink-0 place-items-center text-[var(--color-fg-muted)]">
          {Icon ? <Icon className="size-4" aria-hidden="true" /> : null}
        </span>
        <span className="min-w-0 flex-1 truncate font-medium">{label}</span>
        <ChevronRight
          className={cn(
            'mt-px size-4 shrink-0 text-[var(--color-fg-muted)] transition-transform duration-200 ease-fluid',
            // Inline it is a disclosure, so the chevron turns to point at what it opened. As a
            // flyout it points at the flyout, and nudges toward it while it is out.
            open && (inline ? 'rotate-90' : 'translate-x-0.5 text-[var(--color-primary)]'),
          )}
          aria-hidden="true"
        />
      </button>

      {open ? (
        <div
          ref={subRef}
          id={subId}
          role="menu"
          aria-labelledby={labelId}
          onKeyDown={handleSubKeyDown}
          // A pick inside pins it, so the theme can be changed twice in a row without reopening.
          onClickCapture={() => {
            window.clearTimeout(hoverTimer.current)
            pinned.current = true
          }}
          className={cn(
            'py-1',
            inline
              ? 'border-y border-[var(--color-border)] bg-[var(--color-surface-muted)]/40'
              : cn(
                  'absolute w-64 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] shadow-[var(--shadow-md)]',
                  flipped ? 'right-full mr-1' : 'left-full ml-1',
                  raised ? 'bottom-0' : 'top-0',
                ),
          )}
        >
          {children}
        </div>
      ) : null}
    </div>
  )
}
