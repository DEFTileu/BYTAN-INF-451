import { useId, useState } from 'react'

import type { ChecklistRow, FinalSnapshot } from '@/api/types'
import { Icon } from '@/components/icons/Icon'
import { Button, Tag } from '@/components/ui/primitives'
import { cn } from '@/lib/cn'

import {
  checklistGroups,
  checklistOrder,
  courseTitle,
  minutesAgo,
  sectionTimes,
  type ChecklistGroup,
} from './format'
import { Notice } from './Notice'
import { usePlan } from './PlanContext'
import { StatusLine } from './StatusLine'
import { TONE_BOX, TOUCH } from './tone'

/** At or under this many seats a course goes under "register these first": a display threshold, the order itself is the server's. */
const LOW_SEATS = 10

const HEADING = 'm-0 text-xs font-semibold tracking-[0.04em] text-fg-muted uppercase'

export function Checklist({ final }: { final: FinalSnapshot }) {
  const { t, now } = usePlan()
  const [copy, setCopy] = useState<'copied' | 'failed' | null>(null)
  const titleId = useId()
  const rows = checklistOrder(final.rows)
  const groups = checklistGroups(rows)
  const urgent = groups.filter((g) => g.gone || (g.seats !== null && g.seats <= LOW_SEATS))
  const rest = groups.filter((g) => !urgent.includes(g))
  const done = rows.filter((r) => r.registered || final.done.includes(r.section_id)).length

  const copyCodes = async () => {
    const codes = rows.filter((r) => !r.registered && !r.gone).map((r) => r.section_id)
    try {
      await navigator.clipboard.writeText(codes.join('\n'))
      setCopy('copied')
    } catch {
      setCopy('failed')
    }
  }

  return (
    <section
      id="plan-checklist"
      aria-labelledby={titleId}
      className="flex min-w-0 flex-col gap-2.5"
    >
      <div className="flex items-center gap-2">
        <h3 id={titleId} className="m-0 text-[15px] font-semibold">
          {t.checklist.title}
        </h3>
        <Button size="sm" className={cn('ml-auto', TOUCH)} onClick={() => void copyCodes()}>
          {t.checklist.copy}
        </Button>
      </div>
      <p className="m-0 text-xs text-fg-muted">{t.checklist.intro}</p>
      <p className="m-0 text-xs text-fg-muted">
        {t.checklist.progress(done, rows.length)} ·{' '}
        {t.checklist.seatsAt(minutesAgo(final.seats_at, now))}
        {copy && ' · '}
        <span role="status">
          {copy === 'copied' && t.checklist.copied}
          {copy === 'failed' && t.checklist.copyFailed}
        </span>
      </p>
      {final.outdated && <Notice tone="warning">{t.checklist.outdated}</Notice>}
      {urgent.length > 0 && <GroupList title={t.checklist.first} groups={urgent} />}
      {rest.length > 0 && (
        <GroupList title={urgent.length > 0 ? t.checklist.then : undefined} groups={rest} />
      )}
    </section>
  )
}

/** Back to the plan and a seat refresh: the pane's footer while the checklist is open. */
export function ChecklistFooter({ onBack }: { onBack: () => void }) {
  const { t, actions, compact } = usePlan()
  return (
    <footer
      className={cn(
        'flex shrink-0 items-center gap-2 border-t border-line-2 bg-surface py-3',
        compact ? 'px-4 pb-6' : 'px-5',
      )}
    >
      <Button variant="ghost" className="max-sm:min-h-11" onClick={onBack}>
        {t.checklist.back}
      </Button>
      <Button className="ml-auto max-sm:min-h-11" onClick={actions.onRefreshSeats}>
        <Icon name="retry" size={14} />
        {t.checklist.refresh}
      </Button>
    </footer>
  )
}

function GroupList({ title, groups }: { title?: string; groups: ChecklistGroup[] }) {
  return (
    <>
      {title && <h4 className={cn(HEADING, 'mt-1.5')}>{title}</h4>}
      <ol className="m-0 flex list-none flex-col divide-y divide-line-2 overflow-hidden rounded-xl border border-line bg-surface p-0">
        {groups.map((g) => (
          <GroupItem key={g.code} group={g} />
        ))}
      </ol>
    </>
  )
}

