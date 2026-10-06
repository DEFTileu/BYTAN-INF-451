import { CircleAlert, CircleCheck, CircleHelp } from 'lucide-react'

import type { ReasonRead } from '@/api/generated'

/**
 * Why a course is locked, or why it is open. The reasons come from the API, from the same
 * structure that produced the verdict; the frontend never writes its own.
 */
export function ReasonList({ reasons }: { reasons: ReasonRead[] }) {
  if (reasons.length === 0) return null

  return (
    <ul className="space-y-1.5">
      {reasons.map((reason) => (
        <li
          key={`${reason.code}-${(reason.courses ?? []).join(',')}`}
          className="flex gap-2 text-sm"
        >
          {reason.code === 'data_unavailable' ? (
            <CircleHelp
              className="mt-0.5 size-4 shrink-0 text-[var(--color-warning)]"
              aria-hidden="true"
            />
          ) : reason.blocking ? (
            <CircleAlert
              className="mt-0.5 size-4 shrink-0 text-[var(--color-danger)]"
              aria-hidden="true"
            />
          ) : (
            <CircleCheck
              className="mt-0.5 size-4 shrink-0 text-[var(--color-success)]"
              aria-hidden="true"
            />
          )}
          <span
            className={reason.blocking ? 'text-[var(--color-fg)]' : 'text-[var(--color-fg-muted)]'}
          >
            <span className="sr-only">
              {reason.code === 'data_unavailable'
                ? 'Needs data: '
                : reason.blocking
                  ? 'Blocking: '
                  : 'Satisfied: '}
            </span>
            {reason.message}
          </span>
        </li>
      ))}
    </ul>
  )
}
