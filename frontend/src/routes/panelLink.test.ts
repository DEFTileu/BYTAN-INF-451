import { describe, expect, it } from 'vitest'

import { panelLink } from '@/routes/panelLink'

describe('panelLink', () => {
  it('adds the panel to an empty query', () => {
    expect(panelLink('', 'profile')).toBe('?panel=profile')
  })

  it("keeps the screen's own parameters", () => {
    expect(panelLink('?search=math&page=2', 'settings')).toBe('?search=math&page=2&panel=settings')
  })

  it('replaces a panel that is already open rather than adding a second one', () => {
    expect(panelLink('?panel=studies', 'profile')).toBe('?panel=profile')
  })
})
