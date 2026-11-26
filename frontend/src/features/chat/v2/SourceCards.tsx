import type { ReactNode } from 'react'

import type {
  AlternativesCardData,
  ChainNode,
  ChecklistCardData,
  CourseCardData,
  ElectiveOption,
  ElectivesCardData,
  IssuesCardData,
  RecordCardData,
  SectionsCardData,
  SourceCard,
} from '@/api/assistantV2'
import type { Weekday } from '@/api/types'
import { Icon } from '@/components/icons/Icon'
import { cn } from '@/lib/cn'
import type { PaneTarget } from '@/features/plan/focus'
import { labelText, reasonText, signalText } from '@/features/plan/format'
import { STRINGS, type Strings } from '@/features/plan/strings'
import { TONE_BOX, type PlanTone } from '@/features/plan/tone'
import type { Lang } from '@/features/plan/types'
import { CHAT, type ChatStrings } from './strings'

interface CardContext {
  lang: Lang
  /** Courses the plan pane has a row for: only those can be linked to. */
  planCodes: ReadonlySet<string>
  onJump: (target: PaneTarget) => void
}

interface Words {
  p: Strings
  t: ChatStrings
}

const KICKER = 'text-[11px] font-semibold tracking-wide text-fg-subtle uppercase'

function Badge({ tone = 'muted', children }: { tone?: PlanTone; children: ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-[5px] px-1.5 py-px text-[11px]',
        TONE_BOX[tone],
      )}
    >
      {children}
    </span>
  )
}

/** A compact card: a title line (or a small caps heading when `kicker`), then the facts, then a link into the plan. */
function Shell({
  title,
  kicker = false,
  status,
  aside,
  children,
}: {
  title: ReactNode
  kicker?: boolean
  status?: ReactNode
  aside?: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-line bg-surface px-3.5 py-3 text-[13px]">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <h4
          className={cn(
            'm-0 flex min-w-0 flex-wrap items-center gap-x-2',
            kicker ? KICKER : 'text-sm font-semibold',
          )}
        >
          {title}
        </h4>
        {status}
        {aside && <span className="ml-auto text-xs text-fg-muted">{aside}</span>}
      </div>
      {children}
    </div>
  )
}

function Open({ target, ctx, t }: { target: PaneTarget; ctx: CardContext; t: ChatStrings }) {
  return (
    <button
      type="button"
      onClick={() => ctx.onJump(target)}
      className="press inline-flex min-h-6 cursor-pointer items-center gap-1 self-start text-xs font-medium text-accent-ink hover:underline max-sm:min-h-11"
    >
      {t.cards.open}
      <Icon name="arrow" size={14} />
    </button>
  )
}

/** A course code that links to its row in the plan pane when it has one. */
function Code({ code, ctx }: { code: string; ctx: CardContext }) {
  if (!ctx.planCodes.has(code)) return <b className="font-semibold">{code}</b>
  return (
    <button
      type="button"
      onClick={() => ctx.onJump({ kind: 'course', code })}
      className="press cursor-pointer font-semibold text-accent-ink underline decoration-dotted underline-offset-2"
    >
      {code}
    </button>
  )
}

const list = (items: unknown): items is unknown[] => Array.isArray(items)

function Chain({ nodes, ctx, t }: { nodes: ChainNode[]; ctx: CardContext; t: ChatStrings }) {
  return (
    <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
      {nodes.map((n) => (
        <li key={n.code} className="flex flex-col gap-1.5">
          <span className="flex flex-wrap items-center gap-x-2">
            <Icon
              name={n.passed ? 'check' : 'lock'}
              size={14}
              className={n.passed ? 'text-success' : 'text-warning'}
            />
            <Code code={n.code} ctx={ctx} />
            <span>{n.title}</span>
            <span className={n.passed ? 'text-success' : 'text-warning'}>
              {n.passed ? t.cards.passed : t.cards.notPassed}
            </span>
          </span>
          {list(n.requires) && n.requires.length > 0 && (
            <div className="ml-2 border-l border-line-strong pl-3">
              <Chain nodes={n.requires} ctx={ctx} t={t} />
            </div>
          )}
        </li>
      ))}
    </ul>
  )
}

const STATUS_KEY = {
  available: 'available',
  locked: 'locked',
  provisional: 'provisional',
  prereq_unknown: 'prereqUnknown',
  retake: 'retake',
  no_sections: 'noSections',
  registered: 'registered',
} as const

