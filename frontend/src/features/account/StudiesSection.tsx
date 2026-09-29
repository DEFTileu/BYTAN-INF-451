import { Link, useLocation } from 'react-router-dom'

import { ApiError } from '@/api/client'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Skeleton } from '@/components/ui/Skeleton'
import { SettingsSection } from '@/features/account/SettingsSection'
import { StudiesForm } from '@/features/account/StudiesForm'
import { useAccountStudies } from '@/features/account/useAccountStudies'
import { panelLink } from '@/routes/panelLink'

/**
 * Programme and year of study — the one section that loads, and the one with a disclosure
 * (docs/design/account-settings.md, *4. Studies*).
 *
 * The values are the account's own (`GET /account/studies`). `null` means nothing is saved yet,
 * which is the pre-fill state, not a dead end: the blank form is what creates the study record, so
 * no `EmptyState` is shown (docs/design/account-settings.md, *The eight states → empty*).
 */
export function StudiesSection() {
  const { data, isPending, error, refetch } = useAccountStudies()
  const { search } = useLocation()

  return (
    <SettingsSection
      id="studies"
      title="Studies"
      description={
        data === null
          ? 'BYTAN does not know your programme yet. Saving it here is what creates your study record.'
          : 'Your degree programme and year of study.'
      }
    >
      {/* Always visible and never truncated: a caveat the student has to open to read is a caveat
          they never get. `info`, because the edit is permitted. It states what the backend does
          today and no more: the first save links the account to its own student record, and from
          then on the profile, eligibility checks and recommendations are computed from that
          record's transcript — which only an operator-run import fills, so until then it is empty.
          The programme and year *values* feed no rule. Two wordings, because "saving this links"
          is only true before the first save (docs/design/account-settings.md, *The disclosure*). */}
      <Alert
        tone="info"
        quiet
        title="BYTAN treats these as your own statement, not as verified records."
      >
        {data ? (
          <>
            BYTAN uses your own study record: your profile, eligibility checks and recommendations
            use your own transcript instead of the demo data — and until your transcript is
            imported, that transcript is empty. The programme and year you enter are shown as you
            typed them and are not checked against SDU.
          </>
        ) : (
          <>
            Saving this links BYTAN to your own study record. From then on your profile, eligibility
            checks and recommendations use your own transcript instead of the demo data — and until
            your transcript is imported, that transcript is empty. The programme and year you enter
            are shown as you typed them and are not checked against SDU.
          </>
        )}
      </Alert>

      <p className="sr-only" role="status">
        {isPending ? 'Loading your program and year' : ''}
      </p>

      {isPending ? (
        // Shaped like the two fields and the save row, so nothing shifts when the values arrive.
        <div className="space-y-4" aria-hidden="true">
          {[0, 1].map((key) => (
            <div key={key} className="space-y-1.5">
              <Skeleton className="h-5 w-28" />
              <Skeleton className="h-11 w-full rounded-[var(--radius-md)]" />
            </div>
          ))}
          <Skeleton className="h-11 w-full rounded-[var(--radius-md)] sm:w-24" />
        </div>
      ) : error ? (
        <Alert
          tone="danger"
          title="Could not load your program and year"
          action={
            !(error instanceof ApiError) || error.retryable ? (
              <Button type="button" variant="secondary" size="sm" onClick={() => void refetch()}>
                Try again
              </Button>
            ) : undefined
          }
        >
          {error instanceof ApiError ? error.message : 'Something went wrong. Try again.'}
        </Alert>
      ) : (
        <StudiesForm saved={data} />
      )}

      <Link
        to={panelLink(search, 'profile')}
        className="inline-flex min-h-11 items-center text-sm font-medium text-[var(--color-primary)] underline underline-offset-4"
      >
        See your profile and transcript
      </Link>
    </SettingsSection>
  )
}
