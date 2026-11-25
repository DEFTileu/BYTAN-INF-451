import { useMemo, useState } from 'react'

import { Icon } from '@/components/icons/Icon'
import { CompactWeek } from '@/features/timetable/CompactWeek'
import { Legend } from '@/features/timetable/Legend'
import type { Meeting } from '@/api/types'
import { placeMeetings, type MeetingPick } from '@/features/timetable/layout'
import { placePreview } from '@/features/timetable/previewLayout'
import { WeekGrid } from '@/features/timetable/WeekGrid'

import { AlternativesList } from './AlternativesList'
import { DiagnosticsCard } from './DiagnosticsCard'
import { Notice } from './Notice'
import { PaneSection } from './PaneSection'
import { PinPanel } from './PinPanel'
import { usePlan } from './PlanContext'
import { RepairCard } from './RepairCard'
import { UnplacedList } from './UnplacedList'

export function TimetableSection() {
  const { t, lang, view, compact, preview: pinPreview } = usePlan()
  const timetable = view.timetable
  const preview = view.term.mode === 'preview'
  const placed = useMemo(
    () => (timetable ? placeMeetings(timetable.meetings, []) : []),
    [timetable],
  )
  const after = pinPreview?.state.status === 'ready' ? pinPreview.state.data.view.timetable : null
  const shown = useMemo(
    () =>
      timetable && after && pinPreview
        ? placePreview(timetable.meetings, after.meetings, pinPreview.sectionId)
        : placed,
    [timetable, after, pinPreview, placed],
  )
  const plan = view.courses.map((c) => c.code)
  const [picked, setPicked] = useState<Meeting | null>(null)
  // The grid shows what the plan holds; a course the student is registered for changes through «Поправить».
  const pick: MeetingPick = {
    onPick: (m) => setPicked((now) => (now?.section_id === m.section_id ? null : m)),
    canPick: (m) =>
      view.courses.some(
        (c) => c.code === m.course_code && c.status !== 'registered' && c.source !== 'registered',
      ),
    selected: picked?.section_id ?? null,
  }
  const incomplete = !view.search_complete || view.diagnostics?.search_complete === false

  return (
    <PaneSection title={t.timetable.title} anchor="plan-timetable">
      {preview ? (
        <Notice tone="muted" icon="calendar">
          {t.timetable.preview}
        </Notice>
      ) : (
        <>
          <RepairCard />
          {timetable ? (
            <>
              <p className="m-0 text-[13px] text-fg-muted">
                {t.timetable.summary(
                  timetable.metrics.gaps,
                  timetable.metrics.earliest_start,
                  timetable.metrics.latest_end,
                )}
              </p>
              <Legend lang={lang} />
              {compact ? (
                <CompactWeek placed={shown} plan={plan} building={false} pick={pick} lang={lang} />
              ) : (
                <WeekGrid placed={shown} plan={plan} building={false} pick={pick} lang={lang} />
              )}
              {picked && (
                <PinPanel
                  key={picked.section_id}
                  meeting={picked}
                  onClose={() => setPicked(null)}
                />
              )}
              {timetable.full_sections.length > 0 && (
                <Notice tone="warning">
                  {t.timetable.fullSections(timetable.full_sections.join(', '))}
                </Notice>
              )}
            </>
          ) : (
            <div className="flex flex-col items-center gap-2 rounded-2xl border-[1.5px] border-dashed border-line-strong p-6 text-center">
              <Icon name="calendar" size={24} className="text-fg-faint" />
              <b className="font-semibold">{t.timetable.empty}</b>
              <span className="max-w-[260px] text-[13px] text-fg-muted">
                {t.timetable.emptyBody}
              </span>
            </div>
          )}
          {incomplete && <Notice tone="warning">{t.timetable.incomplete}</Notice>}
          <UnplacedList />
          <DiagnosticsCard />
          <AlternativesList />
        </>
      )}
    </PaneSection>
  )
}
