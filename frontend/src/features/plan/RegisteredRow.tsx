import { useId, useState, type FormEvent } from 'react'

import type { PlanCourse } from '@/api/types'
import { Button } from '@/components/ui/primitives'

import { CourseRow } from './CourseRow'
import { usePlan } from './PlanContext'
import { TOUCH } from './tone'

const FIELD =
  'h-10 w-full rounded-[10px] border border-line-strong bg-surface px-3 font-mono text-[14px] text-fg outline-none focus:border-accent max-sm:h-11'

/** A course the student is registered for. «Поправить» is the only way its sections change. */
export function RegisteredRow({ course }: { course: PlanCourse }) {
  const { t, view } = usePlan()
  const [open, setOpen] = useState(false)
  const panel = useId()

  return (
    <CourseRow
      course={course}
      actions={
        <Button
          size="sm"
          className={TOUCH}
          aria-label={t.course.fixLabel(course.code)}
          aria-expanded={open}
          aria-controls={open ? panel : undefined}
          onClick={() => setOpen((o) => !o)}
        >
          {t.course.fix}
        </Button>
      }
    >
      {open && (
        <SectionsForm
          id={panel}
          code={course.code}
          initial={view.registered[course.code] ?? []}
          onClose={() => setOpen(false)}
        />
      )}
    </CourseRow>
  )
}

function SectionsForm({
  id,
  code,
  initial,
  onClose,
}: {
  id: string
  code: string
  initial: string[]
  onClose: () => void
}) {
  const { t, actions } = usePlan()
  const [text, setText] = useState(initial.join(', '))
  const [touched, setTouched] = useState(false)
  const ids = text.split(/[\s,;+]+/).filter(Boolean)
  const empty = touched && ids.length === 0

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setTouched(true)
    if (ids.length === 0) return
    actions.onOp({ op: 'set_registered', code, section_ids: ids })
    onClose()
  }

  return (
    <form
      id={id}
      onSubmit={submit}
      noValidate
      aria-label={`${t.course.sections} ${code}`}
      className="flex flex-col gap-2 border-t border-line-2 pt-3"
    >
      <label htmlFor={`${id}-sections`} className="text-[13px] font-medium">
        {t.course.sections}
      </label>
      <input
        id={`${id}-sections`}
        value={text}
        autoFocus
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => setText(e.target.value)}
        aria-invalid={empty}
        aria-describedby={`${id}-msg`}
        className={FIELD}
      />
      <p
        id={`${id}-msg`}
        role={empty ? 'alert' : undefined}
        className={empty ? 'm-0 text-[13px] text-danger-ink' : 'm-0 text-[13px] text-fg-muted'}
      >
        {empty ? t.course.sectionsRequired : t.course.sectionsHint}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" size="sm" className={TOUCH}>
          {t.course.save}
        </Button>
        <Button size="sm" className={TOUCH} onClick={onClose}>
          {t.course.cancel}
        </Button>
      </div>
    </form>
  )
}
