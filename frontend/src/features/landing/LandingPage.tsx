import { Link } from 'react-router-dom'

import { Icon, type IconName } from '@/components/icons/Icon'
import { BrandMark } from '@/components/ui/BrandMark'
import { cn } from '@/lib/cn'
import { LOGIN_PATH } from '@/routes/paths'

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'
const SECTION = 'mx-auto flex max-w-[1200px] flex-col px-4 sm:px-6'

const NAV = [
  { href: '#how', label: 'How it works' },
  { href: '#features', label: 'Features' },
  { href: '#faq', label: 'FAQ' },
]

const STEPS = [
  {
    title: 'Bring your record',
    body: 'Sign in with SDU and BYTAN reads your study plan, transcript and credit limit.',
  },
  {
    title: 'Tell it what you want',
    body: 'Ask in plain words: a free Friday, a retake, no 9 a.m. classes. It asks back when it needs a choice.',
  },
  {
    title: 'Register with confidence',
    body: 'Pick a conflict-free variant, save it, then enroll in the SDU portal yourself.',
  },
]

const FEATURES: { icon: IconName; title: string; body: string }[] = [
  {
    icon: 'lock',
    title: 'Locked courses, explained',
    body: 'See exactly which prerequisite is missing instead of a grey row in the portal.',
  },
  {
    icon: 'calendar',
    title: 'Conflict-free timetables',
    body: 'Lectures, practices and labs placed so nothing overlaps, with variants to compare.',
  },
  {
    icon: 'tune',
    title: 'Credits kept in check',
    body: 'Your plan is measured against your credit limit as you build it.',
  },
  {
    icon: 'chats',
    title: 'Recommendations with reasons',
    body: 'Electives ranked by your interests and plan, each with a short why.',
  },
]

const PROMISES = [
  'No automatic registration',
  'Rules you can check, every time',
  'No personal data in AI prompts',
]

const FAQ = [
  {
    q: 'Does BYTAN register me for courses?',
    a: 'No. It builds and saves a plan. You enroll in the SDU portal yourself.',
  },
  {
    q: 'Where does my data come from?',
    a: 'From your own SDU account when you sign in with SDU. Without it, BYTAN works on demo data.',
  },
  {
    q: 'Can the AI get eligibility wrong?',
    a: 'Eligibility, prerequisites and conflicts are computed by fixed rules. The assistant explains the result; it does not decide it.',
  },
  { q: 'Which languages does it speak?', a: 'English, Russian and Kazakh.' },
]

// Hero entrance: each block rises 40ms after the one above it.
const rise = (step: number) => ({ style: { animationDelay: `${step * 40}ms` } })

