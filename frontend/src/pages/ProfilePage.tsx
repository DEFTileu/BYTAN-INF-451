import { ArrowLeft, GraduationCap } from 'lucide-react'
import { Link } from 'react-router-dom'

import { Alert } from '@/components/ui/Alert'
import { Skeleton } from '@/components/ui/Skeleton'
import { ProfileSummary } from '@/features/profile/ProfileSummary'
import { TranscriptList } from '@/features/profile/TranscriptList'
import { useProfile } from '@/features/profile/useProfile'
import { ASSISTANT_PATH } from '@/routes/paths'

import '@/styles/workspace.css'
import './ProfilePage.css'

/**
 * The student's profile and transcript — spec: docs/design/student-profile.md.
 *
 * A workspace surface, not an `AppLayout` page: it is opened from the assistant's sidebar, so it
 * shares that screen's floating-island language and carries its own way back instead of appearing
 * under a navbar the assistant does not have.
 *
 * Read-only by design. A student never types their own grades in, or they stop being evidence for
 * the eligibility and credit-limit rules that consume them.
 */
export function ProfilePage() {
  const { data, isPending, error, refetch } = useProfile()
  const attempts = data?.completed ?? []

  return (
    <main className="relative min-h-dvh overflow-hidden bg-[var(--color-bg)] p-2 sm:p-3">
      {/* The same ambient wash as the assistant, so moving between the two reads as one place. */}
      <div
        className="pointer-events-none absolute -left-24 -top-32 size-[30rem] rounded-full bg-[var(--color-primary)]/16 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-40 right-0 size-[34rem] rounded-full bg-[var(--color-info)]/12 blur-3xl"
        aria-hidden="true"
      />

      <div className="profile-workspace">
        <section className="workspace-island profile-island" aria-labelledby="profile-heading">
          <header className="flex h-16 shrink-0 items-center gap-3 border-b border-white/45 px-3 sm:px-5">
            <Link
              to={ASSISTANT_PATH}
              aria-label="Back to the registration assistant"
              className="workspace-icon shrink-0 text-[var(--color-fg-muted)]"
            >
              <ArrowLeft className="size-5" aria-hidden="true" />
            </Link>
            <GraduationCap
              className="hidden size-5 shrink-0 text-[var(--color-primary)] sm:block"
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <h1
                id="profile-heading"
                className="truncate text-sm font-semibold text-[var(--color-fg)]"
              >
                Your profile
              </h1>
              {/* Supporting text, dropped below `sm`: at 375px it truncates mid-sentence, which
                  reads worse than not being there. */}
              <p className="hidden truncate text-xs text-[var(--color-fg-muted)] sm:block">
                Imported from your SDU transcript · every verdict is decided from this data
              </p>
            </div>
          </header>

          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-3 sm:p-5">
            {isPending ? (
              // Four panels in the same grid as `ProfileSummary`, so nothing jumps when the
              // figures arrive (docs/design/student-profile.md, loading).
              <div className="grid gap-3 sm:grid-cols-2" aria-hidden="true">
                {[0, 1, 2, 3].map((key) => (
                  <Skeleton key={key} className="h-24 rounded-2xl" />
                ))}
              </div>
            ) : data ? (
              <ProfileSummary profile={data} />
            ) : null}

            <section aria-labelledby="transcript-heading" className="space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2
                  id="transcript-heading"
                  className="text-sm font-semibold text-[var(--color-fg)]"
                >
                  Completed courses
                </h2>
                {data ? (
                  <p className="text-xs text-[var(--color-fg-muted)]">
                    {data.passed_count} passed · {data.failed_count} not passed
                  </p>
                ) : null}
              </div>

              {/* Announce the outcome once loading settles, for a screen reader that never sees
                  the skeleton disappear. A failed load has no count to report: `isPending` is
                  false and the list is empty, so announcing "0 completed courses" would state a
                  fact about the transcript that the request never established. */}
              <p className="sr-only" role="status">
                {isPending
                  ? 'Loading your transcript'
                  : error
                    ? 'Your transcript could not be loaded'
                    : `${attempts.length} completed courses on record`}
              </p>

              {/* Qualifies the list, so it sits next to it rather than at the top of the page. */}
              {data?.unknown_codes?.length ? (
                <Alert
                  tone="warning"
                  title={`${data.unknown_codes.length} course${
                    data.unknown_codes.length === 1 ? '' : 's'
                  } could not be matched to this semester’s catalog`}
                >
                  {data.unknown_codes.join(', ')} — these are listed below, but they are left out of
                  your earned credits: BYTAN has no credit value for them and will not guess one.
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
        </section>
      </div>
    </main>
  )
}
