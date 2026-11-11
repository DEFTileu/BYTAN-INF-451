import { Fragment } from 'react'

import { Icon } from '@/components/icons/Icon'
import { cn } from '@/lib/cn'
import { toneOf, toneVars } from '@/lib/tone'
import type { Card } from '@/api/types'
import { cardSurface, type CardActions } from './shared'

type Data = Extract<Card, { kind: 'locked' }>['data']

export function LockedCard({ data, plan }: { data: Data } & CardActions) {
  const blocker = data.chain.find((s) => s.code !== data.code && s.state !== 'passed')
  const headline = blocker
    ? `${data.code} needs ${blocker.code}, which you haven't passed yet`
    : `${data.code} is locked`

  return (
    <div className={cn(cardSurface, 'flex flex-col gap-4 p-5')}>
      <div className="flex items-center gap-2">
        <Icon name="lock" size={16} className="text-warning" />
        <b>{headline}</b>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-[13px]">
        {data.chain.map((step, i) => {
          const tone = toneVars(toneOf(step.code, plan))
          return (
            <Fragment key={step.code}>
              {i > 0 && <Icon name="arrow" size={16} className="text-fg-faint" />}
              {step.state === 'passed' && (
                <span className="rounded-[10px] border border-line bg-surface px-3 py-2">
                  <b className="inline">{step.code}</b> passed{step.grade ? ` · ${step.grade}` : ''}
                </span>
              )}
              {step.state === 'planned' && (
                <span
                  className="rounded-[10px] border-[1.5px] border-dashed px-3 py-2"
                  style={{ borderColor: tone.stripe, color: tone.ink }}
                >
                  <b className="inline">{step.code}</b> in this plan
                </span>
              )}
              {step.state === 'locked' && (
                <span className="rounded-[10px] bg-muted px-3 py-2 text-fg-muted">
                  <b className="inline">{step.code}</b>{' '}
                  {step.code === data.code ? 'next semester' : 'not yet'}
                </span>
              )}
            </Fragment>
          )
        })}
      </div>
    </div>
  )
}
