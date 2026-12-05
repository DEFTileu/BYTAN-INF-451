import { useId, useState, type FormEvent, type ReactNode } from 'react'

import { Link } from 'react-router-dom'

import { adminCopy } from '@/features/admin/strings'
import { useUpdateMe } from '@/api/queries'
import type { Language, Me, Profile, Theme } from '@/api/types'
import { Icon } from '@/components/icons/Icon'
import { Button, Segmented } from '@/components/ui/primitives'
import { useTheme } from '@/hooks/useTheme'
import { cn } from '@/lib/cn'

import { bySemester, displayName, initials, retakeCodes, syncedAgo } from './profileFormat'

const LANGUAGES: { id: Language; label: string }[] = [
  { id: 'en', label: 'English' },
  { id: 'ru', label: 'Русский' },
  { id: 'kk', label: 'Қазақша' },
]
const THEMES: { id: Theme; label: string }[] = [
  { id: 'system', label: 'System' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
]
const INPUT =
  'h-11 w-full rounded-[10px] border border-line-strong bg-surface px-3 text-[15px] text-fg outline-none focus:border-accent'
const DL =
  'grid grid-cols-[120px_minmax(0,1fr)] gap-x-4 gap-y-3 text-[15px] md:grid-cols-[160px_minmax(0,1fr)]'

export function ProfileOverview({ profile }: { profile: Profile }) {
  const { me, transcript } = profile
  const name = displayName(me)
  const fromSdu = me.source === 'sdu' && !me.demo_data
  const graded = transcript.filter((row) => !row.in_progress)
  const passed = graded.filter((row) => row.passed).length
  return (
    <div className="anim-rise flex flex-col gap-5">
      <div className="flex items-center gap-4">
        <span
          aria-hidden="true"
          className="flex size-14 shrink-0 items-center justify-center rounded-full bg-brand text-[18px] font-semibold text-white"
        >
          {initials(me)}
        </span>
        <div className="min-w-0">
          <div className="truncate text-[18px] font-semibold">{name || me.email}</div>
          {name && <div className="truncate text-fg-muted">{me.email}</div>}
        </div>
      </div>
      <dl className={DL}>
        <dt className="text-fg-muted">Program</dt>
        <dd>{me.program || '—'}</dd>
        <dt className="text-fg-muted">Year</dt>
        <dd>{me.year ?? '—'}</dd>
        <dt className="text-fg-muted">Credit limit</dt>
        <dd>{me.credit_limit} per semester</dd>
        <dt className="text-fg-muted">Passed courses</dt>
        <dd>
          {passed} of {graded.length} taken
        </dd>
        <dt className="text-fg-muted">Data source</dt>
        <dd className="flex items-center gap-2">
          {fromSdu ? (
            <>
              <span aria-hidden="true" className="size-2 rounded-full bg-success" />
              SDU Platform · {me.synced_at ? `synced ${syncedAgo(me.synced_at)}` : 'not synced yet'}
            </>
          ) : me.source === 'sdu' ? (
            'Demo data · enabled by administrator'
          ) : (
            'Demo data · email account'
          )}
        </dd>
      </dl>
      {fromSdu && (
        <p className="rounded-xl bg-bg p-4 text-[13px] text-fg-muted">
          BYTAN reads your SDU data. It never changes your registration
        </p>
      )}
    </div>
  )
}

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-[12px] text-fg-muted">{label}</dt>
      <dd className="font-display text-[18px] leading-tight font-medium sm:text-[22px]">{value}</dd>
    </div>
  )
}

