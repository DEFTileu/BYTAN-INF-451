import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import { ApiError, api } from '@/api/http'
import type { AdminActivity, AdminUser, AdminUserDetail, Language, LastStep } from '@/api/types'
import { stepItemText } from '@/features/plan/format'
import { STRINGS } from '@/features/plan/strings'
import { cn } from '@/lib/cn'

import { fetchUsers, usersKey } from './adminQueries'
import { AdminShell, Avatar, ReadError, SourceTag, card } from './AdminShell'
import { activeThisWeek, ago, clock, dayLabel, displayName, fullName } from './adminFormat'
import type { AdminCopy } from './strings'

const PAGE = 25
const when = (iso: string | null, language: Language, t: AdminCopy) =>
  iso
    ? new Date(iso).toLocaleString(language, { dateStyle: 'medium', timeStyle: 'short' })
    : t.never
const programLine = (u: AdminUser, t: AdminCopy) =>
  [u.program, u.year !== null ? t.yearN(u.year) : ''].filter(Boolean).join(' · ')

type SourceFilter = 'all' | 'sdu' | 'email'
type ActivityFilter = 'any' | 'week' | 'never'

export function AdminUsersPage() {
  const [now] = useState(() => new Date())
  return (
    <AdminShell title={(t) => t.usersNav} kicker={(t) => t.users}>
      {(t, language) => <UserList t={t} language={language} now={now} />}
    </AdminShell>
  )
}

function Chips<T extends string>({
  label,
  value,
  onChange,
  items,
}: {
  label: string
  value: T
  onChange: (v: T) => void
  items: { id: T; label: string }[]
}) {
  return (
    <div role="group" aria-label={label} className="flex gap-0.5 rounded-[10px] bg-muted p-[3px]">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          aria-pressed={value === item.id}
          onClick={() => onChange(item.id)}
          className={cn(
            'min-h-9 rounded-lg px-3 text-[13px]',
            value === item.id
              ? 'bg-surface font-medium text-fg shadow-[0_1px_2px_rgba(23,20,31,0.08)]'
              : 'text-fg-2',
          )}
        >
          {item.label}
        </button>
      ))}
    </div>
  )
}

