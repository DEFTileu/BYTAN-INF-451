import { useId, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'

import { ApiError } from '@/api/client'
import type { CourseDetailRead, RecommendationResponse } from '@/api/generated'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { buttonClassName } from '@/components/ui/buttonVariants'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { Skeleton } from '@/components/ui/Skeleton'
import { RecommendationItem } from '@/features/recommendations/RecommendationItem'
import { recommendationCopy as copy } from '@/features/recommendations/recommendationCopy'
import {
  RECOMMENDATION_LIMIT,
  useRecommendations,
} from '@/features/recommendations/useRecommendations'
import { panelLink } from '@/routes/panelLink'

export interface RecommendationListProps {
  selectedCodes: ReadonlySet<string>
  /** Remaining credits from the settled credit check; undefined while unknown or checking. */
  remainingCredits: number | undefined
  /** True while the figure is unavailable for now (check loading or failed), not because the selection is empty. */
  creditsPending?: boolean
  onAdd: (course: CourseDetailRead) => void
  onRemove: (code: string) => void
  onOpenProfile?: () => void
}

type Announcement = { kind: 'added' | 'removed'; code: string } | { kind: 'updated' } | null

function ProfileAction({ onOpenProfile }: { onOpenProfile?: () => void }) {
  const { search } = useLocation()
  if (onOpenProfile) {
    return (
      <Button variant="secondary" className="w-full md:w-auto" onClick={onOpenProfile}>
        {copy.openProfile}
      </Button>
    )
  }
  return (
    <Link
      to={panelLink(search, 'profile')}
      className={buttonClassName({ variant: 'secondary', className: 'w-full md:w-auto' })}
    >
      {copy.openProfile}
    </Link>
  )
}

function LoadingRows() {
  return (
    <div aria-busy="true" className="divide-y divide-[var(--color-border)]">
      <p className="sr-only" role="status">
        {copy.loading}
      </p>
      {Array.from({ length: RECOMMENDATION_LIMIT }, (_, index) => (
        <div
          key={index}
          className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3 gap-y-2 py-4 first:pt-0 last:pb-0 md:grid-cols-[2rem_minmax(0,1fr)_5rem_7rem_11rem]"
        >
          <Skeleton className="size-8 rounded-full" />
          <div className="space-y-2">
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-5 w-40 max-w-full" />
          </div>
          <div className="col-start-2 flex gap-3 md:contents">
            <Skeleton className="h-5 w-16" />
            <Skeleton className="h-5 w-20" />
          </div>
          <div className="col-span-full space-y-2 md:col-span-4 md:col-start-2">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-2/3" />
          </div>
          <Skeleton className="col-span-full h-11 md:col-span-1 md:col-start-5 md:row-start-1" />
        </div>
      ))}
    </div>
  )
}

function statusText(
  data: RecommendationResponse | undefined,
  updating: boolean,
  stale: boolean,
  remainingCredits: number | undefined,
) {
  if (updating) return copy.updating
  if (stale) {
    return remainingCredits === undefined ? copy.staleNoBudget : copy.stale(remainingCredits)
  }
  if (!data) return ''
  const { applied, remaining_credits } = data.credit_budget
  return applied && remaining_credits != null ? copy.budgetOn(remaining_credits) : copy.budgetOff
}

export function RecommendationList({
  selectedCodes,
  remainingCredits,
  creditsPending = false,
  onAdd,
  onRemove,
  onOpenProfile,
}: RecommendationListProps) {
  const headingId = useId()
  const statusRef = useRef<HTMLParagraphElement>(null)
  const [applied, setApplied] = useState<number | undefined>(undefined)
  const [announcement, setAnnouncement] = useState<Announcement>(null)
  const query = useRecommendations(applied)
  const { data, error } = query

  const updating = query.isPlaceholderData && query.isFetching
  // An unknown figure only means "drop the budget" once it is settled; while the check is still
  // loading it says nothing, so the offer neither flickers nor disappears.
  const stale =
    remainingCredits !== applied && !updating && !(remainingCredits === undefined && creditsPending)
  const items = data?.items ?? []
  // The profile cannot supply prerequisite rules, so that gap gets no remedy and no link.
  const canFixInProfile = (data?.missing_data ?? []).some((gap) => gap.field !== 'prerequisites')
  const retryable = !(error instanceof ApiError) || error.retryable

  const liveMessage =
    announcement?.kind === 'added'
      ? copy.added(announcement.code)
      : announcement?.kind === 'removed'
        ? copy.removed(announcement.code)
        : announcement?.kind === 'updated' && !updating && data
          ? copy.updated(items.length)
          : ''

  const rows =
    items.length > 0 ? (
      <ol role="list" className="divide-y divide-[var(--color-border)]">
        {items.map((item, index) => (
          <RecommendationItem
            key={item.course_code}
            item={item}
            rank={index + 1}
            total={items.length}
            isSelected={selectedCodes.has(item.course_code)}
            onAdd={(course) => {
              onAdd(course)
              setAnnouncement({ kind: 'added', code: course.code })
            }}
            onRemove={(code) => {
              onRemove(code)
              setAnnouncement({ kind: 'removed', code })
            }}
          />
        ))}
      </ol>
    ) : null

  return (
    <section aria-labelledby={headingId}>
      <Card className="space-y-4">
        <div className="space-y-1">
          <h2 id={headingId} className="text-lg font-semibold text-[var(--color-fg)]">
            {copy.heading}
          </h2>
          <p className="text-sm text-[var(--color-fg-muted)]">{copy.intro}</p>
        </div>

        <div className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-2">
          <p ref={statusRef} tabIndex={-1} className="text-sm text-[var(--color-fg-muted)]">
            {query.isError ? '' : statusText(data, updating, stale, remainingCredits)}
          </p>
          {stale || updating ? (
            <Button
              variant="secondary"
              className="w-full md:w-auto"
              disabled={updating}
              onClick={() => {
                statusRef.current?.focus()
                setApplied(remainingCredits)
                setAnnouncement({ kind: 'updated' })
              }}
            >
              {updating ? copy.updating : copy.update}
            </Button>
          ) : null}
        </div>

        <p className="sr-only" role="status">
          {liveMessage}
        </p>

        {query.isPending ? (
          <LoadingRows />
        ) : query.isError ? (
          <Alert
            tone="danger"
            title={copy.errorTitle}
            action={
              retryable ? (
                <Button variant="secondary" onClick={() => void query.refetch()}>
                  {copy.retry}
                </Button>
              ) : undefined
            }
          >
            {error instanceof ApiError ? error.message : copy.errorBody}
          </Alert>
        ) : data?.complete === false ? (
          <div className="space-y-4">
            <Alert
              tone="info"
              title={copy.needsTitle}
              action={
                canFixInProfile ? (
                  <div className="space-y-2">
                    <p className="text-sm">{copy.needsNext}</p>
                    <ProfileAction onOpenProfile={onOpenProfile} />
                  </div>
                ) : undefined
              }
            >
              <p>{copy.needsBody}</p>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {(data.missing_data ?? []).map((gap, index) => (
                  <li key={`${index}-${gap.field}`}>{gap.message}</li>
                ))}
              </ul>
              {canFixInProfile ? null : <p className="mt-2">{copy.needsWait}</p>}
            </Alert>
            {rows ? (
              <>
                <p className="text-sm text-[var(--color-fg-muted)]">{copy.needsPartial}</p>
                {rows}
              </>
            ) : null}
          </div>
        ) : rows ? (
          rows
        ) : (
          <EmptyState title={copy.emptyTitle} description={copy.emptyBody} />
        )}
      </Card>
    </section>
  )
}
