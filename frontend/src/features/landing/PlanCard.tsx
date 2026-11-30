import { memo } from 'react'

import { Icon } from '@/components/icons/Icon'
import { cn } from '@/lib/cn'

import { Week } from './Week'
import { storyLayout } from './sampleWeek'
import { BY_HAND, STEPS } from './storySteps'

/** The sample week after `played` steps of the story, with the status line under it. */
export const PlanCard = memo(function PlanCard({ played }: { played: number }) {
  const status = STEPS[played - 1]?.status ?? BY_HAND
  return (
    <div
      aria-hidden="true"
      className="w-full rounded-2xl border border-line bg-surface p-3 text-fg sm:p-5 lg:shadow-[0_24px_64px_rgba(23,20,31,0.18)]"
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