function UserList({ t, language, now }: { t: AdminCopy; language: Language; now: Date }) {
  const users = useQuery({ queryKey: usersKey, queryFn: fetchUsers })
  const [search, setSearch] = useState('')
  const [source, setSource] = useState<SourceFilter>('all')
  const [activity, setActivity] = useState<ActivityFilter>('any')
  const [shown, setShown] = useState(PAGE)
  const reset =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v)
      setShown(PAGE)
    }
  if (users.isPending) return <ListSkeleton label={t.loading} />
  if (users.isError)
    return (
      <section className={cn(card, 'flex flex-col items-start gap-3 p-7')}>
        <h2 className="font-display text-2xl font-medium">{t.usersError}</h2>
        <ReadError message={users.error.message} retry={() => void users.refetch()} t={t} />
      </section>
    )
  if (users.data.length === 0)
    return (
      <section role="status" className={cn(card, 'flex flex-col gap-2 p-7')}>
        <h2 className="font-display text-2xl font-medium">{t.noUsers}</h2>
        <p className="text-sm text-fg-2">{t.noUsersHint}</p>
      </section>
    )
  const q = search.trim().toLowerCase()
  const matches = users.data
    .filter((u) => source === 'all' || u.source === source)
    .filter((u) =>
      activity === 'any'
        ? true
        : activity === 'never'
          ? !u.last_active_at
          : activeThisWeek(u.last_active_at, now),
    )
    .filter((u) => !q || [fullName(u), u.email, u.program].some((v) => v.toLowerCase().includes(q)))
    .sort((a, b) => (b.last_active_at ?? '').localeCompare(a.last_active_at ?? ''))
  const page = matches.slice(0, shown)
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex h-11 min-w-0 flex-[1_1_20rem] items-center gap-2.5 rounded-xl border border-line-strong bg-surface px-3.5 focus-within:border-accent">
          <span className="sr-only">{t.searchUsers}</span>
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            className="text-fg-muted"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            type="search"
            placeholder={t.searchHint}
            value={search}
            onChange={(e) => reset(setSearch)(e.target.value)}
            className="min-w-0 flex-1 bg-transparent text-sm outline-none"
          />
        </label>
        <Chips
          label={t.filterSource}
          value={source}
          onChange={reset(setSource)}
          items={[
            { id: 'all', label: t.all },
            { id: 'sdu', label: t.sdu },
            { id: 'email', label: t.email },
          ]}
        />
        <Chips
          label={t.filterActivity}
          value={activity}
          onChange={reset(setActivity)}
          items={[
            { id: 'any', label: t.anyTime },
            { id: 'week', label: t.thisWeek },
            { id: 'never', label: t.neverActive },
          ]}
        />
      </div>
      <p className="text-[13px] text-fg-muted">{t.privacy}</p>
      {matches.length === 0 ? (
        <div role="status" className={cn(card, 'flex flex-col items-start gap-2 p-7')}>
          <h2 className="font-display text-2xl font-medium">
            {q ? t.noMatchUsers(search.trim()) : t.noMatchFilters}
          </h2>
          <p className="text-sm text-fg-2">{t.noMatchHint}</p>
          <button
            type="button"
            onClick={() => {
              setSearch('')
              setSource('all')
              setActivity('any')
            }}
            className="press mt-1 min-h-10 rounded-[10px] border border-line-strong bg-surface px-3.5 text-[13px]"
          >
            {q ? t.clearSearch : t.clearFilters}
          </button>
        </div>
      ) : (
        <div className={cn(card, 'overflow-hidden')}>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[52rem] text-left text-sm">
              <thead className="bg-surface-2 text-xs text-fg-muted">
                <tr>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    {t.user}
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    {t.filterSource}
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    {t.program}
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">
                    {t.chats}
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">
                    {t.messages}
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">
                    {t.planSteps}
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    {t.lastActive}
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    {t.joined}
                  </th>
                </tr>
              </thead>
              <tbody>
                {page.map((u) => (
                  <tr key={u.id} className="border-t border-line-2">
                    <td className="px-4 py-3">
                      <span className="flex items-center gap-3">
                        <Avatar user={u} />
                        <span className="flex min-w-0 flex-col leading-snug">
                          <Link
                            to={'/admin/users/' + u.id}
                            className="font-medium hover:text-accent-ink"
                          >
                            {displayName(u)}
                          </Link>
                          {fullName(u) && (
                            <span className="truncate text-[13px] text-fg-muted">{u.email}</span>
                          )}
                        </span>
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <SourceTag source={u.source} t={t} />
                    </td>
                    <td className="px-4 py-3 text-[13px] text-fg-muted">
                      {programLine(u, t) || '—'}
                    </td>
                    <Count n={u.chats} />
                    <Count n={u.messages} />
                    <Count n={u.plan_steps} />
                    <td className="px-4 py-3 whitespace-nowrap">
                      <LastActive u={u} t={t} language={language} now={now} />
                    </td>
                    <td className="px-4 py-3 text-[13px] whitespace-nowrap text-fg-muted">
                      {dayLabel(u.created_at, language)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="md:hidden">
            {page.map((u) => (
              <li
                key={u.id}
                className="flex items-center gap-3 border-t border-line-2 px-4 py-3 first:border-0"
              >
                <Avatar user={u} size={40} />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <Link to={'/admin/users/' + u.id} className="truncate text-[15px] font-medium">
                    {displayName(u)}
                  </Link>
                  <span className="text-[13px] text-fg-muted">
                    {t.rowCounts(u.messages, u.plan_steps)}
                  </span>
                </span>
                <span className="flex flex-col items-end gap-1">
                  <SourceTag source={u.source} t={t} />
                  <span className="text-xs text-fg-muted">
                    {u.last_active_at ? ago(u.last_active_at, language, now) : t.never}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <div className="flex items-center gap-3 border-t border-line-2 px-4 py-3.5 text-[13px] text-fg-muted">
            <span>{t.showing(page.length, matches.length)}</span>
            {page.length < matches.length && (
              <button
                type="button"
                onClick={() => setShown((n) => n + PAGE)}
                className="press ml-auto min-h-9 rounded-[10px] border border-line-strong bg-surface px-3.5 text-fg"
              >
                {t.showMore}
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  )
}

function Count({ n }: { n: number }) {
  return (
    <td className={cn('px-4 py-3 text-right font-mono text-[13px]', n === 0 && 'text-fg-faint')}>
      {n}
    </td>
  )
}

function LastActive({
  u,
  t,
  language,
  now,
}: {
  u: AdminUser
  t: AdminCopy
  language: Language
  now: Date
}) {
  if (!u.last_active_at) return <span className="text-[13px] text-fg-muted">{t.never}</span>
  const fresh = activeThisWeek(u.last_active_at, now)
  return (
    <span className="flex items-center gap-2">
      {fresh && <span aria-hidden="true" className="h-2 w-2 rounded-full bg-success" />}
      <time dateTime={u.last_active_at} title={when(u.last_active_at, language, t)}>
        {ago(u.last_active_at, language, now)}
      </time>
    </span>
  )
}

function ListSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className={cn(card, 'flex flex-col gap-4 p-6')}>
      {[100, 80, 60, 75].map((w) => (
        <div key={w} className="flex items-center gap-3">
          <span className="anim-shimmer h-9 w-9 rounded-full" />
          <span className="anim-shimmer h-3.5 rounded-lg" style={{ width: `${w}%` }} />
        </div>
      ))}
    </div>
  )
}

export function AdminUserPage() {
  const { id = '' } = useParams()
  const [now] = useState(() => new Date())
  return (
    <AdminShell title={(t) => t.user}>
      {(t, language) => <UserDetail id={id} t={t} language={language} now={now} />}
    </AdminShell>
  )
}

type Entry =
  { kind: 'sign_in'; at: string } | { kind: 'message'; at: string; count: number; chats: string[] }

/** Newest first; a run of messages on one day reads as one line. */
function groupByDay(activity: AdminActivity[], language: Language) {
  const days: { key: string; label: string; entries: Entry[] }[] = []
  for (const a of activity) {
    const key = new Date(a.at).toDateString()
    let day = days.at(-1)
    if (!day || day.key !== key)
      days.push((day = { key, label: dayLabel(a.at, language), entries: [] }))
    const last = day.entries.at(-1)
    if (a.kind === 'message' && last?.kind === 'message') {
      last.count++
      if (a.chat_id && !last.chats.includes(a.chat_id)) last.chats.push(a.chat_id)
    } else if (a.kind === 'message') {
      day.entries.push({ kind: 'message', at: a.at, count: 1, chats: a.chat_id ? [a.chat_id] : [] })
    } else {
      day.entries.push({ kind: 'sign_in', at: a.at })
    }
  }
  return days
}

const ACTOR_TONE: Record<LastStep['actor'], string> = {
  assistant: 'bg-c1-bg text-c1-ink',
  student: 'bg-c4-bg text-c4-ink',
  system: 'bg-muted text-fg-2',
}

function UserDetail({
  id,
  t,
  language,
  now,
}: {
  id: string
  t: AdminCopy
  language: Language
  now: Date
}) {
  const detail = useQuery({
    queryKey: [...usersKey, id],
    queryFn: ({ signal }) =>
      api<AdminUserDetail>('/api/admin/users/' + encodeURIComponent(id), { signal }),
  })
  const back = (
    <Link
      to="/admin/users"
      className="inline-flex min-h-11 items-center self-start text-[13px] text-accent-ink"
    >
      ← {t.backUsers}
    </Link>
  )
  if (detail.isPending) return <ListSkeleton label={t.loading} />
  if (detail.isError)
    return (
      <>
        {back}
        {detail.error instanceof ApiError && detail.error.status === 404 ? (
          <p role="status">{t.notFound}</p>
        ) : (
          <ReadError message={detail.error.message} retry={() => void detail.refetch()} t={t} />
        )}
      </>
    )
  const { user, chats, plans, activity } = detail.data
  const p = STRINGS[language === 'ru' ? 'ru' : 'en']
  // Titles are hidden, so a chat is named by the start of its id: stable across refreshes.
  const chatName = (chatId: string | null) => t.chat + ' ' + (chatId ?? '').slice(0, 6)
  const days = groupByDay(activity, language)
  return (
    <>
      {back}
      <section className={cn(card, 'flex flex-wrap items-center gap-6 p-6 md:p-7')}>
        <Avatar user={user} size={72} />
        <div className="flex min-w-0 flex-[1_1_18rem] flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="font-display text-[28px] leading-tight font-medium md:text-[32px]">
              {displayName(user)}
            </h2>
            <SourceTag source={user.source} t={t} />
          </div>
          <p className="text-[13px] break-words text-fg-muted">
            {[
              user.email,
              programLine(user, t),
              `${t.joined}: ${dayLabel(user.created_at, language)}`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          <p className="flex items-center gap-2 text-[13px] text-fg-2">
            {user.last_active_at && activeThisWeek(user.last_active_at, now) && (
              <span aria-hidden="true" className="h-2 w-2 rounded-full bg-success" />
            )}
            {user.last_active_at
              ? t.activeAgo(ago(user.last_active_at, language, now))
              : `${t.lastActive}: ${t.never}`}
          </p>
        </div>
        <dl className="flex flex-wrap">
          {(
            [
              [t.chats, user.chats],
              [t.messages, user.messages],
              [t.planSteps, user.plan_steps],
            ] as const
          ).map(([label, value]) => (
            <div
              key={label}
              className="flex flex-col-reverse gap-0.5 border-l border-line-2 px-6 first:border-0 first:pl-0"
            >
              <dt className="text-[13px] text-fg-muted">{label}</dt>
              <dd className="font-display text-[32px] leading-tight font-medium tabular-nums">
                {value}
              </dd>
            </div>
          ))}
        </dl>
      </section>
      <p className="flex items-center gap-2 text-[13px] text-fg-2">
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          aria-hidden="true"
        >
          <rect x="4" y="10" width="16" height="11" rx="2" />
          <path d="M8 10V7a4 4 0 0 1 8 0v3" />
        </svg>
        {t.privateNote}
      </p>
      <div className="grid items-start gap-4 lg:grid-cols-[1fr_1.25fr]">
        <section className={cn(card, 'flex flex-col p-6')}>
          <h2 className="text-base font-semibold">{t.activity}</h2>
          {days.length === 0 && <p className="mt-2 text-sm text-fg-muted">{t.noActivity}</p>}
          {days.map((day) => (
            <div key={day.key}>
              <h3 className="pt-4 pb-1.5 text-xs font-semibold text-fg-muted">{day.label}</h3>
              <ul>
                {day.entries.map((e, i) => (
                  <li key={i} className="flex items-start gap-3.5 py-2 text-sm">
                    <span
                      aria-hidden="true"
                      className={cn(
                        'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg',
                        e.kind === 'message' ? 'bg-c1-bg text-c1-ink' : 'bg-c2-bg text-c2-ink',
                      )}
                    >
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                      >
                        {e.kind === 'message' ? (
                          <path d="M4 5h16v11H9l-5 4z" />
                        ) : (
                          <path d="M10 17l5-5-5-5M15 12H3M14 3h5a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-5" />
                        )}
                      </svg>
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col leading-snug">
                      {e.kind === 'message' ? t.sentMessages(e.count) : t.signIn}
                      {e.kind === 'message' && e.chats.length > 0 && (
                        <span className="font-mono text-xs text-fg-muted">
                          {e.chats.map(chatName).join(', ')}
                        </span>
                      )}
                    </span>
                    <time dateTime={e.at} className="text-[13px] text-fg-muted">
                      {clock(e.at, language)}
                    </time>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
        <div className="flex flex-col gap-4">
          <section className={cn(card, 'flex flex-col p-6')}>
            <h2 className="text-base font-semibold">{t.plans}</h2>
            {plans.length === 0 && <p className="mt-2 text-sm text-fg-muted">{t.noPlans}</p>}
            {plans.map((plan) => (
              <article
                key={(plan.chat_id ?? 'semester') + ':' + plan.term_id + (plan.demo ? ':demo' : '')}
                className="mt-3"
              >
                <h3 className="flex flex-wrap items-baseline gap-2 text-sm font-medium">
                  {plan.chat_id ? `${t.chatPlan} · ${chatName(plan.chat_id)}` : t.semesterPlan} ·{' '}
                  {plan.term_id}
                  {plan.demo && (
                    <span className="rounded-md bg-warning-bg px-1.5 py-0.5 text-xs font-semibold text-warning">
                      {t.demoData}
                    </span>
                  )}
                  <span className="ml-auto text-[13px] font-normal text-fg-muted">
                    {t.version} {plan.version} · {when(plan.updated_at, language, t)}
                  </span>
                </h3>
                {plan.steps.length === 0 ? (
                  <p className="mt-2 text-sm text-fg-muted">{t.noSteps}</p>
                ) : (
                  <ol className="mt-1">
                    {[...plan.steps].reverse().map((step, i) => {
                      const words = step.items.map((item) => stepItemText(item, p))
                      const ops =
                        words.length && words.every(Boolean) ? (words as string[]) : [step.summary]
                      return (
                        <li
                          key={i}
                          className="flex items-start gap-3 border-t border-line-2 py-2.5 text-sm first:border-0"
                        >
                          <span
                            className={cn(
                              'w-24 shrink-0 rounded-md px-2 py-0.5 text-center text-xs font-semibold',
                              ACTOR_TONE[step.actor],
                            )}
                          >
                            {t.actorLabel[step.actor]}
                          </span>
                          <span className="flex min-w-0 flex-1 flex-wrap gap-1.5">
                            {ops.map((op, j) => (
                              <span
                                key={j}
                                className="rounded-md bg-muted px-2 py-0.5 font-mono text-xs"
                              >
                                {op}
                              </span>
                            ))}
                          </span>
                        </li>
                      )
                    })}
                  </ol>
                )}
              </article>
            ))}
            {plans.some((plan) => plan.steps.length) && (
              <p className="mt-3 text-[13px] text-fg-muted">{t.stepsKept}</p>
            )}
          </section>
          <section className={cn(card, 'flex flex-col p-6')}>
            <h2 className="mb-1 flex items-baseline text-base font-semibold">
              {t.chats}
              <span className="ml-auto text-[13px] font-normal text-fg-muted">{chats.length}</span>
            </h2>
            {chats.length === 0 ? (
              <p className="mt-1 text-sm text-fg-muted">{t.noChats}</p>
            ) : (
              <ul>
                {chats.map((c) => (
                  <li
                    key={c.id}
                    className="flex flex-wrap items-center gap-3 border-t border-line-2 py-2.5 text-sm first:border-0"
                  >
                    <span className="flex-1 font-mono text-[13px]">{chatName(c.id)}</span>
                    <span className="text-[13px] text-fg-muted">
                      {t.messages}: {c.messages}
                    </span>
                    <span className="w-28 text-right text-[13px] text-fg-muted">
                      {ago(c.updated_at, language, now)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </>
  )
}
