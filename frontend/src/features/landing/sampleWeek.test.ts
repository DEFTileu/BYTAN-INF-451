import { describe, expect, it } from 'vitest'

import {
  BLOCKS,
  LATE_ROW,
  ROWS,
  STORY_STEPS,
  clashes,
  storyLayout,
  weekFacts,
  wishLayout,
} from './sampleWeek'

describe('landing sample week', () => {
  it('starts with the one clash the story talks about and ends without any', () => {
    expect(clashes(storyLayout(0))).toEqual([['dbN', 'netN']])
    expect(clashes(storyLayout(2))).toEqual([['dbN', 'netN']])
    for (let step = 3; step < STORY_STEPS; step++) expect(clashes(storyLayout(step))).toEqual([])
  })

  it('swaps the locked course out after the second step', () => {
    expect(storyLayout(1).mlN).toBeDefined()
    for (let step = 2; step < STORY_STEPS; step++) {
      expect(storyLayout(step).mlN).toBeUndefined()
      expect(storyLayout(step).prN).toBeDefined()
    }
  })

  it.each([
    [false, false],
    [true, false],
    [false, true],
    [true, true],
  ])(
    'builds a clash-free week that keeps the wishes (free Friday %s, late start %s)',
    (fri, late) => {
      const layout = wishLayout(fri, late)
      const facts = weekFacts(layout)
      expect(clashes(layout)).toEqual([])
      expect(facts.freeDays.includes(4)).toBe(fri)
      expect(facts.firstRow >= LATE_ROW).toBe(late)
      for (const [id, slot] of Object.entries(layout)) {
        expect(slot[1] + BLOCKS[id as keyof typeof BLOCKS].len).toBeLessThanOrEqual(ROWS)
      }
    },
  )

  it('counts the free periods between classes', () => {
    expect(weekFacts(wishLayout(false, false))).toMatchObject({ days: 5, firstRow: 0, gaps: 6 })
    expect(weekFacts(wishLayout(true, true))).toMatchObject({ days: 4, firstRow: 2, gaps: 1 })
  })
})
