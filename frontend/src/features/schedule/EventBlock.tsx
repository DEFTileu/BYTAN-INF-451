import type { CSSProperties } from 'react'

import { KIND_TONES } from '@/features/schedule/tones'
import { timeRange, type ScheduleSection } from '@/features/schedule/types'
import { cn } from '@/lib/cn'

/**
 * A section drawn as a calendar event: course first (what the student recognises), then code and
 * time, then the teacher when there is room. Shared by the week grid and the phone agenda so the
 * two read as the same object.
 */
export function EventBlock({
  section,
  compact = false,
  className,
  style,
}: {
  section: ScheduleSection
  /** One hour tall in the grid: no room for the teacher line. */
  compact?: boolean
  className?: string
  style?: CSSProperties
}) {
  const tone = KIND_TONES[section.kind]

  return (
    <li
      style={style}
      className={cn(
        'relative animate-land overflow-hidden rounded-[var(--radius-sm)] py-1.5 pr-2 pl-3.5',
        tone.tint,
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn('absolute inset-y-1 left-1 w-[3px] rounded-full', tone.bar)}
      />
      {/* The course wraps to two lines rather than truncating to "Database Sy…" in a narrow
          split-view column; code and time get a line each for the same reason. */}
      <p className="line-clamp-2 text-xs leading-snug font-semibold break-words text-[var(--color-fg)]">
        {section.course}
      </p>
      <p className="truncate text-[11px] text-[var(--color-fg-muted)] tabular-nums">
        {section.code}
        <span className="sm:hidden"> · {timeRange(section)}</span>
      </p>
      <p className="hidden truncate text-[11px] text-[var(--color-fg-muted)] tabular-nums sm:block">
        {timeRange(section)}
      </p>
      {compact ? null : (
        <p className="truncate text-[11px] text-[var(--color-fg-muted)]">{section.teacher}</p>
      )}
      <span className="sr-only">
        , {tone.label}
        {compact ? `, ${section.teacher}` : ''}
      </span>
    </li>
  )
}
