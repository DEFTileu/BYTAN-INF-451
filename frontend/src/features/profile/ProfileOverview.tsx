import { ApiError } from '@/api/client'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Skeleton } from '@/components/ui/Skeleton'
import { useAccountQuery } from '@/features/auth/session'
import { ProfileSummary } from '@/features/profile/ProfileSummary'
import { useProfile } from '@/features/profile/useProfile'

/** Compact identity and progress summary; course history has its own Transcript tab. */
export function ProfileOverview() {
  const { data, isPending, error, refetch } = useProfile()
  const { data: account } = useAccountQuery()

  if (isPending) {
    return (
      <div className="space-y-5" aria-label="Loading your profile" aria-busy="true">
        <div className="flex items-center gap-3.5">
          <Skeleton className="size-11 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-5 w-1/2" />
            <Skeleton className="h-3.5 w-1/3" />
          </div>
        </div>
        <Skeleton className="h-[4.75rem] rounded-[var(--radius-md)]" />
      </div>
    )
  }

  if (error) {
    return (
      <Alert
        tone="danger"
        title="Could not load your profile"
        action={
          !(error instanceof ApiError) || error.retryable ? (
            <Button size="sm" variant="secondary" onClick={() => void refetch()}>
              Try again
            </Button>
          ) : undefined
        }
      >
        {error instanceof ApiError ? error.message : 'Something went wrong on our side.'}
      </Alert>
    )
  }

  return data ? <ProfileSummary profile={data} account={account} /> : null
}
