import { useState } from 'react'

import { Icon } from '@/components/icons/Icon'
import { Button } from '@/components/ui/primitives'

import { Week } from './Week'
import { rowTime, weekFacts, wishLayout } from './sampleWeek'

function Wish({
  on,
  onChange,
  children,
}: {
  on: boolean
  onChange: (on: boolean) => void
  children: string
}) {
  return (
    <Button
      role="switch"
      aria-checked={on}
      size="lg"
      variant={on ? 'primary' : 'secondary'}
      onClick={() => onChange(!on)}
    >
      {on && <Icon name="check" size={16} />}
      {children}
    </Button>
  )
}

/** Two wishes the visitor can switch; the sample week rearranges and its numbers follow. */
export function Playground() {
  const [freeFriday, setFreeFriday] = useState(false)
  const [lateStart, setLateStart] = useState(false)
  const layout = wishLayout(freeFriday, lateStart)
  const facts = weekFacts(layout)
  const numbers = [
    { label: 'days on campus', value: String(facts.days) },
    { label: 'first class', value: rowTime(facts.firstRow) },
    { label: 'free periods between classes', value: String(facts.gaps) },
  ]

  return (
    <section id="try" className="scroll-mt-20 border-y border-line-2 bg-bg">
      <div className="mx-auto grid max-w-[1200px] items-center gap-10 px-4 py-16 sm:px-6 sm:py-24 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-x-14">
        <div className="flex flex-col gap-6">
          <h2 className="font-landing text-[22px] leading-[1.18] font-medium tracking-[-0.03em] sm:text-[30px]">
            Now you try
          </h2>
          <p className="max-w-[32rem] text-fg-2 sm:text-[17px]">
            Switch a wish on and the same eight classes find new slots. In BYTAN you type a wish or
            tap it, and every variant it offers is free of conflicts.
          </p>
          <div className="flex flex-wrap gap-2.5">
            <Wish on={freeFriday} onChange={setFreeFriday}>
              Keep Friday free
            </Wish>
            <Wish on={lateStart} onChange={setLateStart}>
              Nothing before 10:30
            </Wish>
          </div>
          <div aria-hidden="true" className="grid grid-cols-3 gap-4 border-t border-line pt-6">
            {numbers.map((n) => (
              <div key={n.label} className="flex flex-col gap-1">
                <b
                  key={n.value}
                  className="anim-swap origin-left font-landing text-[26px] leading-none font-medium tracking-[-0.03em] sm:text-[34px]"
                >
                  {n.value}
                </b>
                <span className="text-[13px] text-fg-muted sm:text-sm">{n.label}</span>
              </div>
            ))}
          </div>
          <p aria-live="polite" className="sr-only">
            {numbers.map((n) => `${n.value} ${n.label}`).join(', ')}
          </p>
        </div>
        <div aria-hidden="true" className="rounded-2xl border border-line bg-surface p-3 sm:p-5">
          <Week layout={layout} />
        </div>
      </div>
    </section>
  )
}
