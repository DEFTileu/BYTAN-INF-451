import { useQueryClient } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { Link, Navigate, NavLink } from 'react-router-dom'

import type { AdminUser, Language } from '@/api/types'
import { Button } from '@/components/ui/primitives'
import { ME_KEY } from '@/features/auth/AuthProvider'
import { useAuth } from '@/features/auth/useAuth'
import { cn } from '@/lib/cn'

import { initials, tone } from './adminFormat'
import { adminCopy, type AdminCopy } from './strings'

export function ReadError({
  message,
  retry,
  t,
}: {
  message: string
  retry: () => void
  t: AdminCopy
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <p role="alert" className="text-danger-ink">
        {message}
      </p>
      <Button size="lg" variant="ink" onClick={retry}>
        {t.retry}
      </Button>
    </div>
  )
}

export function Avatar({ user, size = 34 }: { user: AdminUser; size?: number }) {
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full font-semibold',
        tone(user.id),
      )}
    >
      {initials(user)}
    </span>
  )
}

export function SourceTag({ source, t }: { source: AdminUser['source']; t: AdminCopy }) {
  return (
    <span
      className={cn(
        'inline-flex rounded-md px-2 py-0.5 text-xs font-semibold whitespace-nowrap',
        source === 'sdu' ? 'bg-c2-bg text-c2-ink' : 'bg-muted text-fg-2',
      )}
    >
      {source === 'sdu' ? t.sdu : t.email}
    </span>
  )
}

export const card = 'rounded-2xl border border-line bg-surface'
export const eyebrow = 'text-xs font-semibold tracking-[0.08em] text-fg-muted uppercase'

const ICON: Record<'overview' | 'users' | 'catalog', ReactNode> = {
  overview: (
    <>
      <rect x="3" y="3" width="7" height="9" rx="2" />
      <rect x="14" y="3" width="7" height="5" rx="2" />
      <rect x="14" y="12" width="7" height="9" rx="2" />
      <rect x="3" y="16" width="7" height="5" rx="2" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5M16 4.5a3.5 3.5 0 0 1 0 7M18 14.8c2 .7 3.2 2.5 3.6 5.2" />
    </>
  ),
  catalog: (
    <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5zM4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5" />
  ),
}

function NavIcon({ name }: { name: keyof typeof ICON }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      aria-hidden="true"
    >
      {ICON[name]}
    </svg>
  )
}

function Brand({ t }: { t: AdminCopy }) {
  return (
    <div className="flex items-center gap-2.5">
      <img src="/brand/bytan-mark.svg" alt="" className="h-6" />
      <span className="font-display text-xl font-medium text-intro-fg">BYTAN</span>
      <span className="rounded-md bg-intro-check px-1.5 py-0.5 text-[11px] font-semibold text-brand">
        {t.badge}
      </span>
    </div>
  )
}

/** Guards admin routes and lays out the admin area: a dark side menu, or a bottom bar on a phone. */
export function AdminShell({
  title,
  kicker,
  children,
}: {
  title: (t: AdminCopy) => string
  kicker?: (t: AdminCopy, language: Language) => ReactNode
  children: (t: AdminCopy, language: Language) => ReactNode
}) {
  const { account, isLoading, accessCheckFailed } = useAuth()
  const qc = useQueryClient()
  const t = adminCopy[account?.language ?? 'en']
  if (isLoading)
    return (
      <main className="p-6" role="status">
        {t.checking}
      </main>
    )
  if (accessCheckFailed)
    return (
      <main className="p-6">
        <ReadError
          message={t.authError}
          retry={() => void qc.invalidateQueries({ queryKey: ME_KEY })}
          t={t}
        />
      </main>
    )
  if (!account) return <Navigate to="/login" replace />
  if (!account.is_admin) return <Navigate to="/" replace />
  const links = [
    { to: '/admin', end: true, label: t.overview, icon: 'overview' as const },
    { to: '/admin/users', end: false, label: t.usersNav, icon: 'users' as const },
    { to: '/admin/catalog', end: false, label: t.catalogNav, icon: 'catalog' as const },
  ]
  return (
    <div lang={account.language} className="flex min-h-dvh flex-col bg-bg text-fg md:flex-row">
      <aside className="hidden w-60 shrink-0 flex-col gap-7 bg-brand px-4 py-6 md:flex">
        <div className="px-1.5">
          <Brand t={t} />
        </div>
        <nav aria-label={t.nav} className="flex flex-col gap-1">
          {links.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.end}
              className={({ isActive }) =>
                cn(
                  'press flex min-h-11 items-center gap-3 rounded-[10px] px-3.5 text-sm',
                  isActive
                    ? 'bg-intro-mark text-white'
                    : 'text-intro-line hover:bg-white/10 hover:text-white',
                )
              }
            >
              <NavIcon name={link.icon} />
              {link.label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto flex flex-col gap-3 px-1.5">
          <Link to="/" className="text-[13px] text-intro-line hover:text-white">
            ← {t.backPlanner}
          </Link>
          <p className="text-[13px] leading-snug text-intro-fg">
            {account.first_name || account.email}
            <br />
            <span className="text-intro-line">{t.administrator}</span>
          </p>
        </div>
      </aside>
      <header className="flex items-center justify-between bg-brand px-4 py-3.5 md:hidden">
        <Brand t={t} />
        <Link to="/" className="inline-flex min-h-11 items-center text-[13px] text-intro-line">
          ← {t.backPlanner}
        </Link>
      </header>
      <main className="min-w-0 flex-1 px-4 pt-5 pb-28 md:px-10 md:pt-8 md:pb-12">
        <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-6">
          <header className="flex flex-col gap-1">
            {kicker && <p className={eyebrow}>{kicker(t, account.language)}</p>}
            <h1 className="font-display text-3xl leading-tight font-medium md:text-[40px]">
              {title(t)}
            </h1>
          </header>
          {children(t, account.language)}
        </div>
      </main>
      <nav
        aria-label={t.nav}
        className="fixed inset-x-0 bottom-0 z-10 flex border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {links.map((link) => (
          <NavLink
            key={link.to}
            to={link.to}
            end={link.end}
            className={({ isActive }) =>
              cn(
                'flex min-h-14 flex-1 flex-col items-center justify-center gap-1 text-[11px]',
                isActive ? 'font-semibold text-accent-ink' : 'text-fg-muted',
              )
            }
          >
            <NavIcon name={link.icon} />
            {link.label}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
