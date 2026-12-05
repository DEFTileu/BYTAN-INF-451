import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'

import type { CatalogNotice, CatalogView } from '@/api/types'
import { Icon } from '@/components/icons/Icon'
import { Button } from '@/components/ui/primitives'
import { useAuth } from '@/features/auth/useAuth'
import { StatusLine } from '@/features/plan/StatusLine'

import { CourseItem } from './CourseItem'
import { FilterBar } from './FilterBar'
import { catalogCopy, type CatalogCopy } from './strings'
import { NO_FILTERS, isFiltered, useCatalog, type CatalogQuery } from './useCatalog'

const BOX =
  'flex min-h-[240px] flex-col items-center justify-center gap-2 rounded-2xl p-6 text-center'

function Skeleton({ t }: { t: CatalogCopy }) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={t.loading}
      className="grid grid-cols-1 gap-4 lg:grid-cols-2"
    >
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="anim-shimmer h-44 rounded-2xl" />
      ))}
    </div>
  )
}

/** What the list cannot show. A failed load can be asked for again; options not listed yet cannot. */
function Notices({
  notices,
  onRetry,
  t,
}: {
  notices: CatalogNotice[]
  onRetry: () => void
  t: CatalogCopy
}) {
  if (notices.length === 0) return null
  const failed = notices.some((n) => n !== 'electives_not_listed')
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 sm:flex-row sm:items-center sm:justify-between">
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
        {notices.map((n) => (
          <li key={n}>
            {n === 'electives_not_listed' ? (
              <StatusLine icon="wait" tone="muted">
                {t.notices[n]}
              </StatusLine>
            ) : (
              <StatusLine icon="alert" tone="warning">
                {t.notices[n]}
              </StatusLine>
            )}
          </li>
        ))}
      </ul>
      {failed && (
        <Button className="shrink-0 self-start max-sm:min-h-11 sm:self-auto" onClick={onRetry}>
          <Icon name="retry" size={14} />
          {t.retry}
        </Button>
      )}
    </div>
  )
}

function Results({
  data,
  filtered,
  stale,
  onClear,
  t,
}: {
  data: CatalogView
  filtered: boolean
  stale: boolean
  onClear: () => void
  t: CatalogCopy
}) {
  return (
    <>
      <p role="status" className="text-sm text-fg-muted">
        {t.count(data.courses.length, data.total, filtered)}
      </p>
      {data.courses.length === 0 ? (
        <div className={`${BOX} border-[1.5px] border-dashed border-line-strong`}>
          <Icon name={data.total === 0 ? 'doc' : 'search'} size={24} className="text-fg-faint" />
          <b className="font-semibold">{data.total === 0 ? t.emptyTitle : t.noMatchTitle}</b>
          <span className="max-w-[320px] text-[13px] text-fg-muted">
            {data.total === 0 ? t.emptyBody : t.noMatchBody}
          </span>
          {data.total > 0 && (
            <Button className="mt-1 max-sm:min-h-11" onClick={onClear}>
              {t.clear}
            </Button>
          )}
        </div>
      ) : (
        <ul
          aria-busy={stale}
          className="m-0 grid list-none grid-cols-1 items-start gap-4 p-0 lg:grid-cols-2"
        >
          {data.courses.map((course) => (
            <li key={course.code}>
              <CourseItem course={course} t={t} />
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

/** Every course the student can register for now, with search and filters (user stories 4 and 8). */
export function CatalogPage() {
  const { account } = useAuth()
  const t = catalogCopy[account?.language ?? 'en']
  const [query, setQuery] = useState<CatalogQuery>(NO_FILTERS)
  const searchRef = useRef<HTMLInputElement>(null)
  const catalog = useCatalog(query)
  const clear = () => {
    setQuery(NO_FILTERS)
    // The button that was pressed may be gone with the empty state: keep the keyboard in the filters.
    searchRef.current?.focus()
  }
  return (
    <div lang={account?.language} className="min-h-dvh bg-bg text-fg">
      <main className="mx-auto flex w-full max-w-[1180px] flex-col gap-5 px-4 pt-4 pb-12 md:px-10 md:pt-8">
        <Link
          to="/"
          className="press inline-flex min-h-11 items-center gap-1.5 self-start rounded-[10px] pr-2 text-sm font-medium text-fg-muted hover:text-fg"
        >
          <Icon name="back" size={16} />
          {t.back}
        </Link>
        <header className="flex flex-col gap-1.5">
          {catalog.data?.program && (
            <p className="text-xs font-semibold tracking-[0.08em] text-fg-muted uppercase">
              {t.program(catalog.data.program)}
            </p>
          )}
          <h1 className="font-display text-3xl leading-tight font-medium md:text-[40px]">
            {t.title}
          </h1>
          <p className="max-w-[62ch] text-fg-muted">{t.subtitle}</p>
          {(account?.demo_data || account?.source === 'email') && (
            <p className="text-xs text-fg-muted">{t.demo}</p>
          )}
        </header>
        <FilterBar
          query={query}
          options={catalog.data?.filters}
          onChange={(patch) => setQuery((current) => ({ ...current, ...patch }))}
          onClear={clear}
          searchRef={searchRef}
          t={t}
        />
        {catalog.isPending && <Skeleton t={t} />}
        {catalog.isError && (
          <div
            role="alert"
            className={`${BOX} border border-danger-line bg-danger-bg text-danger-ink`}
          >
            <Icon name="alert" size={24} />
            <b className="font-semibold">{t.errorTitle}</b>
            <span className="max-w-[320px] text-[13px]">{catalog.error.message}</span>
            <Button
              variant="danger"
              className="mt-1 max-sm:min-h-11"
              onClick={() => void catalog.refetch()}
            >
              <Icon name="retry" size={14} />
              {t.retry}
            </Button>
          </div>
        )}
        {catalog.data && !catalog.isError && (
          <Notices notices={catalog.data.notices} onRetry={() => void catalog.refetch()} t={t} />
        )}
        {catalog.data && !catalog.isError && (
          <Results
            data={catalog.data}
            filtered={isFiltered(query)}
            stale={catalog.isPlaceholderData}
            onClear={clear}
            t={t}
          />
        )}
      </main>
    </div>
  )
}
