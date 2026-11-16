import { useState } from 'react'

import type { ChecklistRow, FinalSnapshot } from '@/api/types'
import { Icon } from '@/components/icons/Icon'
import { Button } from '@/components/ui/primitives'
import { cn } from '@/lib/cn'

import { checklistOrder, minutesAgo } from './format'
import { Notice } from './Notice'
import { PaneSection } from './PaneSection'
import { usePlan } from './PlanContext'
import { StatusLine } from './StatusLine'
import { TOUCH } from './tone'

const LOW_SEATS = 2

export function Checklist({ final }: { final: FinalSnapshot }) {
  const { t, actions, now } = usePlan()
  const [copy, setCopy] = useState<'copied' | 'failed' | null>(null)
  const rows = checklistOrder(final.rows)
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
    <PaneSection
      title={t.checklist.title}
      anchor="plan-checklist"
      aside={
        <span className="text-[13px] text-fg-muted">{t.checklist.progress(done, rows.length)}</span>
      }
    >
      <p className="m-0 text-[13px] text-fg-muted">{t.checklist.intro}</p>
      {final.outdated && <Notice tone="warning">{t.checklist.outdated}</Notice>}
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" className={TOUCH} onClick={() => void copyCodes()}>
          {t.checklist.copy}
        </Button>
        <Button size="sm" className={TOUCH} onClick={actions.onRefreshSeats}>
          <Icon name="retry" size={14} />
          {t.checklist.refresh}
        </Button>
        <span className="text-[13px] text-fg-muted">
          {t.checklist.seatsAt(minutesAgo(final.seats_at, now))}
        </span>
      </div>
      <p role="status" className="m-0 text-[13px] text-fg-muted">
        {copy === 'copied' && t.checklist.copied}
        {copy === 'failed' && t.checklist.copyFailed}
      </p>
      <p className="m-0 text-[13px] text-fg-muted">{t.checklist.riskOrder}</p>
      <ol className="m-0 flex list-none flex-col gap-2 p-0">
        {rows.map((row) => (
          <ChecklistItem
            key={row.section_id}
            row={row}
            ticked={final.done.includes(row.section_id)}
          />
        ))}
      </ol>
    </PaneSection>
  )
}

function ChecklistItem({ row, ticked }: { row: ChecklistRow; ticked: boolean }) {
  const { t, actions } = usePlan()
  const checked = row.registered || ticked
  const when = row.slots.map((s) => `${t.days.short[s.weekday]} ${s.start}–${s.end}`).join(', ')
  const rooms = [...new Set(row.slots.map((s) => s.room))].join(', ')
  const low = row.seats_left !== null && row.seats_left <= LOW_SEATS
  const gone = row.gone && !row.registered

  return (
    <li
      className={cn(
        'flex gap-3 rounded-xl border bg-surface p-3',
        gone ? 'border-danger-line' : 'border-line',
      )}
    >
      <input
        id={`check-${row.section_id}`}
        type="checkbox"
        checked={checked}
        disabled={row.registered}
        aria-label={t.checklist.tickLabel(row.section_id, row.course_code)}
        onChange={() => actions.onToggleChecklistRow(row.section_id, !ticked)}
        className="mt-1 size-4 shrink-0 accent-accent max-sm:size-5"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <label htmlFor={`check-${row.section_id}`}>
            <code className="font-mono text-[13px] font-semibold">{row.section_id}</code>
          </label>
          <span className="text-[13px] text-fg-muted">
            {row.course_code} · {t.kind[row.kind]}
          </span>
        </div>
        <span className="text-[13px] text-fg-2">
          {[when, rooms && t.checklist.room(rooms), row.instructor].filter(Boolean).join(' · ')}
        </span>
        {row.registered ? (
          <StatusLine icon="check" tone="success">
            {t.checklist.alreadyRegistered}
          </StatusLine>
        ) : (
          <>
            {gone ? (
              <StatusLine icon="alert" tone="danger">
                <b className="font-semibold">{t.checklist.gone}</b> · {t.checklist.goneHint}
              </StatusLine>
            ) : row.seats_left === null ? (
              <StatusLine icon="alert" tone="muted">
                {t.checklist.seatsUnknown}
              </StatusLine>
            ) : (
              <StatusLine icon={low ? 'alert' : 'check'} tone={low ? 'warning' : 'muted'}>
                {t.slot.seats(row.seats_left)}
              </StatusLine>
            )}
            {row.backups.length === 0 ? (
              <span className="text-[13px] text-fg-muted">{t.checklist.noBackup}</span>
            ) : (
              <ul className="m-0 flex list-none flex-col gap-0.5 p-0 text-[13px] text-fg-muted">
                {row.backups.map((b) => {
                  const also = b.replaces.filter((id) => id !== b.for_section)
                  return (
                    <li key={b.section_ids.join('+')}>
                      {t.checklist.backup(b.for_section, b.section_ids.join(' + '), b.seats_left)}
                      {also.length > 0 && ` · ${t.checklist.alsoChanges(also.join(', '))}`}
                    </li>
                  )
                })}
              </ul>
            )}
          </>
        )}
      </div>
    </li>
  )
}
