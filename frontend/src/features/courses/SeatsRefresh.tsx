import { Button } from '@/components/ui/Button'
import { SeatsAsOf } from '@/features/courses/SeatsAsOf'
import { useRefreshSections } from '@/features/courses/useRefreshSections'

/** The snapshot time of a course's seats and the control that re-fetches them. */
export function SeatsRefresh({ courseCode, fetchedAt }: { courseCode: string; fetchedAt: string }) {
  const refresh = useRefreshSections(courseCode)
  return (
    <div className="flex flex-wrap items-center gap-2">
      <SeatsAsOf at={fetchedAt} />
      <Button
        variant="ghost"
        size="sm"
        isLoading={refresh.isPending}
        onClick={() => refresh.mutate()}
        aria-label={`Refresh seats for ${courseCode}`}
      >
        {refresh.isPending ? 'Refreshing…' : 'Refresh seats'}
      </Button>
      {refresh.isError ? (
        <span role="alert" className="text-xs text-[var(--color-danger)]">
          Could not refresh seats. The numbers shown are unchanged.
        </span>
      ) : null}
    </div>
  )
}
