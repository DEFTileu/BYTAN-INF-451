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

/**
 * jsdom has `HTMLDialogElement` but no top layer: `showModal()` and `close()` are missing. This is
 * just enough of them for a component that opens a dialog modally to render and close in a test.
 */
if (typeof HTMLDialogElement !== 'undefined' && !HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute('open')
    this.dispatchEvent(new Event('close'))
  }
}

/**
 * jsdom has no layout, so it implements no `scrollIntoView` at all — a component that brings its
 * own content back on screen would throw here. A no-op is enough: what a test can assert is that
 * focus moved, not that anything scrolled.
 */
if (typeof Element.prototype.scrollIntoView !== 'function') {
  Element.prototype.scrollIntoView = function scrollIntoView() {}
}

/** No layout means no `IntersectionObserver` either. Here nothing ever intersects. */
if (typeof window.IntersectionObserver === 'undefined') {
  window.IntersectionObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return []
    }
  } as unknown as typeof IntersectionObserver
}

/** The assistant page defaults to the browser language; the page tests were written for Russian. */
Object.defineProperty(navigator, 'languages', { configurable: true, value: ['ru-RU'] })
