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
  if (chips.length === 0) return null
  return (
    <ul aria-label={t.chips.group} className="m-0 flex list-none flex-wrap gap-2 p-0">
      {chips.slice(0, SHOWN).map((chip) => (
        <li key={chip.key}>
          <button
            type="button"
            aria-label={t.chips.show(chip.label)}
            onClick={() => onJump(chip.target)}
            className="press inline-flex min-h-8 cursor-pointer items-center rounded-full border border-line-strong bg-surface px-3 text-[13px] font-medium hover:border-accent-soft max-sm:min-h-11"
          >
            {chip.label}
          </button>
        </li>
      ))}
      {chips.length > SHOWN && (
        <li className="inline-flex min-h-8 items-center text-[13px] text-fg-muted">
          {t.chips.more(chips.length - SHOWN)}
        </li>
      )}
    </ul>
  )
}
