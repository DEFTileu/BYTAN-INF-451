import type { StudentProfileRead } from '@/api/generated'

/**
 * Where the student stands: their program and year, then the two credit figures every later
 * verdict is checked against (docs/design/student-profile.md).
 *
 * `earned_credits` is rendered exactly as the API returned it. The frontend does not sum the
 * transcript itself — that computation lives in `backend/app/domain/profile`, and two
 * implementations of it would eventually disagree.
 *
 * The two figures are deliberately *not* shown as a ratio or a progress bar: earned credits are a
 * lifetime total and the limit is per semester, so "28 / 21" would read as an overrun that is not
 * one.
 */
export function ProfileSummary({ profile }: { profile: StudentProfileRead }) {
  return (
    <dl className="grid gap-3 sm:grid-cols-2">
      <Figure label="Program" value={profile.program} />
      <Figure label="Year of study" value={String(profile.year)} />
      <Figure
        label="Credits earned"
        value={String(profile.earned_credits)}
        note="Across every semester you have passed."
        emphasis
      />
      <Figure
        label="Credit limit"
        value={String(profile.credit_limit)}
        note="The most you may register for in one semester."
        emphasis
      />
    </dl>
  )
}

function Figure({
  label,
  value,
  note,
  emphasis = false,
}: {
  label: string
  value: string
  note?: string
  emphasis?: boolean
}) {
  return (
    // `dl > div` may contain only `dt` and `dd`, so the note lives inside the `dd` it explains
    // rather than as a sibling paragraph.
    <div className="workspace-panel p-4">
      <dt className="text-xs text-[var(--color-fg-muted)]">{label}</dt>
      <dd className="mt-1">
        <span
          className={
            emphasis
              ? 'block text-2xl font-semibold text-[var(--color-fg)]'
              : 'block text-base font-medium text-[var(--color-fg)]'
          }
        >
          {value}
        </span>
        {note ? (
          <span className="mt-1 block text-xs text-[var(--color-fg-muted)]">{note}</span>
        ) : null}
      </dd>
    </div>
  )
}