function GroupItem({ group: g }: { group: ChecklistGroup }) {
  const { t, view } = usePlan()
  const title = courseTitle(view, g.code)
  const pending = g.rows.filter((r) => !r.registered)
  const backups = pending.flatMap((r) => r.backups)

  return (
    <li className={cn('flex flex-col gap-1 px-3 py-2.5', g.gone && 'bg-danger-bg/40')}>
      <div className="flex items-start justify-between gap-3">
        <span className="min-w-0">
          <code className="font-mono text-xs font-semibold">{g.code}</code>
          {title && ` ${title}`}
        </span>
        <SeatsTag group={g} />
      </div>
      <ul className="m-0 flex list-none flex-wrap gap-1 p-0">
        {g.rows.map((row) => (
          <li key={row.section_id}>
            <SectionChip row={row} />
          </li>
        ))}
      </ul>
      {g.gone && (
        <StatusLine icon="alert" tone="danger" className="text-xs">
          <b className="font-semibold">{t.checklist.gone}</b> · {t.checklist.goneHint}
        </StatusLine>
      )}
      {!g.registered &&
        (backups.length === 0 ? (
          <span className="text-xs text-fg-muted">{t.checklist.noBackup}</span>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-0.5 p-0 text-xs text-fg-muted">
            {backups.map((b) => {
              const also = b.replaces.filter((id) => id !== b.for_section)
              return (
                <li key={`${b.for_section}-${b.section_ids.join('+')}`}>
                  {t.checklist.backup(b.for_section, b.section_ids.join(' + '), b.seats_left)}
                  {also.length > 0 && ` · ${t.checklist.alsoChanges(also.join(', '))}`}
                </li>
              )
            })}
          </ul>
        ))}
    </li>
  )
}

function SeatsTag({ group: g }: { group: ChecklistGroup }) {
  const { t } = usePlan()
  if (g.registered) {
    return <Tag className={cn('shrink-0', TONE_BOX.success)}>{t.checklist.alreadyRegistered}</Tag>
  }
  if (g.gone) return <Tag className={cn('shrink-0', TONE_BOX.danger)}>{t.checklist.gone}</Tag>
  if (g.seats === null) return <Tag className="shrink-0">{t.checklist.seatsUnknown}</Tag>
  const low = g.seats <= LOW_SEATS
  return (
    <Tag className={cn('shrink-0 gap-1', low && TONE_BOX.danger)}>
      {low && <Icon name="alert" size={12} />}
      {t.slot.seats(g.seats)}
    </Tag>
  )
}

/** One section's code, ticked once it is registered in the portal. The tick is the native checkbox inside the chip. */
function SectionChip({ row }: { row: ChecklistRow }) {
  const { t, view, actions } = usePlan()
  const ticked = view.final?.done.includes(row.section_id) ?? false
  const checked = row.registered || ticked
  const gone = row.gone && !row.registered
  const prefix = `${row.course_code}-`
  const short = row.section_id.startsWith(prefix)
    ? row.section_id.slice(prefix.length)
    : row.section_id
  const rooms = [...new Set(row.slots.map((s) => s.room))].join(', ')
  const when = [
    t.kind[row.kind],
    sectionTimes(row, t),
    rooms && t.checklist.room(rooms),
    row.instructor,
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <label
      title={when}
      className={cn(
        'inline-flex cursor-pointer items-center gap-1 rounded-md bg-muted px-1.5 py-px font-mono text-[11px] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent-soft',
        TOUCH,
        checked && TONE_BOX.success,
        gone && 'line-through',
        row.registered && 'cursor-default',
      )}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={row.registered}
        aria-label={t.checklist.tickLabel(row.section_id, row.course_code)}
        onChange={() => actions.onToggleChecklistRow(row.section_id, !ticked)}
        className="sr-only"
      />
      {checked && <Icon name="check" size={11} />}
      {short}
    </label>
  )
}
