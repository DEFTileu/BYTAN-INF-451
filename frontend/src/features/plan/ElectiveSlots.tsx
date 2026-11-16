import type { PlanSlot } from '@/api/types'
import { Button, Tag } from '@/components/ui/primitives'

import { CourseRow } from './CourseRow'
import { ElectiveOptions } from './ElectiveOptions'
import { usePlan } from './PlanContext'
import { StatusLine } from './StatusLine'
import { TOUCH } from './tone'
import type { ElectiveOptionsState } from './types'
import { useOptionsPanel } from './useOptionsPanel'

export function ElectiveSlots({
  electiveOptions,
}: {
  electiveOptions: Record<string, ElectiveOptionsState>
}) {
  const { view } = usePlan()
  return (
    <ul className="m-0 flex list-none flex-col gap-2 p-0">
      {view.slots.map((slot) => (
        <SlotRow key={slot.code} slot={slot} options={electiveOptions[slot.code]} />
      ))}
    </ul>
  )
}

function SlotRow({ slot, options }: { slot: PlanSlot; options: ElectiveOptionsState | undefined }) {
  const { t, view, actions } = usePlan()
  const { open, panel, toggle } = useOptionsPanel(slot.code, options)
  const name = slot.group ?? slot.code
  const chosen = slot.choice ? view.courses.find((c) => c.code === slot.choice) : undefined
  const panelNode = open && (
    <div id={panel} className="flex flex-col gap-2 border-t border-line-2 pt-3">
      <ElectiveOptions slot={slot.code} state={options} />
    </div>
  )
  const clear = (
    <Button
      size="sm"
      className={TOUCH}
      aria-label={t.slot.clearLabel(name)}
      onClick={() => actions.onOp({ op: 'clear_elective', slot: slot.code })}
    >
      {t.slot.clear}
    </Button>
  )
  const change = (
    <Button
      size="sm"
      className={TOUCH}
      aria-expanded={open}
      aria-controls={open ? panel : undefined}
      onClick={toggle}
    >
      {open ? t.slot.close : t.slot.change}
    </Button>
  )

  if (slot.choice && chosen) {
    return (
      <CourseRow
        course={chosen}
        actions={
          <>
            {change}
            {clear}
            {slot.choice_from === 'portal' && <Tag>{t.slot.fromPortal}</Tag>}
            {slot.semester !== view.term.semester && (
              <Tag>{t.course.slotSemester(slot.semester)}</Tag>
            )}
          </>
        }
      >
        {panelNode}
      </CourseRow>
    )
  }

  return (
    <li className="flex flex-col gap-2 rounded-xl border border-dashed border-line-strong bg-surface p-3">
      <div className="flex items-start justify-between gap-3">
        <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
          <span className="font-medium">{name}</span>
          <code className="font-mono text-[13px] text-fg-muted">{slot.code}</code>
          {slot.semester !== view.term.semester && (
            <Tag>{t.course.slotSemester(slot.semester)}</Tag>
          )}
        </span>
        <span className="shrink-0 text-[13px] text-fg-muted">{t.course.credits(slot.credits)}</span>
      </div>
      {slot.skipped ? (
        <>
          <StatusLine icon="close" tone="muted">
            {t.slot.skipped}
          </StatusLine>
          <div>
            <Button
              size="sm"
              className={TOUCH}
              onClick={() => actions.onOp({ op: 'unskip_slot', slot: slot.code })}
            >
              {t.slot.unskip}
            </Button>
          </div>
        </>
      ) : (
        <>
          <StatusLine icon="alert" tone="warning">
            {slot.choice ? slot.choice : t.slot.notChosen}
          </StatusLine>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              size="sm"
              className={TOUCH}
              aria-label={open ? undefined : t.slot.chooseLabel(name)}
              aria-expanded={open}
              aria-controls={open ? panel : undefined}
              onClick={toggle}
            >
              {open ? t.slot.close : t.slot.choose}
            </Button>
            <Button
              size="sm"
              className={TOUCH}
              aria-label={t.slot.skipLabel(name)}
              onClick={() => actions.onOp({ op: 'skip_slot', slot: slot.code })}
            >
              {t.slot.skip}
            </Button>
          </div>
        </>
      )}
      {panelNode}
    </li>
  )
}
