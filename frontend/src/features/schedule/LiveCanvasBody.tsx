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
import { BuildCanvasView } from '@/features/schedule/BuildCanvasView'
import { BuildingStatus } from '@/features/schedule/BuildingStatus'
import type { IncompleteBuildData } from '@/features/schedule/IncompleteBuild'
import { scheduleCopy } from '@/features/schedule/scheduleCopy'
import { DownloadScheduleButton } from './DownloadScheduleButton'
import type { useAssistantDraft } from '@/features/schedule/useAssistantDraft'

export function LiveCanvasBody({
  state,
  alternatives,
  chatBusy,
  incompleteBuild,
  previewPreferences,
  onChangeCourses,
  onChangePreferences,
  onChoose,
  language = 'en',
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
  incompleteBuild?: IncompleteBuildData
  language?: string
}) {
  const copy = scheduleCopy(language)
  const draft = state.draft
  if (alternatives || incompleteBuild || (chatBusy && !draft?.sections.length))
    return (
      <BuildCanvasView
        result={alternatives}
        incompleteBuild={incompleteBuild}
        chatBusy={chatBusy}
        language={language}
        preferences={previewPreferences}
        onChangeCourses={onChangeCourses}
        onChangePreferences={onChangePreferences}
      />
    )
  return (
    <div className="space-y-4">
      {chatBusy && draft?.sections.length ? <BuildingStatus language={language} /> : null}
      {state.loading ? (
        <div role="status" aria-label={copy.loadingTimetable}>
          <Skeleton className="h-64" />
        </div>
      ) : null}
      {state.error ? (
        <Alert
          tone="danger"
          title={copy.loadError}
          action={
            <Button variant="secondary" onClick={state.retry}>
              {copy.retry}
            </Button>
          }
        />
      ) : null}
      {draft?.sections.length ? (
        <>
          <SeatsAsOf at={latestSeatsFetchedAt(draft.sections)} language={language} />
          <LiveScheduleView
            sections={draft.sections}
            conflicts={draft.validation.conflicts}
            language={language}
          />
          <ConflictAlternatives
            items={draft.validation.conflict_alternatives}
            language={language}
          />
          {draft.missing_section_ids?.length ||
          draft.validation.full_section_ids?.length ||
          draft.validation.unavailable_courses?.length ? (
            <Alert title={copy.needsReview} quiet>
              {copy.needsReviewBody}
            </Alert>
          ) : null}
          <DownloadScheduleButton
            sections={draft.sections}
            notes={[
              copy.noteExisting,
              ...(draft.validation.conflicts?.map((item) => item.description) ?? []),
              ...(draft.missing_section_ids?.length ? [copy.noteMissingSections] : []),
              ...(draft.validation.full_section_ids?.length ? [copy.noteFullSections] : []),
              ...(draft.validation.unavailable_courses?.length
                ? [copy.noteUnavailableCourses]
                : []),
            ]}
            language={language}
          />
        </>
      ) : !state.loading ? (
        <Alert
          title={copy.noTimetable}
          quiet
          action={
            <Button variant="secondary" onClick={onChoose}>
              {copy.askAssistant}
            </Button>
          }
        >
          {copy.noTimetableBody}
        </Alert>
      ) : null}
    </div>
  )
}
