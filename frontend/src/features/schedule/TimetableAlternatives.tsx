import type { ReactNode } from 'react'
import type { BuildTimetableResponse, PreferencesRequest, TimetableRead } from '@/api/generated'
import { Alert } from '@/components/ui/Alert'
import { SeatsAsOf } from '@/features/courses/SeatsAsOf'
import { latestSeatsFetchedAt } from '@/lib/seats'
import { DownloadScheduleButton } from './DownloadScheduleButton'
import { LiveMeetings } from '@/features/schedule/LiveMeetings'
import { CanvasTimetablePreview } from '@/features/schedule/CanvasTimetablePreview'

export function TimetableAlternatives({
  result,
  calendar = false,
  language,
}: {
  result: BuildTimetableResponse
  onApply?: (timetable: TimetableRead, preferences?: PreferencesRequest) => void
  preferences?: PreferencesRequest
  busy?: boolean
  calendar?: boolean
  language?: string
}) {
  const downloadNotes = [
    ...(result.section_combinations_verified === false
      ? ['Section pairing and academic requirements have not been verified.']
      : []),
    ...(result.construction_assumption ? [result.construction_assumption] : []),
    ...(result.search_limit_reached || result.search_complete === false
      ? ['Search is incomplete; more alternatives may exist.']
      : []),
    'Preview only. Current seats are not confirmed. Register manually in SDU.',
  ]
  const seatsAt = latestSeatsFetchedAt(result.timetables?.flatMap((item) => item.sections) ?? [])
  const notices: ReactNode = (
    <div className="space-y-2 text-xs text-[var(--color-fg-muted)]">
      <SeatsAsOf at={seatsAt} />
      {result.section_combinations_verified === false ? (
        <p>Section pairing and requirements are not verified</p>
      ) : null}
      {result.construction_assumption ? (
        <p>{result.construction_assumption}</p>
      ) : result.section_combinations_verified === false ? (
        <p>SDU has not verified permitted lecture, practice and lab pairings.</p>
      ) : null}
      {result.search_limit_reached || result.search_complete === false ? (
        <p>
          {result.search_limit_reached
            ? 'Search limit reached; more alternatives may exist'
            : 'Search incomplete; more alternatives may exist'}
        </p>
      ) : null}
    </div>
  )
  return (
    <section aria-label="Timetable alternatives" className="space-y-3">
      {!calendar ? (
        <>
          <h3 className="font-semibold">Timetable alternatives</h3>
          {notices}
        </>
      ) : null}
      {!result.found ? (
        <Alert
          title={
            result.section_combinations_verified === false
              ? 'No variant under construction assumptions'
              : result.search_complete === false
                ? 'No variant found within this search'
                : 'No feasible variant returned'
          }
          quiet
        >
          {result.unavailable_courses?.length ? (
            <p>
              {result.section_combinations_verified === false
                ? 'No candidate under these assumptions'
                : 'Unavailable courses'}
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
            <p className="font-medium">
              Variant {index + 1} · Score {timetable.score}
            </p>
            <LiveMeetings sections={timetable.sections} />
            <ul className="text-xs">
              {timetable.scores?.map((score, scoreIndex) => (
                <li key={scoreIndex}>{score.detail}</li>
              ))}
            </ul>
            <DownloadScheduleButton
              sections={timetable.sections}
              notes={downloadNotes}
              title={`BYTAN · Variant ${index + 1}`}
              language={language}
            />
          </div>
        ))
      )}
    </section>
  )
}