function statusText(status: string | undefined, { p, t }: Words): string | null {
  if (!status) return null
  const key = STATUS_KEY[status as keyof typeof STATUS_KEY]
  return key ? p.status[key] : (t.cards.status[status] ?? null)
}

/** `course` and `locked`: the verdict for the student and why; a locked course names what is missing, with links. */
function CourseCardView({
  data,
  locked,
  ctx,
}: {
  data: CourseCardData
  locked: boolean
  ctx: CardContext
}) {
  const w = { p: STRINGS[ctx.lang], t: CHAT[ctx.lang] }
  const { p, t } = w
  const isLocked = locked || data.status === 'locked'
  const status = statusText(isLocked ? 'locked' : data.status, w)
  const reason = data.reason_code
    ? reasonText({ reason: '', reason_code: data.reason_code, params: data.params ?? {} }, p)
    : ''
  const chain = list(data.chain) ? data.chain.filter((n) => typeof n.passed === 'boolean') : []
  const missing = list(data.missing) ? data.missing : []
  // A v1 chat can hold a card of this kind with another shape: it keeps its header only.
  const counts = data.sections && !list(data.sections) ? data.sections : null
  const opens = list(data.opens) ? data.opens : []
  return (
    <Shell
      title={
        <>
          <code className="font-mono text-xs">{data.code}</code> <span>{data.title}</span>
        </>
      }
      status={status && <Badge tone={isLocked ? 'danger' : 'muted'}>{status}</Badge>}
      aside={t.cards.credits(data.credits)}
    >
      {reason && <p className="m-0 text-fg-muted">{reason}</p>}
      {isLocked && chain.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <span className={KICKER}>{t.cards.needs}</span>
          <Chain nodes={chain} ctx={ctx} t={t} />
        </div>
      ) : (
        isLocked &&
        missing.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <span className={KICKER}>{t.cards.missing}</span>
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {missing.map((m) => (
                <li key={m.code} className="flex flex-wrap items-center gap-x-2">
                  <Icon name="lock" size={14} className="text-warning" />
                  <Code code={m.code} ctx={ctx} />
                  <span>{m.title}</span>
                </li>
              ))}
            </ul>
          </div>
        )
      )}
      {counts && typeof counts.lectures === 'number' && (
        <p className="m-0 text-fg-muted">{t.cards.sections(counts)}</p>
      )}
      {opens.length > 0 && (
        <p className="m-0 text-fg-muted">
          {t.cards.opens}: {opens.map((o) => o.code).join(', ')}
        </p>
      )}
      {ctx.planCodes.has(data.code) && (
        <Open target={{ kind: 'course', code: data.code }} ctx={ctx} t={t} />
      )}
    </Shell>
  )
}

function RecordCardView({ data, t }: { data: RecordCardData; t: ChatStrings }) {
  const r = t.cards.record
  const groups = [
    [r.failed, data.failed, 'text-danger'],
    [r.current, data.in_progress, 'text-accent'],
  ] as const
  return (
    <Shell
      kicker
      title={r.title}
      aside={[data.program, data.year ? r.year(data.year) : null].filter(Boolean).join(' · ')}
    >
      <p className="m-0 flex flex-wrap gap-x-4 gap-y-1 text-fg-muted">
        <span>{r.closed(data.semesters_closed)}</span>
        <span>{r.earned(data.credits_earned)}</span>
        {data.gpa != null && <span>{r.gpa(data.gpa)}</span>}
      </p>
      {groups.map(([label, courses, tone]) => (
        <p key={label} className="m-0 flex flex-wrap items-baseline gap-x-2">
          <span className={cn('font-medium', tone)}>{label}</span>
          {courses.length === 0 ? (
            <span className="text-fg-muted">{r.none}</span>
          ) : (
            courses.map((c) => (
              <span key={c.code}>
                <b className="font-semibold">{c.code}</b> {c.title}
              </span>
            ))
          )}
        </p>
      ))}
    </Shell>
  )
}

const SHOWN = 4

