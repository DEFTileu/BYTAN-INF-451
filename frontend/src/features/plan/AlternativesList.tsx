import { Button, Tag } from '@/components/ui/primitives'
import { cn } from '@/lib/cn'

import { labelText, variantDiff } from './format'
import { usePlan } from './PlanContext'
import { TOUCH } from './tone'

/** The current timetable and the variants beside it, each with what makes it different. */
export function AlternativesList() {
  const { t, view, actions } = usePlan()
  const current = view.timetable
  if (!current) return null

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="m-0 text-[13px] font-semibold text-fg-2">{t.alternatives.title}</h4>
        <Button size="sm" className={TOUCH} onClick={actions.onShowAlternatives}>
          {t.alternatives.show}
        </Button>
      </div>
      {view.alternatives.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          <li
            aria-current="true"
            className="flex flex-col gap-2 rounded-xl border-[1.5px] border-accent bg-surface p-3"
          >
            <b className="font-semibold">{t.alternatives.current}</b>
            <Labels labels={current.labels} />
          </li>
          {view.alternatives.map((alt) => {
            const diff = variantDiff(current.section_ids, alt)
            return (
              <li
                key={alt.id}
                className={cn('flex flex-col gap-2 rounded-xl border border-line bg-surface p-3')}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <b className="font-semibold">{t.alternatives.variant(alt.id)}</b>
                  <Button
                    size="sm"
                    className={TOUCH}
                    aria-label={t.alternatives.selectLabel(alt.id)}
                    onClick={() => actions.onSelectAlternative(alt.id)}
                  >
                    {t.alternatives.select}
                  </Button>
                </div>
                <Labels labels={alt.labels} />
                <span className="text-[13px] text-fg-muted">
                  {diff.added.length === 0 && diff.removed.length === 0
                    ? t.alternatives.sameSections
                    : t.alternatives.change(
                        diff.added.join(', ') || '—',
                        diff.removed.join(', ') || '—',
                      )}
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

function Labels({ labels }: { labels: string[] }) {
  const { t } = usePlan()
  if (labels.length === 0) return null
  return (
    <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
      {labels.map((l) => (
        <li key={l}>
          <Tag>{labelText(l, t)}</Tag>
        </li>
      ))}
    </ul>
  )
}
