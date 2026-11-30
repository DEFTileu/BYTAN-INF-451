import { BrandMark } from '@/components/ui/BrandMark'
import { cn } from '@/lib/cn'

import { frame, type Step } from './storySteps'

/** One step of the story as it plays: the question being typed, then the reply arriving. */
export function StepPanel({ step, tick }: { step: Step; tick: number }) {
  const at = frame(step, tick)
  const asking = step.you !== undefined && at.typed < step.you.length

  return (
    <div aria-hidden="true" className="flex flex-col gap-4 sm:gap-5">
      <h2
        key={step.title}
        className="anim-rise font-landing text-[20px] leading-[1.18] font-medium tracking-[-0.03em] sm:text-[30px]"
      >
        {step.title}
      </h2>
      {step.body && tick > 0 && (
        <p className="anim-rise max-w-[32rem] text-fg-2 sm:text-[17px]">{step.body}</p>
      )}
      {step.you && at.typed > 0 && (
        <div className="flex max-w-[32rem] flex-col gap-3.5">
          <p className="max-w-[85%] self-end rounded-[14px_14px_4px_14px] bg-muted px-3.5 py-2.5">
            {step.you.slice(0, at.typed)}
            {asking && <span className="anim-caret" />}
          </p>
          {!asking && (
            <div className="anim-rise flex gap-3">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand">
                <BrandMark className="h-auto w-[19px]" />
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-2.5 pt-0.5">
                {at.thinking ? (
                  <span className="flex h-6 items-center gap-1">
                    {[0, 160, 320].map((delay) => (
                      <i
                        key={delay}
                        style={{ animationDelay: `${delay}ms` }}
                        className="anim-bob h-1.5 w-1.5 rounded-full bg-fg-faint"
                      />
                    ))}
                  </span>
                ) : (
                  <p>
                    {step.bytan
                      ?.split(' ')
                      .slice(0, at.words)
                      .map((word, i) => (
                        <span key={i} className="anim-word">
                          {word}{' '}
                        </span>
                      ))}
                  </p>
                )}
                {step.rows && at.answered && (
                  // Left out on a short phone, where the pinned week leaves too little room.
                  <ul className="anim-rise m-0 flex list-none flex-col rounded-[10px] border border-line p-0 text-sm max-sm:[@media(max-height:739px)]:hidden">
                    {step.rows.map((row) => (
                      <li
                        key={row.code}
                        className="flex justify-between gap-3 border-b border-line-2 px-3 py-2 last:border-b-0"
                      >
                        <span>
                          <b className="font-semibold">{row.code}</b> {row.title}
                        </span>
                        <span
                          className={cn('font-medium', row.ok ? 'text-success' : 'text-danger')}
                        >
                          {row.state}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
