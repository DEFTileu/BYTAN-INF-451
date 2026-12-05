import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, useRef, useState, type FormEvent } from 'react'

import { api } from '@/api/http'
import { planKeys } from '@/api/plan'
import { keys } from '@/api/queries'
import type { AdminCourse, AdminCourseUpdate, RegistrationWindow } from '@/api/types'
import { Button } from '@/components/ui/primitives'
import { cn } from '@/lib/cn'

import { AdminShell, ReadError, card, eyebrow } from './AdminShell'
import { DemoDataPanel } from './DemoDataControl'
import { adminCatalogKey as catalogKey, windowKey, windowPath } from './adminQueries'
import type { AdminCopy } from './strings'

const inputStyle =
  'h-11 w-full min-w-0 rounded-[10px] border border-line-strong bg-surface px-3 text-fg focus:border-accent'

export function AdminCatalogPage() {
  return (
    <AdminShell title={(t) => t.catalogNav} kicker={(t) => t.catalog}>
      {(t) => (
        <>
          <WindowPanel t={t} />
          <DemoDataPanel t={t} />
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
    <section className="flex flex-wrap items-center gap-5 rounded-2xl bg-brand p-6 text-intro-fg">
      <div className="flex min-w-0 flex-[1_1_22rem] flex-col gap-1.5">
        <h2 className={cn(eyebrow, 'text-intro-line')}>{t.window}</h2>
        {state.isSuccess && (
          <p className="font-display text-[28px] leading-tight font-medium">
            {state.data.is_open ? t.windowOpenTitle : t.windowClosedTitle}
          </p>
        )}
        <p className="text-sm text-intro-line">{t.effect}</p>
      </div>
      {state.isPending && (
        <p role="status" className="text-intro-line">
          {t.loading}
        </p>
      )}
      {state.isError && (
        <div className="rounded-xl bg-surface p-3">
          <ReadError message={state.error.message} t={t} retry={() => void state.refetch()} />
        </div>
      )}
      {state.isSuccess && (
        <div className="flex flex-wrap items-center gap-3">
          <span
            role="status"
            className="flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-sm font-medium"
          >
            <span
              aria-hidden="true"
              className={cn(
                'h-2 w-2 rounded-full',
                state.data.is_open ? 'bg-intro-check' : 'bg-intro-line',
              )}
            />
            {state.data.is_open ? t.open : t.closed}
          </span>
          <button
            type="button"
            disabled={change.isPending}
            onClick={() => change.mutate({ is_open: !state.data.is_open })}
            className="press h-11 rounded-xl bg-intro-check px-4 text-[15px] font-semibold text-brand disabled:opacity-60"
          >
            {change.isPending ? t.saving : state.data.is_open ? t.closeWindow : t.openWindow}
          </button>
        </div>
      )}
      {change.isError && (
        <p role="alert" className="w-full rounded-lg bg-danger-bg px-3 py-2 text-danger-ink">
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
    <section className={cn(card, 'overflow-hidden')}>
      <div className="flex flex-wrap items-center gap-3 px-5 py-4">
        <h2 className="text-base font-semibold">{t.courses}</h2>
        <label className="ml-auto flex h-11 min-w-0 flex-[0_1_22rem] items-center gap-2.5 rounded-xl border border-line-strong px-3.5 focus-within:border-accent">
          <span className="sr-only">{t.search}</span>
          <svg
            width="16"
            height="16"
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
            placeholder={t.search}
            className="min-w-0 flex-1 bg-transparent text-sm outline-none"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value)
              setNotice('')
            }}
          />
        </label>
      </div>
      <p role="status" className="px-5 text-sm text-fg-muted empty:hidden">
        {notice}
      </p>
      {courses.isPending && (
        <p role="status" className="px-5 pb-5">
          {t.loading}
        </p>
      )}
      {courses.isError && (
        <div className="px-5 pb-5">
          <ReadError message={courses.error.message} retry={() => void courses.refetch()} t={t} />
        </div>
      )}
      {courses.isSuccess &&
        (courses.data.length === 0 ? (
          <p role="status" className="px-5 pb-5">
            {q ? t.noMatch : t.empty}
          </p>
        ) : (
          <ul>
            {courses.data.map((course) => (
              <CourseRow key={course.code} course={course} t={t} announce={setNotice} />
            ))}
          </ul>
        ))}
      <p className="border-t border-line-2 px-5 py-3.5 text-[13px] text-fg-muted">{t.scope}</p>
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
      void qc.invalidateQueries({ queryKey: ['catalog'] })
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
    <li ref={row} className={cn('border-t border-line-2 px-5 py-3', draft && 'bg-c1-bg/40')}>
      <div className="flex items-center gap-4">
        <span className="w-20 shrink-0 font-mono text-[13px] font-medium">{course.code}</span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-normal break-words">{course.title}</h3>
          <p className="text-[13px] text-fg-muted">
            {t.credits} · {course.credits}
          </p>
        </div>
        {!draft && (
          <Button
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
        <form onSubmit={submit} className="mt-3 space-y-3 md:pl-24">
          <fieldset disabled={update.isPending} className="grid gap-3 sm:grid-cols-[1fr_7rem]">
            <label className="text-xs text-fg-muted">
              {t.title}
              <input
                autoFocus
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className={inputStyle + ' mt-1 text-sm'}
                aria-invalid={!validTitle}
                aria-describedby={!validTitle ? fieldId + '-title' : undefined}
              />
            </label>
            <label className="text-xs text-fg-muted">
              {t.credits}
              <input
                required
                type="number"
                min={0}
                max={99}
                step={1}
                value={credits}
                onChange={(e) => setCredits(e.target.value)}
                className={inputStyle + ' mt-1 text-right text-sm'}
                aria-invalid={!validCredits}
                aria-describedby={!validCredits ? fieldId + '-credits' : undefined}
              />
            </label>
          </fieldset>
          {!validTitle && (
            <p role="alert" id={fieldId + '-title'} className="text-sm text-danger-ink">
              {t.titleHint}
            </p>
          )}
          {!validCredits && (
            <p role="alert" id={fieldId + '-credits'} className="text-sm text-danger-ink">
              {t.creditsHint}
            </p>
          )}
          {update.isError && (
            <p role="alert" className="text-sm text-danger-ink">
              {update.error.message}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button disabled={update.isPending} onClick={close}>
              {t.cancel}
            </Button>
            <Button
              variant="primary"
              type="submit"
              disabled={!validTitle || !validCredits || update.isPending}
            >
              {update.isPending ? t.saving : t.save}
            </Button>
          </div>
        </form>
      )}
    </li>
  )
}
