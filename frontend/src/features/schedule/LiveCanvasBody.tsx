import type {
  AssistantDraftRead,
  BuildTimetableResponse,
  PreferencesRequest,
  SectionRead,
  TimetableRead,
} from '@/api/generated'
import { guidedCopy } from '@/features/assistant/guidedCopy'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Skeleton } from '@/components/ui/Skeleton'
import { SectionRow } from '@/features/courses/SectionRow'
import { DraftChecks } from '@/features/schedule/DraftChecks'
import { DraftPreferences } from '@/features/schedule/DraftPreferences'
import { LiveScheduleView } from '@/features/schedule/LiveScheduleView'
import { scheduleCopy } from '@/features/schedule/scheduleCopy'
import { TimetableAlternatives } from '@/features/schedule/TimetableAlternatives'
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
  const busy = state.busy || chatBusy
  const draft = state.draft
  const copy = guidedCopy(guided?.language)
  const run = (action: Promise<unknown>) => {
    void action.catch(() => undefined)
  }
  return (
    <>
      {state.loading ? (
        <div role="status" aria-label="Loading saved draft" className="space-y-3">
          <Skeleton className="h-16" />
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
        </div>
      ) : null}
      {state.error ? (
        <Alert
          tone="danger"
          title={
            state.error.status === 409
              ? 'This draft changed in another tab. Reload its saved version.'
              : state.busy
                ? 'Your draft could not be saved'
                : state.error.message || 'Could not load your draft.'
          }
          action={
            <Button variant="secondary" onClick={state.retry}>
              {state.error.status === 409 ? 'Reload saved draft' : 'Retry draft operation'}
            </Button>
          }
        />
      ) : null}
      <p role="status" className="text-xs text-[var(--color-fg-muted)]">
        {state.busy
          ? state.operation === 'check'
            ? 'Checking draft…'
            : state.operation === 'build'
              ? 'Building alternatives…'
              : 'Saving…'
          : state.error
            ? state.operation === 'check'
              ? 'Could not check draft — choices remain saved'
              : state.operation === 'build'
                ? 'Could not build alternatives — choices remain saved'
                : 'Not saved — Retry'
            : draft
              ? `Saved · ${new Date(draft.updated_at).toLocaleString()}`
              : 'No saved draft yet'}
        . Your plan and chat are saved to your account.
      </p>
      {draft && (draft.section_ids.length > 0 || !guided) ? (
        <>
          <p className="text-sm">
            {draft.course_codes.length} courses · {draft.section_ids.length} sections ·{' '}
            {draft.sections.reduce((count, section) => count + (section.slots?.length ?? 0), 0)}{' '}
            meetings
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => run(state.check(draft))}
              disabled={busy || !draft.section_ids.length}
            >
              Check draft
            </Button>
            <Button
              variant="secondary"
              onClick={() => run(state.build(draft))}
              disabled={busy || !draft.course_codes.length}
            >
              Build alternatives
            </Button>
          </div>
          {!draft.course_codes.length ? (
            <p className="text-xs">Add a course section first.</p>
          ) : null}
        </>
      ) : null}
      {guided ? (
        <div className="space-y-2">
          <p className="text-sm">
            {guided.courseCodes.length ? guided.courseCodes.join(', ') : copy.choose}
          </p>
          <p className="text-xs text-[var(--color-fg-muted)]">{copy.draftRetained}</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" disabled={busy} onClick={onChangeCourses ?? onChoose}>
              {copy.changeCourses}
            </Button>
            {guided.courseCodes.length ? (
              <Button variant="secondary" disabled={busy} onClick={onChangePreferences}>
                {copy.changePreferences}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
      {!guided && !draft?.section_ids.length && !state.loading ? (
        <Alert
          title="No sections selected yet"
          quiet
          action={
            <Button variant="secondary" onClick={onChoose}>
              Choose sections
            </Button>
          }
        >
          Ask for a course and add a section to start your draft.
        </Alert>
      ) : null}
      {alternatives ? (
        <TimetableAlternatives
          result={alternatives}
          onApply={onApply}
          busy={busy}
          preferences={previewPreferences}
          language={guided?.language}
          calendar
        />
      ) : null}
      {draft?.section_ids.length ? (
        <>
          {alternatives?.timetables?.length ? (
            <details>
              <summary className="cursor-pointer py-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-[var(--color-primary)]">
                {scheduleCopy(guided?.language).saved}
              </summary>
              <LiveScheduleView
                sections={draft.sections}
                conflicts={draft.validation.conflicts}
                language={guided?.language}
              />
            </details>
          ) : (
            <section aria-label={scheduleCopy(guided?.language).saved} className="space-y-3">
              <h3 className="font-semibold">{scheduleCopy(guided?.language).saved}</h3>
              <LiveScheduleView
                sections={draft.sections}
                conflicts={draft.validation.conflicts}
                language={guided?.language}
              />
            </section>
          )}
          <section aria-label="Selected sections" className="space-y-4">
            <h3 className="font-semibold">Selected sections</h3>
            {draft.sections.map((section) => (
              <div key={section.id} className="space-y-2">
                <p className="text-sm font-semibold">
                  {section.course_code} · {section.id}
                </p>
                <ul>
                  <SectionRow section={section} groupLabel={section.kind} snapshot />
                </ul>
                <SnapshotTime draft={draft} course={section.course_code} />
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" disabled={busy} onClick={() => onReplace(section)}>
                    Replace {section.id}
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={busy}
                    onClick={() => onRemove(section, false)}
                  >
                    Remove {section.id}
                  </Button>
                  <Button variant="ghost" disabled={busy} onClick={() => onRemove(section, true)}>
                    Remove course {section.course_code}
                  </Button>
                </div>
              </div>
            ))}
            {draft.missing_section_ids?.map((id) => (
              <Alert
                key={id}
                title={`Unavailable selection: ${id}`}
                quiet
                action={
                  <Button
                    variant="secondary"
                    disabled={busy}
                    onClick={() =>
                      run(
                        state.save(draft, {
                          section_ids: draft.section_ids.filter((value) => value !== id),
                        }),
                      )
                    }
                  >
                    Remove unavailable {id}
                  </Button>
                }
              />
            ))}
          </section>
        </>
      ) : null}
      {draft?.course_codes.length ? <DraftChecks draft={draft} /> : null}
      {draft && (!guided || draft.section_ids.length > 0) ? (
        <DraftPreferences
          key={`${draft.id}-${JSON.stringify(draft.preferences)}`}
          preferences={draft.preferences}
          onSave={onPreferences}
          busy={busy}
        />
      ) : null}
      <div className="space-y-2">
        <label htmlFor="live-draft-note" className="text-sm font-semibold">
          Your comment on this draft
        </label>
        <p id="live-draft-note-help" className="text-xs text-[var(--color-fg-muted)]">
          Send this to BYTAN with your current draft context. It proposes changes for you to review.
        </p>
        <textarea
          id="live-draft-note"
          aria-describedby="live-draft-note-help"
          rows={3}
          maxLength={500}
          className="w-full rounded-[var(--radius-md)] border border-[var(--color-border-strong)] p-3 text-sm"
          value={note}
          onChange={(event) => onNoteChange(event.currentTarget.value)}
        />
        {draft && note !== draft.note ? (
          <p className="text-xs text-[var(--color-fg-muted)]">
            Comment changes are not saved. Save comment to keep them after reload.
          </p>
        ) : null}
        {draft ? (
          <Button
            variant="secondary"
            disabled={busy || note === draft.note}
            onClick={() => run(state.save(draft, { note }))}
          >
            Save comment
          </Button>
        ) : null}
        <Button variant="secondary" disabled={busy || !note.trim()} onClick={onSendNote}>
          Send to assistant
        </Button>
      </div>
    </>
  )
}

function SnapshotTime({ draft, course }: { draft: AssistantDraftRead; course: string }) {
  const time = draft.sections_fetched_at?.[course]
  return (
    <p className="text-xs text-[var(--color-fg-muted)]">
      Section snapshot{' '}
      {time ? (
        <>
          received <time dateTime={time}>{new Date(time).toLocaleString()}</time>
        </>
      ) : (
        'receipt time unavailable'
      )}
      . Reported seats may have changed.
    </p>
  )
}
