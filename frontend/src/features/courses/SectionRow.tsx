import { Ban } from 'lucide-react'

import type { SectionRead, TimeSlotRead } from '@/api/generated'
import { Badge } from '@/components/ui/Badge'
import { formatSlot, formatTime, formatWeekdayLong } from '@/lib/time'
import { cn } from '@/lib/cn'

/** What the eye reads: `Mon 09:00–10:50 · C-201`. */
function visibleSlot(slot: TimeSlotRead): string {
  return slot.room ? `${formatSlot(slot)} · ${slot.room}` : formatSlot(slot)
}

/** What a screen reader reads: `Monday 09:00 to 10:50, room C-201.` */
function spokenSlot(slot: TimeSlotRead): string {
  const time = `${formatWeekdayLong(slot.weekday)} ${formatTime(slot.start)} to ${formatTime(slot.end)}`
  return slot.room ? `${time}, room ${slot.room}.` : `${time}.`
}

function SlotLine({ slot, snapshot }: { slot: TimeSlotRead; snapshot: boolean }) {
  return (
    <>
      <span aria-hidden="true" className={snapshot ? 'break-words' : 'whitespace-nowrap'}>
        {visibleSlot(slot)}
        {snapshot && !slot.room ? ' · Room not announced' : ''}
      </span>
      <span className="sr-only">
        {spokenSlot(slot)} {snapshot && !slot.room ? 'Room not announced. ' : ''}
      </span>
    </>
  )
}

/**
 * One section of a course: label, meeting lines, instructor, free seats — docs/design/course-catalog.md §4.
 * Seats are `free_seats` as the API sent them; the frontend never derives them from `enrolled`.
 */
export function SectionRow({
  section,
  groupLabel,
  snapshot = false,
}: {
  section: SectionRead
  groupLabel: string
  snapshot?: boolean
}) {
  const label = `${section.number}-${section.kind}`
  const slots = section.slots ?? []
  const [firstSlot] = slots
  // capacity 0 means the source had no seat data (the loader defaults it), not a closed section.
  const seatsKnown = section.capacity > 0
  const isFull = seatsKnown && section.free_seats <= 0

  return (
    <li className="flex gap-3 text-sm">
      <span
        aria-hidden="true"
        className="w-12 shrink-0 font-mono font-medium text-[var(--color-fg)]"
      >
        {label}
      </span>
      <span className="sr-only">
        {groupLabel} section {label}.{' '}
      </span>

      {/* Mobile: meetings, seats, instructor stacked. From md: seats sit right of the first line.
          `1fr_auto` lets the seat column take only the width its text needs. */}
      <div
        className={cn(
          'flex min-w-0 flex-1 flex-col gap-1',
          !snapshot && 'md:grid md:grid-cols-[1fr_auto] md:gap-x-3',
        )}
      >
        <div className="order-1 tabular-nums text-[var(--color-fg)] md:col-start-1 md:row-start-1">
          {slots.length > 1 ? (
            <ul>
              {slots.map((slot) => (
                <li key={`${slot.weekday}-${slot.start}-${slot.room ?? ''}`}>
                  <SlotLine slot={slot} snapshot={snapshot} />
                </li>
              ))}
            </ul>
          ) : firstSlot ? (
            <p>
              <SlotLine slot={firstSlot} snapshot={snapshot} />
            </p>
          ) : (
            <p className="text-[var(--color-fg-muted)]">
              Time not announced<span className="sr-only">. </span>
            </p>
          )}
        </div>

        {section.instructor || snapshot ? (
          <p className="order-3 text-[var(--color-fg-muted)] md:col-start-1 md:row-start-2">
            {snapshot ? (
              `Instructor: ${section.instructor || 'Not announced'}`
            ) : (
              <>
                <span className="sr-only">Instructor </span>
                {section.instructor}
              </>
            )}
            <span className="sr-only">. </span>
          </p>
        ) : null}

        <p
          className={cn(
            'order-2 flex flex-wrap items-center gap-1 tabular-nums text-[var(--color-fg-muted)]',
            !snapshot && 'md:col-start-2 md:row-start-1 md:justify-end md:text-right',
          )}
        >
          {isFull ? (
            <Badge tone="danger" icon={<Ban className="size-3" aria-hidden="true" />}>
              {snapshot ? 'Reported full' : 'Full'}
              <span className="sr-only">. </span>
            </Badge>
          ) : null}
          {seatsKnown ? (
            <>
              <span aria-hidden="true" className={snapshot ? 'break-words' : 'whitespace-nowrap'}>
                {section.free_seats} of {section.capacity} {snapshot ? 'reported free' : 'free'}
              </span>
              <span className="sr-only">
                {section.free_seats} of {section.capacity} seats{' '}
                {snapshot ? 'reported free' : 'free'}.
              </span>
            </>
          ) : (
            <span className={snapshot ? 'break-words' : 'whitespace-nowrap'}>
              {snapshot ? 'Seat data unavailable' : 'Seats not announced'}
              <span className="sr-only">.</span>
            </span>
          )}
        </p>
      </div>
    </li>
  )
}
