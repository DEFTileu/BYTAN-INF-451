import type { CourseFacts, PrereqRef } from '@/api/types'
import { Button } from '@/components/ui/primitives'

import { reasonText } from './format'
import { LookupView } from './LookupView'
import { usePlan } from './PlanContext'
import { StatusLine } from './StatusLine'
import { TOUCH } from './tone'

/** What a prerequisite link opens under its course: the facts, what it needs and unlocks, and whether the student can take it. */
export function CourseFactsPanel({
  id,
  code,
  onClose,
}: {
  id: string
  code: string
  onClose: () => void
}) {
  const { t, facts, actions } = usePlan()
  return (
    <section
      id={id}
      aria-label={t.facts.open(code)}
      className="flex flex-col gap-2 rounded-lg bg-muted p-3"
    >
      <LookupView state={facts[code]} code={code} request={actions.onRequestFacts} labels={t.facts}>
        {(data) => <Facts data={data} />}
      </LookupView>
      <div>
        <Button size="sm" className={TOUCH} onClick={onClose}>
          {t.facts.close}
        </Button>
      </div>
    </section>
  )
}

function Facts({ data }: { data: CourseFacts }) {
  const { t } = usePlan()
  const meta = [
    t.course.credits(data.credits),
    data.ects !== null && t.facts.ects(data.ects),
    data.semester !== null && t.course.semester(data.semester),
    t.facts.kind[data.kind],
    data.department,
  ].filter(Boolean)

  return (
    <>
      <div className="flex flex-wrap items-baseline gap-x-2">
        <code className="font-mono text-[13px] font-semibold">{data.code}</code>
        <span className="font-medium">{data.title}</span>
        {data.in_plan && <span className="text-[13px] text-fg-muted">{t.facts.inPlan}</span>}
      </div>
      <p className="m-0 text-[13px] text-fg-muted">{meta.join(' · ')}</p>
      <Verdict data={data} />
      <dl className="m-0 flex flex-col gap-1 text-[13px]">
        <Refs label={t.facts.requires} refs={data.requires} />
        <Refs label={t.facts.corequires} refs={data.corequires} />
        <Refs label={t.facts.unlocks} refs={data.unlocks} />
      </dl>
      {!data.prerequisites_known && data.requisites_text && (
        <p className="m-0 text-[13px] text-fg-muted">
          {t.facts.requisitesText(data.requisites_text)}
        </p>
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
    <StatusLine icon={icon} tone={tone}>
      {reasonText(data, t)}
    </StatusLine>
  )
}

function Refs({ label, refs }: { label: string; refs: PrereqRef[] }) {
  const { t } = usePlan()
  return (
    <div className="flex flex-wrap gap-x-2">
      <dt className="text-fg-muted">{label}:</dt>
      <dd className="m-0 min-w-0">
        {refs.length === 0 ? t.facts.none : refs.map((r) => `${r.code} ${r.title}`).join(', ')}
      </dd>
    </div>
  )
}
