import type { LastStep, PlanView } from '@/api/types'
import type { PaneTarget } from '@/features/plan/focus'
import { prefChips } from '@/features/plan/prefChips'
import { STRINGS } from '@/features/plan/strings'
import type { Lang } from '@/features/plan/types'

/** One thing a turn changed in the plan, and the place in the pane that shows it. */
export interface ChangeChip {
  key: string
  label: string
  target: PaneTarget
}

const TIMETABLE: PaneTarget = { kind: 'timetable' }

// A step read back from the database has its params keys in another order than the one the turn sent.
const stepKey = (s: LastStep) =>
  JSON.stringify([s.actor, s.summary, s.items.map((i) => [i.code, Object.entries(i.params).sort()])])

/**
 * What the turn changed, from the plan before it and the plan after. The plan event carries the new
 * view and its last history step (a whole turn is one step), not a diff, so the chips are the step's
 * items worded in the plan pane's own strings; a preference item names the preferences that are new.
 * Nothing changed (a greeting, a declined confirmation) gives no chips.
 */
export function changeChips(before: PlanView | null, after: PlanView, lang: Lang): ChangeChip[] {
  const step = after.last_step
  if (!before || after.version <= before.version || !step) return []
  // A newer version with the same last step (a finalize, a seat refresh) changed nothing in the plan.
  if (before.last_step && stepKey(before.last_step) === stepKey(step)) return []
  const t = STRINGS[lang]
  const worded = (code: keyof typeof t.undo.items, params: Record<string, string>) =>
    t.undo.items[code](params)
  const chips: ChangeChip[] = []
  step.items.forEach((item, i) => {
    const { code, params } = item
    const key = `${i}:${code}`
    const course = params.code ?? ''
    switch (code) {
      case 'add':
      case 'restore':
      case 'choose_elective':
        chips.push({ key, label: `+${course}`, target: { kind: 'course', code: course } })
        break
      case 'remove':
        chips.push({ key, label: `−${course}`, target: TIMETABLE })
        break
      case 'set_preferences': {
        const had = new Set(prefChips(before.preferences, before.interests, t).map((c) => c.label))
        const added = prefChips(after.preferences, after.interests, t).filter(
          (c) => !had.has(c.label),
        )
        const target: PaneTarget = { kind: 'prefs' }
        if (added.length === 0) chips.push({ key, label: worded(code, params), target })
        for (const c of added) chips.push({ key: `${key}:${c.key}`, label: c.label, target })
        break
      }
      case 'note':
        break
      case 'set_registered':
        chips.push({ key, label: worded(code, params), target: { kind: 'course', code: course } })
        break
      default:
        chips.push({ key, label: worded(code, params), target: TIMETABLE })
    }
  })
  return chips
}
