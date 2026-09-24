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
