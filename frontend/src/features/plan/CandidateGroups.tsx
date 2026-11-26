import type { CandidateKind, PlanCandidate } from '@/api/types'
import { Button } from '@/components/ui/primitives'
import { cn } from '@/lib/cn'

import { CourseList, ROW } from './CourseList'
import { Disclosure } from './Disclosure'
import { OptionsPanel } from './ElectiveSlots'
import { reasonText } from './format'
import { PaneSection } from './PaneSection'
import { usePlan } from './PlanContext'
import { StatusLine } from './StatusLine'
import { TOUCH } from './tone'
import type { ElectiveOptionsState } from './types'
import { useOptionsPanel } from './useOptionsPanel'

const KINDS: CandidateKind[] = ['retake', 'debt', 'earlier', 'ahead', 'elective']

/** What the student can still add, and what they removed from the default plan. */
export function CandidateGroups({
  electiveOptions,
}: {
  electiveOptions: Record<string, ElectiveOptionsState>
}) {
  const { t, view, actions } = usePlan()
  const candidates = KINDS.flatMap((kind) => view.candidates.filter((c) => c.kind === kind))

  return (
    <>
      {candidates.length > 0 && (
        <PaneSection title={t.groups.candidates}>
          <CourseList>
            {candidates.map((c) => (
              <CandidateRow
                key={c.slot_key ?? c.code}
                candidate={c}
                options={c.slot_key ? electiveOptions[c.slot_key] : undefined}
              />
            ))}
          </CourseList>
        </PaneSection>
      )}
      {view.excluded.length > 0 && (
        <Disclosure title={t.groups.removed} count={t.groups.removedCount(view.excluded.length)}>
          <CourseList>
            {view.excluded.map((c) => (
              <li key={c.code} className={cn(ROW, 'bg-surface-2')}>
                <div className="min-w-0 flex-1">
                  <div className="truncate" title={c.title}>
                    <code className="font-mono text-xs font-semibold">{c.code}</code> {c.title}
                  </div>
                  {c.source === 'mandatory' && (
                    <StatusLine icon="alert" tone="muted" className="text-xs">
                      {t.course.mandatoryRemoved}
                    </StatusLine>
                  )}
                </div>
                <span className="shrink-0 text-xs text-fg-muted">
                  {t.course.credits(c.credits)}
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
          </CourseList>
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
      className={cn('flex flex-col outline-none focus-visible:bg-accent/5', open && 'bg-accent/5')}
    >
      <div className={ROW}>
        <div className="min-w-0 flex-1">
          <div className="truncate" title={c.title}>
            <code className="font-mono text-xs font-semibold">{c.code}</code> {c.title}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 text-xs text-fg-muted">
            {t.candidateKind[c.kind]} · {reasonText(c, t)}
            {c.check_in_portal && (
              <StatusLine icon="alert" tone="warning" className="text-xs">
                {t.course.checkInPortal}
              </StatusLine>
            )}
          </div>
        </div>
        <span className="shrink-0 text-xs text-fg-muted">{t.course.credits(c.credits)}</span>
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
        <OptionsPanel id={panel} slot={c.slot_key} state={options} indented={false} />
      )}
    </li>
  )
}
