import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router-dom'

import { ApiError, api } from '@/api/http'
import type { AdminUser, AdminUserDetail, Language } from '@/api/types'
import { Tag } from '@/components/ui/primitives'
import { lastStepText } from '@/features/plan/format'
import { STRINGS } from '@/features/plan/strings'

import { AdminShell, ReadError } from './AdminPage'
import type { AdminCopy } from './strings'

const when = (iso: string | null, language: Language, t: AdminCopy) =>
  iso
    ? new Date(iso).toLocaleString(language, { dateStyle: 'medium', timeStyle: 'short' })
    : t.never
const fullName = (u: AdminUser) => [u.first_name, u.last_name].filter(Boolean).join(' ')

export function AdminUsersPage() {
  return (
    <AdminShell title={(t) => t.users} back={{ to: '/admin', label: (t) => t.backAdmin }}>
      {(t, language) => <UserList t={t} language={language} />}
    </AdminShell>
  )
}

function UserList({ t, language }: { t: AdminCopy; language: Language }) {
  const users = useQuery({
    queryKey: ['admin-users'],
    queryFn: ({ signal }) => api<AdminUser[]>('/api/admin/users', { signal }),
  })
  if (users.isPending) return <p role="status">{t.loading}</p>
  if (users.isError)
    return <ReadError message={users.error.message} retry={() => void users.refetch()} t={t} />
  if (users.data.length === 0) return <p role="status">{t.noUsers}</p>
  return (
    <section className="flex flex-col gap-3">
      <p className="text-sm text-fg-muted">{t.privacy}</p>
      <div className="overflow-x-auto rounded-xl border border-line">
        <table className="w-full min-w-[40rem] text-left text-sm">
          <thead className="bg-surface text-fg-muted">
            <tr>
              <th scope="col" className="p-3 font-medium">
                {t.user}
              </th>
              <th scope="col" className="p-3 font-medium">
                {t.lastActive}
              </th>
              <th scope="col" className="p-3 text-right font-medium">
                {t.chats}
              </th>
              <th scope="col" className="p-3 text-right font-medium">
                {t.messages}
              </th>
              <th scope="col" className="p-3 text-right font-medium">
                {t.planSteps}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {users.data.map((u) => (
              <tr key={u.id}>
                <td className="p-3">
                  <Link to={'/admin/users/' + u.id} className="font-medium text-accent underline">
                    {fullName(u) || u.email}
                  </Link>
                  <div className="text-fg-muted">
                    {u.email} · <Tag>{u.source}</Tag>
                  </div>
                </td>
                <td className="p-3">{when(u.last_active_at, language, t)}</td>
                <td className="p-3 text-right tabular-nums">{u.chats}</td>
                <td className="p-3 text-right tabular-nums">{u.messages}</td>
                <td className="p-3 text-right tabular-nums">{u.plan_steps}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

export function AdminUserPage() {
  const { id = '' } = useParams()
  return (
    <AdminShell title={(t) => t.user} back={{ to: '/admin/users', label: (t) => t.backUsers }}>
      {(t, language) => <UserDetail id={id} t={t} language={language} />}
    </AdminShell>
  )
}

function UserDetail({ id, t, language }: { id: string; t: AdminCopy; language: Language }) {
  const detail = useQuery({
    queryKey: ['admin-users', id],
    queryFn: ({ signal }) =>
      api<AdminUserDetail>('/api/admin/users/' + encodeURIComponent(id), { signal }),
  })
  if (detail.isPending) return <p role="status">{t.loading}</p>
  if (detail.isError)
    return detail.error instanceof ApiError && detail.error.status === 404 ? (
      <p role="status">{t.notFound}</p>
    ) : (
      <ReadError message={detail.error.message} retry={() => void detail.refetch()} t={t} />
    )
  const { user, chats, plans, activity } = detail.data
  const plan = STRINGS[language === 'ru' ? 'ru' : 'en']
  // The planner calls the student "you"; here the reader is the admin.
  const p = { ...plan, undo: { ...plan.undo, actor: t.actor } }
  // Titles are hidden, so a chat is named by the start of its id: stable across refreshes.
  const chatName = (chatId: string | null) => t.chat + ' ' + (chatId ?? '').slice(0, 6)
  return (
    <>
      <section className="rounded-xl border border-line bg-surface p-4 sm:p-5">
        <h2 className="font-display text-xl font-medium">{fullName(user) || user.email}</h2>
        <p className="text-sm text-fg-muted">
          {user.email} · <Tag>{user.source}</Tag>
          {user.program && ' · ' + user.program}
          {user.year !== null && ' · ' + user.year}
        </p>
        <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
          {(
            [
              [t.joined, when(user.created_at, language, t)],
              [t.lastActive, when(user.last_active_at, language, t)],
              [t.chats, user.chats],
              [t.messages, user.messages],
              [t.planSteps, user.plan_steps],
            ] as const
          ).map(([label, value]) => (
            <div key={label}>
              <dt className="text-fg-muted">{label}</dt>
              <dd className="font-medium tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-sm text-fg-muted">{t.privacy}</p>
      </section>

      <section>
        <h2 className="font-display text-xl font-medium">{t.chats}</h2>
        {chats.length === 0 ? (
          <p className="mt-2 text-sm text-fg-muted">{t.noChats}</p>
        ) : (
          <ul className="mt-2 divide-y divide-line border-y border-line text-sm">
            {chats.map((c) => (
              <li key={c.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span className="font-medium">{chatName(c.id)}</span>
                <span className="text-fg-muted">
                  {t.messages}: {c.messages} · {when(c.updated_at, language, t)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="font-display text-xl font-medium">{t.plans}</h2>
        {plans.length === 0 && <p className="mt-2 text-sm text-fg-muted">{t.noPlans}</p>}
        {plans.map((plan) => (
          <article
            key={(plan.chat_id ?? 'semester') + ':' + plan.term_id}
            className="mt-3 rounded-xl border border-line p-4"
          >
            <h3 className="font-medium">
              {plan.chat_id ? `${t.chatPlan} · ${chatName(plan.chat_id)}` : t.semesterPlan} ·{' '}
              {plan.term_id}
            </h3>
            <p className="text-sm text-fg-muted">
              {t.version} {plan.version} · {when(plan.updated_at, language, t)}
            </p>
            {plan.steps.length === 0 ? (
              <p className="mt-2 text-sm text-fg-muted">{t.noSteps}</p>
            ) : (
              <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">
                {plan.steps.map((step, i) => (
                  <li key={i}>{lastStepText(step, p)}</li>
                ))}
              </ol>
            )}
          </article>
        ))}
      </section>

      <section>
        <h2 className="font-display text-xl font-medium">{t.activity}</h2>
        {activity.length === 0 ? (
          <p className="mt-2 text-sm text-fg-muted">{t.noActivity}</p>
        ) : (
          <ul className="mt-2 divide-y divide-line border-y border-line text-sm">
            {activity.map((a, i) => (
              <li key={i} className="flex flex-wrap justify-between gap-2 py-2">
                <span>
                  {a.kind === 'sign_in' ? t.signIn : `${t.sentMessage} · ${chatName(a.chat_id)}`}
                </span>
                <time dateTime={a.at} className="text-fg-muted">
                  {when(a.at, language, t)}
                </time>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  )
}
