import type { PlanSlot } from '@/api/types'
import { Icon } from '@/components/icons/Icon'
import { Button, IconButton, Tag } from '@/components/ui/primitives'
import { cn } from '@/lib/cn'

import { CourseDot, CourseList, ROW } from './CourseList'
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
    <CourseList>
      {view.slots.map((slot) => (
        <SlotRow key={slot.code} slot={slot} options={electiveOptions[slot.code]} />
      ))}
    </CourseList>
  )
}

/** The options of a slot, opened in place under its row; `indented` lines them up with a row's title past its dot. */
export function OptionsPanel({
  id,
  slot,
  state,
  indented = true,
}: {
  id: string
  slot: string
  state: ElectiveOptionsState | undefined
  indented?: boolean
}) {
  return (
    <div id={id} className={cn('px-3 pb-3', indented && 'pl-[30px]')}>
      <ElectiveOptions slot={slot} state={state} />
    </div>
  )
}

function SlotRow({ slot, options }: { slot: PlanSlot; options: ElectiveOptionsState | undefined }) {
  const { t, view, actions, compact } = usePlan()
  const { open, panel, toggle } = useOptionsPanel(slot.code, options)
  const name = slot.group ?? slot.code
  const chosen = slot.choice ? view.courses.find((c) => c.code === slot.choice) : undefined
  const panelNode = open && <OptionsPanel id={panel} slot={slot.code} state={options} />
  const anotherSemester = slot.semester !== view.term.semester

  const toggleButton = (primary: boolean) => (
    <Button
      variant={primary && !open ? 'primary' : 'ghost'}
      size="sm"
      className={TOUCH}
      aria-label={primary && !open ? t.slot.chooseLabel(name) : undefined}
      aria-expanded={open}
      aria-controls={open ? panel : undefined}
      onClick={toggle}
    >
      {open ? t.slot.close : primary ? t.slot.choose : t.slot.change}
    </Button>
  )

  if (slot.choice && chosen) {
    const note = [
      slot.group,
      slot.choice_from === 'portal' && t.slot.fromPortal,
      anotherSemester && t.course.slotSemester(slot.semester),
    ]
      .filter(Boolean)
      .join(' · ')
    return (
      <CourseRow
        course={chosen}
        note={note}
        actions={
          <>
            {toggleButton(false)}
            <IconButton
              label={t.slot.clearLabel(name)}
              size={compact ? 44 : 36}
              onClick={() => actions.onOp({ op: 'clear_elective', slot: slot.code })}
            >
              <Icon name="close" size={16} />
            </IconButton>
          </>
        }
      >
        {panelNode}
      </CourseRow>
    )
  }

  return (
    <li className={cn('flex flex-col', open && 'bg-accent/5')}>
      <div className={ROW}>
        <CourseDot code={null} accent={open} />
        <div className="min-w-0 flex-1">
          <div>{name}</div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <code className="font-mono text-xs text-fg-muted">{slot.code}</code>
            {anotherSemester && <Tag>{t.course.slotSemester(slot.semester)}</Tag>}
            {slot.skipped ? (
              <StatusLine icon="close" tone="muted" className="text-xs">
                {t.slot.skipped}
              </StatusLine>
            ) : (
              <StatusLine icon="alert" tone="warning" className="text-xs whitespace-nowrap">
                {slot.choice ? slot.choice : t.slot.notChosen}
              </StatusLine>
            )}
          </div>
        </div>
        <span className="shrink-0 text-xs text-fg-muted">{t.course.credits(slot.credits)}</span>
        {slot.skipped ? (
          <Button
            variant="ghost"
            size="sm"
            className={TOUCH}
            onClick={() => actions.onOp({ op: 'unskip_slot', slot: slot.code })}
          >
            {t.slot.unskip}
          </Button>
        ) : open ? (
          toggleButton(true)
        ) : (
          <>
            <Button
              variant="ghost"
              size="sm"
              className={TOUCH}
              aria-label={t.slot.skipLabel(name)}
              onClick={() => actions.onOp({ op: 'skip_slot', slot: slot.code })}
            >
              {t.slot.skip}
            </Button>
            {toggleButton(true)}
          </>
        )}
      </div>
      {panelNode}
    </li>
  )
}
