import type { ReactNode } from 'react'

/**
 * One group of settings: a labelled region with its `<h2>` and one-line description, then its
 * form. In the profile dialog each pane shows one or two of these; where two share a pane the
 * pane draws the hairline between them — never a `Card` around each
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
    <section aria-labelledby={headingId} className="space-y-5 py-6 first:pt-0 last:pb-0">
      <div className="space-y-1">
        <h2 id={headingId} className="text-base font-semibold text-[var(--color-fg)]">
          {title}
        </h2>
        <p className="text-sm text-[var(--color-fg-muted)]">{description}</p>
      </div>
      {children}
    </section>
  )
}
