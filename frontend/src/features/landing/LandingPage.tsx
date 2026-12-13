import { Icon } from '@/components/icons/Icon'
import { CHECK_PATH, LOOP_PATH, MARK_VIEW_BOX, WAVE_PATH } from '@/features/boot-intro/markPaths'
import { cn } from '@/lib/cn'

import { Nav } from './Nav'
import { Playground } from './Playground'
import { FOCUS, StartLink } from './StartLink'
import { Story } from './Story'

const PROMISES = [
  'No automatic registration',
  'The same rules give the same answer every time',
  'No personal data in AI prompts',
]

const FAQ = [
  {
    q: 'Does BYTAN register me for courses?',
    a: 'No. It builds and saves a plan. You enroll in the SDU portal yourself.',
  },
  {
    q: 'Where does my data come from?',
    a: 'From your own SDU account. You sign in with SDU Platform and BYTAN reads your study plan and transcript.',
  },
  {
    q: 'Can the AI get eligibility wrong?',
    a: 'Eligibility, prerequisites and conflicts are computed by fixed rules. The assistant explains the result; it does not decide it.',
  },
  { q: 'Which languages does it speak?', a: 'English, Russian and Kazakh.' },
]

const HEADING =
  'font-landing text-[22px] leading-[1.18] font-medium tracking-[-0.03em] sm:text-[30px]'

export function LandingPage() {
  return (
    <div className="leading-[1.6] bg-surface text-fg">
      <Nav />

      <main>
        <Story />
        <Playground />

        <section className="mx-auto grid max-w-[1200px] gap-8 px-4 py-16 sm:px-6 sm:py-24 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-x-14">
          <h2 className={HEADING}>Fixed rules decide. The assistant explains.</h2>
          <div className="flex flex-col gap-6">
            <p className="max-w-[34rem] text-fg-2 sm:text-[17px]">
              Whether you can take a course and whether two sections conflict is computed by rules
              you can check. A language model never guesses it, and BYTAN never submits a
              registration for you.
            </p>
            <ul className="m-0 flex list-none flex-col gap-3 p-0">
              {PROMISES.map((promise) => (
                <li key={promise} className="flex items-center gap-2.5 font-medium">
                  <Icon name="check" size={18} className="text-success" />
                  {promise}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section
          id="faq"
          className="mx-auto flex max-w-[800px] scroll-mt-24 flex-col gap-6 px-4 pb-16 sm:px-6 sm:pb-24"
        >
          <h2 className={HEADING}>Questions</h2>
          <div className="flex flex-col border-t border-line">
            {FAQ.map((item) => (
              <details key={item.q} className="group border-b border-line py-[18px]">
                <summary
                  className={cn(
                    'flex cursor-pointer list-none items-center justify-between gap-4 rounded-md text-[15px] font-medium focus-visible:outline-accent sm:text-[17px] [&::-webkit-details-marker]:hidden',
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

        <section className="scroll-scene bg-brand text-intro-fg">
          <div className="mx-auto flex min-h-[70svh] max-w-[1200px] flex-col items-center justify-center gap-7 px-4 py-20 text-center sm:px-6">
            <svg viewBox={MARK_VIEW_BOX} aria-hidden="true" className="h-20 w-auto sm:h-28">
              <g className="scroll-draw fill-intro-mark">
                <path d={LOOP_PATH} />
                <path d={WAVE_PATH} />
              </g>
              <path className="scroll-pop fill-intro-check" d={CHECK_PATH} />
            </svg>
            <h2 className="font-landing text-[28px] leading-[1.08] font-semibold tracking-[-0.04em] sm:text-[48px]">
              Ready for registration week?
            </h2>
            <StartLink onDark />
            <p className="text-sm text-intro-line">Sign in with your SDU Platform account</p>
          </div>
        </section>
      </main>

      <footer className="bg-brand text-intro-line">
        <div className="mx-auto flex max-w-[1200px] flex-wrap justify-between gap-4 border-t border-intro-line/20 px-4 py-7 text-sm sm:px-6">
          <span>Intelligent Course Registration Assistant, INF 451 course project, team BYTAN</span>
          <span>Not affiliated with the SDU registration portal</span>
        </div>
      </footer>
    </div>
  )
}
