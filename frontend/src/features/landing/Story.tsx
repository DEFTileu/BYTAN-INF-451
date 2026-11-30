import { memo, type CSSProperties } from 'react'

import { Icon } from '@/components/icons/Icon'
import { useMediaQuery } from '@/features/workspace/useMediaQuery'
import { cn } from '@/lib/cn'

import { FOCUS, StartLink } from './StartLink'
import { StepPanel } from './StepPanel'
import { Week } from './Week'
import { storyLayout } from './sampleWeek'
import { BY_HAND, STEPS, frame, stepAt, stepEnd } from './storySteps'
import { useCrossing } from './useCrossing'
import { usePlayback } from './usePlayback'

/** The last tick of each step, the hero first: it has nothing to play. */
const ENDS = [0, ...STEPS.map(stepEnd)]

// Both are memoised: the playback re-renders the story on every tick, and neither changes with it.

/** The sample week after `played` steps of the story. */
const PlanCard = memo(function PlanCard({ played }: { played: number }) {
  const status = STEPS[played - 1]?.status ?? BY_HAND
  return (
    <div
      aria-hidden="true"
      className="w-full rounded-2xl border border-line bg-surface p-3 sm:p-5 lg:shadow-[0_24px_64px_rgba(23,20,31,0.18)]"
    >
      <div className="mb-4 hidden items-baseline justify-between gap-3 sm:flex">
        <b className="text-[13px] font-semibold sm:text-[15px]">Fall semester</b>
        <span className="text-[11px] text-fg-muted sm:text-xs">Sample data</span>
      </div>
      <Week layout={storyLayout(played)} />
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
})

// A coil whose loops shrink until the line runs straight: x = a·θ − b·sin θ, y = −b·cos θ, with
// b fading to nothing. It loops while b·dθ outruns a.
const COIL = Array.from({ length: 321 }, (_, i) => {
  const t = i / 320
  const theta = t * Math.PI * 18
  const b = 38 * Math.max(0, 1 - t / 0.8) ** 1.4
  return `${(40 + t * 500 - b * Math.sin(theta)).toFixed(1)},${(50 - b * Math.cos(theta)).toFixed(1)}`
}).join(' ')

/** Where each letter of "untangled." starts before it settles: x, y in px and a turn in degrees. */
const TANGLE = [
  [-14, 18, -24],
  [10, -22, 16],
  [-8, 14, 30],
  [16, 10, -18],
  [-12, -16, 22],
  [8, 20, -28],
  [-16, -8, 14],
  [12, -18, -20],
  [-6, 16, 26],
  [10, -10, -14],
]

const after = (ms: number): CSSProperties => ({ animationDelay: `${ms}ms` })

const Headline = memo(function Headline() {
  return (
    <h1
      aria-label="Registration week, untangled."
      className="font-landing text-(length:--hero-fs) leading-none font-semibold tracking-[-0.04em] [word-spacing:0.14em] lg:w-[calc(205%+3.5rem)]"
    >
      <span aria-hidden="true" className="hero-rise block lg:whitespace-nowrap">
        Registration week,
      </span>
      <span aria-hidden="true" className="flex flex-wrap items-center gap-x-[0.25em]">
        <span className="whitespace-nowrap">
          {[...'untangled.'].map((letter, i) => {
            const [x, y, turn] = TANGLE[i] ?? [0, 0, 0]
            return (
              <span
                key={i}
                className="hero-letter"
                style={
                  {
                    '--tx': `${x}px`,
                    '--ty': `${y}px`,
                    '--tr': `${turn}deg`,
                    ...after(350 + i * 45),
                  } as CSSProperties
                }
              >
                {letter}
              </span>
            )
          })}
        </span>
        <svg
          viewBox="0 0 600 100"
          preserveAspectRatio="xMinYMid meet"
          fill="none"
          strokeWidth={8}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-[0.9em] min-w-[220px] flex-1 [filter:drop-shadow(0_0_10px_var(--color-intro-glow))]"
        >
          <polyline
            points={COIL}
            pathLength={1}
            style={after(700)}
            className="hero-coil stroke-intro-tip-mid"
          />
          <polyline
            points="552,52 568,68 596,30"
            style={after(2300)}
            className="hero-pop stroke-intro-check"
          />
        </svg>
      </span>
    </h1>
  )
})

function Backdrop({ className }: { className: string }) {
  return (
    <div aria-hidden="true" className={cn('absolute overflow-hidden bg-brand', className)}>
      <div className="hero-glow absolute -inset-[10%]" />
      <div className="hero-grid absolute inset-0" />
    </div>
  )
}

/** The hero and the scroll story: a conversation on the left, the week it changes pinned beside it. */
export function Story() {
  // Below the desktop layout the plan card sits above the text, so the text is read lower down.
  const line = useMediaQuery('(min-width: 1024px)') ? 55 : 72
  const target = Number(useCrossing('[data-step]', line)?.dataset.step ?? 0)
  const at = usePlayback(target, ENDS, useMediaQuery('(prefers-reduced-motion: reduce)'))
  // The hero shows the first step's title waiting; nothing of it has played yet.
  const playing = stepAt(at.step)
  const tick = at.step === 0 ? 0 : at.tick
  const finished = frame(playing, tick).done

  return (
    <section id="top" className="boot-wait relative bg-surface">
      <Backdrop className="inset-x-0 top-0 hidden h-svh lg:block" />
      <div className="relative mx-auto grid max-w-[1200px] px-4 [--hero-fs:clamp(2.125rem,10.2vw,4rem)] sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-x-14 lg:[--hero-fs:clamp(3.5rem,7.1vw,5.5rem)]">
        <div
          data-step={0}
          className="relative isolate flex min-h-svh flex-col justify-center pt-24 pb-10 text-intro-fg lg:col-start-1 lg:row-start-1 lg:h-svh lg:justify-start lg:pt-32 lg:pb-0"
        >
          {/* Below the desktop layout the hero grows with its text, so its backdrop has to as well. */}
          <Backdrop className="-inset-x-4 inset-y-0 -z-10 sm:-inset-x-6 lg:hidden" />
          <div className="scroll-exit flex flex-col">
            <Headline />
            <div className="mt-8 flex flex-col gap-6 lg:mt-10 lg:max-w-[30rem]">
              <p
                style={after(450)}
                className="hero-rise text-[17px] text-intro-line sm:text-[19px]"
              >
                BYTAN reads your SDU record, explains why a course is locked and builds a timetable
                with no clashes. You register in the SDU portal yourself.
              </p>
              <div
                style={after(550)}
                className="hero-rise flex flex-wrap items-center gap-x-6 gap-y-4"
              >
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
              <p style={after(650)} className="hero-rise text-sm text-intro-line">
                Sign in with your SDU Platform account
              </p>
            </div>
          </div>
        </div>

        {/* Pinned below the desktop layout only when the screen is tall enough to leave room for the
            text. The top padding keeps the card clear of the floating nav, and on desktop of the
            headline that runs across both columns. */}
        <div className="top-0 z-10 -mx-4 border-b border-line-2 bg-surface px-4 pt-[4.5rem] pb-3 sm:-mx-6 sm:px-6 max-sm:[@media(min-height:640px)]:sticky sm:max-lg:[@media(min-height:760px)]:sticky lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:mx-0 lg:border-0 lg:bg-transparent lg:px-0 lg:pt-[calc(10.5rem+2*var(--hero-fs))] lg:pb-0">
          <div
            style={after(600)}
            className="hero-rise relative lg:sticky lg:top-[max(5.5rem,calc(50svh-15rem))]"
          >
            <div
              className={cn(
                'absolute -inset-6 -z-10 hidden rounded-[48px] bg-intro-glow/35 blur-3xl transition-opacity duration-700 lg:block',
                target > 0 && 'opacity-0',
              )}
            />
            <div
              className={cn(
                'transition-transform duration-700 ease-out',
                target === 0 && 'lg:[transform:perspective(1400px)_rotateY(-10deg)_rotateX(4deg)]',
              )}
            >
              {/* The week changes only once the reply has finished. */}
              <PlanCard played={finished ? at.step : Math.max(at.step - 1, 0)} />
            </div>
          </div>
        </div>

        {/* Each empty box is one step's worth of scrolling, and a scroll comes to rest on it. The
            panel stays pinned over them and plays the step the visitor has reached. */}
        <div
          id="how"
          className="grid scroll-mt-[50svh] pt-8 lg:col-start-1 lg:row-start-2 lg:scroll-mt-[30svh] lg:pt-16"
        >
          <div className="[grid-area:1/1]">
            {STEPS.map((item, index) => (
              <div
                key={item.title}
                data-step={index + 1}
                className="h-[70svh] snap-start snap-always scroll-mt-[50svh] last:h-svh lg:scroll-mt-[30svh]"
              />
            ))}
          </div>
          <div className="sticky top-20 flex flex-col gap-5 self-start pb-2 [grid-area:1/1] max-sm:[@media(min-height:640px)]:top-[24.5rem] sm:pb-6 sm:max-lg:[@media(min-height:760px)]:top-[31rem] lg:top-[max(5.5rem,calc(50svh-15rem))]">
            <StepPanel step={playing} tick={tick} />
            {at.step === STEPS.length && finished && (
              <div className="anim-rise">
                <StartLink />
              </div>
            )}
          </div>
          <ol className="sr-only">
            {STEPS.map((item) => (
              <li key={item.title}>
                <h2>{item.title}</h2>
                {item.body && <p>{item.body}</p>}
                {item.you && <p>Student: {item.you}</p>}
                {item.bytan && <p>BYTAN: {item.bytan}</p>}
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  )
}
