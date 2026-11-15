import type { PlanOp, PlanPreferences, InterestTag } from '@/api/types'

import type { Strings } from './strings'

export interface PrefChip {
  key: string
  label: string
  /** null: not a hard/soft choice (gaps, interests, preferred instructors). */
  hard: boolean | null
  toggle: PlanOp | null
  remove: PlanOp
}

type Prefs = Extract<PlanOp, { op: 'set_preferences' }>
type ClearKey = NonNullable<Prefs['clear']>[number]

const set = (patch: Omit<Prefs, 'op'>): PlanOp => ({ op: 'set_preferences', ...patch })
const clear = (key: ClearKey): PlanOp => set({ clear: [key] })

/** A list preference with one entry removed; the whole key is cleared when it was the last one. */
function without<T>(
  list: T[],
  item: T,
  key: ClearKey,
  make: (rest: T[]) => Omit<Prefs, 'op'>,
): PlanOp {
  const rest = list.filter((x) => x !== item)
  return rest.length === 0 ? clear(key) : set(make(rest))
}

/** One chip per stored preference, each with the op that flips its strictness and the op that removes it. */
export function prefChips(
  prefs: PlanPreferences,
  interests: InterestTag[],
  t: Strings,
): PrefChip[] {
  const chips: PrefChip[] = []
  for (const f of prefs.free_days) {
    chips.push({
      key: `free:${f.day}`,
      label: t.prefs.freeDay(t.days.short[f.day]),
      hard: f.hard,
      toggle: set({
        free_days: prefs.free_days.map((x) => (x.day === f.day ? { ...x, hard: !x.hard } : x)),
      }),
      remove: without(prefs.free_days, f, 'free_days', (free_days) => ({ free_days })),
    })
  }
  if (prefs.earliest_start) {
    const { time, hard } = prefs.earliest_start
    chips.push({
      key: 'earliest',
      label: t.prefs.earliest(time),
      hard,
      toggle: set({ earliest_start: { time, hard: !hard } }),
      remove: clear('earliest_start'),
    })
  }
  if (prefs.latest_end) {
    const { time, hard } = prefs.latest_end
    chips.push({
      key: 'latest',
      label: t.prefs.latest(time),
      hard,
      toggle: set({ latest_end: { time, hard: !hard } }),
      remove: clear('latest_end'),
    })
  }
  if (prefs.minimize_gaps) {
    chips.push({
      key: 'gaps',
      label: t.prefs.gaps,
      hard: null,
      toggle: null,
      remove: set({ minimize_gaps: false }),
    })
  }
  for (const name of prefs.avoid_instructors) {
    chips.push({
      key: `avoid:${name}`,
      label: t.prefs.avoid(name),
      hard: true,
      toggle: null,
      remove: without(prefs.avoid_instructors, name, 'avoid_instructors', (avoid_instructors) => ({
        avoid_instructors,
      })),
    })
  }
  for (const name of prefs.prefer_instructors) {
    chips.push({
      key: `prefer:${name}`,
      label: t.prefs.prefer(name),
      hard: null,
      toggle: null,
      remove: without(
        prefs.prefer_instructors,
        name,
        'prefer_instructors',
        (prefer_instructors) => ({
          prefer_instructors,
        }),
      ),
    })
  }
  for (const tag of interests) {
    chips.push({
      key: `interest:${tag}`,
      label: t.prefs.interest(t.prefs.interests[tag]),
      hard: null,
      toggle: null,
      remove: without(interests, tag, 'interests', (rest) => ({ interests: rest })),
    })
  }
  return chips
}
