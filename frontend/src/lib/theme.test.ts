import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * A device whose colour scheme the test can flip, and a count of who is listening to it — so the
 * test can tell "follows the device" apart from "was listening twice".
 */
function stubDevice() {
  let dark = false
  const listeners = new Set<() => void>()
  const addEventListener = vi.fn((_type: string, listener: () => void) => listeners.add(listener))
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        get matches() {
          return query.includes('dark') ? dark : false
        },
        media: query,
        onchange: null,
        addEventListener,
        removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList,
  )
  return {
    addEventListener,
    switchTo(scheme: 'light' | 'dark') {
      dark = scheme === 'dark'
      listeners.forEach((listener) => listener())
    },
  }
}

/** A fresh copy of the module, so "attached once" state from an earlier test cannot leak in. */
async function freshTheme() {
  vi.resetModules()
  return import('@/lib/theme')
}

describe('initTheme — following the device on every screen', () => {
  beforeEach(() => {
    window.localStorage.clear()
    document.documentElement.removeAttribute('data-theme')
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('under system, a device switch repaints <html> with no theme reader mounted', async () => {
    const device = stubDevice()
    const { initTheme } = await freshTheme()

    // Bootstrap only — the equivalent of /login, /profile or /settings, where nothing calls useTheme.
    initTheme()
    expect(document.documentElement).toHaveAttribute('data-theme', 'light')

    device.switchTo('dark')
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark')

    device.switchTo('light')
    expect(document.documentElement).toHaveAttribute('data-theme', 'light')
  })

  it('a change written by another tab repaints too', async () => {
    stubDevice()
    const { initTheme } = await freshTheme()
    initTheme()

    window.localStorage.setItem('bytan.theme', 'dark')
    window.dispatchEvent(new StorageEvent('storage', { key: 'bytan.theme' }))

    expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
  })

  it('an explicit choice is not overridden by the device', async () => {
    const device = stubDevice()
    window.localStorage.setItem('bytan.theme', 'light')
    const { initTheme } = await freshTheme()
    initTheme()

    device.switchTo('dark')
    expect(document.documentElement).toHaveAttribute('data-theme', 'light')
  })

  it('attaches its listeners once, however often it is started and however many readers mount', async () => {
    const device = stubDevice()
    const addWindowListener = vi.spyOn(window, 'addEventListener')
    const { initTheme } = await freshTheme()
    const { useTheme } = await import('@/hooks/useTheme')

    initTheme()
    initTheme()
    renderHook(() => useTheme())
    renderHook(() => useTheme())

    expect(device.addEventListener).toHaveBeenCalledTimes(1)
    expect(addWindowListener.mock.calls.filter(([type]) => type === 'storage')).toHaveLength(1)

    // …and a mounted reader still sees the device change through the same store.
    const { result } = renderHook(() => useTheme())
    act(() => device.switchTo('dark'))
    expect(result.current.resolved).toBe('dark')
    expect(result.current.preference).toBe('system')
  })
})

describe('useTheme — setPreference', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    delete (document as { startViewTransition?: unknown }).startViewTransition
  })

  it('fades only when the painted theme actually changes', async () => {
    stubDevice()
    window.localStorage.clear()
    await freshTheme()
    const { useTheme } = await import('@/hooks/useTheme')
    const start = vi.fn((callback: () => void) => callback())
    Object.assign(document, { startViewTransition: start })
    const { result } = renderHook(() => useTheme())

    // Light device, System → Light: the same frame either way, so no transition.
    act(() => result.current.setPreference('light'))
    expect(start).not.toHaveBeenCalled()

    // Light → Dark repaints the page: one cross-fade.
    act(() => result.current.setPreference('dark'))
    expect(start).toHaveBeenCalledOnce()
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
  })
})

describe('withThemeTransition', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    // Not in jsdom; a test that adds it takes it away again.
    delete (document as { startViewTransition?: unknown }).startViewTransition
  })

  it('applies at once where the View Transitions API is missing', async () => {
    const { withThemeTransition } = await freshTheme()
    const update = vi.fn()
    withThemeTransition(update)
    expect(update).toHaveBeenCalledOnce()
  })

  it('cross-fades through a view transition where the browser has one', async () => {
    const { withThemeTransition } = await freshTheme()
    const start = vi.fn((callback: () => void) => callback())
    Object.assign(document, { startViewTransition: start })
    const update = vi.fn()

    withThemeTransition(update)

    expect(start).toHaveBeenCalledWith(update)
    expect(update).toHaveBeenCalledOnce()
  })

  it('never animates under prefers-reduced-motion', async () => {
    const { withThemeTransition } = await freshTheme()
    const start = vi.fn()
    Object.assign(document, { startViewTransition: start })
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query) => ({ matches: query.includes('reduce'), media: query }) as MediaQueryList,
    )
    const update = vi.fn()

    withThemeTransition(update)

    expect(start).not.toHaveBeenCalled()
    expect(update).toHaveBeenCalledOnce()
  })
})
