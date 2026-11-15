import type { CandidateKind, PlanCandidate } from '@/api/types'
import { Button } from '@/components/ui/primitives'

import { Disclosure } from './Disclosure'
import { PaneSection } from './PaneSection'
import { usePlan } from './PlanContext'
import { StatusLine } from './StatusLine'
import { TOUCH } from './tone'

const KINDS: CandidateKind[] = ['retake', 'debt', 'earlier', 'ahead', 'elective']
const LIST = 'm-0 flex list-none flex-col gap-2 p-0'

/** What the student can still add, and what they removed from the default plan. */
export function CandidateGroups() {
  const { t, view, actions } = usePlan()
  const kinds = KINDS.filter((k) => view.candidates.some((c) => c.kind === k))
  const mandatoryRemoved = (code: string) =>
    view.issues.some((i) => i.code === 'mandatory_excluded' && i.ref === code)

  return (
    <>
      {kinds.length > 0 && (
        <PaneSection title={t.groups.candidates}>
          {kinds.map((kind) => (
            <div key={kind} className="flex flex-col gap-2">
              <h4 className="m-0 text-[13px] font-semibold text-fg-2">{t.candidateKind[kind]}</h4>
              <ul className={LIST}>
                {view.candidates
                  .filter((c) => c.kind === kind)
                  .map((c) => (
                    <CandidateRow key={c.code} candidate={c} />
                  ))}
              </ul>
            </div>
          ))}
        </PaneSection>
      )}
      {view.excluded.length > 0 && (
        <Disclosure title={t.groups.removed} count={t.groups.removedCount(view.excluded.length)}>
          <ul className={LIST}>
            {view.excluded.map((code) => (
              <li
                key={code}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-2 p-3"
              >
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <code className="font-mono text-[13px] font-semibold">{code}</code>
                  {mandatoryRemoved(code) && (
                    <StatusLine icon="alert" tone="muted">
                      {t.course.mandatoryRemoved}
                    </StatusLine>
                  )}
                </span>
                <Button
                  size="sm"
                  className={TOUCH}
                  aria-label={t.course.restoreLabel(code)}
                  onClick={() => actions.onOp({ op: 'restore', code })}
                >
                  {t.course.restore}
                </Button>
              </li>
            ))}
          </ul>
        </Disclosure>
      )}
    </>
  )
}

function CandidateRow({ candidate: c }: { candidate: PlanCandidate }) {
  const { t, actions } = usePlan()
  return (
    <li
      id={`plan-course-${c.code}`}
      tabIndex={-1}
      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface p-3 outline-none focus:border-accent focus:ring-2 focus:ring-accent-soft"
    >
      <div className="flex min-w-0 flex-col gap-1">
        <span className="flex flex-wrap items-baseline gap-x-2">
          <code className="font-mono text-[13px] font-semibold">{c.code}</code>
          <span className="font-medium">{c.title}</span>
        </span>
        <span className="flex flex-wrap items-center gap-x-3 text-[13px] text-fg-muted">
          {t.course.credits(c.credits)} · {t.course.semester(c.semester)}
          {c.check_in_portal && (
            <StatusLine icon="alert" tone="warning">
              {t.course.checkInPortal}
            </StatusLine>
          )}
        </span>
      </div>
      <Button
        size="sm"
        className={TOUCH}
        aria-label={t.course.addLabel(c.code)}
        onClick={() => actions.onOp({ op: 'add', code: c.code })}
      >
        {t.course.add}
      </Button>
    </li>
  )
}