export function TranscriptPanel({ profile }: { profile: Profile }) {
  const retakes = retakeCodes(profile.transcript, profile.study_plan)
  const graded = profile.transcript.filter((row) => !row.in_progress)
  const passed = graded.filter((row) => row.passed).length
  const summaries = new Map((profile.semesters ?? []).map((s) => [s.semester, s]))
  return (
    <div className="anim-rise flex flex-col gap-4">
      <h3 className="text-[16px] font-semibold">Transcript</h3>
      {profile.transcript.length === 0 ? (
        <p className="text-fg-muted">No courses on your transcript yet.</p>
      ) : (
        <>
          <dl className="grid grid-cols-3 gap-3 rounded-xl border border-line bg-surface p-4">
            <Stat
              label="GPA (estimate)"
              value={profile.gpa != null ? profile.gpa.toFixed(2) : '—'}
            />
            <Stat label="Credits earned" value={profile.credits_earned ?? '—'} />
            <Stat label="Courses passed" value={`${passed} / ${graded.length}`} />
          </dl>
          {bySemester(profile.transcript).map(({ semester, rows }) => {
            const summary = summaries.get(semester)
            const title = semester == null ? 'Other courses' : `Semester ${semester}`
            return (
              <section
                key={semester ?? 'other'}
                aria-label={title}
                className="flex flex-col gap-1.5"
              >
                <div className="flex items-baseline justify-between gap-3 px-1 text-[13px]">
                  <span className="font-medium text-fg-2">{title}</span>
                  {summary && (
                    <span className="text-fg-muted">
                      {summary.credits_earned} credits
                      {summary.gpa != null && ` · GPA ${summary.gpa.toFixed(2)}`}
                    </span>
                  )}
                </div>
                <ul className="overflow-hidden rounded-xl border border-line bg-surface">
                  {rows.map((row) => (
                    <li
                      key={`${row.code}-${row.grade}`}
                      className="flex items-center gap-3 border-b border-line-2 px-4 py-3 last:border-b-0"
                    >
                      <code className="w-16 shrink-0 font-mono text-[13px] text-fg-2">
                        {row.code}
                      </code>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{row.title}</span>
                        <span className="block text-[12px] text-fg-muted">
                          {row.credits} credits
                          {row.ects != null && ` · ${row.ects} ECTS`}
                          {row.kind === 'elective' && ' · elective'}
                        </span>
                      </span>
                      {row.in_progress ? (
                        <span className="shrink-0 rounded-full bg-bg px-2.5 py-1 text-[12px] text-fg-muted">
                          In progress
                        </span>
                      ) : (
                        <span className="flex w-12 shrink-0 flex-col items-end">
                          <span className={cn('font-mono', row.passed ? 'text-fg' : 'text-danger')}>
                            {row.grade}
                          </span>
                          {row.grade_point != null && (
                            <span className="font-mono text-[12px] text-fg-muted">
                              {row.grade_point.toFixed(2)}
                            </span>
                          )}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            )
          })}
          <p className="text-[12px] text-fg-muted">
            GPA is estimated from letter grades on the 4.0 scale. SDU&apos;s official GPA may
            differ.
          </p>
        </>
      )}
      {retakes.length > 0 && (
        <p className="text-[13px] text-fg-muted">
          {retakes.join(', ')} {retakes.length === 1 ? 'is' : 'are'} in your plan as{' '}
          {retakes.length === 1 ? 'a retake' : 'retakes'}
        </p>
      )}
    </div>
  )
}

export function AccountPanel({
  me,
  showStudies,
  onSignOut,
  signingOut,
}: {
  me: Me
  /** Phone has three tabs, so Studies lives here rather than in a tab of its own. */
  showStudies: boolean
  /** Phone only: desktop signs out from the rail. */
  onSignOut?: () => void
  signingOut?: boolean
}) {
  return (
    <div className="anim-rise flex flex-col gap-5">
      {me.is_admin && (
        <Link
          to="/admin"
          className="inline-flex min-h-11 items-center self-start font-medium text-accent underline"
        >
          {adminCopy[me.language].admin}
        </Link>
      )}
      <NameForm me={me} />
      <ThemeSetting />
      <LanguageSetting me={me} />
      {showStudies && <StudiesForm me={me} />}
      {onSignOut && (
        <Button
          variant="danger"
          size="lg"
          className="w-full"
          disabled={signingOut}
          onClick={onSignOut}
        >
          <Icon name="signOut" size={16} />
          Sign out
        </Button>
      )}
    </div>
  )
}

export function StudiesForm({ me }: { me: Me }) {
  const update = useUpdateMe()
  const ids = useId()
  const [program, setProgram] = useState(me.program)
  const programChanged = program.trim() !== me.program

  if (me.source === 'sdu') {
    return (
      <section className="flex flex-col gap-4">
        <h3 className="text-[16px] font-semibold">Studies</h3>
        <dl className={DL}>
          <dt className="text-fg-muted">Program</dt>
          <dd>{me.program || '—'}</dd>
          <dt className="text-fg-muted">Year</dt>
          <dd>{me.year ?? '—'}</dd>
        </dl>
        <p className="text-[13px] text-fg-muted">
          {me.demo_data ? 'Demo data · enabled by administrator' : 'From SDU Platform'}
        </p>
      </section>
    )
  }

  function saveProgram(event?: FormEvent) {
    event?.preventDefault()
    if (programChanged) update.mutate({ program: program.trim() })
  }

  return (
    <section className="flex flex-col gap-4">
      <h3 className="text-[16px] font-semibold">Studies</h3>
      <form onSubmit={saveProgram} className="flex flex-col gap-4">
        <Field id={`${ids}-program`} label="Program">
          <input
            id={`${ids}-program`}
            className={INPUT}
            value={program}
            onChange={(event) => setProgram(event.target.value)}
            onBlur={() => saveProgram()}
          />
        </Field>
        <Field id={`${ids}-year`} label="Year of study">
          <select
            id={`${ids}-year`}
            className={INPUT}
            value={me.year ?? ''}
            onChange={(event) => update.mutate({ year: Number(event.target.value) })}
          >
            {me.year === null && (
              <option value="" disabled>
                Not set
              </option>
            )}
            {[1, 2, 3, 4, 5, 6].map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>
        </Field>
        <p className="text-[13px] text-fg-muted">
          BYTAN treats these as your own statement, not as verified records
        </p>
        <SaveError failed={update.isError} />
      </form>
    </section>
  )
}

function NameForm({ me }: { me: Me }) {
  const update = useUpdateMe()
  const ids = useId()
  const [first, setFirst] = useState(me.first_name)
  const [last, setLast] = useState(me.last_name)
  const [saved, setSaved] = useState(false)
  const changed = first.trim() !== me.first_name || last.trim() !== me.last_name

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!changed) return
    update.mutate(
      { first_name: first.trim(), last_name: last.trim() },
      { onSuccess: () => setSaved(true) },
    )
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3">
        <Field id={`${ids}-first`} label="First name">
          <input
            id={`${ids}-first`}
            className={INPUT}
            value={first}
            autoComplete="given-name"
            onChange={(event) => {
              setFirst(event.target.value)
              setSaved(false)
            }}
          />
        </Field>
        <Field id={`${ids}-last`} label="Last name">
          <input
            id={`${ids}-last`}
            className={INPUT}
            value={last}
            autoComplete="family-name"
            onChange={(event) => {
              setLast(event.target.value)
              setSaved(false)
            }}
          />
        </Field>
      </div>
      <div className="flex items-center justify-end gap-3">
        {saved && (
          <span
            role="status"
            className="anim-pulse-once flex items-center gap-1.5 text-[13px] text-success"
          >
            <Icon name="check" size={16} />
            Saved
          </span>
        )}
        <Button type="submit" variant="ink" disabled={!changed || update.isPending}>
          Save changes
        </Button>
      </div>
      <SaveError failed={update.isError} />
    </form>
  )
}

function ThemeSetting() {
  const { preference, setPreference } = useTheme()
  const update = useUpdateMe()
  // Applied at once from the local store; the account copy follows so the choice survives a new device.
  const choose = (theme: Theme) => {
    setPreference(theme)
    update.mutate({ theme })
  }
  return (
    <div className="flex flex-col gap-2">
      <span className="text-[13px] font-medium">Theme</span>
      <Segmented
        items={THEMES}
        value={preference}
        onChange={choose}
        label="Theme"
        className="max-w-[320px]"
      />
      <SaveError failed={update.isError} />
    </div>
  )
}

function LanguageSetting({ me }: { me: Me }) {
  const update = useUpdateMe()
  // Show the picked language while it saves, so the control does not lag behind the click.
  const shown =
    update.isPending && update.variables?.language ? update.variables.language : me.language
  return (
    <div className="flex flex-col gap-2">
      <span className="text-[13px] font-medium">Assistant language</span>
      <Segmented
        items={LANGUAGES}
        value={shown}
        onChange={(language) => update.mutate({ language })}
        label="Assistant language"
        className="max-w-[320px]"
      />
      <SaveError failed={update.isError} />
    </div>
  )
}

function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-[13px] font-medium">
        {label}
      </label>
      {children}
    </div>
  )
}

function SaveError({ failed }: { failed: boolean }) {
  if (!failed) return null
  return (
    <p role="alert" className="text-[13px] text-danger-ink">
      Could not save your changes. Try again.
    </p>
  )
}
