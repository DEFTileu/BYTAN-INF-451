import { useId, type ReactNode } from 'react'

/** A titled block of the pane: an h3 that names its section for assistive tech. */
export function PaneSection({
  title,
  aside,
  anchor,
  children,
}: {
  title: string
  aside?: ReactNode
  /** The element id the chat scrolls to (`plan-timetable`, `plan-prefs`, `plan-checklist`). */
  anchor?: string
  children: ReactNode
}) {
  const id = useId()
  return (
    <section id={anchor} aria-labelledby={id} className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={id} className="font-display text-[17px] font-medium">
          {title}
        </h3>
        {aside}
      </div>
      {children}
    </section>
  )
}
