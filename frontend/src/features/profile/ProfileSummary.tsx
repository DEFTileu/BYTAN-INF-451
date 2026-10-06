import { GraduationCap } from 'lucide-react'

import type { AccountRead, StudentProfileRead } from '@/api/generated'
import { cn } from '@/lib/cn'

/**
 * Where the student stands: their program and year as the pane's heading, then the figures every
 * later verdict is checked against (docs/design/student-profile.md).
 *
 * `earned_credits` is rendered exactly as the API returned it. The frontend does not sum the
 * transcript itself — that computation lives in `backend/app/domain/profile`, and two
 * implementations of it would eventually disagree.
 *
 * Earned credits and the limit are deliberately *not* shown as a ratio or a progress bar: earned
 * credits are a lifetime total and the limit is per semester, so "28 / 21" would read as an
 * overrun that is not one. They sit side by side as separate figures, each with its own unit.
 */
export function ProfileSummary({
  profile,
  account,
}: {
  profile: StudentProfileRead
  account?: AccountRead
}) {
  const attempts = profile.passed_count + profile.failed_count
  const creditLimitUnknown = profile.credit_limit_known === false
  const name = [account?.first_name, account?.last_name].filter(Boolean).join(' ')

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3.5">
        <span
          className="grid size-11 shrink-0 place-items-center rounded-full bg-[var(--color-primary)]/12 text-[var(--color-primary)]"
          aria-hidden="true"
        >
          <GraduationCap className="size-5" />
        </span>
        <dl className="min-w-0">
          {name ? (
            <>
              <dt className="sr-only">Name</dt>
              <dd className="text-lg font-semibold text-[var(--color-fg)]">{name}</dd>
            </>
          ) : null}
          <dt className="sr-only">Program</dt>
          <dd className="truncate text-lg font-semibold text-[var(--color-fg)]">
            {profile.program ?? 'Program not provided by SDU Platform'}
          </dd>
          <dt className="sr-only">Year of study</dt>
          <dd className="text-sm text-[var(--color-fg-muted)]">
            Year {profile.year} ·{' '}
            {profile.source === 'sdu_platform' ? 'from SDU Platform' : 'from your SDU transcript'}
          </dd>
        </dl>
      </div>

      {/* One strip divided by hairlines, not three cards: the figures are read together. */}
      <dl
        className={cn(
          'grid divide-x divide-[var(--color-border)] rounded-[var(--radius-md)] border border-[var(--color-border)]',
          profile.credit_limit === null && !creditLimitUnknown ? 'grid-cols-2' : 'grid-cols-3',
        )}
      >
        <Figure label="Credits earned" value={profile.earned_credits} unit="in total" />
        {creditLimitUnknown ? (
          <Figure label="Credit limit" value="Unknown" unit="not provided by SDU Platform" />
        ) : profile.credit_limit === null ? null : (
          <Figure label="Credit limit" value={profile.credit_limit} unit="per semester" />
        )}
        <Figure label="Courses passed" value={profile.passed_count} unit={`of ${attempts}`} />
      </dl>
    </div>
  )
}

function Figure({ label, value, unit }: { label: string; value: number | string; unit: string }) {
  return (
    // `dl > div` may contain only `dt` and `dd`, so the unit lives inside the `dd` it qualifies.
    <div className="min-w-0 px-3 py-3 sm:px-4">
      {/* Wraps rather than truncates: at 360px a third of the strip is ~100px, and "Credits earn…"
          is not a label. */}
      <dt className="text-xs leading-tight text-[var(--color-fg-muted)]">{label}</dt>
      <dd className="mt-1 flex flex-wrap items-baseline gap-x-1.5">
        <span className="text-2xl font-semibold tabular-nums text-[var(--color-fg)]">{value}</span>
        <span className="text-xs text-[var(--color-fg-muted)]">{unit}</span>
      </dd>
    </div>
  )
}
