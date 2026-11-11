import { Skeleton } from '@/components/ui/Skeleton'
import { variantCopy } from '@/features/schedule/variantCopy'

/** The final layout in outline: preferences line, three tabs, summary, calendar, three reasons. */
export function BuildingSkeleton({ language = 'en' }: { language?: string }) {
  return (
    <div role="status" aria-label={variantCopy(language).buildingTitle} className="space-y-3">
      <Skeleton className="h-5" />
      <div className="grid grid-cols-3 gap-2">
        <Skeleton className="h-11" />
        <Skeleton className="h-11" />
        <Skeleton className="h-11" />
      </div>
      <Skeleton className="h-5 w-2/3" />
      <Skeleton className="h-64" />
      <div className="space-y-2">
        <Skeleton className="h-5" />
        <Skeleton className="h-5" />
        <Skeleton className="h-5" />
      </div>
    </div>
  )
}
