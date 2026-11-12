import { expect, it } from 'vitest'
import {
  formatNumber,
  maxScore,
  metCount,
  sameScoreAs,
  signalRows,
  variantRanks,
} from '@/features/schedule/variantRanking'
import {
  SECTION_A,
  VARIANT_1,
  VARIANT_2,
  score,
  variant,
} from '@/features/schedule/variantFixtures'

const timetables = [VARIANT_1, VARIANT_2]

it('counts met preferences without the always-present compactness signal', () => {
  expect(metCount(VARIANT_1)).toEqual({ met: 2, total: 3 })
  expect(metCount(VARIANT_2)).toEqual({ met: 1, total: 3 })
})

it('sums the weights of every returned signal for the maximum score', () => {
  expect(maxScore(VARIANT_1)).toBe(9.5)
  expect(maxScore(variant([SECTION_A], []))).toBe(0)
})

it('marks the first variant best when it alone has the top score', () => {
  expect(variantRanks(timetables)).toEqual(['best', 'other'])
})

it('marks every variant that shares the top score as tied for best', () => {
  const equal = [
    variant([SECTION_A], [score('compactness', true, 1)]),
    variant([SECTION_A], [score('compactness', true, 1)]),
    variant([SECTION_A], [score('compactness', false, 1)]),
  ]
  expect(variantRanks(equal)).toEqual(['tied', 'tied', 'other'])
})

it('reports a single variant as the only one, and never invents a winner with no preferences', () => {
  expect(variantRanks([VARIANT_1])).toEqual(['only'])
  const none = [variant([SECTION_A], []), variant([SECTION_A], [])]
  expect(variantRanks(none)).toEqual(['tied', 'tied'])
})

it('points a lower variant at the earlier one with the same score', () => {
  const list = [
    variant([SECTION_A], [score('earliest_start', true, 3)]),
    variant([SECTION_A], [score('earliest_start', false, 3)]),
    variant([SECTION_A], [score('earliest_start', false, 3)]),
  ]
  expect(sameScoreAs(list, 2)).toBe(2)
  expect(sameScoreAs(list, 1)).toBeNull()
  expect(sameScoreAs(list, 0)).toBeNull()
})

it('lists signals once, asked-for ones apart from compactness', () => {
  expect(signalRows(timetables)).toEqual({
    stated: ['earliest_start', 'free_friday', 'preferred_instructor'],
    neutral: ['compactness'],
  })
})

it('formats scores with at most one decimal and never rounds a half point away', () => {
  expect(formatNumber(7.5)).toBe('7.5')
  expect(formatNumber(7)).toBe('7')
  expect(formatNumber(7.55)).toBe('7.6')
})
