import type { Course, SavedPlan, Variant } from '@/api/types'

/** What the pane shows. The workspace derives it from the chat and the live stream. */
export type TimetableStatus = 'empty' | 'building' | 'ready' | 'conflict' | 'missing_data'

export interface TimetablePaneProps {
  status: TimetableStatus
  variants: Variant[]
  saved: SavedPlan | null
  /** Variant shown in the grid; the pane falls back to the saved one, then the first. */
  activeVariantId: string | null
  onSelectVariant: (id: string) => void
  onSave: (variantId: string) => void
  saving?: boolean
  /** Save is unavailable without being in progress, e.g. while a turn streams. */
  saveDisabled?: boolean
  /** Catalog, for course titles, credits and seats. */
  courses: Course[]
  /** The student's study plan, in order; decides each course's colour (lib/tone.ts). */
  plan: string[]
  /** Phone layout: day/week switch, agenda, compact grid. */
  compact?: boolean
}
