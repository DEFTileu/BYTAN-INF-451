import { useEffect, useRef, useState, type RefObject } from 'react'

import { Icon, type IconName } from '@/components/icons/Icon'
import { BrandMark } from '@/components/ui/BrandMark'
import { useMediaQuery } from '@/features/workspace/useMediaQuery'
import { cn } from '@/lib/cn'

import { FOCUS, StartLink } from './StartLink'
import { Week } from './Week'
import { storyLayout } from './sampleWeek'

type Line =
  | { from: 'you'; text: string }
  | {
      from: 'bytan'
      text: string
      rows?: { code: string; title: string; state: string; ok: boolean }[]
    }

const STEPS: { title: string; body?: string; chat?: Line[] }[] = [
  {
    title: 'Registration week, done by hand',
    body: 'You pick sections one by one. Two of them land on the same Tuesday slot, and one course is a grey row with no reason given.',
  },
  {
    title: 'Ask why a course is locked',
    chat: [
      { from: 'you', text: 'Why can’t I take Machine Learning?' },
      {
        from: 'bytan',
        text: 'INF 395 needs MAT 271 Probability, and it is not in your transcript yet.',
        rows: [
          { code: 'MAT 271', title: 'Probability', state: 'Missing', ok: false },
          { code: 'INF 251', title: 'Data Structures', state: 'Passed, B', ok: true },
        ],
      },
      { from: 'you', text: 'Swap it for Probability then.' },
    ],
  },
  {
    title: 'Let it find the clashes',
    chat: [
      { from: 'you', text: 'Build me a timetable without clashes.' },
      {
        from: 'bytan',
        text: 'Databases and Computer Networks both sat on Tuesday at 10:30. I moved the Networks lecture to Thursday. Nothing overlaps now.',
      },
    ],
  },
  {
    title: 'Say what kind of week you want',
    chat: [
      { from: 'you', text: 'Keep Friday free. Nothing before 10:30.' },
      { from: 'bytan', text: 'Done. Friday is empty and every day starts at 10:30 or later.' },
    ],
  },
  {
    title: 'Save it, then register yourself',
    body: 'Compare the variants, save the one you like and export it as an image. Then enroll in the SDU portal on your own. BYTAN never does that step for you.',
  },
]

type Status = { icon: IconName; look: string; text: string }
const PROBLEM = 'bg-danger-bg text-danger-ink'
const SOLVED = 'bg-success-bg text-success'
const BY_HAND: Status = { icon: 'alert', look: PROBLEM, text: 'One clash, one locked course' }
/** What the plan card says under the week at each step, hero first. */
const STATUS: Status[] = [
  BY_HAND,
  BY_HAND,
  { icon: 'alert', look: PROBLEM, text: 'One clash left on Tuesday' },
  { icon: 'check', look: SOLVED, text: 'No clashes' },
  { icon: 'check', look: SOLVED, text: 'No clashes, Friday free, first class 10:30' },
  { icon: 'check', look: 'bg-c1-bg text-c1-ink', text: 'Saved. You enroll in SDU yourself.' },
]

/**
 * The `[data-step]` box under a horizontal line across the viewport, `line` being its distance
 * from the top as a share of the viewport height. While the line is between two boxes the step
 * keeps its last value.
 */
function useActiveStep(container: RefObject<HTMLElement | null>, line: number) {
  const [step, setStep] = useState(0)
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setStep(Number((entry.target as HTMLElement).dataset.step))
        }
      },
      { rootMargin: `-${line}% 0px -${100 - line}% 0px` },
    )
    container.current?.querySelectorAll('[data-step]').forEach((el) => observer.observe(el))
    return () => observer.disconnect()
  }, [container, line])
  return step
}

const REVEAL =
  'translate-y-3 opacity-0 transition-[opacity,translate] duration-500 ease-out group-data-[reached=true]:translate-y-0 group-data-[reached=true]:opacity-100'

