import { describe, expect, it } from 'vitest'

import { formatSlot, formatTime, formatWeekday, formatWeekdayLong } from '@/lib/time'

describe('time formatting', () => {
  it('drops seconds from an ISO time', () => {
    expect(formatTime('09:00:00')).toBe('09:00')
  })

  it('abbreviates a weekday', () => {
    expect(formatWeekday('wednesday')).toBe('Wed')
  })

  it('passes an unknown weekday through rather than rendering "undefined"', () => {
    expect(formatWeekday('someday')).toBe('someday')
  })

  it('spells a weekday out in full for screen readers', () => {
    expect(formatWeekdayLong('monday')).toBe('Monday')
    expect(formatWeekdayLong('saturday')).toBe('Saturday')
  })

  it('passes an unknown weekday through in the long form too', () => {
    expect(formatWeekdayLong('someday')).toBe('someday')
  })

  it('formats a whole slot', () => {
    expect(formatSlot({ weekday: 'monday', start: '09:00:00', end: '10:50:00' })).toBe(
      'Mon 09:00–10:50',
    )
  })
})
