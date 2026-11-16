import { useState } from 'react'

import type { CourseSections, SectionBundle } from '@/api/types'
import { Button, Tag } from '@/components/ui/primitives'
import { cn } from '@/lib/cn'

import { sectionText } from './format'
import { LookupView } from './LookupView'
import { Notice } from './Notice'
import { usePlan } from './PlanContext'
import { StatusLine } from './StatusLine'
import { TOUCH } from './tone'

const keyOf = (b: SectionBundle) => b.section_ids.join('+')

/** The bundle the student is registered for, when the sections they are registered in are exactly one of them. */
function registeredKey(data: CourseSections): string | null {
  const held = [...data.registered].sort().join('+')
  const same = data.bundles.find((b) => [...b.section_ids].sort().join('+') === held)
  return same ? keyOf(same) : null
}

/** «Поправить»: every combination of sections the portal accepts for the course, one to choose. */
export function SectionPicker({
  id,
  code,
  onClose,
}: {
  id: string
  code: string
  onClose: () => void
}) {
  const { t, sections, actions } = usePlan()
  return (
    <div id={id} className="flex flex-col gap-2 border-t border-line-2 pt-3">
      <LookupView
        state={sections[code]}
        code={code}
        request={actions.onRequestSections}
        labels={t.picker}
      >
        {(data) => <Bundles data={data} onClose={onClose} />}
      </LookupView>
    </div>
  )
}

function Bundles({ data, onClose }: { data: CourseSections; onClose: () => void }) {
  const { t, actions } = usePlan()
  const held = registeredKey(data)
  const [chosen, setChosen] = useState<string | null>(held)
  const bundle = data.bundles.find((b) => keyOf(b) === chosen)

  if (data.bundles.length === 0) {
    return (
      <>
        <p className="m-0 text-[13px] text-fg-muted">{t.picker.none}</p>
        <div>
          <Button size="sm" className={TOUCH} onClick={onClose}>
            {t.course.cancel}
          </Button>
        </div>
      </>
    )
  }

  return (
    <form
      noValidate
      aria-label={`${t.course.sections} ${data.code}`}
      onSubmit={(e) => {
        e.preventDefault()
        if (!bundle) return
        actions.onOp({ op: 'set_registered', code: data.code, section_ids: bundle.section_ids })
        onClose()
      }}
      className="flex flex-col gap-2"
    >
      <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
        <legend className="mb-1 text-[13px] font-medium">{t.course.sections}</legend>
        <p className="m-0 text-[13px] text-fg-muted">{t.course.sectionsHint}</p>
        {!data.links_known && <Notice tone="warning">{t.picker.linksUnknown}</Notice>}
        <ul aria-label={t.picker.sectionsLabel} className="m-0 flex list-none flex-col gap-2 p-0">
          {data.bundles.map((b) => (
            <li key={keyOf(b)}>
              <BundleOption
                bundle={b}
                checked={chosen === keyOf(b)}
                name={`${data.code}-bundle`}
                onChoose={() => setChosen(keyOf(b))}
              />
            </li>
          ))}
        </ul>
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          variant="primary"
          size="sm"
          className={TOUCH}
          disabled={!bundle || chosen === held}
        >
          {t.course.save}
        </Button>
        <Button size="sm" className={TOUCH} onClick={onClose}>
          {t.course.cancel}
        </Button>
      </div>
    </form>
  )
}

function BundleOption({
  bundle,
  checked,
  name,
  onChoose,
}: {
  bundle: SectionBundle
  checked: boolean
  name: string
  onChoose: () => void
}) {
  const { t } = usePlan()
  return (
    <label
      className={cn(
        'flex cursor-pointer gap-3 rounded-lg border bg-surface-2 p-3 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent-soft',
        checked ? 'border-accent' : 'border-line',
      )}
    >
      <input
        type="radio"
        name={name}
        checked={checked}
        onChange={onChoose}
        className="mt-1 size-4 shrink-0 accent-accent max-sm:size-5"
      />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        {bundle.sections.map((s) => (
          <span key={s.id} className="text-[13px] text-fg-2">
            {sectionText(s, t)}
          </span>
        ))}
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <StatusLine
            icon={bundle.seats_left > 0 ? 'check' : 'alert'}
            tone={bundle.seats_left > 0 ? 'muted' : 'warning'}
          >
            {t.slot.seats(bundle.seats_left)}
          </StatusLine>
          {!bundle.fits && (
            <StatusLine icon="alert" tone="warning">
              {t.picker.clash}
            </StatusLine>
          )}
          {bundle.current && <Tag>{t.picker.current}</Tag>}
        </span>
      </span>
    </label>
  )
}