function ChatLine({ line, index }: { line: Line; index: number }) {
  const style = { transitionDelay: `${150 + index * 350}ms` }
  if (line.from === 'you') {
    return (
      <p
        style={style}
        className={cn(
          REVEAL,
          'max-w-[85%] self-end rounded-[14px_14px_4px_14px] bg-muted px-3.5 py-2.5',
        )}
      >
        {line.text}
      </p>
    )
  }
  return (
    <div style={style} className={cn(REVEAL, 'flex gap-3')}>
      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand">
        <BrandMark className="h-auto w-[19px]" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2.5 pt-0.5">
        <p>{line.text}</p>
        {line.rows && (
          <ul className="m-0 flex list-none flex-col rounded-[10px] border border-line p-0 text-sm">
            {line.rows.map((row) => (
              <li
                key={row.code}
                className="flex justify-between gap-3 border-b border-line-2 px-3 py-2 last:border-b-0"
              >
                <span>
                  <b className="font-semibold">{row.code}</b> {row.title}
                </span>
                <span className={cn('font-medium', row.ok ? 'text-success' : 'text-danger')}>
                  {row.state}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

function PlanCard({ step }: { step: number }) {
  const status = STATUS[step] ?? BY_HAND
  return (
    <div
      aria-hidden="true"
      className="w-full rounded-2xl border border-line bg-surface p-3 sm:p-5 lg:shadow-[0_24px_64px_rgba(23,20,31,0.18)]"
    >
      <div className="mb-2.5 flex items-baseline justify-between gap-3 sm:mb-4">
        <b className="text-[13px] font-semibold sm:text-[15px]">Fall semester</b>
        <span className="text-[11px] text-fg-muted sm:text-xs">Sample data</span>
      </div>
      <Week layout={storyLayout(step)} />
      <div
        className={cn(
          'mt-2.5 flex min-h-9 items-center rounded-lg px-3 text-xs font-medium transition-colors duration-500 sm:mt-4 sm:text-[13px]',
          status.look,
        )}
      >
        <span key={status.text} className="anim-swap flex items-center gap-2">
          <Icon name={status.icon} size={15} />
          {status.text}
        </span>
      </div>
    </div>
  )
}

/** The hero and the scroll story: a conversation on the left, the week it changes pinned beside it. */
export function Story() {
  const root = useRef<HTMLDivElement>(null)
  // Below the desktop layout the plan card sits above the text, so the text is read lower down.
  const step = useActiveStep(root, useMediaQuery('(min-width: 1024px)') ? 55 : 72)

  return (
    <section id="top" className="relative bg-surface">
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 hidden h-[calc(100svh-3.5rem)] bg-brand lg:block"
      />
      <div
        ref={root}
        className="relative mx-auto grid max-w-[1200px] px-4 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-x-14"
      >
        <div
          data-step={0}
          className="-mx-4 flex flex-col justify-center bg-brand px-4 py-14 text-intro-fg sm:-mx-6 sm:px-6 lg:col-start-1 lg:row-start-1 lg:mx-0 lg:h-[calc(100svh-3.5rem)] lg:bg-transparent lg:px-0 lg:py-0"
        >
          <div className="scroll-exit flex flex-col gap-6">
            <h1 className="font-display text-[44px] leading-[0.98] font-medium tracking-[-0.02em] sm:text-[64px] xl:text-[80px]">
              Registration week, untangled.
            </h1>
            <p className="max-w-[30rem] text-[17px] text-intro-line sm:text-[19px]">
              BYTAN reads your SDU record, explains why a course is locked and builds a timetable
              with no clashes. You register in the SDU portal yourself.
            </p>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
              <StartLink onDark />
              <a
                href="#how"
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-md font-medium text-intro-fg focus-visible:outline-intro-check',
                  FOCUS,
                )}
              >
                See how it works
                <span className="anim-bob inline-flex">
                  <Icon name="chevron" size={18} className="rotate-90" />
                </span>
              </a>
            </div>
            <p className="text-sm text-intro-line">Sign in with your SDU Platform account</p>
          </div>
        </div>

        {/* Pinned below the desktop layout only when the screen is tall enough to leave room for the text. */}
        <div className="top-14 z-10 -mx-4 border-b border-line-2 bg-surface px-4 py-3 sm:-mx-6 sm:px-6 max-sm:[@media(min-height:640px)]:sticky sm:max-lg:[@media(min-height:760px)]:sticky lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:mx-0 lg:border-0 lg:bg-transparent lg:p-0">
          <div className="lg:sticky lg:top-14 lg:flex lg:h-[calc(100svh-3.5rem)] lg:items-center">
            <PlanCard step={step} />
          </div>
        </div>

        <div
          id="how"
          className="flex scroll-mt-[26rem] flex-col pt-10 lg:col-start-1 lg:row-start-2 lg:scroll-mt-14 lg:pt-24"
        >
          {STEPS.map((item, index) => {
            const n = index + 1
            return (
              <article
                key={item.title}
                data-step={n}
                data-reached={step >= n}
                className={cn(
                  'group flex flex-col gap-5',
                  n === STEPS.length ? 'pb-[30svh]' : 'pb-[42svh] lg:pb-[58svh]',
                )}
              >
                <h2 className="font-display text-[26px] leading-[1.12] font-medium sm:text-[38px]">
                  {item.title}
                </h2>
                {item.body && (
                  <p className={cn(REVEAL, 'max-w-[32rem] text-fg-2 sm:text-[17px]')}>
                    {item.body}
                  </p>
                )}
                {item.chat && (
                  <div className="flex max-w-[32rem] flex-col gap-3.5">
                    {item.chat.map((line, i) => (
                      <ChatLine key={line.text} line={line} index={i} />
                    ))}
                  </div>
                )}
                {n === STEPS.length && (
                  <div>
                    <StartLink />
                  </div>
                )}
              </article>
            )
          })}
        </div>
      </div>
    </section>
  )
}
