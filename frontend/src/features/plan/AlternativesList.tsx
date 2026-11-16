import { useMemo, useState } from 'react'

import type { Meeting, TimetableMetrics } from '@/api/types'
import { Button, Tag } from '@/components/ui/primitives'
import { CompactWeek } from '@/features/timetable/CompactWeek'
import { placeMeetings } from '@/features/timetable/layout'
import { MiniWeek } from '@/features/timetable/VariantCompare'
import { WeekGrid } from '@/features/timetable/WeekGrid'

import { labelText, variantDiff } from './format'
import { usePlan } from './PlanContext'
import { TOUCH } from './tone'

/** The current timetable and the variants beside it: a thumbnail and the numbers on each, any one on the full grid. */
export function AlternativesList() {
  const { t, view, actions } = usePlan()
  const [shown, setShown] = useState<string | null>(null)
  const current = view.timetable
  if (!current) return null
  const plan = view.courses.map((c) => c.code)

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
            <VariantSummary
              name={t.alternatives.current}
              labels={current.labels}
              metrics={current.metrics}
              meetings={current.meetings}
              plan={plan}
            />
          </li>
          {view.alternatives.map((alt) => {
            const diff = variantDiff(current.section_ids, alt)
            const on = shown === alt.id
            const name = t.alternatives.variant(alt.id)
            return (
              <li
                key={alt.id}
                className="flex flex-col gap-2 rounded-xl border border-line bg-surface p-3"
              >
                <VariantSummary
                  name={name}
                  labels={alt.labels}
                  metrics={alt.metrics}
                  meetings={alt.meetings}
                  plan={plan}
                  change={
                    diff.added.length === 0 && diff.removed.length === 0
                      ? t.alternatives.sameSections
                      : t.alternatives.change(
                          diff.added.join(', ') || '—',
                          diff.removed.join(', ') || '—',
                        )
                  }
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    className={TOUCH}
                    aria-label={t.alternatives.selectLabel(alt.id)}
                    onClick={() => actions.onSelectAlternative(alt.id)}
                  >
                    {t.alternatives.select}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className={TOUCH}
                    aria-pressed={on}
                    aria-label={on ? undefined : t.alternatives.gridLabel(alt.id)}
                    onClick={() => setShown(on ? null : alt.id)}
                  >
                    {on ? t.alternatives.hideGrid : t.alternatives.showGrid}
                  </Button>
                </div>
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
  meetings,
  plan,
  change,
}: {
  name: string
  labels: string[]
  metrics: TimetableMetrics | null
  meetings: Meeting[]
  plan: string[]
  change?: string
}) {
  const { t } = usePlan()
  const placed = useMemo(() => placeMeetings(meetings, []), [meetings])
  const facts = metrics
    ? [
        t.timetable.summary(metrics.gaps, metrics.earliest_start, metrics.latest_end),
        t.alternatives.days(metrics.days.map((d) => t.days.short[d]).join(', ')),
        ...(metrics.min_seats === null ? [] : [t.alternatives.minSeats(metrics.min_seats)]),
      ]
    : []
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="flex min-w-0 flex-col gap-2">
        <b className="font-semibold">{name}</b>
        <Labels labels={labels} />
        {facts.length > 0 && <span className="text-[13px] text-fg-2">{facts.join(' · ')}</span>}
        {change && <span className="text-[13px] text-fg-muted">{change}</span>}
      </div>
      <MiniWeek placed={placed} plan={plan} />
    </div>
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
      <figcaption className="text-[13px] text-fg-muted">
        {t.alternatives.gridCaption(name)}
      </figcaption>
      {compact ? (
        <CompactWeek placed={placed} plan={plan} building={false} lang={lang} />
      ) : (
        <WeekGrid placed={placed} plan={plan} building={false} lang={lang} />
      )}
    </figure>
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
