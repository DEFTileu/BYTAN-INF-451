import { useId, type PointerEvent } from 'react'

import type { CourseSections, Meeting, Section } from '@/api/types'
import { Button, Tag } from '@/components/ui/primitives'
import { cn } from '@/lib/cn'

import { sectionText } from './format'
import { LookupView } from './LookupView'
import { readPinPreview } from './pinPreview'
import { PinPreviewSummary } from './PinPreviewSummary'
import { usePlan } from './PlanContext'
import { StatusLine } from './StatusLine'
import { TOUCH } from './tone'
import { usePreviewTrigger } from './usePreviewTrigger'

/** The sections of the clicked course and kind that fit the timetable, as bundles the portal accepts. */
function compatible(data: CourseSections, kind: Meeting['kind']): Section[] {
  const seen = new Map<string, Section>()
  for (const bundle of data.bundles) {
    if (!bundle.fits && !bundle.current) continue
    for (const s of bundle.sections) if (s.kind === kind) seen.set(s.id, s)
  }
  return [...seen.values()]
}

/** What a click on a section of the grid opens: the course's other sections of that kind, each one to pin. */
export function PinPanel({ meeting, onClose }: { meeting: Meeting; onClose: () => void }) {
  const { t, sections, actions } = usePlan()
  const code = meeting.course_code
  return (
    <section
      aria-label={t.pin.title(code, t.kind[meeting.kind])}
      className="flex flex-col gap-2 rounded-xl border border-line bg-surface p-3"
    >
      <div className="flex items-start justify-between gap-3">
        <h4 className="m-0 text-[13px] font-semibold text-fg-2">
          {t.pin.title(code, t.kind[meeting.kind])}
        </h4>
        <Button variant="ghost" size="sm" className={TOUCH} onClick={onClose}>
          {t.pin.close}
        </Button>
      </div>
      <LookupView
        state={sections[code]}
        code={code}
        request={actions.onRequestSections}
        labels={t.picker}
      >
        {(data) => <Options data={data} kind={meeting.kind} />}
      </LookupView>
    </section>
  )
}

function Options({ data, kind }: { data: CourseSections; kind: Meeting['kind'] }) {
  const { t, view, preview, actions } = usePlan()
  const trigger = usePreviewTrigger(actions.onPreviewPin)
  const summaryId = useId()
  const options = compatible(data, kind)
  const inTimetable = new Set(view.timetable?.section_ids)
  const reading =
    preview?.state.status === 'ready'
      ? readPinPreview(view, preview.state.data, preview.sectionId, t)
      : null
  if (options.length === 0) return <p className="m-0 text-[13px] text-fg-muted">{t.pin.none}</p>
  return (
    <>
      <p className="m-0 text-[13px] text-fg-muted">{t.pin.hint}</p>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {options.map((s) => {
          const pinned = data.pins.includes(s.id)
          const previewed = preview?.sectionId === s.id
          const ready = previewed && reading !== null
          const locked = trigger.locked === s.id
          const blocked = (locked && !ready) || (ready && reading.problems.length > 0)
          const mouseOnly = (go: () => void) => (e: PointerEvent<HTMLLIElement>) =>
            e.pointerType === 'mouse' && go()
          return (
            <li
              key={s.id}
              onPointerEnter={pinned ? undefined : mouseOnly(() => trigger.hover(s.id))}
              onPointerLeave={pinned ? undefined : mouseOnly(() => trigger.hover(null))}
              onFocus={pinned ? undefined : () => trigger.hover(s.id)}
              onBlur={pinned ? undefined : () => trigger.hover(null)}
              className={cn(
                'flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-lg bg-muted p-3 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent',
                previewed && 'ring-2 ring-accent',
              )}
            >
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="text-[13px] text-fg-2">{sectionText(s, t)}</span>
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <StatusLine
                    icon={s.seats_left > 0 ? 'check' : 'alert'}
                    tone={s.seats_left > 0 ? 'muted' : 'warning'}
                  >
                    {t.slot.seats(s.seats_left)}
                  </StatusLine>
                  {inTimetable.has(s.id) && <Tag>{t.pin.inTimetable}</Tag>}
                  {pinned && <Tag>{t.pin.pinned}</Tag>}
                </span>
              </span>
              {pinned ? (
                <Button
                  size="sm"
                  className={TOUCH}
                  aria-label={t.course.unpinLabel(s.id)}
                  onClick={() => actions.onOp({ op: 'unpin', section_id: s.id })}
                >
                  {t.course.unpin}
                </Button>
              ) : (
                <span className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    className={TOUCH}
                    aria-label={t.pin.previewLabel(s.id)}
                    aria-pressed={locked}
                    onClick={() => trigger.toggle(s.id)}
                  >
                    {t.pin.preview}
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    aria-label={t.pin.pinLabel(s.id)}
                    aria-disabled={blocked || undefined}
                    aria-describedby={blocked ? summaryId : undefined}
                    className={cn(
                      TOUCH,
                      'aria-disabled:cursor-not-allowed aria-disabled:opacity-50',
                    )}
                    onClick={() => {
                      // aria-disabled, not disabled: a disabled button cannot be focused, so its reason would never be read.
                      if (blocked) return
                      trigger.reset()
                      const op = { op: 'pin', section_id: s.id } as const
                      // A ready preview was fetched for this view's version. Keep that version
                      // even if the cache moves on before the mutation reads it.
                      if (ready) actions.onOp(op, view.version)
                      else actions.onOp(op)
                    }}
                  >
                    {t.pin.pin}
                  </Button>
                </span>
              )}
            </li>
          )
        })}
      </ul>
      <PinPreviewSummary id={summaryId} reading={reading} />
    </>
  )
}
