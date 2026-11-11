import type { TimetablePaneProps } from '@/features/timetable/types'

export function TimetablePane(props: TimetablePaneProps) {
  return <section aria-label="Timetable">Timetable {props.status} — owned by the timetable agent</section>
}
