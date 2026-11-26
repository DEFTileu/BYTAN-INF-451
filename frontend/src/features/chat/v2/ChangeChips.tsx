import { useId } from 'react'

import type { PaneTarget } from '@/features/plan/focus'
import type { ChangeChip } from './chips'
import type { ChatStrings } from './strings'

const SHOWN = 5

/** What a turn changed in the plan, one chip each; a tap brings the pane to the change. */
export function ChangeChips({
  chips,
  t,
  onJump,
}: {
  chips: ChangeChip[]
  t: ChatStrings
  onJump: (target: PaneTarget) => void
}) {
  const heading = useId()
  if (chips.length === 0) return null
  return (
    <div className="flex flex-col gap-1.5">
      <span
        id={heading}
        className="text-[11px] font-semibold tracking-wide text-fg-subtle uppercase"
      >
        {t.chips.group}
      </span>
      <ul aria-labelledby={heading} className="m-0 flex list-none flex-wrap gap-1.5 p-0">
        {chips.slice(0, SHOWN).map((chip) => (
          <li key={chip.key}>
            <button
              type="button"
              aria-label={t.chips.show(chip.label)}
              onClick={() => onJump(chip.target)}
              className="press inline-flex min-h-[26px] cursor-pointer items-center rounded-lg bg-c1-bg px-2.5 text-xs text-c1-ink hover:bg-accent-soft/40 max-sm:min-h-11"
            >
              {chip.label}
            </button>
          </li>
        ))}
        {chips.length > SHOWN && (
          <li className="inline-flex min-h-[26px] items-center text-xs text-fg-muted">
            {t.chips.more(chips.length - SHOWN)}
          </li>
        )}
      </ul>
    </div>
  )
}
