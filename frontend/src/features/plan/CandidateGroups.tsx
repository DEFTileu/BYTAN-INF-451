import type { CandidateKind, PlanCandidate } from '@/api/types'
import { Button } from '@/components/ui/primitives'

import { Disclosure } from './Disclosure'
import { ElectiveOptions } from './ElectiveOptions'
import { reasonText } from './format'
import { PaneSection } from './PaneSection'
import { usePlan } from './PlanContext'
import { StatusLine } from './StatusLine'
import { TOUCH } from './tone'
import type { ElectiveOptionsState } from './types'
import { useOptionsPanel } from './useOptionsPanel'

const KINDS: CandidateKind[] = ['retake', 'debt', 'earlier', 'ahead', 'elective']
const LIST = 'm-0 flex list-none flex-col gap-2 p-0'

/** What the student can still add, and what they removed from the default plan. */
export function CandidateGroups({
  electiveOptions,
}: {
  electiveOptions: Record<string, ElectiveOptionsState>
}) {
  const { t, view, actions } = usePlan()
  const kinds = KINDS.filter((k) => view.candidates.some((c) => c.kind === k))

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
                    <CandidateRow
                      key={c.slot_key ?? c.code}
                      candidate={c}
                      options={c.slot_key ? electiveOptions[c.slot_key] : undefined}
                    />
                  ))}
              </ul>
            </div>
          ))}
        </PaneSection>
      )}
      {view.excluded.length > 0 && (
        <Disclosure title={t.groups.removed} count={t.groups.removedCount(view.excluded.length)}>
          <ul className={LIST}>
            {view.excluded.map((c) => (
              <li
                key={c.code}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-2 p-3"
              >
                <span className="flex flex-col gap-1">
                  <span className="flex flex-wrap items-baseline gap-x-2">
                    <code className="font-mono text-[13px] font-semibold">{c.code}</code>
                    <span className="font-medium">{c.title}</span>
                  </span>
                  <span className="flex flex-wrap items-center gap-x-3 text-[13px] text-fg-muted">
                    {t.course.credits(c.credits)}
                    {c.source === 'mandatory' && (
                      <StatusLine icon="alert" tone="muted">
                        {t.course.mandatoryRemoved}
                      </StatusLine>
                    )}
                  </span>
                </span>
                <Button
                  size="sm"
                  className={TOUCH}
                  aria-label={t.course.restoreLabel(c.code)}
                  onClick={() => actions.onOp({ op: 'restore', code: c.code })}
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

/**
 * A candidate with a `slot_key` is a slot row (a debt or an earlier semester's elective): it is
 * filled by choosing an option for that key, not by adding its code.
 */
function CandidateRow({
  candidate: c,
  options,
}: {
  candidate: PlanCandidate
  options: ElectiveOptionsState | undefined
}) {
  const { t, actions } = usePlan()
  const { open, panel, toggle } = useOptionsPanel(c.slot_key ?? c.code, options)
  return (
    <li
      id={`plan-course-${c.code}`}
      tabIndex={-1}
      className="flex flex-col gap-2 rounded-xl border border-line bg-surface p-3 outline-none focus:border-accent focus:ring-2 focus:ring-accent-soft"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="flex flex-wrap items-baseline gap-x-2">
            <code className="font-mono text-[13px] font-semibold">{c.code}</code>
            <span className="font-medium">{c.title}</span>
          </span>
          <span className="flex flex-wrap items-center gap-x-3 text-[13px] text-fg-muted">
            {t.course.credits(c.credits)} · {reasonText(c, t)}
            {c.check_in_portal && (
              <StatusLine icon="alert" tone="warning">
                {t.course.checkInPortal}
              </StatusLine>
            )}
          </span>
        </div>
        {c.slot_key ? (
          <Button
            size="sm"
            className={TOUCH}
            aria-label={open ? undefined : t.slot.chooseLabel(c.title)}
            aria-expanded={open}
            aria-controls={open ? panel : undefined}
            onClick={toggle}
          >
            {open ? t.slot.close : t.slot.choose}
          </Button>
        ) : (
          <Button
            size="sm"
            className={TOUCH}
            aria-label={t.course.addLabel(c.code)}
            onClick={() => actions.onOp({ op: 'add', code: c.code })}
          >
            {t.course.add}
          </Button>
        )}
      </div>
      {open && c.slot_key && (
        <div id={panel} className="flex flex-col gap-2 border-t border-line-2 pt-3">
          <ElectiveOptions slot={c.slot_key} state={options} />
        </div>
      )}
    </li>
  )
}
