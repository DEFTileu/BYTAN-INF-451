import { GraduationCap } from 'lucide-react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'

import { AccountMenu } from '@/components/AccountMenu'
import { buttonClassName } from '@/components/ui/buttonVariants'
import { useAuth } from '@/features/auth/useAuth'
import { useLogout } from '@/features/auth/useLogout'
import { cn } from '@/lib/cn'
import { LOGIN_PATH, REGISTER_PATH } from '@/routes/paths'

const NAV = [{ to: '/courses', label: 'Courses' }]

/**
 * The app shell (docs/design/auth-register-login.md §6.1/§6.2).
 *
 * Reached via `ProtectedRoute` today, which only ever renders this once a session is resolved —
 * so in normal navigation this always mounts already-authenticated, and the logged-out branch
 * below is not reachable through the router. It is implemented anyway, per the spec ("specify it
 * anyway so the frontend engineer has a defined state rather than guessing"), and covered by a
 * direct render test rather than a routed one.
 */
export function AppLayout() {
  const { account, isAuthenticated } = useAuth()
  const navigate = useNavigate()
  const logoutMutation = useLogout()

  function handleLogout() {
    logoutMutation.mutate(undefined, {
      onSettled: () => navigate(LOGIN_PATH),
    })
  }

  return (
    <div className="min-h-dvh">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-10 focus:rounded-[var(--radius-sm)] focus:bg-[var(--color-surface)] focus:px-3 focus:py-2"
      >
        Skip to content
      </a>

      <header className="border-b border-[var(--color-border)] bg-[var(--color-surface)]">
        <div className="mx-auto flex max-w-5xl items-center gap-6 px-4 py-3">
          <Link to="/" className="flex items-center gap-2 font-semibold text-[var(--color-fg)]">
            <GraduationCap className="size-5 text-[var(--color-primary)]" aria-hidden="true" />
            BYTAN
          </Link>

          {isAuthenticated ? (
            <nav aria-label="Main">
              <ul className="flex gap-1">
                {NAV.map((item) => (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      className={({ isActive }) =>
                        cn(
                          'rounded-[var(--radius-sm)] px-3 py-2 text-sm font-medium',
                          isActive
                            ? 'bg-[var(--color-surface-muted)] text-[var(--color-fg)]'
                            : 'text-[var(--color-fg-muted)] hover:text-[var(--color-fg)]',
                        )
                      }
                    >
                      {item.label}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}

          <div className="ml-auto flex items-center gap-2">
            {isAuthenticated && account ? (
              <AccountMenu
                trigger="navbar"
                email={account.email}
                createdAt={account.created_at}
                onLogout={handleLogout}
                isLoggingOut={logoutMutation.isPending}
              />
            ) : (
              <>
                <Link to={LOGIN_PATH} className={buttonClassName({ variant: 'ghost', size: 'sm' })}>
                  Log in
                </Link>
                <Link
                  to={REGISTER_PATH}
                  className={buttonClassName({ variant: 'primary', size: 'sm' })}
                >
                  Get started
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main id="main" className="mx-auto max-w-5xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  )
}