export function LandingPage() {
  return (
    <div className="leading-[1.6] bg-surface text-fg">
      <header className="border-b border-line-2">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <a
            href="#top"
            className={cn('flex items-center gap-2.5 rounded-md text-fg no-underline', FOCUS)}
          >
            <BrandMark data-bi="tMark" className="h-[22px]" />
            <span data-bi="tWord" className="font-display text-xl font-medium">
              BYTAN
            </span>
          </a>
          <nav aria-label="Main" className="hidden items-center gap-x-6 text-[15px] sm:flex">
            {NAV.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className={cn('text-fg-muted hover:text-fg', FOCUS)}
              >
                {item.label}
              </a>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <Link
              to={LOGIN_PATH}
              className={cn(
                'hidden px-3.5 py-2.5 text-[15px] text-fg-muted hover:text-fg sm:inline',
                FOCUS,
              )}
            >
              Sign in
            </Link>
            <Link
              to={LOGIN_PATH}
              className={cn(
                'press inline-flex h-10 items-center rounded-[10px] bg-accent px-4 text-[15px] font-medium text-white hover:bg-accent-hover sm:h-11 sm:px-[18px]',
                FOCUS,
              )}
            >
              Get started
            </Link>
          </div>
        </div>
      </header>

      <main>
        <section
          id="top"
          className="mx-auto grid max-w-[1200px] items-center gap-14 px-4 pt-12 pb-16 sm:px-6 sm:pt-[88px] lg:grid-cols-2"
        >
          <div className="flex min-w-0 flex-col gap-6">
            <h1
              {...rise(0)}
              className="anim-rise font-display text-[32px] leading-[1.05] font-medium tracking-[-0.01em] sm:text-[52px] lg:text-[60px]"
            >
              Plan your SDU semester in one conversation
            </h1>
            <p {...rise(1)} className="anim-rise max-w-[520px] text-base text-fg-2 sm:text-[19px]">
              BYTAN checks what you can take, explains why a course is locked, and builds a
              timetable with no clashes. You stay in charge and register in SDU yourself.
            </p>
            <div {...rise(2)} className="anim-rise flex flex-wrap gap-3">
              <Link
                to={LOGIN_PATH}
                className={cn(
                  'press inline-flex h-[52px] items-center gap-2 rounded-xl bg-accent px-6 font-medium text-white hover:bg-accent-hover',
                  FOCUS,
                )}
              >
                Start planning
                <Icon name="arrow" size={18} />
              </Link>
              <a
                href="#how"
                className={cn(
                  'press inline-flex h-[52px] items-center rounded-xl border border-line-strong px-[22px] font-medium text-fg hover:border-accent-soft',
                  FOCUS,
                )}
              >
                See how it works
              </a>
            </div>
            <p {...rise(2)} className="anim-rise text-sm text-fg-muted">
              Sign in with your SDU Platform account
            </p>
          </div>

          <div
            aria-hidden="true"
            {...rise(3)}
            className="anim-rise min-w-0 rounded-[20px] bg-brand p-5"
          >
            <div className="flex flex-col gap-3.5 rounded-[14px] bg-surface p-5 text-sm">
              <div className="self-end rounded-[14px_14px_4px_14px] bg-muted px-3.5 py-2.5 text-fg">
                Can I take Software Engineering?
              </div>
              <div className="flex gap-3">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand">
                  <BrandMark className="h-auto w-[19px]" />
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-2.5">
                  <span className="text-fg">Yes. You passed both prerequisites.</span>
                  <div className="flex flex-col rounded-[10px] border border-line">
                    <div className="flex justify-between gap-3 border-b border-line-2 px-3 py-2 text-fg">
                      <span>
                        <b className="font-semibold">INF251</b> Data Structures
                      </span>
                      <span className="font-medium text-success">Passed · B</span>
                    </div>
                    <div className="flex justify-between gap-3 px-3 py-2 text-fg">
                      <span>
                        <b className="font-semibold">INF264</b> Databases
                      </span>
                      <span className="font-medium text-success">Passed · A-</span>
                    </div>
                  </div>
                  <div className="grid grid-cols-5 gap-1.5 text-[11px]">
                    <div className="rounded-lg border-l-[3px] border-c2 bg-c2-bg px-1.5 py-2 text-c2-ink">
                      <b className="font-semibold">Mon</b>
                      <br />
                      INF351
                    </div>
                    <div className="rounded-lg border-l-[3px] border-c3 bg-c3-bg px-1.5 py-2 text-c3-ink">
                      <b className="font-semibold">Tue</b>
                      <br />
                      MAT271
                    </div>
                    <div className="rounded-lg border-l-[3px] border-c4 bg-c4-bg px-1.5 py-2 text-c4-ink">
                      <b className="font-semibold">Wed</b>
                      <br />
                      INF372
                    </div>
                    <div className="rounded-lg border-l-[3px] border-c2 bg-c2-bg px-1.5 py-2 text-c2-ink">
                      <b className="font-semibold">Thu</b>
                      <br />
                      INF351
                    </div>
                    <div className="rounded-lg bg-muted px-1.5 py-2 text-fg-muted">
                      <b className="font-semibold">Fri</b>
                      <br />
                      Free
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="how" className="border-y border-line-2 bg-bg">
          <div className={cn(SECTION, 'gap-12 py-16 sm:py-[88px]')}>
            <div className="flex max-w-[640px] flex-col gap-3">
              <h2 className="font-display text-[24px] leading-[1.15] font-medium sm:text-[40px]">
                Three steps to a timetable that works
              </h2>
              <p className="text-fg-2">
                No spreadsheets, no guessing which section clashes with which.
              </p>
            </div>
            <ol className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(260px,100%),1fr))] gap-5 p-0">
              {STEPS.map((step, index) => (
                <li
                  key={step.title}
                  className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-7"
                >
                  <span className="font-display text-[24px] font-medium text-fg-subtle tabular-nums sm:text-[32px]">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <h3 className="text-[17px] font-semibold sm:text-[19px]">{step.title}</h3>
                  <p className="text-fg-2">{step.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="features" className={cn(SECTION, 'gap-12 py-16 sm:py-[88px]')}>
          <h2 className="max-w-[640px] font-display text-[24px] leading-[1.15] font-medium sm:text-[40px]">
            Everything registration week asks of you
          </h2>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(300px,100%),1fr))] gap-x-12 gap-y-10">
            {FEATURES.map((feature) => (
              <div key={feature.title} className="flex gap-4">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line text-fg-2">
                  <Icon name={feature.icon} size={22} />
                </div>
                <div>
                  <h3 className="mb-1.5 text-lg font-semibold">{feature.title}</h3>
                  <p className="text-fg-2">{feature.body}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="px-4 sm:px-6">
          <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-10 rounded-3xl bg-brand px-6 py-12 text-intro-fg sm:px-12">
            <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-3.5">
              <h2 className="font-display text-[24px] leading-[1.2] font-medium sm:text-4xl">
                You make the final call.
              </h2>
              <p className="max-w-[520px] text-intro-line">
                BYTAN never submits a registration for you. Eligibility and conflicts are checked by
                fixed rules, not guessed by AI. The assistant only explains them.
              </p>
            </div>
            <ul className="m-0 flex min-w-0 flex-[0_1_360px] list-none flex-col gap-3 p-0">
              {PROMISES.map((promise) => (
                <li key={promise} className="flex items-center gap-2.5">
                  <Icon name="check" size={18} className="text-intro-check" />
                  {promise}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section
          id="faq"
          className="mx-auto flex max-w-[800px] flex-col gap-6 px-4 py-16 sm:px-6 sm:py-[88px]"
        >
          <h2 className="font-display text-[24px] font-medium sm:text-4xl">Questions</h2>
          <div className="flex flex-col border-t border-line">
            {FAQ.map((item) => (
              <details key={item.q} className="group border-b border-line py-[18px]">
                <summary
                  className={cn(
                    'flex cursor-pointer list-none items-center justify-between gap-4 rounded-md text-[15px] font-medium sm:text-[17px] [&::-webkit-details-marker]:hidden',
                    FOCUS,
                  )}
                >
                  {item.q}
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.5}
                    strokeLinecap="round"
                    aria-hidden="true"
                    className="shrink-0 text-fg-muted transition-transform duration-200 group-open:rotate-45"
                  >
                    <path d="M12 5v14M5 12h14" />
                  </svg>
                </summary>
                <p className="mt-2.5 text-fg-2">{item.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="mx-auto flex max-w-[1200px] flex-col items-center gap-5 px-4 pb-16 text-center sm:px-6 sm:pb-[88px]">
          <h2 className="font-display text-[24px] leading-[1.15] font-medium sm:text-[40px]">
            Ready for registration week?
          </h2>
          <Link
            to={LOGIN_PATH}
            className={cn(
              'press inline-flex h-[52px] items-center rounded-xl bg-accent px-7 font-medium text-white hover:bg-accent-hover',
              FOCUS,
            )}
          >
            Create your account
          </Link>
        </section>
      </main>

      <footer className="border-t border-line-2">
        <div className="mx-auto flex max-w-[1200px] flex-wrap justify-between gap-4 px-4 py-7 text-sm text-fg-muted sm:px-6">
          <span>
            Intelligent Course Registration Assistant · INF 451 course project, team BYTAN
          </span>
          <span>Not affiliated with the SDU registration portal</span>
        </div>
      </footer>
    </div>
  )
}