function OptionRow({ o, current, w }: { o: ElectiveOption; current: boolean; w: Words }) {
  const { p, t } = w
  const fit =
    o.eligible === null
      ? p.slot.prereqUnknown
      : o.fits_unchanged
        ? p.slot.fitsUnchanged
        : o.fits
          ? p.slot.fits
          : p.slot.notFit
  const facts = [
    t.cards.credits(o.credits),
    p.slot.seats(o.seats_left),
    o.eligible === false ? reasonText(o, p) : fit,
    // Fit, seats and unlocks have their own words above and below; only these signals add something.
    ...o.signals
      .filter((s) => s.name === 'interest' || s.name === 'low_seats')
      .map((s) => signalText({ ...s, params: {} }, p)),
    o.unlocks.length > 0 ? t.cards.electives.unlocks(o.unlocks.join(', ')) : null,
  ].filter(Boolean)
  return (
    <li className="flex flex-col gap-0.5 border-t border-line-2 pt-2 first:border-t-0 first:pt-0">
      <span className="flex flex-wrap items-center gap-x-2">
        <b className="font-semibold">{o.code}</b>
        <span>{o.title}</span>
        {current && <Badge tone="accent">{t.cards.electives.current}</Badge>}
      </span>
      <span className="text-fg-muted">{facts.join(' · ')}</span>
    </li>
  )
}

function ElectivesCardView({ data, ctx }: { data: ElectivesCardData; ctx: CardContext }) {
  const w = { p: STRINGS[ctx.lang], t: CHAT[ctx.lang] }
  const e = w.t.cards.electives
  const ranked = list(data.ranked) ? data.ranked : []
  const unavailable = list(data.unavailable) ? data.unavailable : []
  return (
    <Shell kicker title={e.title(data.group ?? data.slot)}>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {ranked.map((o) => (
          <OptionRow key={o.code} o={o} current={o.code === data.current} w={w} />
        ))}
      </ul>
      {unavailable.length > 0 && (
        <div className="flex flex-col gap-2">
          <span className={KICKER}>{e.unavailable}</span>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {unavailable.slice(0, SHOWN).map((o) => (
              <OptionRow key={o.code} o={o} current={false} w={w} />
            ))}
          </ul>
        </div>
      )}
    </Shell>
  )
}

