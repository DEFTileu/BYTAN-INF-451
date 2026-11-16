import { describe, expect, it } from 'vitest'

import { CHAT, chatLang } from './strings'

describe('chat strings', () => {
  it('Kazakh falls back to Russian until its strings are written', () => {
    expect(chatLang('kk')).toBe('ru')
    expect(chatLang('ru')).toBe('ru')
    expect(chatLang('en')).toBe('en')
    expect(chatLang(undefined)).toBe('ru')
  })

  it('both languages word the same fourteen rules', () => {
    const ru = Object.keys(CHAT.ru.tools.names).sort()
    expect(ru).toHaveLength(14)
    expect(Object.keys(CHAT.en.tools.names).sort()).toEqual(ru)
  })
})
