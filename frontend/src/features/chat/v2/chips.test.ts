import { describe, expect, it } from 'vitest'

import type { LastStep, PlanView } from '@/api/types'
import { fixtureView } from '@/features/plan/fixtures'
import { changeChips } from './chips'

const BEFORE = fixtureView('midway')

/** The plan after a step: the next version, the step as the last one. */
const after = (step: LastStep, patch: Partial<PlanView> = {}): PlanView => ({
  ...BEFORE,
  version: BEFORE.version + 1,
  last_step: step,
  ...patch,
})
const assistant = (...items: LastStep['items']): LastStep => ({
  actor: 'assistant',
  summary: 'x',
  items,
})

describe('changeChips', () => {
  it('words a course the turn added, and points at its row', () => {
    const chips = changeChips(
      BEFORE,
      after(assistant({ code: 'add', params: { code: 'INF361' } })),
      'ru',
    )
    expect(chips).toEqual([
      { key: '0:add', label: '+INF361', target: { kind: 'course', code: 'INF361' } },
    ])
  })

  it('an elective chosen for a slot is the course that was added', () => {
    const chips = changeChips(
      BEFORE,
      after(assistant({ code: 'choose_elective', params: { slot: 'INF3XX', code: 'INF361' } })),
      'en',
    )
    expect(chips.map((c) => c.label)).toEqual(['+INF361'])
  })

  it('a removal points at the timetable, where the change shows', () => {
    const [chip] = changeChips(
      BEFORE,
      after(assistant({ code: 'remove', params: { code: 'HUM201' } })),
      'ru',
    )
    expect(chip).toMatchObject({ label: '−HUM201', target: { kind: 'timetable' } })
  })

  it('names the preferences that are new, in the pane own words, and points at them', () => {
    const quiet = { ...BEFORE, preferences: { ...BEFORE.preferences, free_days: [] } }
    const chips = changeChips(
      quiet,
      after(assistant({ code: 'set_preferences', params: {} }), {
        preferences: { ...BEFORE.preferences, free_days: [{ day: 'fri', hard: true }] },
      }),
      'ru',
    )
    // "с 10:00" was already there: only the new Friday shows.
    expect(chips.map((c) => [c.label, c.target.kind])).toEqual([['пт свободна', 'prefs']])
  })

  it('a preference item that adds nothing new falls back to the step wording', () => {
    const [chip] = changeChips(
      BEFORE,
      after(assistant({ code: 'set_preferences', params: {} }), {
        preferences: BEFORE.preferences,
      }),
      'en',
    )
    expect(chip?.target.kind).toBe('prefs')
    expect(chip?.label).not.toBe('')
  })

  it('one chip per item, so a turn with a course and a pin has two', () => {
    const chips = changeChips(
      BEFORE,
      after(
        assistant(
          { code: 'add', params: { code: 'INF271' } },
          { code: 'pin', params: { section: 'INF351-02P' } },
        ),
      ),
      'en',
    )
    expect(chips.map((c) => c.label)).toEqual(['+INF271', 'pinned INF351-02P'])
  })

  it('gives nothing when the plan did not move, there was no plan before, or no step', () => {
    const step = assistant({ code: 'add', params: { code: 'INF361' } })
    expect(changeChips(BEFORE, { ...BEFORE, last_step: step }, 'ru')).toEqual([])
    expect(changeChips(null, after(step), 'ru')).toEqual([])
    expect(changeChips(BEFORE, after(step, { last_step: null }), 'ru')).toEqual([])
  })

  it('a newer version whose last step is the one before (a finalize) repeats no chips', () => {
    const step = assistant({ code: 'choose_elective', params: { slot: 'HUM3XX', code: 'HUM351' } })
    const chosen = after(step)
    expect(changeChips(chosen, { ...chosen, version: chosen.version + 1 }, 'ru')).toEqual([])
    // The same step read back from the database, its params keys in another order.
    const reread = assistant({ code: 'choose_elective', params: { code: 'HUM351', slot: 'HUM3XX' } })
    expect(changeChips(chosen, after(reread, { version: chosen.version + 1 }), 'ru')).toEqual([])
  })
})
