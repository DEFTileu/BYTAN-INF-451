import { Star } from 'lucide-react'
import type { TimetableRead } from '@/api/generated'
import { Badge } from '@/components/ui/Badge'
import {
  formatNumber,
  maxScore,
  metCount,
  type VariantRank,
} from '@/features/schedule/variantRanking'
import { variantCopy } from '@/features/schedule/variantCopy'

export function VariantSummary({
  timetable,
  rank,
  sameScoreAs = null,
  language = 'en',
}: {
  timetable: TimetableRead
  rank: VariantRank
  sameScoreAs?: number | null
  language?: string
}) {
  const copy = variantCopy(language)
  const { met, total } = metCount(timetable)
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {rank === 'best' || rank === 'tied' ? (
          <Badge tone="success" icon={<Star className="size-3.5" aria-hidden="true" />}>
            {rank === 'best' ? copy.bestMatch : copy.tiedBest}
          </Badge>
        ) : rank === 'only' ? (
          <Badge tone="neutral">{copy.onlyVariant}</Badge>
        ) : sameScoreAs ? (
          <Badge tone="neutral">{copy.tiedWith(sameScoreAs)}</Badge>
        ) : null}
        {total > 0 ? <p className="font-medium">{copy.metCount(met, total)}</p> : null}
        <p className="text-xs tabular-nums text-[var(--color-fg-muted)]">
          {copy.scoreLine(
            formatNumber(timetable.score, language),
            formatNumber(maxScore(timetable), language),
          )}
        </p>
      </div>
      <p className="text-xs text-[var(--color-fg-muted)]">{copy.scoreHelp}</p>
    </div>
  )
}
