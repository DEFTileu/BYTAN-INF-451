import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'

import { api } from '@/api/http'
import type { AdminUser, Language, RegistrationWindow } from '@/api/types'
import { cn } from '@/lib/cn'

import { AdminShell, Avatar, ReadError, SourceTag, card, eyebrow } from './AdminShell'
import { DemoDataPill } from './DemoDataControl'
import { fetchUsers, usersKey, windowKey, windowPath } from './adminQueries'
import { activeThisWeek, ago, bucket, displayName, type Bucket } from './adminFormat'
import type { AdminCopy } from './strings'

const BUCKETS: { id: Bucket; fill: string }[] = [
  { id: 'today', fill: 'bg-accent' },
  { id: 'week', fill: 'bg-accent/65' },
  { id: 'month', fill: 'bg-accent-soft' },
  { id: 'older', fill: 'bg-line-strong' },
  { id: 'never', fill: 'bg-line' },
]

export function AdminPage() {
  const [now] = useState(() => new Date())
  return (
    <AdminShell
      title={(t) => t.today}
      kicker={(_, language) =>
        now.toLocaleDateString(language, { weekday: 'long', day: 'numeric', month: 'long' })
      }
    >
      {(t, language) => <Overview t={t} language={language} now={now} />}
    </AdminShell>
  )
}

function Overview({ t, language, now }: { t: AdminCopy; language: Language; now: Date }) {
  const users = useQuery({ queryKey: usersKey, queryFn: fetchUsers })
  const regWindow = useQuery({
    queryKey: windowKey,
    queryFn: ({ signal }) => api<RegistrationWindow>(windowPath, { signal }),
  })
  return (
    <>
      <div className="flex flex-wrap items-start gap-3">
        {regWindow.isSuccess && (
          <div
            className={cn(
              card,
              'flex flex-wrap items-center gap-3 self-start rounded-full py-1.5 pr-1.5 pl-4',
            )}
          >
            <span className="flex items-center gap-2 text-sm font-medium">
              <span
                aria-hidden="true"
                className={cn(
                  'h-2 w-2 rounded-full',
                  regWindow.data.is_open ? 'bg-success' : 'bg-fg-faint',
                )}
              />
              {t.window} · {regWindow.data.is_open ? t.open : t.closed}
            </span>
            <Link
              to="/admin/catalog"
              className="press inline-flex min-h-9 items-center rounded-full bg-ink px-3.5 text-[13px] font-semibold text-ink-fg"
            >
              {t.manage}
            </Link>
          </div>
        )}
        <DemoDataPill t={t} />
      </div>
      {users.isPending && <p role="status">{t.loading}</p>}
      {users.isError && (
        <ReadError message={users.error.message} retry={() => void users.refetch()} t={t} />
      )}
      {users.isSuccess && <Numbers users={users.data} t={t} language={language} now={now} />}
    </>
  )
}