function SectionsCardView({ data, ctx }: { data: SectionsCardData; ctx: CardContext }) {
  const w = { p: STRINGS[ctx.lang], t: CHAT[ctx.lang] }
  const { p, t } = w
  const c = t.cards.sections_
  const sections = list(data.sections) ? data.sections : []
  return (
    <Shell kicker title={c.title(data.code)}>
      {sections.length === 0 ? (
        <p className="m-0 text-fg-muted">{c.none}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {sections.slice(0, 8).map((s) => (
            <li
              key={s.id}
              className="flex flex-col gap-0.5 border-t border-line-2 pt-2 first:border-t-0 first:pt-0"
            >
              <span className="flex flex-wrap items-center gap-x-2">
                <b className="font-semibold">{s.id}</b>
                <span className="text-fg-muted">{p.kind[s.kind] ?? s.kind}</span>
                {s.in_timetable && <Badge tone="accent">{c.inTimetable}</Badge>}
                {s.pinned && <Badge>{c.pinned}</Badge>}
              </span>
              <span className="text-fg-muted">
                {[
                  s.meetings
                    .map((m) => `${p.days.short[m.day as Weekday] ?? m.day} ${m.start}–${m.end}`)
                    .join(', '),
                  s.instructor,
                  p.slot.seats(s.seats_left),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </li>
          ))}
        </ul>
      )}
      {sections.length > 8 && <p className="m-0 text-fg-muted">{c.more(sections.length - 8)}</p>}
      <Open target={{ kind: 'timetable' }} ctx={ctx} t={t} />
    </Shell>
  )
}

function AlternativesCardView({ data, ctx }: { data: AlternativesCardData; ctx: CardContext }) {
  const { p, t } = { p: STRINGS[ctx.lang], t: CHAT[ctx.lang] }
  const alternatives = list(data.alternatives) ? data.alternatives : []
  return (
    <Shell kicker title={t.cards.alternatives.title}>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {alternatives.map((a) => (
          <li
            key={a.id}
            className="flex flex-col gap-0.5 border-t border-line-2 pt-2 first:border-t-0 first:pt-0"
          >
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <b className="font-semibold">{p.alternatives.variant(a.id)}</b>
              {a.labels.map((l) => (
                <Badge key={l}>{labelText(l, p)}</Badge>
              ))}
            </span>
            {a.metrics && (
              <span className="text-fg-muted">
                {[
                  p.timetable.summary(
                    a.metrics.gaps,
                    a.metrics.earliest_start,
                    a.metrics.latest_end,
                  ),
                  p.alternatives.days(
                    a.metrics.days.map((d) => p.days.short[d as Weekday] ?? d).join(', '),
                  ),
                  a.metrics.min_seats != null && p.alternatives.minSeats(a.metrics.min_seats),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            )}
          </li>
        ))}
      </ul>
      <Open target={{ kind: 'timetable' }} ctx={ctx} t={t} />
    </Shell>
  )
}

function ChecklistCardView({ data, ctx }: { data: ChecklistCardData; ctx: CardContext }) {
  const { t } = { t: CHAT[ctx.lang] }
  const c = t.cards.checklist
  const rows = list(data.rows)
    ? data.rows
    : list(data.riskiest)
      ? data.riskiest.map((r) => ({ ...r, registered: false }))
      : []
  const warnings = list(data.warnings) ? data.warnings : []
  const total = data.sections ?? rows.length
  return (
    <Shell kicker title={`${c.title} · ${c.sections(total)}`}>
      {data.outdated && (
        <p className="m-0 flex items-center gap-2 text-warning">
          <Icon name="alert" size={14} />
          {STRINGS[ctx.lang].checklist.outdated}
        </p>
      )}
      {rows.length > 0 && (
        <div className="flex flex-col gap-1.5">
          {data.riskiest && <span className={KICKER}>{c.risky}</span>}
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {rows.slice(0, 6).map((r) => (
              <li key={r.section} className="flex flex-wrap items-baseline gap-x-2">
                <b className="font-semibold">{r.section}</b>
                <span className="text-fg-muted">
                  {[
                    r.registered ? c.registered : null,
                    r.seats_left == null ? null : STRINGS[ctx.lang].slot.seats(r.seats_left),
                    c.backups(r.backups),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {warnings.length > 0 && (
        <div className="flex flex-col gap-1">
          <span className={KICKER}>{c.warnings}</span>
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {warnings.map((w, i) => (
              <li key={`${w.code}:${i}`} className="flex items-center gap-2">
                <Icon name="alert" size={14} className="text-warning" />
                {STRINGS[ctx.lang].issue[w.code as keyof Strings['issue']] ?? w.message}
                {w.ref && <b className="font-semibold">{w.ref}</b>}
              </li>
            ))}
          </ul>
        </div>
      )}
      <Open target={{ kind: 'checklist' }} ctx={ctx} t={t} />
    </Shell>
  )
}

const SEVERITY_TONE = { blocking: 'danger', warning: 'warning', info: 'muted' } as const

function IssuesCardView({ data, ctx }: { data: IssuesCardData; ctx: CardContext }) {
  const { p, t } = { p: STRINGS[ctx.lang], t: CHAT[ctx.lang] }
  const issues = list(data.issues) ? data.issues : []
  return (
    <Shell kicker title={t.cards.issues.title}>
      {issues.length === 0 ? (
        <p className="m-0 text-fg-muted">{t.cards.issues.none}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
          {issues.map((i, n) => (
            <li key={`${i.code}:${i.ref}:${n}`} className="flex flex-wrap items-center gap-x-2">
              <Badge tone={SEVERITY_TONE[i.severity] ?? 'muted'}>
                {t.cards.issues[i.severity] ?? ''}
              </Badge>
              <span>{p.issue[i.code as keyof Strings['issue']] ?? i.code}</span>
              {i.ref && <b className="font-semibold">{i.ref}</b>}
            </li>
          ))}
        </ul>
      )}
    </Shell>
  )
}

/**
 * A source card under an answer: what the facts in the text came from. A kind this build does not
 * know (a v1 card in an old chat) shows nothing rather than a guess.
 */
export function SourceCardView({ card, ...ctx }: { card: SourceCard } & CardContext) {
  const t = CHAT[ctx.lang]
  switch (card.kind) {
    case 'course':
    case 'locked':
      return <CourseCardView data={card.data} locked={card.kind === 'locked'} ctx={ctx} />
    case 'record':
      return <RecordCardView data={card.data} t={t} />
    case 'electives':
      return <ElectivesCardView data={card.data} ctx={ctx} />
    case 'sections':
      return <SectionsCardView data={card.data} ctx={ctx} />
    case 'alternatives':
      return <AlternativesCardView data={card.data} ctx={ctx} />
    case 'checklist':
      return <ChecklistCardView data={card.data} ctx={ctx} />
    case 'issues':
      return <IssuesCardView data={card.data} ctx={ctx} />
    default:
      return null
  }
}
