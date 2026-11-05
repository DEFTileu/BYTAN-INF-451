import { afterEach, describe, expect, it } from 'vitest'

import { browserLanguage } from '@/features/assistant/guidedCopy'

function prefer(...languages: string[]) {
  Object.defineProperty(navigator, 'languages', { configurable: true, value: languages })
}

describe('browserLanguage', () => {
  afterEach(() => prefer('ru-RU'))

  it('takes the first supported browser language', () => {
    prefer('de-DE', 'kk-KZ', 'en-US')
    expect(browserLanguage()).toBe('kk')
    prefer('en-GB')
    expect(browserLanguage()).toBe('en')
  })

  it('falls back to Russian when no browser language is supported', () => {
    prefer('de-DE', 'fr')
    Object.defineProperty(navigator, 'language', { configurable: true, value: 'de-DE' })
    expect(browserLanguage()).toBe('ru')
  })
})
