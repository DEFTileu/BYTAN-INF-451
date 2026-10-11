import { useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ApiError } from '@/api/client'
import type { AssistantDraftRead, PreferencesRequest, TimetableRead } from '@/api/generated'
import { LiveCanvasBody } from '@/features/schedule/LiveCanvasBody'
import { ScheduleCanvas } from '@/features/schedule/ScheduleCanvas'
import type { useAssistantDraft } from '@/features/schedule/useAssistantDraft'
import {
  demoAlternatives,
  demoDraft,
  scenarios,
  type Scenario,
} from '@/features/demo/scheduleDemoData'

export function ScheduleDemoPage() {
  const { scenario = 'empty' } = useParams()
  if (!Object.hasOwn(scenarios, scenario))
    return (
      <main className="p-6">
        <h1>Unknown demo</h1>
        <Link to="/demo/schedule/empty">Open demo index</Link>
      </main>
    )
  return <DemoScenario key={scenario} scenario={scenario as Scenario} />
}
function DemoScenario({ scenario }: { scenario: Scenario }) {
  const [draft, setDraft] = useState(() => demoDraft(scenario))
  const [alternatives, setAlternatives] = useState(() => demoAlternatives(scenario))
  const [status, setStatus] = useState(scenario)
  const [note, setNote] = useState('')
  const [message, setMessage] = useState('')
  const [expanded, setExpanded] = useState(false)
  const [visible, setVisible] = useState(true)
  const headingRef = useRef<HTMLHeadingElement>(null)
  function save(next: AssistantDraftRead) {
    setDraft({
      ...next,
      missing_section_ids: next.missing_section_ids?.filter((id) => next.section_ids.includes(id)),
    })
    setMessage('Demo state updated locally.')
    return Promise.resolve({ draft: next })
  }
  function apply(timetable: TimetableRead, preferences?: PreferencesRequest) {
    void save({
      ...draft,
      sections: timetable.sections,
      section_ids: timetable.sections.map((s) => s.id),
      course_codes: [...new Set(timetable.sections.map((s) => s.course_code))],
      preferences: preferences ?? draft.preferences,
      revision: draft.revision + 1,
    })
    setAlternatives(undefined)
  }
  const state: ReturnType<typeof useAssistantDraft> = {
    summaries: [],
    activeId: draft.id,
    draft: status === 'loading' ? undefined : draft,
    lastBuilt: undefined,
    loading: status === 'loading',
    busy: status === 'saving',
    operation: status === 'saving' ? 'save' : undefined,
    error:
      status === 'error' || status === 'stale'
        ? new ApiError(status === 'stale' ? 409 : 503, {
            error: {
              code: 'demo_error',
              message: 'Synthetic demo error. Retry to show the saved plan.',
            },
          })
        : null,
    switchDraft: () => {},
    create: () => save(draft),
    ensureDraft: () => Promise.resolve(draft),
    save: (current, update) =>
      save({
        ...current,
        sections: current.sections.filter((section) =>
          (update.section_ids ?? current.section_ids).includes(section.id),
        ),
        title: update.title ?? current.title,
        note: update.note ?? current.note,
        preferences: update.preferences ?? current.preferences,
        section_ids: update.section_ids ?? current.section_ids,
        course_codes: update.course_codes ?? current.course_codes,
        revision: current.revision + 1,
      }),
    check: (current) => {
      setMessage('Displaying predefined demo checks; no live validation was run.')
      return Promise.resolve({ draft: current })
    },
    build: (current) => {
      setAlternatives(demoAlternatives('alternatives'))
      return Promise.resolve({ draft: current, alternatives: demoAlternatives('alternatives') })
    },
    retry: () => setStatus('selected'),
  }
  return (
    <main className="min-h-screen bg-[var(--color-bg)] p-4 text-[var(--color-fg)] sm:p-6">
      <header className="mx-auto mb-5 max-w-5xl space-y-3">
        <h1 className="text-xl font-semibold">Schedule demo · {scenarios[scenario]}</h1>
        <p className="text-sm text-[var(--color-fg-muted)]">
          Synthetic UI scenarios. Changes stay on this page; no account, SDU or model requests.
          Checks are fixed examples and do not recalculate after edits.
        </p>
        <nav aria-label="Demo scenarios" className="flex flex-wrap gap-2">
          {Object.entries(scenarios).map(([key, label]) => (
            <Link
              key={key}
              to={`/demo/schedule/${key}`}
              aria-current={key === scenario ? 'page' : undefined}
              className="rounded-[var(--radius-sm)] border border-[var(--color-border)] px-3 py-2 text-sm hover:bg-[var(--color-surface-muted)]"
            >
              {label}
            </Link>
          ))}
        </nav>
        <p role="status" className="text-sm">
          {message}
        </p>
        {['loading', 'saving'].includes(status) ? (
          <button className="min-h-11 underline" onClick={() => setStatus('selected')}>
            Finish demo operation
          </button>
        ) : null}
        {!visible ? (
          <button className="min-h-11 underline" onClick={() => setVisible(true)}>
            Open schedule
          </button>
        ) : null}
      </header>
      {visible ? (
        <div
          className={`mx-auto h-[80vh] ${expanded ? 'max-w-5xl' : 'max-w-3xl'} [&>section]:h-full overflow-hidden rounded-[var(--radius-lg)] border border-[var(--color-border)]`}
        >
          <ScheduleCanvas
            sections={[]}
            steps={[]}
            expanded={expanded}
            arriving={false}
            headingRef={headingRef}
            onArrivalEnd={() => {}}
            onCollapse={() => setVisible(false)}
            onToggleExpand={() => setExpanded(!expanded)}
            note={note}
            onNoteChange={setNote}
            liveSectionCount={draft.section_ids.length}
            preview={Boolean(alternatives)}
          >
            <LiveCanvasBody
              state={state}
              note={note}
              onNoteChange={setNote}
              onSendNote={() => setMessage('Demo note retained locally.')}
              onReplace={() => setMessage('Use the alternatives scenario to compare replacements.')}
              onRemove={(section, entireCourse) => {
                const sections = draft.sections.filter((s) =>
                  entireCourse ? s.course_code !== section.course_code : s.id !== section.id,
                )
                void save({
                  ...draft,
                  sections,
                  section_ids: sections.map((s) => s.id),
                  course_codes: [...new Set(sections.map((s) => s.course_code))],
                })
              }}
              onPreferences={(preferences) => {
                void save({ ...draft, preferences })
              }}
              onApply={apply}
              alternatives={alternatives}
              chatBusy={false}
              onChoose={() =>
                setMessage('Open the selected-sections scenario to see a populated plan.')
              }
            />
          </ScheduleCanvas>
        </div>
      ) : null}
    </main>
  )
}
