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
  subtitle: string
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
            <p className="text-[var(--color-fg-muted)]">{subtitle}</p>
          </div>
          {children}
        </Card>

        <p className="text-sm text-[var(--color-fg-muted)]">{footer}</p>
      </div>
    </div>
  )
}
