import type {
  BuildTimetableResponse,
  PreferencesRequest,
  SectionRead,
  TimetableRead,
} from '@/api/generated'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Skeleton } from '@/components/ui/Skeleton'
import { SeatsAsOf } from '@/features/courses/SeatsAsOf'
import { latestSeatsFetchedAt } from '@/lib/seats'
import { ConflictAlternatives } from '@/features/schedule/ConflictAlternatives'
import { LiveScheduleView } from '@/features/schedule/LiveScheduleView'
import { TimetableAlternatives } from '@/features/schedule/TimetableAlternatives'
import { DownloadScheduleButton } from './DownloadScheduleButton'
import type { useAssistantDraft } from '@/features/schedule/useAssistantDraft'

export function LiveCanvasBody({
  state,
  alternatives,
  onChoose,
  guided,
}: {
  state: ReturnType<typeof useAssistantDraft>
  note: string
  onNoteChange: (value: string) => void
  onSendNote: () => void
  onReplace: (section: SectionRead) => void
  onRemove: (section: SectionRead, entireCourse: boolean) => void
  onPreferences: (preferences: PreferencesRequest) => void
  onApply: (timetable: TimetableRead, preferences?: PreferencesRequest) => void
  alternatives?: BuildTimetableResponse
  chatBusy: boolean
  onChoose: () => void
  guided?: { language: string; courseCodes: string[] }
  onChangeCourses?: () => void
  onChangePreferences?: () => void
  previewPreferences?: PreferencesRequest
}) {
  if (alternatives)
    return <TimetableAlternatives result={alternatives} calendar language={guided?.language} />
  const draft = state.draft
  return (
    <div className="space-y-4">
      {state.loading ? (
        <div role="status" aria-label="Loading timetable">
          <Skeleton className="h-64" />
        </div>
      ) : null}
      {state.error ? (
        <Alert
          tone="danger"
          title="Could not load timetable context"
          action={
            <Button variant="secondary" onClick={state.retry}>
              Retry
            </Button>
          }
        />
      ) : null}
      {draft?.sections.length ? (
        <>
          <SeatsAsOf at={latestSeatsFetchedAt(draft.sections)} />
          <LiveScheduleView
            sections={draft.sections}
            conflicts={draft.validation.conflicts}
            language={guided?.language}
          />
          <ConflictAlternatives items={draft.validation.conflict_alternatives} />
          {draft.missing_section_ids?.length ||
          draft.validation.full_section_ids?.length ||
          draft.validation.unavailable_courses?.length ? (
            <Alert title="Some timetable data needs review" quiet>
              Some courses or sections are unavailable or were reported full. This is a preview, not
              confirmation of registration.
            </Alert>
          ) : null}
          <DownloadScheduleButton
            sections={draft.sections}
            notes={[
              'Existing conversation selections; prerequisites, current seats and section pairing are not confirmed.',
              ...(draft.validation.conflicts?.map((item) => item.description) ?? []),
              ...(draft.missing_section_ids?.length
                ? ['Some selected sections are unavailable.']
                : []),
              ...(draft.validation.full_section_ids?.length
                ? ['Some sections were reported full.']
                : []),
              ...(draft.validation.unavailable_courses?.length
                ? ['Some courses are unavailable.']
                : []),
            ]}
            language={guided?.language}
          />
        </>
      ) : !state.loading ? (
        <Alert
          title="No timetable yet"
          quiet
          action={
            <Button variant="secondary" onClick={onChoose}>
              Ask the assistant
            </Button>
          }
        >
          Describe your courses and preferences in chat. The timetable will appear here.
        </Alert>
      ) : null}
    </div>
  )
}
