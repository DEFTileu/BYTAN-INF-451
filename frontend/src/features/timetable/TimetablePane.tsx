import { useMemo, useState } from 'react'

import { Icon } from '@/components/icons/Icon'
import { Button, Segmented } from '@/components/ui/primitives'
import { cn } from '@/lib/cn'

import { CompactWeek } from './CompactWeek'
import { DayAgenda } from './DayAgenda'
import { EnrollChecklist } from './EnrollChecklist'
import { Legend } from './Legend'
import { DAY_LONG, letterAt, placeMeetings, todayIndex } from './layout'
import { Placeholder } from './Placeholder'
import type { TimetablePaneProps } from './types'
import { VariantCompare } from './VariantCompare'
import { WeekGrid } from './WeekGrid'

export function TimetablePane({
  status,
  variants,
  saved,
  activeVariantId,
  onSelectVariant,
  onSave,
  saving = false,
  saveDisabled = false,
  courses,
  plan,
  compact = false,
}: TimetablePaneProps) {
  const [compare, setCompare] = useState(false)
  const [layout, setLayout] = useState<'day' | 'week'>('day')
  const [day, setDay] = useState(todayIndex)

  const byId = (id: string | null | undefined) => variants.find((v) => v.id === id)
  const active = byId(activeVariantId) ?? byId(saved?.variant.id) ?? variants[0] ?? null
  const placed = useMemo(
    () => (active ? placeMeetings(active.meetings, active.conflicts) : []),
    [active],
  )
  const building = status === 'building'
  const conflicts = active?.conflicts ?? []
  const [firstClash] = conflicts
  const savedIndex = variants.findIndex((v) => v.id === saved?.variant.id)

  const showPlaceholder = status === 'empty' || status === 'missing_data' || (!active && !building)

  return (
    <section
      aria-label="Timetable"
      className={cn('flex min-w-0 flex-col gap-4', compact ? 'px-4 py-4' : 'px-6 py-5')}
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-col">
          <h2 className="font-display text-lg font-medium">Timetable</h2>
          <StatusLine
            status={status}
            building={building}
            conflictCount={conflicts.length}
            saved={saved !== null}
            savedLetter={savedIndex >= 0 ? letterAt(savedIndex) : null}
          />
        </div>
        {compact ? (
          <Segmented
            label="Layout"
            height={32}
            items={[
              { id: 'day', label: 'Day' },
              { id: 'week', label: 'Week' },
            ]}
            value={layout}
            onChange={setLayout}
          />
        ) : (
          variants.length > 0 && (
            <VariantSwitch
              variants={variants}
              activeId={active?.id ?? null}
              onSelect={onSelectVariant}
            />
          )
        )}
      </header>
      {compact && variants.length > 0 && (
        <VariantSwitch
          variants={variants}
          activeId={active?.id ?? null}
          onSelect={onSelectVariant}
        />
      )}

      {firstClash && (
        <p
          role="alert"
          className="anim-rise m-0 rounded-xl bg-danger-bg px-4 py-3 text-[13px] text-danger-ink"
        >
          {conflicts.length} {conflicts.length === 1 ? 'conflict' : 'conflicts'} ·{' '}
          {DAY_LONG[firstClash.weekday]} {firstClash.start}–{firstClash.end}
        </p>
      )}

      {showPlaceholder ? (
        status === 'missing_data' ? (
          <Placeholder
            icon="doc"
            title="Waiting for your transcript"
            body="Timetables are built from courses you're eligible for"
          />
        ) : (
          <Placeholder
            icon="calendar"
            title="No sections placed yet"
            body="Ask BYTAN to build a timetable and it appears here"
          />
        )
      ) : compare ? (
        <VariantCompare
          variants={variants}
          activeId={active?.id ?? null}
          onSelect={onSelectVariant}
          plan={plan}
        />
      ) : (
        <>
          <Legend />
          {compact && layout === 'day' ? (
            <DayAgenda placed={placed} plan={plan} day={day} onDay={setDay} building={building} />
          ) : compact ? (
            <CompactWeek placed={placed} plan={plan} building={building} />
          ) : (
            <WeekGrid placed={placed} plan={plan} building={building} />
          )}
        </>
      )}

      {saved && <EnrollChecklist key={saved.saved_at} saved={saved} courses={courses} />}

      {!showPlaceholder && (
        <div className="mt-auto flex flex-wrap gap-2">
          <Button
            variant="ink"
            size="lg"
            className="flex-1"
            disabled={!active || saving || saveDisabled}
            onClick={() => active && onSave(active.id)}
          >
            {saving ? 'Saving…' : 'Save this variant'}
          </Button>
          <Button
            size="lg"
            aria-pressed={compare}
            className={cn(compare && 'border-accent text-accent-ink')}
            onClick={() => setCompare((c) => !c)}
          >
            Compare
          </Button>
        </div>
      )}
    </section>
  )
}

function VariantSwitch({
  variants,
  activeId,
  onSelect,
}: {
  variants: TimetablePaneProps['variants']
  activeId: string | null
  onSelect: (id: string) => void
}) {
  return (
    <Segmented
      label="Variants"
      items={variants.map((v, i) => ({ id: v.id, label: letterAt(i) }))}
      value={activeId ?? ''}
      onChange={onSelect}
      className="self-start"
    />
  )
}

function StatusLine({
  status,
  building,
  conflictCount,
  saved,
  savedLetter,
}: {
  status: TimetablePaneProps['status']
  building: boolean
  conflictCount: number
  saved: boolean
  savedLetter: string | null
}) {
  let text: string
  let tone: string
  if (building) {
    text = 'Building…'
    tone = 'text-fg-muted'
  } else if (status === 'missing_data') {
    text = 'Needs your data'
    tone = 'text-warning'
  } else if (saved) {
    text = savedLetter ? `Saved · variant ${savedLetter}` : 'Saved'
    tone = 'text-success'
  } else if (conflictCount > 0) {
    text = `${conflictCount} ${conflictCount === 1 ? 'conflict' : 'conflicts'}`
    tone = 'text-danger-ink'
  } else {
    text = status === 'empty' ? 'Not built yet' : 'No conflicts'
    tone = status === 'empty' ? 'text-fg-muted' : 'text-success'
  }
  return (
    <span role="status" className={cn('flex items-center gap-1.5 text-xs', tone)}>
      {building && <Icon name="spin" size={14} />}
      {text}
    </span>
  )
}
