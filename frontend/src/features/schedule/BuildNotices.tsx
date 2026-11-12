import type { BuildTimetableResponse } from '@/api/generated'
import { SeatsAsOf } from '@/features/courses/SeatsAsOf'
import { latestSeatsFetchedAt } from '@/lib/seats'
import { scheduleCopy } from '@/features/schedule/scheduleCopy'

/** Caveats that qualify the answer: seat snapshot time, unverified pairing, incomplete search. */
export function BuildNotices({
  result,
  language = 'en',
}: {
  result: BuildTimetableResponse
  language?: string
}) {
  const copy = scheduleCopy(language)
  const seatsAt = latestSeatsFetchedAt(result.timetables?.flatMap((item) => item.sections) ?? [])
  return (
    <div className="space-y-2 text-xs text-[var(--color-fg-muted)]">
      <SeatsAsOf at={seatsAt} language={language} />
      {result.section_combinations_verified === false ? <p>{copy.pairingNotVerified}</p> : null}
      {result.construction_assumption ? (
        <p>{result.construction_assumption}</p>
      ) : result.section_combinations_verified === false ? (
        <p>{copy.pairingsSdu}</p>
      ) : null}
      {result.search_limit_reached || result.search_complete === false ? (
        <p>{result.search_limit_reached ? copy.searchLimit : copy.searchIncomplete}</p>
      ) : null}
    </div>
  )
}
