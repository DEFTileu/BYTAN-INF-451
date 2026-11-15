import { Icon } from '@/components/icons/Icon'

import { PaneSection } from './PaneSection'
import { usePlan } from './PlanContext'
import { PreferenceForm } from './PreferenceForm'
import { prefChips } from './prefChips'

export function PreferenceChips() {
  const { t, view, actions } = usePlan()
  const chips = prefChips(view.preferences, view.interests, t)
  return (
    <PaneSection title={t.prefs.title} anchor="plan-prefs">
      {chips.length === 0 ? (
        <p className="m-0 text-[13px] text-fg-muted">{t.prefs.empty}</p>
      ) : (
        <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
          {chips.map((chip) => (
            <li
              key={chip.key}
              className="inline-flex items-center gap-1 rounded-full border border-line-strong bg-surface py-0.5 pr-1 pl-3 text-[13px]"
            >
              <span>{chip.label}</span>
              {chip.hard !== null && chip.toggle && (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    aria-label={(chip.hard ? t.prefs.makeSoft : t.prefs.makeHard)(chip.label)}
                    onClick={() => chip.toggle && actions.onOp(chip.toggle)}
                    className="press min-h-7 cursor-pointer rounded-full px-1.5 font-medium text-accent-ink hover:bg-muted max-sm:min-h-11"
                  >
                    {chip.hard ? t.prefs.hard : t.prefs.soft}
                  </button>
                </>
              )}
              <button
                type="button"
                aria-label={t.prefs.remove(chip.label)}
                onClick={() => actions.onOp(chip.remove)}
                className="press flex size-7 cursor-pointer items-center justify-center rounded-full text-fg-muted hover:bg-muted hover:text-fg max-sm:size-11"
              >
                <Icon name="close" size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <PreferenceForm />
    </PaneSection>
  )
}
