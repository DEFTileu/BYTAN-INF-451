import { Star } from 'lucide-react'
import type { TimetableRead } from '@/api/generated'
import { Button } from '@/components/ui/Button'
import { scheduleCopy } from '@/features/schedule/scheduleCopy'
import { metCount, variantRanks, type VariantRank } from '@/features/schedule/variantRanking'
import { variantCopy } from '@/features/schedule/variantCopy'

function rankWord(rank: VariantRank, language: string): string | null {
  const copy = variantCopy(language)
  return rank === 'best'
    ? copy.bestMatch.toLowerCase()
    : rank === 'tied'
      ? copy.tiedBest.toLowerCase()
      : null
}

/** Toggle buttons, one per variant. The accessible name leads with the visible text. */
export function VariantTabs({
  timetables,
  selected,
  onSelect,
  language = 'en',
}: {
  timetables: TimetableRead[]
  selected: number
  onSelect: (index: number) => void
  language?: string
}) {
  const names = scheduleCopy(language)
  const copy = variantCopy(language)
  const ranks = variantRanks(timetables)
  return (
    <div
      role="group"
      aria-label={names.chooseVariant}
      className="grid min-w-0 flex-1 grid-flow-col auto-cols-fr gap-2 @min-[42rem]:max-w-md"
    >
      {timetables.map((timetable, index) => {
        const { met, total } = metCount(timetable)
        const star = ranks[index] === 'best' || ranks[index] === 'tied'
        return (
          <Button
            key={index}
            variant={selected === index ? 'primary' : 'secondary'}
            aria-pressed={selected === index}
            aria-label={copy.tabName(
              names.variant(index + 1),
              rankWord(ranks[index] ?? 'other', language),
              total ? copy.metCount(met, total) : null,
            )}
            className="h-auto min-h-11 flex-col gap-0 px-2 py-1"
            onClick={() => onSelect(index)}
          >
            <span className="inline-flex items-center gap-1 text-sm">
              {star ? <Star className="size-3.5" aria-hidden="true" /> : null}
              {names.variant(index + 1)}
            </span>
            {total ? <span className="text-xs tabular-nums">{`${met}/${total}`}</span> : null}
          </Button>
        )
      })}
    </div>
  )
}
