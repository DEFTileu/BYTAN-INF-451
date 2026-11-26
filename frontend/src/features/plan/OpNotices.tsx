import type { OpResult, SeatChange } from '@/api/types'

import { opResultText } from './format'
import { Notice } from './Notice'
import { usePlan } from './PlanContext'

/** What the last operation refused, in words. Applied and unchanged ones need no notice: the plan shows them. */
export function OpNotices({ results }: { results: OpResult[] }) {
  const { t } = usePlan()
  const rejected = results.filter((r) => r.status === 'rejected')
  if (rejected.length === 0) return null
  return (
    <Notice tone="danger" alert>
      <b className="font-semibold">{t.ops.rejected}</b>
      <ul className="m-0 mt-1 list-none p-0">
        {rejected.map((r) => (
          <li key={`${r.op}-${r.ref}`}>
            <code className="font-mono">{r.ref}</code>: {opResultText(r, t)}
          </li>
        ))}
      </ul>
    </Notice>
  )
}

const SEAT_CHANGES_SHOWN = 6

/** What a seat refresh found moved, so the student sees it without comparing numbers. */
export function SeatChanges({ changes }: { changes: SeatChange[] }) {
  const { t } = usePlan()
  if (changes.length === 0) return null
  return (
    <Notice tone="accent" icon="retry">
      <b className="font-semibold">{t.seats.changed}</b>
      <p className="m-0 text-xs text-fg-muted">
        {[
          ...changes
            .slice(0, SEAT_CHANGES_SHOWN)
            .map((c) => t.seats.change(c.section_id, c.seats_before, c.seats_after)),
          ...(changes.length > SEAT_CHANGES_SHOWN
            ? [t.seats.changedMore(changes.length - SEAT_CHANGES_SHOWN)]
            : []),
        ].join(' · ')}
      </p>
    </Notice>
  )
}
