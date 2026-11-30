import type { SectionKind } from '@/api/types'
import { FIRST_START, fmt } from '@/lib/periods'
import type { Tone } from '@/lib/tone'

// The sample week the landing page animates. Nothing here comes from the API.

export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] as const
export const ROWS = 7
export const rowTime = (row: number) => fmt(FIRST_START + row * 60)

type Block = {
  code: string
  title: string
  kind: SectionKind
  tone: Tone
  /** Periods the meeting lasts. */
  len: number
  locked?: true
}

export const BLOCKS = {
  seN: { code: 'INF 351', title: 'Software Engineering', kind: 'lecture', tone: 1, len: 2 },
  seP: { code: 'INF 351', title: 'Software Engineering', kind: 'practice', tone: 1, len: 1 },
  dbN: { code: 'INF 264', title: 'Databases', kind: 'lecture', tone: 2, len: 2 },
  dbP: { code: 'INF 264', title: 'Databases', kind: 'practice', tone: 2, len: 1 },
  netN: { code: 'INF 372', title: 'Computer Networks', kind: 'lecture', tone: 4, len: 2 },
  netP: { code: 'INF 372', title: 'Computer Networks', kind: 'practice', tone: 4, len: 1 },
  mlN: {
    code: 'INF 395',
    title: 'Machine Learning',
    kind: 'lecture',
    tone: 5,
    len: 2,
    locked: true,
  },
  prN: { code: 'MAT 271', title: 'Probability', kind: 'lecture', tone: 3, len: 2 },
  prP: { code: 'MAT 271', title: 'Probability', kind: 'practice', tone: 3, len: 1 },
} satisfies Record<string, Block>

export type BlockId = keyof typeof BLOCKS
export const BLOCK_IDS = Object.keys(BLOCKS) as BlockId[]
export const block = (id: BlockId): Block => BLOCKS[id]

/** Where a block starts: weekday index and period row. A block missing from a layout is not in the plan. */
export type Slot = readonly [day: number, row: number]
export type Layout = Partial<Record<BlockId, Slot>>

const PICKED: Layout = {
  seN: [0, 0],
  seP: [2, 4],
  dbN: [1, 1],
  dbP: [4, 5],
  netN: [1, 2],
  netP: [4, 0],
}
/** Sections picked by hand: two lectures share Tuesday 10:30 and one course is locked. */
const BY_HAND: Layout = { ...PICKED, mlN: [3, 1] }
const SWAPPED: Layout = { ...PICKED, prN: [3, 1], prP: [2, 1] }
const NO_CLASH: Layout = { ...SWAPPED, netN: [3, 3] }
const FREE_FRIDAY: Layout = { ...NO_CLASH, netP: [0, 2], dbP: [1, 3] }
const LATE_START: Layout = {
  seN: [0, 2],
  seP: [2, 4],
  dbN: [1, 2],
  dbP: [4, 3],
  netN: [3, 4],
  netP: [4, 2],
  prN: [3, 2],
  prP: [2, 2],
}
const BOTH_WISHES: Layout = { ...LATE_START, netP: [0, 4], dbP: [1, 4] }

const STORY_LAYOUTS: Layout[] = [
  BY_HAND,
  BY_HAND,
  BY_HAND,
  SWAPPED,
  NO_CLASH,
  BOTH_WISHES,
  BOTH_WISHES,
]

/** The week at each step of the scroll story, hero first. */
export const storyLayout = (step: number): Layout => STORY_LAYOUTS[step] ?? BY_HAND
export const STORY_STEPS = STORY_LAYOUTS.length

export const LATE_ROW = 2

export function wishLayout(freeFriday: boolean, lateStart: boolean): Layout {
  if (freeFriday) return lateStart ? BOTH_WISHES : FREE_FRIDAY
  return lateStart ? LATE_START : NO_CLASH
}

function placed(layout: Layout) {
  return BLOCK_IDS.flatMap((id) => {
    const slot = layout[id]
    return slot ? [{ id, day: slot[0], from: slot[1], to: slot[1] + BLOCKS[id].len }] : []
  })
}

/** Every pair of blocks that share a period. */
export function clashes(layout: Layout): [BlockId, BlockId][] {
  const all = placed(layout)
  return all.flatMap((a, i) =>
    all
      .slice(i + 1)
      .filter((b) => a.day === b.day && a.from < b.to && b.from < a.to)
      .map((b): [BlockId, BlockId] => [a.id, b.id]),
  )
}

export function weekFacts(layout: Layout) {
  const all = placed(layout)
  const busy = DAYS.map((_, day) => all.filter((b) => b.day === day))
  const gaps = busy.reduce((sum, day) => {
    if (day.length === 0) return sum
    const span = Math.max(...day.map((b) => b.to)) - Math.min(...day.map((b) => b.from))
    return sum + span - day.reduce((n, b) => n + b.to - b.from, 0)
  }, 0)
  return {
    days: busy.filter((day) => day.length > 0).length,
    freeDays: busy.flatMap((day, i) => (day.length === 0 ? [i] : [])),
    firstRow: Math.min(...all.map((b) => b.from)),
    gaps,
  }
}
