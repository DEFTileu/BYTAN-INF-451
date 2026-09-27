import type { ReactNode } from 'react'

/**
 * One group on the settings screen: a labelled region with its `<h2>` and one-line description.
 * Sections are separated by hairlines drawn by the page, never wrapped in a `Card`
 * (docs/design/account-settings.md, *Desktop layout*).
 */
export function SettingsSection({
  id,
  title,
  description,
  children,
}: {
  id: string
  title: string
  description: ReactNode
  children: ReactNode
}) {
  const headingId = `${id}-heading`
  return (
    <section aria-labelledby={headingId} className="space-y-4 py-5 first:pt-0 last:pb-0">
      <div className="space-y-1">
        <h2 id={headingId} className="text-sm font-semibold text-[var(--color-fg)]">
          {title}
        </h2>
        <p className="text-sm text-[var(--color-fg-muted)]">{description}</p>
      </div>
      {children}
    </section>
  )
}
