import { useState } from 'react'
import type {
  BuildTimetableResponse,
  PreferencesRequest,
  SectionRead,
  TimetableRead,
} from '@/api/generated'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Skeleton } from '@/components/ui/Skeleton'
import { LiveScheduleView } from '@/features/schedule/LiveScheduleView'
import { TimetableAlternatives } from '@/features/schedule/TimetableAlternatives'
import { LiveCanvasEditor } from './LiveCanvasEditor'
import type { useAssistantDraft } from '@/features/schedule/useAssistantDraft'

export function LiveCanvasBody({
  state,
  note,
  onNoteChange,
  onSendNote,
  onReplace,
  onRemove,
  onPreferences,
  onApply,
  alternatives,
  chatBusy,
  onChoose,
  guided,
  onChangeCourses,
  onChangePreferences,
  previewPreferences,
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
  const [editing, setEditing] = useState(false)
  const busy = state.busy || chatBusy
  const draft = state.draft
  if (alternatives)
    return (
      <div className="space-y-3">
        {state.error ? (
          <Alert
            tone="danger"
            title={
              state.error.status === 409
                ? 'This draft changed in another tab. Reload its saved version.'
                : state.error.message
            }
            action={
              <Button variant="secondary" onClick={state.retry}>
                {state.error.status === 409 ? 'Reload saved draft' : 'Retry draft operation'}
              </Button>
            }
          />
        ) : null}
        <TimetableAlternatives
          result={alternatives}
          onApply={onApply}
          busy={busy || state.error?.status === 409}
          preferences={previewPreferences}
          language={guided?.language}
          calendar
        />
        {busy ? (
          <p role="status" className="text-xs text-[var(--color-fg-muted)]">
            Saving selected variant…
          </p>
        ) : null}
      </div>
    )
  if (!editing || !draft)
    return (
      <div className="space-y-4">
        {state.loading ? (
          <div role="status" aria-label="Loading saved draft">
            <Skeleton className="h-64" />
          </div>
        ) : null}
        {state.error ? (
          <Alert
            tone="danger"
            title={
              state.error.status === 409
                ? 'This draft changed in another tab. Reload its saved version.'
                : state.error.message || 'Could not load your draft.'
            }
            action={
              <Button variant="secondary" onClick={state.retry}>
                {state.error.status === 409 ? 'Reload saved draft' : 'Retry draft operation'}
              </Button>
            }
          />
        ) : null}
        {draft ? (
          <>
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-medium">Saved plan</h3>
              <Button variant="ghost" onClick={() => setEditing(true)} disabled={busy}>
                Edit saved plan
              </Button>
            </div>
            {draft.sections.length ? (
              <>
                <LiveScheduleView
                  sections={draft.sections}
                  conflicts={draft.validation.conflicts}
                  language={guided?.language}
                />
                <p className="text-xs text-[var(--color-fg-muted)]">
                  Saved in BYTAN. This preview does not confirm prerequisites, section pairing or
                  current seats. Register manually in SDU.
                </p>
              </>
            ) : (
              <Alert
                title={
                  draft.section_ids.length
                    ? 'Selected sections unavailable'
                    : 'No sections selected yet'
                }
                quiet
                action={
                  <Button variant="secondary" onClick={onChoose}>
                    Choose sections
                  </Button>
                }
              >
                {draft.section_ids.length
                  ? 'Your saved selections have no available section records. Open the plan editor to review them.'
                  : 'Ask the assistant to build a timetable. Your preview will appear here.'}
              </Alert>
            )}
            {draft.validation.conflicts?.length ||
            draft.validation.missing_schedule_section_ids?.length ||
            draft.missing_section_ids?.length ||
            draft.validation.full_section_ids?.length ||
            draft.validation.missing_kinds?.length ||
            draft.validation.duplicate_kinds?.length ||
            draft.validation.required_free_day_section_ids?.length ||
            draft.validation.unavailable_courses?.length ||
            draft.validation.unknown_capacity_section_ids?.length ||
            draft.validation.eligibility?.some(
              (item) => !item.eligible || item.complete === false,
            ) ? (
              <Alert title="This plan needs review" quiet>
                Checks reported a problem or missing data. Open the plan editor to review the
                details.
              </Alert>
            ) : null}
          </>
        ) : null}
      </div>
    )
  return (
    <>
      <Button variant="ghost" onClick={() => setEditing(false)}>
        Back to preview
      </Button>
      <LiveCanvasEditor
        {...{
          state,
          note,
          onNoteChange,
          onSendNote,
          onReplace,
          onRemove,
          onPreferences,
          onApply,
          alternatives,
          chatBusy,
          onChoose,
          guided,
          onChangeCourses,
          onChangePreferences,
          previewPreferences,
        }}
      />
    </>
  )
}
