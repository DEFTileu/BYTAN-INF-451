import type { IconName } from '@/components/icons/Icon'

export type Status = { icon: IconName; look: string; text: string }

const PROBLEM = 'bg-danger-bg text-danger-ink'
const SOLVED = 'bg-success-bg text-success'

/** What the plan card says before the story starts. */
export const BY_HAND: Status = {
  icon: 'alert',
  look: PROBLEM,
  text: 'One clash, one locked course',
}

export type Step = {
  title: string
  /** Shown under the week once the step has played. */
  status: Status
  body?: string
  you?: string
  bytan?: string
  rows?: { code: string; title: string; state: string; ok: boolean }[]
}

const FIRST: Step = {
  title: 'Registration week, done by hand',
  body: 'You pick sections one by one. Two of them land on the same Tuesday slot, and one course is a grey row with no reason given.',
  status: BY_HAND,
}

/** The scroll story. Step n leaves the week as `storyLayout(n)` in sampleWeek.ts. */
export const STEPS: Step[] = [
  FIRST,
  {
    title: 'Ask why a course is locked',
    you: 'Why can’t I take Machine Learning?',
    bytan: 'INF 395 needs MAT 271 Probability, and it is not in your transcript yet.',
    rows: [
      { code: 'MAT 271', title: 'Probability', state: 'Missing', ok: false },
      { code: 'INF 251', title: 'Data Structures', state: 'Passed, B', ok: true },
    ],
    status: { icon: 'lock', look: PROBLEM, text: 'INF 395 is locked: MAT 271 is missing' },
  },
  {
    title: 'Change the plan in a sentence',
    you: 'Swap it for Probability then.',
    bytan: 'Done. MAT 271 takes its place: the lecture on Thursday, the practice on Wednesday.',
    status: { icon: 'alert', look: PROBLEM, text: 'One clash left on Tuesday' },
  },
  {
    title: 'Let it find the clashes',
    you: 'Build me a timetable without clashes.',
    bytan:
      'Databases and Computer Networks both sat on Tuesday at 10:30. I moved the Networks lecture to Thursday. Nothing overlaps now.',
    status: { icon: 'check', look: SOLVED, text: 'No clashes' },
  },
  {
    title: 'Say what kind of week you want',
    you: 'Keep Friday free. Nothing before 10:30.',
    bytan: 'Done. Friday is empty and every day starts at 10:30 or later.',
    status: { icon: 'check', look: SOLVED, text: 'No clashes, Friday free, first class 10:30' },
  },
  {
    title: 'Save it, then register yourself',
    you: 'Save this one.',
    bytan:
      'Saved. Take the section list to the SDU portal and enroll there yourself. I never do that step for you.',
    status: {
      icon: 'check',
      look: 'bg-c1-bg text-c1-ink',
      text: 'Saved. You enroll in SDU yourself.',
    },
  },
]

/** Step n of the story, counted from 1. */
export const stepAt = (n: number): Step => STEPS[n - 1] ?? FIRST

// Playback runs in ticks: one typed character per tick, then a pause while the assistant "thinks",
// then its reply a word at a time, then a short hold before the week changes.
export const TICK_MS = 24
const THINK = 24
const PER_WORD = 2
const HOLD = 10

const wordCount = (step: Step) => step.bytan?.split(' ').length ?? 0

/** The tick at which a step has finished playing. */
export const stepEnd = (step: Step) =>
  step.you ? step.you.length + THINK + wordCount(step) * PER_WORD + HOLD : HOLD

/** How much of a step is on screen `tick` ticks after it started. */
export function frame(step: Step, tick: number) {
  const asked = step.you?.length ?? 0
  const words = Math.max(
    0,
    Math.min(wordCount(step), Math.floor((tick - asked - THINK) / PER_WORD)),
  )
  return {
    typed: Math.min(asked, tick),
    thinking: asked > 0 && tick >= asked && words === 0,
    words,
    answered: words > 0 && words === wordCount(step),
    done: tick >= stepEnd(step),
  }
}