function Numbers({
  users,
  t,
  language,
  now,
}: {
  users: AdminUser[]
  t: AdminCopy
  language: Language
  now: Date
}) {
  const total = users.length
  const sdu = users.filter((u) => u.source === 'sdu').length
  const week = users.filter((u) => activeThisWeek(u.last_active_at, now)).length
  const sum = (key: 'messages' | 'chats' | 'plan_steps') =>
    users.reduce((acc, u) => acc + u[key], 0)
  const counts = Object.fromEntries(BUCKETS.map((b) => [b.id, 0])) as Record<Bucket, number>
  for (const u of users) counts[bucket(u.last_active_at, now)]++
  const top = [...users]
    .filter((u) => u.messages > 0)
    .sort((a, b) => b.messages - a.messages)
    .slice(0, 5)
  const recent = users
    .filter((u) => u.last_active_at)
    .sort((a, b) => (b.last_active_at ?? '').localeCompare(a.last_active_at ?? ''))
    .slice(0, 5)
  const fmt = (n: number) => n.toLocaleString(language)
  return (
    <>
      <section aria-label={t.students} className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
        <Tile dark label={t.students} value={fmt(total)} sub={t.sourceSplit(sdu, total - sdu)} />
        <Tile
          label={t.activeWeek}
          value={fmt(week)}
          sub={t.shareOf(total ? Math.round((week / total) * 100) : 0)}
        />
        <Tile label={t.messages} value={fmt(sum('messages'))} sub={t.acrossChats(sum('chats'))} />
        <Tile label={t.planSteps} value={fmt(sum('plan_steps'))} sub={t.keptSteps} />
      </section>
      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <section className={cn(card, 'flex flex-col gap-4 p-6')}>
          <h2 className="text-base font-semibold">{t.lastSeenTitle}</h2>
          {total > 0 && (
            <div aria-hidden="true" className="flex h-10 gap-[3px] overflow-hidden rounded-[10px]">
              {BUCKETS.filter((b) => counts[b.id]).map((b) => (
                <span key={b.id} className={b.fill} style={{ flex: counts[b.id] }} />
              ))}
            </div>
          )}
          <dl className="grid grid-cols-3 gap-3 sm:grid-cols-5">
            {BUCKETS.map((b) => (
              <div key={b.id} className="flex flex-col-reverse">
                <dt className="flex items-center gap-1.5 text-[13px] text-fg-muted">
                  <span aria-hidden="true" className={cn('h-2 w-2 rounded-sm', b.fill)} />
                  {t.bucket[b.id]}
                </dt>
                <dd className="text-xl font-semibold tabular-nums">{counts[b.id]}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section className={cn(card, 'flex flex-col p-6')}>
          <div className="mb-2 flex items-baseline">
            <h2 className="text-base font-semibold">{t.mostMessages}</h2>
            <Link to="/admin/users" className="ml-auto text-[13px] text-accent-ink">
              {t.allUsers} →
            </Link>
          </div>
          {top.length === 0 && <p className="text-sm text-fg-muted">{t.noActivity}</p>}
          <ol>
            {top.map((u) => (
              <li
                key={u.id}
                className="flex items-center gap-3 border-t border-line-2 py-2.5 text-sm first:border-0"
              >
                <Avatar user={u} size={32} />
                <Link
                  to={'/admin/users/' + u.id}
                  className="min-w-0 flex-1 truncate hover:text-accent-ink"
                >
                  {displayName(u)}
                </Link>
                <span
                  aria-hidden="true"
                  className="h-1.5 w-20 overflow-hidden rounded-full bg-line-2"
                >
                  <span
                    className="block h-full bg-accent"
                    style={{ width: `${(u.messages / (top[0]?.messages ?? 1)) * 100}%` }}
                  />
                </span>
                <span className="w-10 text-right font-mono text-[13px]">{u.messages}</span>
              </li>
            ))}
          </ol>
        </section>
      </div>
      <section className={cn(card, 'flex flex-col p-6')}>
        <div className="mb-2 flex flex-wrap items-baseline gap-2">
          <h2 className="text-base font-semibold">{t.recent}</h2>
          <span className="ml-auto text-[13px] text-fg-muted">{t.recentHint}</span>
        </div>
        {recent.length === 0 && <p className="text-sm text-fg-muted">{t.noActivity}</p>}
        <ul>
          {recent.map((u) => (
            <li
              key={u.id}
              className="flex flex-wrap items-center gap-3 border-t border-line-2 py-2.5 text-sm first:border-0"
            >
              <Avatar user={u} size={32} />
              <Link
                to={'/admin/users/' + u.id}
                className="min-w-0 flex-1 truncate font-medium hover:text-accent-ink"
              >
                {displayName(u)}
              </Link>
              <SourceTag source={u.source} t={t} />
              <span className="hidden w-56 truncate text-[13px] text-fg-muted md:block">
                {[u.program, u.year !== null ? t.yearN(u.year) : ''].filter(Boolean).join(' · ')}
              </span>
              <span className="w-28 text-right text-[13px] text-fg-muted">
                {ago(u.last_active_at as string, language, now)}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}

function Tile({
  label,
  value,
  sub,
  dark = false,
}: {
  label: string
  value: string
  sub: string
  dark?: boolean
}) {
  return (
    <div
      className={cn(
        'flex flex-col gap-1.5 rounded-2xl border p-5',
        dark ? 'border-brand bg-brand text-intro-fg' : 'border-line bg-surface',
      )}
    >
      <span className={cn(eyebrow, dark && 'text-intro-line')}>{label}</span>
      <span className="font-display text-4xl leading-none font-medium tabular-nums md:text-5xl">
        {value}
      </span>
      <span className={cn('text-[13px]', dark ? 'text-intro-line' : 'text-fg-muted')}>{sub}</span>
    </div>
  )
}
