import type { Section, Slot } from '@/api/types'
import { WEEKDAY_LABEL } from '@/lib/periods'

export const slotText = (slot: Slot) =>
  `${WEEKDAY_LABEL[slot.weekday] ?? slot.weekday} ${slot.start}–${slot.end}`

export const sectionWhen = (section: Section) => section.slots.map(slotText).join(', ')

export const sectionRooms = (section: Section) =>
  [...new Set(section.slots.map((s) => s.room))].join(', ')
