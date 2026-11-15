import { BrandMark } from '@/components/ui/BrandMark'
import type { PlanView } from '@/api/types'
import { termLabel } from '@/features/plan/format'
import { STRINGS } from '@/features/plan/strings'
import type { Lang } from '@/features/plan/types'
import { nextStepLabel } from './nextSteps'
import { CHAT } from './strings'

/**
 * The empty chat: the semester's brief from the plan the server holds (term, credits, what is left
 * to choose) and its `next_actions` as buttons, instead of fixed suggestions. A chat that opens
 * gets the same brief from the server as its first message; this is what shows before there is one.
 */
export function EmptyStateV2({
  view,
  lang,
  disabled,
  onStep,
}: {
  view: PlanView | null
  lang: Lang
  disabled: boolean
  onStep: (action: string, said: string) => void
}) {
  const t = CHAT[lang]
  const p = STRINGS[lang]
  const open =
    view?.slots.filter((s) => !s.choice && !s.skipped).map((s) => s.group ?? s.code) ?? []
  const blocked = view?.issues.some((i) => i.severity === 'blocking') ?? false
  return (
    <div className="anim-rise flex flex-1 flex-col justify-center gap-6 pb-12">
      <span
        aria-hidden="true"
        className="flex h-12 w-12 items-center justify-center rounded-[14px] bg-brand"
      >
        <BrandMark className="h-8" />
      </span>
      <div className="flex flex-col gap-2">
        {view && (
          <p className="m-0 text-[13px] font-medium text-fg-muted">
            {termLabel(view.term, p)} · {view.term.mode === 'live' ? p.term.live : p.term.preview}
          </p>
        )}
        <h2 className="font-display text-[22px] leading-tight font-medium sm:text-[32px]">
          {t.empty.title}
        </h2>
        {view ? (
          <p className="m-0 text-fg-muted">
            {[
              t.empty.plan(view.courses.length, view.credits, view.credit_limit),
              open.length > 0 && t.empty.slots(open.join(', ')),
              blocked && t.empty.blocked,
            ]
              .filter(Boolean)
              .join(' ')}
          </p>
        ) : (
          <p className="m-0 text-fg-muted">{t.empty.unavailable}</p>
        )}
      </div>
      {view && view.next_actions.length > 0 && (
        <div className="flex flex-col gap-2">
          <div role="group" aria-label={t.empty.hint} className="flex flex-wrap gap-2">
            {view.next_actions.map((action) => {
              const label = nextStepLabel(action, view, lang)
              return (
                <button
                  key={action}
                  type="button"
                  disabled={disabled}
                  onClick={() => onStep(action, label)}
                  className="press inline-flex min-h-11 cursor-pointer items-center rounded-full border border-line-strong bg-surface-2 px-4 py-2 text-left font-medium hover:border-accent-soft hover:bg-surface disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {label}
                </button>
              )
            })}
          </div>
          <p className="m-0 text-xs text-fg-muted">{t.empty.hint}</p>
        </div>
      )}
    </div>
  )
}
