import type { ReactNode } from 'react'

import { AuthBrandPanel } from '@/components/AuthBrandPanel'

/**
 * The shared shell for the signed-out screens (docs/design/auth-register-login.md §1.6).
 *
 * Auth screens have no nav and no user menu, so a logged-out visitor never sees the
 * authenticated chrome while signing in.
 *
 * Laid out as an editorial split: brand on the left, the task on the right. The panel comes first
 * in the DOM because on desktop it is first in the visual order too, so tab order and reading
 * order agree; below `lg` the same markup stacks into a compact header band above the form.
 *
 * The card is a nested (bezel) surface rather than a plain `Card` — the auth screens are the only
 * place that treatment is used, so it lives here instead of changing the shared primitive that
 * every application screen renders.
 */
export function AuthLayout({
  title,
  subtitle,
  panelHeadline,
  children,
  footer,
}: {
  title: string
  /**
   * `ReactNode`, not `string` — the login screen adds a second line ("You need to log in to see
   * this.") when arriving via a protected-route redirect (docs/design/auth-register-login.md
   * §6.3). A plain string, as every other caller passes, is still valid `ReactNode`.
   */
  subtitle: ReactNode
  /** The display line in the brand panel. One per screen: it frames what the form is for. */
  panelHeadline: string
  children: ReactNode
  footer: ReactNode
}) {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
      <AuthBrandPanel headline={panelHeadline} />

      <main className="flex flex-col justify-center px-4 py-12 sm:px-8 lg:px-12 lg:py-14">
        {/* The boot intro's region is this wrapper, not `main`: `main` fills the viewport row, and
            offsetting it would make the page scroll for the length of the stagger. */}
        <div data-bi-layer="2" data-bi-dy="10">
          {/* No fixed max-width below `sm` — the card fills the viewport, gutter comes from `px-4`. */}
          <div className="mx-auto w-full animate-rise [animation-delay:120ms] sm:max-w-[26rem]">
            {/* Bezel: shell padding is `p-1.5` (0.375rem), so the inner radius subtracts exactly that
              from the outer one and the two curves stay concentric. */}
            <div className="rounded-[var(--radius-lg)] bg-[var(--color-surface-muted)] p-1.5 shadow-[var(--shadow-md)]">
              <div className="space-y-7 rounded-[calc(var(--radius-lg)-0.375rem)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6 sm:p-8">
                <div className="space-y-2">
                  <h1 className="font-display text-[1.75rem] leading-tight font-normal tracking-[-0.015em] text-[var(--color-fg)]">
                    {title}
                  </h1>
                  <div className="space-y-1 text-sm leading-relaxed text-[var(--color-fg-muted)]">
                    {subtitle}
                  </div>
                </div>
                {children}
              </div>
            </div>

            <p className="mt-5 text-sm text-[var(--color-fg-muted)]">{footer}</p>
          </div>
        </div>
      </main>
    </div>
  )
}
