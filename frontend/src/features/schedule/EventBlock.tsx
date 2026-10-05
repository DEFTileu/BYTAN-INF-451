import type { CSSProperties } from 'react'

import { KIND_TONES } from '@/features/schedule/tones'
import { timeRange, type ScheduleSection } from '@/features/schedule/types'
import { cn } from '@/lib/cn'

/**
 * A section drawn as a calendar event: course first (what the student recognises), then code and
 * time, then the teacher when there is room. Shared by the week grid and the agenda so the two read
 * as the same object. The lines depend on where it is drawn, never on the viewport: the grid and
 * the agenda are chosen by the *pane's* width.
 */
export function EventBlock({
  section,
  layout,
  compact = false,
  className,
  style,
}: {
  section: ScheduleSection
  /** `grid`: a narrow day column, so code and time get a line each. `agenda`: a full-width row. */
  layout: 'grid' | 'agenda'
  /** One slot tall in the grid: room for the course and one detail line only. */
  compact?: boolean
  className?: string
  style?: CSSProperties
}) {
  const splitLines = layout === 'grid' && !compact
  const tone = KIND_TONES[section.kind]

  return (
    <li
      style={style}
      className={cn(
        'relative isolate animate-land overflow-hidden rounded-[var(--radius-sm)] bg-[var(--color-surface)] py-1.5 pr-2 pl-3.5',
        className,
      )}
    >
      {/* Over an opaque base, so the grid's hairlines do not show through the text. */}
      <span aria-hidden="true" className={cn('absolute inset-0 -z-10', tone.tint)} />
      <span
        aria-hidden="true"
        className={cn('absolute inset-y-1 left-1 w-[3px] rounded-full', tone.bar)}
      />
      {/* In a day column the course wraps to two lines rather than truncating to "Database Sy…";
          code and time then get a line each for the same reason. */}
      <p
        className={cn(
          'text-xs leading-snug font-semibold text-[var(--color-fg)]',
          splitLines ? 'line-clamp-2' : 'truncate',
        )}
      >
        {section.course}
      </p>
      <p className="truncate text-[11px] text-[var(--color-fg-muted)] tabular-nums">
        {section.code} · {section.sectionLabel}
        {splitLines ? null : ` · ${timeRange(section)}`}
      </p>
      {splitLines ? (
        <p className="truncate text-[11px] text-[var(--color-fg-muted)] tabular-nums">
          {timeRange(section)}
        </p>
      ) : null}
      {compact ? null : (
        <p className="truncate text-[11px] text-[var(--color-fg-muted)]">
          {section.teacher}
          {section.room ? ` · ${section.room}` : ''}
        </p>
      )}
      <span className="sr-only">
        , {tone.label}
        {compact ? `, ${section.teacher}${section.room ? `, ${section.room}` : ''}` : ''}
      </span>
    </li>
  )
}
