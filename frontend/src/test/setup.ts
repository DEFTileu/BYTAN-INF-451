import '@testing-library/jest-dom/vitest'

/**
 * jsdom implements no `matchMedia` at all, which quietly made every media query in the app answer
 * "no" — so a test could only ever see the mobile branch, and desktop-only markup (the account
 * menu's theme flyout) never executed. This is the narrow-viewport, light-scheme default; a test
 * that needs the other branch spies on `window.matchMedia` itself.
 */
if (typeof window.matchMedia !== 'function') {
  window.matchMedia = (query: string): MediaQueryList =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList
}

/**
 * jsdom has no `PointerEvent`, so `fireEvent.pointerDown` falls back to a bare `Event` and drops
 * `clientX`/`clientY` — which a drag handler (`ResizeHandle`) reads. A `MouseEvent` carries the
 * coordinates; that is all these handlers read.
 */
if (typeof window.PointerEvent === 'undefined') {
  class PointerEventStub extends MouseEvent {
    readonly pointerId: number
    readonly pointerType: string
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init)
      this.pointerId = init.pointerId ?? 1
      this.pointerType = init.pointerType ?? 'mouse'
    }
  }
  window.PointerEvent = PointerEventStub as unknown as typeof PointerEvent
}

/**
 * `localStorage` is missing here too — Node gates its own global behind `--localstorage-file`, and
 * that shadows the one jsdom would otherwise install ("localStorage is not available because
 * --localstorage-file was not provided"). The theme store reads and writes it, and swallows the
 * resulting TypeError, so without this every persistence assertion would pass vacuously against a
 * feature that silently did nothing.
 *
 * An in-memory implementation, per test file. A test resets it with `localStorage.clear()`.
 */
if (typeof window.localStorage === 'undefined') {
  const entries = new Map<string, string>()
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => void entries.set(key, String(value)),
      removeItem: (key: string) => void entries.delete(key),
      clear: () => entries.clear(),
      key: (index: number) => [...entries.keys()][index] ?? null,
      get length() {
        return entries.size
      },
    },
  })
}
