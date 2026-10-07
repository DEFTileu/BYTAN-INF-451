import type { BuildTimetableResponse, PreferencesRequest, TimetableRead } from '@/api/generated'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { LiveMeetings } from '@/features/schedule/LiveMeetings'
import { CanvasTimetablePreview } from '@/features/schedule/CanvasTimetablePreview'

export function TimetableAlternatives({
  result,
  onApply,
  busy = false,
  preferences,
  calendar = false,
  language,
}: {
  result: BuildTimetableResponse
  onApply: (timetable: TimetableRead, preferences?: PreferencesRequest) => void
  preferences?: PreferencesRequest
  busy?: boolean
  calendar?: boolean
  language?: string
}) {
  return (
    <section aria-label="Timetable alternatives" className="space-y-3">
      <h3 className="font-semibold">Timetable alternatives</h3>
      <p className="text-xs text-[var(--color-fg-muted)]">
        Preview only. Applying a variant replaces all sections in this BYTAN draft.
      </p>
      {result.section_combinations_verified === false ? (
        <Alert title="Section pairing and requirements are not verified" quiet>
          {result.construction_assumption ||
            'Candidates assume one section per offered type. SDU has not verified permitted lecture, practice and lab pairings.'}
        </Alert>
      ) : null}
      {result.search_limit_reached ? (
        <Alert title="Search limit reached; more alternatives may exist" quiet />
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
      {calendar ? (
        <CanvasTimetablePreview
          key={JSON.stringify(result.timetables)}
          result={result}
          onApply={onApply}
          busy={busy}
          preferences={preferences}
          language={language}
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
            <Button onClick={() => onApply(timetable, preferences)} disabled={busy}>
              Apply variant {index + 1}
            </Button>
          </div>
        ))
      )}
    </section>
  )
}
