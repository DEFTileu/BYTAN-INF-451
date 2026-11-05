import type { ReactNode } from 'react'
import type { BuildTimetableResponse, PreferencesRequest, TimetableRead } from '@/api/generated'
import { Alert } from '@/components/ui/Alert'
import { SeatsAsOf } from '@/features/courses/SeatsAsOf'
import { latestSeatsFetchedAt } from '@/lib/seats'
import { DownloadScheduleButton } from './DownloadScheduleButton'
import { LiveMeetings } from '@/features/schedule/LiveMeetings'
import { CanvasTimetablePreview } from '@/features/schedule/CanvasTimetablePreview'
import { scheduleCopy } from '@/features/schedule/scheduleCopy'

export function TimetableAlternatives({
  result,
  calendar = false,
  language = 'en',
}: {
  result: BuildTimetableResponse
  onApply?: (timetable: TimetableRead, preferences?: PreferencesRequest) => void
  preferences?: PreferencesRequest
  busy?: boolean
  calendar?: boolean
  language?: string
}) {
  const copy = scheduleCopy(language)
  const downloadNotes = [
    ...(result.section_combinations_verified === false ? [copy.pairingNotVerifiedNote] : []),
    ...(result.construction_assumption ? [result.construction_assumption] : []),
    ...(result.search_limit_reached || result.search_complete === false
      ? [copy.searchIncompleteNote]
      : []),
    copy.previewOnly,
  ]
  const seatsAt = latestSeatsFetchedAt(result.timetables?.flatMap((item) => item.sections) ?? [])
  const notices: ReactNode = (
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
  return (
    <section aria-label={copy.alternatives} className="space-y-3">
      {!calendar ? (
        <>
          <h3 className="font-semibold">{copy.alternatives}</h3>
          {notices}
        </>
      ) : null}
      {!result.found ? (
        <Alert
          title={
            result.section_combinations_verified === false
              ? copy.noVariantAssumptions
              : result.search_complete === false
                ? copy.noVariantSearch
                : copy.noVariant
          }
          quiet
        >
          {result.unavailable_courses?.length ? (
            <p>
              {result.section_combinations_verified === false
                ? copy.noCandidate
                : copy.unavailableCourses}
              : {result.unavailable_courses.join(', ')}
            </p>
          ) : null}
          {result.blocking_pairs?.map((pair, index) => (
            <p key={index}>
              {pair.first_section_id} / {pair.second_section_id}: {pair.explanation}
            </p>
          ))}
        </Alert>
      ) : null}
      {calendar && !result.found ? notices : null}
      {calendar ? (
        <CanvasTimetablePreview
          key={JSON.stringify(result.timetables)}
          result={result}
          language={language}
          notices={notices}
          downloadNotes={downloadNotes}
        />
      ) : (
        result.timetables?.map((timetable, index) => (
          <div
            key={index}
            className="space-y-3 rounded-[var(--radius-md)] border border-[var(--color-border)] p-3"
          >
            <p className="font-medium">{copy.variantScore(index + 1, timetable.score)}</p>
            <LiveMeetings sections={timetable.sections} language={language} />
            <ul className="text-xs">
              {timetable.scores?.map((score, scoreIndex) => (
                <li key={scoreIndex}>{score.detail}</li>
              ))}
            </ul>
            <DownloadScheduleButton
              sections={timetable.sections}
              notes={downloadNotes}
              title={`BYTAN · ${copy.variant(index + 1)}`}
              language={language}
            />
          </div>
        ))
      )}
    </section>
  )
}
