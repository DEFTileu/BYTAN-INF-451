import { useId } from 'react'

import { Alert } from '@/components/ui/Alert'
import { Skeleton } from '@/components/ui/Skeleton'
import { useAccountQuery } from '@/features/auth/session'
import { ProfileSummary } from '@/features/profile/ProfileSummary'
import { TranscriptList } from '@/features/profile/TranscriptList'
import { useProfile } from '@/features/profile/useProfile'

/**
 * The student's profile and transcript — the Profile tab of the profile dialog
 * (docs/design/student-profile.md).
 *
 * Read-only by design. A student never types their own grades in, or they stop being evidence for
 * the eligibility and credit-limit rules that consume them.
 */
export function ProfileOverview() {
  const transcriptId = useId()
  const { data, isPending, error, refetch } = useProfile()
  const { data: account } = useAccountQuery()
  const attempts = data?.completed ?? []

  return (
    <div className="space-y-7">
      {isPending ? (
        // Same grid as `ProfileSummary`, so nothing jumps when the figures arrive.
        <div className="space-y-5" aria-hidden="true">
          <div className="flex items-center gap-3.5">
            <Skeleton className="size-11 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-5 w-1/2" />
              <Skeleton className="h-3.5 w-1/3" />
            </div>
          </div>
          <Skeleton className="h-[4.75rem] rounded-[var(--radius-md)]" />
        </div>
      ) : data ? (
        <ProfileSummary profile={data} account={account} />
      ) : null}

      <section aria-labelledby={transcriptId} className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id={transcriptId} className="text-sm font-semibold text-[var(--color-fg)]">
            Completed courses
          </h2>
          {data ? (
            <p className="text-xs text-[var(--color-fg-muted)]">
              {data.passed_count} passed · {data.failed_count} not passed
            </p>
          ) : null}
        </div>

        {/* Announce the outcome once loading settles, for a screen reader that never sees the
            skeleton disappear. A failed load has no count to report, so it says so instead of
            announcing "0 completed courses" — a fact the request never established. */}
        <p className="sr-only" role="status">
          {isPending
            ? 'Loading your transcript'
            : error
              ? 'Your transcript could not be loaded'
              : `${attempts.length} completed courses on record`}
        </p>

        {/* Qualifies the list, so it sits next to it rather than at the top. */}
        {data?.unknown_codes?.length ? (
          <Alert
            tone="warning"
            quiet
            title={`${data.unknown_codes.length} course${
              data.unknown_codes.length === 1 ? '' : 's'
            } could not be matched to this semester’s catalog`}
          >
            {data.unknown_codes.join(', ')} — these are listed below, but they are left out of your
            earned credits: BYTAN has no credit value for them and will not guess one.
          </Alert>
        ) : null}

        <TranscriptList
          attempts={attempts}
          isLoading={isPending}
          error={error}
          onRetry={() => void refetch()}
        />
      </section>
    </div>
  )
}
