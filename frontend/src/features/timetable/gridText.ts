import type { SectionKind, Weekday } from '@/api/types'
import { STRINGS } from '@/features/plan/strings'
import type { Lang } from '@/features/plan/types'

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** The words a week grid prints, in the plan pane's language; English unless a pane says otherwise. */
export function gridText(lang: Lang = 'en') {
  const t = STRINGS[lang]
  return {
    day: (d: Weekday) => cap(t.days.short[d]),
    kind: (k: SectionKind) => cap(t.kind[k]),
    kindShort: (k: SectionKind) => t.grid.kindShort[k],
    break: t.grid.break,
    mark: t.grid.mark,
    markLabel: t.grid.markLabel,
  }
}
