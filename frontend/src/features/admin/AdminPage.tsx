import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate } from 'react-router-dom'

import { api } from '@/api/http'
import { planKeys } from '@/api/plan'
import { keys } from '@/api/queries'
import type { AdminCourse, AdminCourseUpdate, Language, RegistrationWindow } from '@/api/types'
import { Button, Tag } from '@/components/ui/primitives'
import { ME_KEY } from '@/features/auth/AuthProvider'
import { useAuth } from '@/features/auth/useAuth'

import { adminCopy, type AdminCopy } from './strings'

const inputStyle =
  'h-11 w-full min-w-0 rounded-lg border border-line-strong bg-surface px-3 text-fg focus:border-accent'
const catalogKey = ['admin-courses'] as const
const windowKey = ['admin-window'] as const
const windowPath = '/api/admin/registration-window'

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
      <Button size="lg" onClick={retry}>
        {t.retry}
      </Button>
    </div>
  )
}

/** Guards admin routes and renders the shared header; children get the account's copy. */
export function AdminShell({
  title,
  back = { to: '/', label: (t) => t.back },
  children,
}: {
  title: (t: AdminCopy) => string
  back?: { to: string; label: (t: AdminCopy) => string }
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
  return (
    <main
      lang={account.language}
      className="mx-auto flex w-full max-w-4xl flex-col gap-7 px-4 py-5 sm:px-8 sm:py-8"
    >
      <header>
        <Link
          to={back.to}
          className="inline-flex min-h-11 items-center text-sm text-accent underline"
        >
          {back.label(t)}
        </Link>
        <h1 className="font-display text-3xl font-semibold">{title(t)}</h1>
      </header>
      {children(t, account.language)}
    </main>
  )
}

export function AdminPage() {
  return (
    <AdminShell title={(t) => t.admin}>
      {(t) => (
        <>
          <Link
            to="/admin/users"
            className="inline-flex min-h-11 items-center text-accent underline"
          >
            {t.users}
          </Link>
          <WindowPanel t={t} />
          <CatalogPanel t={t} />
        </>
      )}
    </AdminShell>
  )
}

function WindowPanel({ t }: { t: AdminCopy }) {
  const qc = useQueryClient()
  const state = useQuery({
    queryKey: windowKey,
    queryFn: ({ signal }) => api<RegistrationWindow>(windowPath, { signal }),
  })
  const change = useMutation({
    mutationFn: (body: RegistrationWindow) =>
      api<RegistrationWindow>(windowPath, { method: 'PUT', body }),
    onSuccess: async (result) => {
      await qc.cancelQueries({ queryKey: windowKey })
      qc.setQueryData(windowKey, result)
      void qc.invalidateQueries({ queryKey: ['plan'] })
      void qc.invalidateQueries({ queryKey: planKeys.terms })
    },
  })
  return (
    <section className="rounded-xl border border-line bg-surface p-4 sm:p-5">
      <h2 className="font-display text-xl font-medium">{t.window}</h2>
      <p className="my-3 text-sm text-fg-muted">{t.effect}</p>
      {state.isPending && <p role="status">{t.loading}</p>}
      {state.isError && (
        <ReadError message={state.error.message} t={t} retry={() => void state.refetch()} />
      )}
      {state.isSuccess && (
        <div className="flex flex-wrap items-center gap-3">
          <span role="status">
            <Tag>{state.data.is_open ? t.open : t.closed}</Tag>
          </span>
          <Button
            size="lg"
            disabled={change.isPending}
            onClick={() => change.mutate({ is_open: !state.data.is_open })}
          >
            {change.isPending ? t.saving : state.data.is_open ? t.closeWindow : t.openWindow}
          </Button>
        </div>
      )}
      {change.isError && (
        <p role="alert" className="mt-2 text-danger-ink">
          {change.error.message}
        </p>
      )}
    </section>
  )
}

function CatalogPanel({ t }: { t: AdminCopy }) {
  const [search, setSearch] = useState('')
  const [notice, setNotice] = useState('')
  const q = search.trim()
  const courses = useQuery({
    queryKey: [...catalogKey, q],
    queryFn: ({ signal }) =>
      api<AdminCourse[]>('/api/admin/courses?' + new URLSearchParams({ q }), { signal }),
  })
  return (
    <section>
      <h2 className="font-display text-xl font-medium">{t.catalog}</h2>
      <p className="my-2 text-sm text-fg-muted">{t.scope}</p>
      <label className="my-4 block text-sm font-medium">
        {t.search}
        <input
          type="search"
          className={inputStyle + ' mt-1'}
          value={search}
          onChange={(event) => {
            setSearch(event.target.value)
            setNotice('')
          }}
        />
      </label>
      <p role="status" className="text-sm text-fg-muted">
        {notice}
      </p>
      {courses.isPending && <p role="status">{t.loading}</p>}
      {courses.isError && (
        <ReadError message={courses.error.message} retry={() => void courses.refetch()} t={t} />
      )}
      {courses.isSuccess &&
        (courses.data.length === 0 ? (
          <p role="status">{q ? t.noMatch : t.empty}</p>
        ) : (
          <ul className="divide-y divide-line border-y border-line">
            {courses.data.map((course) => (
              <CourseRow key={course.code} course={course} t={t} announce={setNotice} />
            ))}
          </ul>
        ))}
    </section>
  )
}

function CourseRow({
  course,
  t,
  announce,
}: {
  course: AdminCourse
  t: AdminCopy
  announce: (message: string) => void
}) {
  const qc = useQueryClient()
  const [draft, setDraft] = useState<AdminCourse | null>(null)
  const [credits, setCredits] = useState('')
  const [title, setTitle] = useState('')
  const fieldId = useId()
  const row = useRef<HTMLLIElement>(null)
  function close() {
    setDraft(null)
    requestAnimationFrame(() => row.current?.querySelector('button')?.focus())
  }
  const update = useMutation({
    mutationFn: (body: AdminCourseUpdate) =>
      api<AdminCourse>('/api/admin/courses/' + encodeURIComponent(course.code), {
        method: 'PATCH',
        body,
      }),
    onSuccess: (updated) => {
      close()
      announce(t.saved + ' · ' + updated.code)
      void qc.invalidateQueries({ queryKey: keys.courses })
      void qc.invalidateQueries({ queryKey: catalogKey })
      void qc.invalidateQueries({ queryKey: ['plan'] })
      void qc.invalidateQueries({ queryKey: ['plan-course'] })
      void qc.invalidateQueries({ queryKey: ['plan-electives'] })
    },
  })
  const validTitle = !!title.trim() && Array.from(title.trim()).length <= 200
  const validCredits =
    credits !== '' &&
    Number.isInteger(Number(credits)) &&
    Number(credits) >= 0 &&
    Number(credits) <= 99
  function submit(event: FormEvent) {
    event.preventDefault()
    if (!draft || !validTitle || !validCredits || update.isPending) return
    const body: AdminCourseUpdate = {}
    if (title.trim() !== draft.title) body.title = title.trim()
    if (Number(credits) !== draft.credits) body.credits = Number(credits)
    if (Object.keys(body).length) update.mutate(body)
    else close()
  }
  return (
    <li ref={row} className="py-3">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <span className="font-mono text-xs text-fg-muted">{course.code}</span>
          <h3 className="break-words font-medium">{course.title}</h3>
          <p className="text-sm text-fg-muted">
            {t.credits} · {course.credits}
          </p>
        </div>
        {!draft && (
          <Button
            size="lg"
            aria-label={t.edit + ' ' + course.code}
            onClick={() => {
              announce('')
              update.reset()
              setTitle(course.title)
              setCredits(String(course.credits))
              setDraft(course)
            }}
          >
            {t.edit}
          </Button>
        )}
      </div>
      {draft && (
        <form onSubmit={submit} className="mt-3 space-y-3">
          <fieldset disabled={update.isPending} className="grid gap-3 sm:grid-cols-[1fr_8rem]">
            <label className="text-sm">
              {t.title}
              <input
                autoFocus
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className={inputStyle}
                aria-invalid={!validTitle}
                aria-describedby={!validTitle ? fieldId + '-title' : undefined}
              />
            </label>
            <label className="text-sm">
              {t.credits}
              <input
                required
                type="number"
                min={0}
                max={99}
                step={1}
                value={credits}
                onChange={(e) => setCredits(e.target.value)}
                className={inputStyle}
                aria-invalid={!validCredits}
                aria-describedby={!validCredits ? fieldId + '-credits' : undefined}
              />
            </label>
          </fieldset>
          {!validTitle && (
            <p role="alert" id={fieldId + '-title'}>
              {t.titleHint}
            </p>
          )}
          {!validCredits && (
            <p role="alert" id={fieldId + '-credits'}>
              {t.creditsHint}
            </p>
          )}
          {update.isError && (
            <p role="alert" className="text-danger-ink">
              {update.error.message}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              size="lg"
              variant="primary"
              type="submit"
              disabled={!validTitle || !validCredits || update.isPending}
            >
              {update.isPending ? t.saving : t.save}
            </Button>
            <Button size="lg" disabled={update.isPending} onClick={close}>
              {t.cancel}
            </Button>
          </div>
        </form>
      )}
    </li>
  )
}
