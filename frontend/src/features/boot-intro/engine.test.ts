import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { pickMode, runBootIntro } from '@/features/boot-intro/engine'

const KEY = 'bytan.intro.v2'

function stubMotionPreference(reduce: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query) => ({ matches: reduce, media: query }) as MediaQueryList,
  )
}

describe('pickMode', () => {
  beforeEach(() => {
    window.sessionStorage.clear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('plays the full intro on the first load of a session and remembers the visit', () => {
    stubMotionPreference(false)

    expect(pickMode()).toBe('full')
    expect(window.sessionStorage.getItem(KEY)).toBe('1')
  })

  it('plays the fast variant on a refresh in the same session', () => {
    stubMotionPreference(false)
    pickMode()

    expect(pickMode()).toBe('fast')
  })

  it('prefers the fade-only variant under reduced motion, without spending the first visit', () => {
    stubMotionPreference(true)

    expect(pickMode()).toBe('reduced')
    expect(window.sessionStorage.getItem(KEY)).toBeNull()
  })

  it('falls back to the full intro when storage and media queries both throw', () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(() => {
      throw new Error('no media queries')
    })
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError')
    })

    expect(pickMode()).toBe('full')
  })
})

describe('runBootIntro', () => {
  it('ends at once, hiding the overlay, when its markup is not there', () => {
    const overlay = document.createElement('div')
    const onDone = vi.fn()
    // Says so in development; silenced here so the expected warning is not test noise.
    vi.spyOn(console, 'warn').mockImplementation(() => {})

    runBootIntro(overlay, { mode: 'full', onDone })

    expect(onDone).toHaveBeenCalledTimes(1)
    expect(overlay.style.display).toBe('none')
    vi.restoreAllMocks()
  })
})
