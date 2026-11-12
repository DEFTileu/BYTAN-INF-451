import { Star } from 'lucide-react'
import type { PreferencesRequest, TimetableRead } from '@/api/generated'
import { cn } from '@/lib/cn'
import { ReasonStatus } from '@/features/schedule/ReasonStatus'
import { scheduleCopy } from '@/features/schedule/scheduleCopy'
import {
  formatNumber,
  maxScore,
  signalRows,
  variantRanks,
} from '@/features/schedule/variantRanking'
import { signalName, variantCopy } from '@/features/schedule/variantCopy'

/** All variants side by side: rows are preferences, columns are variants. Wide containers only. */
export function VariantComparison({
  timetables,
  selected,
  preferences,
  language = 'en',
}: {
  timetables: TimetableRead[]
  selected: number
  preferences?: PreferencesRequest | null
  language?: string
}) {
  const copy = variantCopy(language)
  const names = scheduleCopy(language)
  const ranks = variantRanks(timetables)
  const rows = signalRows(timetables)
  const nameFor = (signal: string) =>
    signalName(
      signal,
      preferences,
      timetables.flatMap((item) => item.scores ?? []).find((item) => item.signal === signal)
        ?.detail ?? signal,
      language,
    )
  const renderRow = (signal: string, neutral: boolean) => (
    <tr key={signal} className="border-t border-[var(--color-border)]">
      <th scope="row" className="py-2 pr-3 text-left text-sm font-normal">
        {nameFor(signal)}
      </th>
      {timetables.map((timetable, index) => {
        const item = timetable.scores?.find((entry) => entry.signal === signal)
        return (
          <td key={index} className="px-2 py-2 align-top">
            {item ? (
              <span className="inline-flex items-center gap-2">
                <ReasonStatus satisfied={item.satisfied} neutral={neutral} language={language} />
                <span className="text-xs tabular-nums text-[var(--color-fg-muted)]">
                  +{formatNumber(item.contribution, language)}
                </span>
              </span>
            ) : (
              <span className="text-xs text-[var(--color-fg-muted)]">
                <span aria-hidden="true">–</span>
                <span className="sr-only">{copy.notApplicable}</span>
              </span>
            )}
          </td>
        )
      })}
    </tr>
  )
  return (
    <table className="w-full border-collapse text-left">
      <caption className="sr-only">{copy.compareCaption}</caption>
      <thead>
        <tr>
          <th scope="col" className="pb-2 pr-3 text-xs font-medium text-[var(--color-fg-muted)]">
            {copy.preferenceColumn}
          </th>
          {timetables.map((_, index) => (
            <th
              key={index}
              scope="col"
              className={cn(
                'px-2 pb-2 text-sm',
                index === selected
                  ? 'border-b-2 border-[var(--color-primary)] font-semibold'
                  : 'border-b-2 border-transparent font-medium text-[var(--color-fg-muted)]',
              )}
            >
              <span className="inline-flex items-center gap-1">
                {ranks[index] === 'best' || ranks[index] === 'tied' ? (
                  <Star className="size-3.5" aria-hidden="true" />
                ) : null}
                {names.variant(index + 1)}
              </span>
              {index === selected ? <span className="sr-only"> ({copy.shownBelow})</span> : null}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.stated.map((signal) => renderRow(signal, false))}
        {rows.neutral.length ? (
          <tr className="border-t border-[var(--color-border)]">
            <td
              colSpan={timetables.length + 1}
              className="pt-3 text-left text-xs font-medium text-[var(--color-fg-muted)]"
            >
              {copy.alsoCounted}
            </td>
          </tr>
        ) : null}
        {rows.neutral.map((signal) => renderRow(signal, true))}
      </tbody>
      <tfoot>
        <tr className="border-t border-[var(--color-border-strong)]">
          <th scope="row" className="py-2 pr-3 text-left text-sm font-medium">
            {copy.scoreRow}
          </th>
          {timetables.map((timetable, index) => (
            <td key={index} className="px-2 py-2 text-xs tabular-nums">
              {copy.scoreLine(
                formatNumber(timetable.score, language),
                formatNumber(maxScore(timetable), language),
              )}
            </td>
          ))}
        </tr>
      </tfoot>
    </table>
  )
}
