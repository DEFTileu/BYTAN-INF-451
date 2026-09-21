import { GraduationCap } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { Card } from '@/components/ui/Card'

/**
 * The shared shell for Register and Login (docs/design/auth-register-login.md §1.6).
 *
 * Deliberately not `AppLayout` — auth screens have no nav and no user menu, and a logged-out
 * visitor should never see the authenticated chrome while creating an account.
 */
export function AuthLayout({
  title,
  subtitle,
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
  children: ReactNode
  footer: ReactNode
}) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-6 px-4 py-8">
      <Link to="/" className="flex items-center gap-2 font-semibold text-[var(--color-fg)]">
        <GraduationCap className="size-5 text-[var(--color-primary)]" aria-hidden="true" />
        BYTAN
      </Link>

      {/* No fixed max-width below `sm` — the card fills the viewport, gutter comes from `px-4` above. */}
      <div className="w-full space-y-4 sm:max-w-sm">
        <Card className="space-y-6">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold text-[var(--color-fg)]">{title}</h1>
            <div className="space-y-1 text-[var(--color-fg-muted)]">{subtitle}</div>
          </div>
          {children}
        </Card>

        <p className="text-sm text-[var(--color-fg-muted)]">{footer}</p>
      </div>
    </div>
  )
}
