import { useEffect, useRef } from 'react'

import type { CourseFacts, PrereqRef } from '@/api/types'
import { Icon } from '@/components/icons/Icon'
import { IconButton, Tag } from '@/components/ui/primitives'

import { reasonText } from './format'
import { LookupView } from './LookupView'
import { usePlan } from './PlanContext'
import { StatusLine } from './StatusLine'
import { TONE_BOX } from './tone'

export const FACTS_PANEL = 'plan-facts'

const LABEL = 'text-[11px] font-semibold tracking-[0.04em] text-fg-faint uppercase'

/** What a prerequisite link opens on top of the pane: the facts, what the course needs and unlocks, and whether the student can take it. */
export function CourseFactsPanel({ code, onClose }: { code: string; onClose: () => void }) {
  const { t, facts, actions, compact } = usePlan()
  const ref = useRef<HTMLElement>(null)
  // The pane may be scrolled away from the top, where the card opens.
  useEffect(() => ref.current?.focus(), [code])

  return (
    <section
      ref={ref}
      id={FACTS_PANEL}
      tabIndex={-1}
      aria-label={t.facts.open(code)}
      className="flex shrink-0 items-start gap-2 rounded-xl border border-accent-soft bg-surface p-3 outline-none"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <LookupView
          state={facts[code]}
          code={code}
          request={actions.onRequestFacts}
          labels={t.facts}
        >
          {(data) => <Facts data={data} />}
        </LookupView>
      </div>
      <IconButton label={t.facts.close} size={compact ? 44 : 36} className="-m-1" onClick={onClose}>
        <Icon name="close" size={16} />
      </IconButton>
    </section>
  )
}

function Facts({ data }: { data: CourseFacts }) {
  const { t } = usePlan()
  const meta = [
    data.ects !== null && t.facts.ects(data.ects),
    data.semester !== null && t.course.semester(data.semester),
    t.facts.kind[data.kind],
    data.department,
  ].filter(Boolean)

  return (
    <>
      <div className="flex items-baseline gap-2">
        <code className="font-mono text-xs font-semibold">{data.code}</code>
        <b className="min-w-0 font-semibold">{data.title}</b>
        <span className="ml-auto shrink-0 text-xs text-fg-muted">
          {t.course.credits(data.credits)}
        </span>
      </div>
      <Verdict data={data} />
      <Needed data={data} />
      <Refs label={t.facts.corequires} refs={data.corequires} />
      <Refs label={t.facts.unlocks} refs={data.unlocks} />
      <p className="m-0 text-xs text-fg-muted">
        {[...meta, data.in_plan && t.facts.inPlan].filter(Boolean).join(' · ')}
      </p>
      {!data.prerequisites_known && data.requisites_text && (
        <p className="m-0 text-xs text-fg-muted">{t.facts.requisitesText(data.requisites_text)}</p>
      )}
    </>
  )
}

function Verdict({ data }: { data: CourseFacts }) {
  const { t } = usePlan()
  const [icon, tone] =
    data.eligible === null
      ? (['alert', 'warning'] as const)
      : !data.eligible
        ? (['lock', 'danger'] as const)
        : data.provisional_for.length > 0
          ? (['wait', 'warning'] as const)
          : (['check', 'success'] as const)
  return (
    <StatusLine icon={icon} tone={tone} className="text-xs">
      {reasonText(data, t)}
    </StatusLine>
  )
}

/** The prerequisites, each with whether the student has them: the server names the missing and the provisional ones. */
function Needed({ data }: { data: CourseFacts }) {
  const { t } = usePlan()
  if (data.requires.length === 0) return <Refs label={t.facts.requires} refs={[]} />
  const state = (code: string) =>
    data.missing.some((r) => r.code === code)
      ? ([t.facts.notPassed, 'danger'] as const)
      : data.provisional_for.some((r) => r.code === code)
        ? ([t.facts.inProgress, 'warning'] as const)
        : ([t.facts.passed, 'success'] as const)
  return (
    <div className="flex flex-col gap-1">
      <span className={LABEL}>{t.facts.requires}</span>
      <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[13px]">
        {data.requires.map((r) => {
          const [text, tone] = state(r.code)
          return (
            <li key={r.code} className="flex items-center gap-2">
              <code className="font-mono text-xs">{r.code}</code>
              <span className="min-w-0 flex-1 truncate">{r.title}</span>
              <Tag className={TONE_BOX[tone]}>{text}</Tag>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function Refs({ label, refs }: { label: string; refs: PrereqRef[] }) {
  const { t } = usePlan()
  return (
    <div className="flex flex-col gap-0.5">
      <span className={LABEL}>{label}</span>
      <span className="text-xs text-fg-muted">
        {refs.length === 0 ? t.facts.none : refs.map((r) => `${r.code} ${r.title}`).join(', ')}
      </span>
    </div>
  )
}
