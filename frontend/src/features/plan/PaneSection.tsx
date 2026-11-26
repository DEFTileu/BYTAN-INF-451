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
    <section id={anchor} aria-labelledby={id} className="flex min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id={id} className="m-0 text-xs font-semibold tracking-[0.04em] text-fg-muted uppercase">
          {title}
        </h3>
        {aside}
      </div>
      {children}
    </section>
  )
}
