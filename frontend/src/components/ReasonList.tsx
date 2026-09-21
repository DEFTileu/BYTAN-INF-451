import { CircleAlert, CircleCheck } from 'lucide-react'

import type { ReasonRead } from '@/api/generated'

/**
 * Why a course is locked, or why it is open.
 *
 * The reasons come from the API — the same structure that produced the verdict. The frontend never
 * writes its own explanation: two explanation paths eventually disagree, and the wrong one is the
 * one on screen.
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
          {reason.blocking ? (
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
            <span className="sr-only">{reason.blocking ? 'Blocking: ' : 'Satisfied: '}</span>
            {reason.message}
          </span>
        </li>
      ))}
    </ul>
  )
}
