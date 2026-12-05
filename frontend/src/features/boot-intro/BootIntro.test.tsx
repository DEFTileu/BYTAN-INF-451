import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { act, render } from '@testing-library/react'
import { StrictMode, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthContext, type AuthContextValue } from '@/features/auth/authContext'
import { BootIntro } from '@/features/boot-intro/BootIntro'

const CHECKING: AuthContextValue = { account: undefined, isLoading: true, isAuthenticated: false }
const ANONYMOUS: AuthContextValue = { account: null, isLoading: false, isAuthenticated: false }
const SIGNED_IN: AuthContextValue = {
  account: {
    id: '1',
    email: 'student@example.test',
    first_name: '',
    last_name: '',
    program: '',
    year: null,
    credit_limit: 21,
    source: 'email',
    language: 'en',
    theme: 'system',
    is_admin: false,
    demo_data: true,
    synced_at: null,
  },
  isLoading: false,
  isAuthenticated: true,
}

/** Stands in for the screen behind the session check: it starts its first request when it mounts. */
function Screen({ load }: { load: () => Promise<string> }) {
  useQuery({ queryKey: ['first-payload'], queryFn: load })
  return null
}

function deferred() {
  let settle = () => {}
  const promise = new Promise<string>((resolve) => {
    settle = () => resolve('loaded')
  })
  return { promise, settle }
}

/**
 * jsdom has no SVG geometry. The engine treats that as "cannot play" and ends at once, which is
 * right for the app but would leave nothing here to observe, so the two methods it calls are
 * given just enough of an answer to run the timeline.
 */
type Geometry = Pick<SVGGeometryElement, 'getTotalLength' | 'getPointAtLength'>
const geometry = SVGElement.prototype as unknown as Partial<Geometry>

function tree(
  auth: AuthContextValue,
  wrap: (node: ReactNode) => ReactNode = (node) => node,
  screen: ReactNode = null,
) {
  return wrap(
    <QueryClientProvider client={queryClient}>
      <AuthContext.Provider value={auth}>
        {screen}
        <BootIntro />
      </AuthContext.Provider>
    </QueryClientProvider>,
  )
}

let queryClient: QueryClient

const overlays = () => document.querySelectorAll('[data-bi="overlay"]')

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

beforeEach(() => {
  vi.useFakeTimers({
    toFake: [
      'setTimeout',
      'clearTimeout',
      'requestAnimationFrame',
      'cancelAnimationFrame',
      'performance',
    ],
  })
  queryClient = new QueryClient()
  geometry.getTotalLength = () => 100
  geometry.getPointAtLength = () => ({ x: 0, y: 0 }) as DOMPoint
  window.sessionStorage.clear()
  window.history.replaceState(null, '', '/')
})

afterEach(() => {
  vi.useRealTimers()
  delete geometry.getTotalLength
  delete geometry.getPointAtLength
})

describe('BootIntro', () => {
  it('covers the app with one hidden-from-assistive-tech overlay from the first render', () => {
    render(tree(CHECKING))

    expect(overlays()).toHaveLength(1)
    expect(overlays()[0]).toHaveAttribute('aria-hidden', 'true')
  })

  it('holds while the session check is in flight, then fades out and unmounts', async () => {
    const view = render(tree(CHECKING))

    await advance(3000)
    expect(overlays()).toHaveLength(1)

    view.rerender(tree(ANONYMOUS))
    await advance(500)
    expect(overlays()).toHaveLength(0)
  })

  it('holds for a signed-in visitor until the screen behind it has its first payload', async () => {
    const payload = deferred()
    const view = render(tree(CHECKING))

    // The session resolves and the screen mounts in the same commit, as it does behind
    // `ProtectedRoute`: its request has not started yet when the intro first looks.
    view.rerender(tree(SIGNED_IN, undefined, <Screen load={() => payload.promise} />))
    await advance(3000)
    expect(overlays()).toHaveLength(1)

    payload.settle()
    await advance(500)
    expect(overlays()).toHaveLength(0)
  })

  it('does not wait on anything for a signed-in visitor whose screen loads nothing', async () => {
    render(tree(SIGNED_IN))

    await advance(2700)
    expect(overlays()).toHaveLength(0)
  })

  it('plays the full length on a first visit even when the app is ready at once', async () => {
    render(tree(ANONYMOUS))

    // 1450ms in the design, played 1.5x slower: the handoff is at 2175ms.
    await advance(2100)
    expect(overlays()).toHaveLength(1)

    await advance(500)
    expect(overlays()).toHaveLength(0)
  })

  it('starts without the wordmark face rather than wait on a font that never arrives', async () => {
    window.sessionStorage.setItem('bytan.intro.v2', '1')
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { check: () => false, load: () => new Promise(() => {}) },
    })
    try {
      render(tree(ANONYMOUS))

      await advance(1000)
      expect(overlays()).toHaveLength(0)
    } finally {
      Reflect.deleteProperty(document, 'fonts')
    }
  })

  it('plays the fast variant on a refresh in the same session', async () => {
    window.sessionStorage.setItem('bytan.intro.v2', '1')
    render(tree(ANONYMOUS))

    await advance(700)
    expect(overlays()).toHaveLength(0)
  })

  it('survives StrictMode: one overlay, and the first visit is still the full intro', async () => {
    render(tree(ANONYMOUS, (node) => <StrictMode>{node}</StrictMode>))

    expect(overlays()).toHaveLength(1)
    await advance(2100)
    expect(overlays()).toHaveLength(1)

    await advance(500)
    expect(overlays()).toHaveLength(0)
  })

  it('never stays over the app: it ends on its own if the app never reports ready', async () => {
    render(tree(CHECKING))

    await advance(10_000)
    expect(overlays()).toHaveLength(0)
  })

  it('is not rendered on /demo and does not spend the first visit there', () => {
    window.history.replaceState(null, '', '/demo')
    render(tree(CHECKING))

    expect(overlays()).toHaveLength(0)
    expect(window.sessionStorage.getItem('bytan.intro.v2')).toBeNull()
  })
})
