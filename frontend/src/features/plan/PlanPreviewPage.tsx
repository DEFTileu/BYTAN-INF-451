import { useState, type Dispatch, type SetStateAction } from 'react'

import { Segmented } from '@/components/ui/primitives'
import { cn } from '@/lib/cn'
import { useTheme } from '@/hooks/useTheme'

import {
  COURSE_FACTS,
  COURSE_SECTIONS,
  ELECTIVE_OPTIONS,
  FIXTURES,
  NOW,
  SEAT_CHANGES,
  fixture,
} from './fixtures'
import { PlanPane } from './PlanPane'
import type { CourseFacts, CourseSections, PlanView, SeatChange } from '@/api/types'

import type { ElectiveOptionsState, Lang, Lookup, PlanActions } from './types'

type Width = 'desktop' | 'phone'
const FIELD =
  'h-10 w-full cursor-pointer rounded-[10px] border border-line-strong bg-surface px-3 text-[15px] text-fg outline-none focus:border-accent'

/** Answers a lookup after a moment, from a table: a code the table lacks fails, so the error state can be seen. */
function lookupFrom<T>(
  set: Dispatch<SetStateAction<Record<string, Lookup<T>>>>,
  table: Record<string, T>,
) {
  return (code: string) => {
    set((all) => ({ ...all, [code]: { status: 'loading' } }))
    setTimeout(() => {
      const data = table[code]
      set((all) => ({ ...all, [code]: data ? { status: 'ready', data } : { status: 'error' } }))
    }, 500)
  }
}

/**
 * Dev-only (`/dev/plan`): the pane on fixtures with a switcher. Nothing is sent anywhere; every
 * callback lands in the log so the owner can see what the pane would ask for.
 */
export function PlanPreviewPage() {
  const [id, setId] = useState(FIXTURES[0]?.id ?? 'midway')
  const [language, setLanguage] = useState<Lang>('ru')
  const [width, setWidth] = useState<Width>('desktop')
  const [log, setLog] = useState<string[]>([])
  const [ticks, setTicks] = useState<Record<string, string[]>>({})
  const [options, setOptions] = useState<Record<string, ElectiveOptionsState>>({})
  const [sections, setSections] = useState<Record<string, Lookup<CourseSections>>>({})
  const [facts, setFacts] = useState<Record<string, Lookup<CourseFacts>>>({})
  const [seatChanges, setSeatChanges] = useState<SeatChange[]>([])
  const theme = useTheme()
  const current = fixture(id)

  const record = (name: string, arg?: unknown) =>
    setLog((l) =>
      [`${name}${arg === undefined ? '' : ` ${JSON.stringify(arg)}`}`, ...l].slice(0, 12),
    )

  // Only the checklist ticks are kept: everything else would need the server to answer.
  const view: PlanView | null =
    current.view && current.view.final
      ? {
          ...current.view,
          final: { ...current.view.final, done: ticks[id] ?? current.view.final.done },
        }
      : current.view

  const actions: PlanActions = {
    onOp: (op) => record('onOp', op),
    onSelectTerm: (termId) => record('onSelectTerm', termId),
    onUndo: () => record('onUndo'),
    onFinalize: (confirmed) => record('onFinalize', confirmed),
    onRefreshSeats: () => {
      record('onRefreshSeats')
      setSeatChanges(SEAT_CHANGES)
    },
    onApplyRepair: (proposal) => record('onApplyRepair', proposal),
    onShowAlternatives: () => record('onShowAlternatives'),
    onSelectAlternative: (alt) => record('onSelectAlternative', alt),
    onToggleChecklistRow: (section, done) => {
      record('onToggleChecklistRow', { section, done })
      const base = view?.final?.done ?? []
      setTicks((t) => ({
        ...t,
        [id]: done ? [...base, section] : base.filter((s) => s !== section),
      }))
    },
    onRequestSections: (code) => {
      record('onRequestSections', code)
      lookupFrom(setSections, COURSE_SECTIONS)(code)
    },
    onRequestFacts: (code) => {
      record('onRequestFacts', code)
      lookupFrom(setFacts, COURSE_FACTS)(code)
    },
    onRequestElectiveOptions: (slot) => {
      record('onRequestElectiveOptions', slot)
      setOptions((o) => ({ ...o, [slot]: { status: 'loading' } }))
      setTimeout(
        () =>
          setOptions((o) => ({
            ...o,
            [slot]: { status: 'ready', view: { ...ELECTIVE_OPTIONS, slot } },
          })),
        600,
      )
    },
  }

  return (
    <main className="min-h-screen bg-bg px-4 py-6 text-fg">
      <div className="mx-auto flex max-w-[1080px] flex-col gap-6 lg:flex-row lg:items-start">
        <aside className="flex w-full shrink-0 flex-col gap-4 lg:sticky lg:top-6 lg:w-72">
          <h1 className="font-display text-xl font-medium">Plan pane preview</h1>
          <p className="m-0 text-[13px] text-fg-muted">
            Fixtures only, development build only. Callbacks are logged below, nothing is sent.
          </p>
          <div className="flex flex-col gap-1">
            <label htmlFor="fixture" className="text-[13px] font-medium">
              Fixture
            </label>
            <select
              id="fixture"
              value={id}
              onChange={(e) => {
                setId(e.target.value)
                setOptions({})
                setSections({})
                setFacts({})
                setSeatChanges([])
              }}
              className={FIELD}
            >
              {FIXTURES.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>
          <Segmented
            label="Language"
            value={language}
            onChange={setLanguage}
            items={[
              { id: 'ru', label: 'ru' },
              { id: 'en', label: 'en' },
            ]}
          />
          <Segmented
            label="Width"
            value={width}
            onChange={setWidth}
            items={[
              { id: 'desktop', label: 'Desktop' },
              { id: 'phone', label: 'Phone' },
            ]}
          />
          <Segmented
            label="Theme"
            value={theme.resolved}
            onChange={theme.setPreference}
            items={[
              { id: 'light', label: 'Light' },
              { id: 'dark', label: 'Dark' },
            ]}
          />
          <section aria-label="Callback log" className="flex flex-col gap-1">
            <h2 className="m-0 text-[13px] font-semibold">Callbacks</h2>
            <ol className="m-0 flex list-none flex-col gap-1 p-0 font-mono text-[11px] break-all text-fg-muted">
              {log.length === 0 ? (
                <li>none yet</li>
              ) : (
                log.map((entry, i) => <li key={`${i}-${entry}`}>{entry}</li>)
              )}
            </ol>
          </section>
        </aside>

        <div
          className={cn(
            'h-[min(844px,calc(100dvh-3rem))] min-w-0 overflow-hidden rounded-2xl border border-line bg-bg',
            width === 'phone' ? 'w-[390px] max-w-full' : 'w-full max-w-[440px]',
          )}
        >
          <PlanPane
            key={id}
            {...actions}
            status={current.status}
            view={view}
            terms={current.terms}
            language={language}
            results={current.results}
            electiveOptions={options}
            sections={sections}
            facts={facts}
            seatChanges={seatChanges}
            compact={width === 'phone'}
            now={NOW}
            onRetry={() => record('onRetry')}
          />
        </div>
      </div>
    </main>
  )
}
