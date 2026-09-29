import type { ScheduleSection } from '@/features/schedule/types'

/** Required and elective, never by colour alone: an accent bar and tint, plus the word for a
 *  screen reader (sighted readers get the legend beside the calendar). */
export const KIND_TONES: Record<
  ScheduleSection['kind'],
  { bar: string; tint: string; label: string }
> = {
  required: {
    bar: 'bg-[var(--color-primary)]',
    tint: 'bg-[var(--color-primary)]/10',
    label: 'Required',
  },
  elective: {
    bar: 'bg-[var(--color-info)]',
    tint: 'bg-[var(--color-info-bg)]',
    label: 'Elective',
  },
}
