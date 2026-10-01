import { describe, expect, it } from 'vitest'

import {
  activeFilterChips,
  describeFilters,
  parseFilterParams,
  WEEKDAYS,
} from '@/features/courses/catalogFilters'

function parse(query: string) {
  return parseFilterParams(new URLSearchParams(query))
}

describe('parseFilterParams', () => {
  it('reads the three filters out of a shared link', () => {
    expect(parse('department=Computer+Science&credits=6&weekday=tuesday')).toEqual({
      values: { department: 'Computer Science', credits: 6, weekday: 'tuesday' },
      ignored: [],
    })
  })

  it('treats an absent param as the filter being off', () => {
    expect(parse('search=db')).toEqual({ values: {}, ignored: [] })
  })

  it('keeps a 0-credit filter rather than dropping it as falsy', () => {
    expect(parse('credits=0').values).toEqual({ credits: 0 })
  })

  it('drops a credits value the endpoint would reject, and names it', () => {
    expect(parse('credits=abc')).toEqual({ values: {}, ignored: ['Credits'] })
    expect(parse('credits=-1')).toEqual({ values: {}, ignored: ['Credits'] })
    expect(parse('credits=2.5')).toEqual({ values: {}, ignored: ['Credits'] })
  })

  it('drops a weekday that is not one the API accepts, and names it', () => {
    expect(parse('weekday=funday')).toEqual({ values: {}, ignored: ['Weekday'] })
    expect(parse('weekday=sunday')).toEqual({ values: {}, ignored: ['Weekday'] })
  })

  it('keeps the filters it can use when another one is unusable', () => {
    expect(parse('credits=abc&weekday=monday')).toEqual({
      values: { weekday: 'monday' },
      ignored: ['Credits'],
    })
  })
})

describe('WEEKDAYS', () => {
  it('lists every day the API accepts, in week order and in the API casing', () => {
    expect(WEEKDAYS).toEqual(['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'])
  })
})

describe('activeFilterChips', () => {
  it('is empty when nothing is filtered', () => {
    expect(activeFilterChips({})).toEqual([])
  })

  it('titles the weekday for display while the value stays the API one', () => {
    expect(activeFilterChips({ weekday: 'monday' })).toEqual([
      { key: 'weekday', label: 'Weekday', value: 'Monday' },
    ])
  })
})

describe('describeFilters', () => {
  it('reads as a sentence fragment naming what is applied', () => {
    expect(describeFilters({ department: 'Computer Science', credits: 6, weekday: 'monday' })).toBe(
      'program Computer Science, 6 credits and a session on Monday',
    )
  })

  it('does not say "1 credits"', () => {
    expect(describeFilters({ credits: 1 })).toBe('1 credit')
  })

  it('names the search term too when one is set', () => {
    expect(describeFilters({ credits: 5 }, 'db')).toBe('5 credits and the search term “db”')
  })
})
