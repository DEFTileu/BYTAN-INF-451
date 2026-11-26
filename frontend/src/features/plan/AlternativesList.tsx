import { useMemo, useState, type ReactNode } from 'react'

import type { Meeting, TimetableMetrics } from '@/api/types'
import { Button, Tag } from '@/components/ui/primitives'
import { cn } from '@/lib/cn'
import { CompactWeek } from '@/features/timetable/CompactWeek'
import { placeMeetings } from '@/features/timetable/layout'
import { WeekGrid } from '@/features/timetable/WeekGrid'

import { labelText, variantDiff } from './format'
import { usePlan } from './PlanContext'
import { TOUCH } from './tone'

/** The current timetable and the variants beside it: the numbers and what differs on each, any one on the full grid. */
export function AlternativesList() {
  const { t, view, actions } = usePlan()
  const [shown, setShown] = useState<string | null>(null)
  const current = view.timetable
  if (!current) return null
  const plan = view.courses.map((c) => c.code)

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="m-0 text-[13px] font-semibold text-fg-2">{t.alternatives.title}</h4>
        <Button size="sm" className={TOUCH} onClick={actions.onShowAlternatives}>
          {t.alternatives.show}
        </Button>
      </div>
      {view.alternatives.length > 0 && (
        <ul className="m-0 flex list-none flex-col divide-y divide-line-2 overflow-hidden rounded-xl border border-line bg-surface p-0">
          <li aria-current="true" className="flex flex-col gap-1 bg-accent/5 px-3 py-2.5">
            <VariantSummary
              name={t.alternatives.current}
              labels={current.labels}
              metrics={current.metrics}
              aside={
                <Tag className="bg-accent/10 text-accent-ink">{t.alternatives.currentTag}</Tag>
              }
            />
          </li>
          {view.alternatives.map((alt) => {
            const diff = variantDiff(current.section_ids, alt)
            const on = shown === alt.id
            const name = t.alternatives.variant(alt.id)
            return (
              <li key={alt.id} className="flex flex-col gap-1.5 px-3 py-2.5">
                <VariantSummary
                  name={name}
                  labels={alt.labels}
                  metrics={alt.metrics}
                  change={
                    diff.added.length === 0 && diff.removed.length === 0
                      ? t.alternatives.sameSections
                      : t.alternatives.change(
                          diff.added.join(', ') || '—',
                          diff.removed.join(', ') || '—',
                        )
                  }
                  aside={
                    <Button
                      size="sm"
                      className={TOUCH}
                      aria-label={t.alternatives.selectLabel(alt.id)}
                      onClick={() => actions.onSelectAlternative(alt.id)}
                    >
                      {t.alternatives.select}
                    </Button>
                  }
                />
                <button
                  type="button"
                  aria-pressed={on}
                  aria-label={on ? undefined : t.alternatives.gridLabel(alt.id)}
                  onClick={() => setShown(on ? null : alt.id)}
                  className={cn(
                    'cursor-pointer self-start text-xs font-medium text-accent-ink hover:underline',
                    TOUCH,
                  )}
                >
                  {on ? t.alternatives.hideGrid : t.alternatives.showGrid}
                </button>
                {on && <VariantGrid name={name} meetings={alt.meetings} plan={plan} />}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

function VariantSummary({
  name,
  labels,
  metrics,
  change,
  aside,
}: {
  name: string
  labels: string[]
  metrics: TimetableMetrics | null
  change?: string
  aside: ReactNode
}) {
  const { t } = usePlan()
  const facts = metrics
    ? [
        t.timetable.summary(metrics.gaps, metrics.earliest_start, metrics.latest_end),
        t.alternatives.days(metrics.days.map((d) => t.days.short[d]).join(', ')),
        ...(metrics.min_seats === null ? [] : [t.alternatives.minSeats(metrics.min_seats)]),
      ]
    : []
  return (
    <>
      <div className="flex items-center gap-2">
        <b className="font-semibold">{name}</b>
        <span className="ml-auto">{aside}</span>
      </div>
      {labels.length > 0 && (
        <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
          {labels.map((l) => (
            <li key={l}>
              <Tag>{labelText(l, t)}</Tag>
            </li>
          ))}
        </ul>
      )}
      {facts.length > 0 && <span className="text-xs text-fg-2">{facts.join(' · ')}</span>}
      {change && <span className="text-xs text-fg-muted">{change}</span>}
    </>
  )
}

function VariantGrid({
  name,
  meetings,
  plan,
}: {
  name: string
  meetings: Meeting[]
  plan: string[]
}) {
  const { t, lang, compact } = usePlan()
  const placed = useMemo(() => placeMeetings(meetings, []), [meetings])
  return (
    <figure className="m-0 flex flex-col gap-2">
      <figcaption className="text-xs text-fg-muted">{t.alternatives.gridCaption(name)}</figcaption>
      {compact ? (
        <CompactWeek placed={placed} plan={plan} building={false} lang={lang} />
      ) : (
        <WeekGrid placed={placed} plan={plan} building={false} lang={lang} />
      )}
    </figure>
  )
}
