import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'

import { BrandMark } from '@/components/ui/BrandMark'
import { Icon } from '@/components/icons/Icon'
import { Button, IconButton } from '@/components/ui/primitives'
import type { Lang } from '@/features/plan/types'
import { keepFocusInside } from '@/lib/keepFocusInside'
import { TOUR } from './strings'

const GAP = 12
const MARGIN = 12

/** The visible element for a step; the collapsed sidebar keeps an inert copy of each control. */
function findTarget(name: string | undefined): HTMLElement | null {
  if (!name) return null
  const all = document.querySelectorAll<HTMLElement>(`[data-tour="${name}"], #${name}`)
  return [...all].find((el) => !el.closest('[inert]') && el.getClientRects().length > 0) ?? null
}

interface Place {
  hole: DOMRect | null
  top: number
  left: number
}

function place(hole: DOMRect | null, card: { width: number; height: number }): Place {
  const vw = window.innerWidth
  const vh = window.innerHeight
  const clampX = (x: number) => Math.min(Math.max(x, MARGIN), vw - card.width - MARGIN)
  const clampY = (y: number) => Math.min(Math.max(y, MARGIN), vh - card.height - MARGIN)
  if (!hole)
    return { hole, top: clampY((vh - card.height) / 2), left: clampX((vw - card.width) / 2) }
  // A narrow target (the sidebar) takes the card beside it; a wide one (the composer) above or below.
  if (hole.width < 360 && hole.right + GAP + card.width + MARGIN <= vw)
    return { hole, top: clampY(hole.top), left: hole.right + GAP }
  if (hole.bottom + GAP + card.height + MARGIN <= vh)
    return { hole, top: hole.bottom + GAP, left: clampX(hole.left) }
  return { hole, top: clampY(hole.top - GAP - card.height), left: clampX(hole.left) }
}

export function OnboardingTour({ lang, onClose }: { lang: Lang; onClose: () => void }) {
  const t = TOUR[lang]
  const [index, setIndex] = useState(0)
  const [where, setWhere] = useState<Place | null>(null)
  const card = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const step = t.steps[index]
  const last = index === t.steps.length - 1

  useLayoutEffect(() => {
    const target = findTarget(step?.target)
    target?.scrollIntoView({ block: 'nearest' })
    const measure = () => {
      const box = card.current
      if (!box) return
      const rect = findTarget(step?.target)?.getBoundingClientRect() ?? null
      setWhere(place(rect, { width: box.offsetWidth, height: box.offsetHeight }))
    }
    measure()
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    return () => {
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
    }
  }, [step])

  useEffect(() => card.current?.querySelector<HTMLElement>('[data-primary]')?.focus(), [index])

  if (!step) return null
  const hole = where?.hole
  return (
    <div className="fixed inset-0 z-50">
      {hole ? (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed rounded-xl transition-all duration-200"
          style={{
            top: hole.top - 6,
            left: hole.left - 6,
            width: hole.width + 12,
            height: hole.height + 12,
            boxShadow: '0 0 0 9999px rgb(10 4 24 / 0.6)',
          }}
        />
      ) : (
        <div aria-hidden="true" className="anim-fade fixed inset-0 bg-[rgb(10_4_24/0.6)]" />
      )}
      <div
        ref={card}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose()
          else if (e.key === 'Tab' && card.current) keepFocusInside(e, card.current)
        }}
        className="fixed flex w-[min(340px,calc(100vw-24px))] flex-col gap-3 rounded-2xl border border-line bg-surface p-5 text-fg shadow-xl"
        // Hidden for the first frame, until it has been measured and placed.
        style={{
          top: where?.top ?? 0,
          left: where?.left ?? 0,
          visibility: where ? 'visible' : 'hidden',
        }}
      >
        <IconButton label={t.close} size={36} onClick={onClose} className="absolute top-2 right-2">
          <Icon name="close" size={16} />
        </IconButton>
        {!step.target && index === 0 && (
          <span className="flex h-12 w-12 items-center justify-center rounded-[14px] bg-brand">
            <BrandMark className="h-8" />
          </span>
        )}
        <h2 id={titleId} className="pr-8 font-display text-lg leading-snug font-medium">
          {step.title}
        </h2>
        <p className="text-sm text-fg-muted">{step.body}</p>
        {step.terms && (
          <dl className="flex flex-col gap-1.5 text-sm">
            {step.terms.map(([term, meaning]) => (
              <div key={term}>
                <dt className="inline font-medium">{term}</dt>
                <dd className="inline text-fg-muted"> — {meaning}</dd>
              </div>
            ))}
          </dl>
        )}
        <div className="mt-1 flex items-center gap-2">
          <span className="mr-auto text-xs text-fg-subtle">
            {t.count(index + 1, t.steps.length)}
          </span>
          {index > 0 && (
            <Button size="sm" onClick={() => setIndex(index - 1)}>
              {t.back}
            </Button>
          )}
          <Button
            data-primary
            size="sm"
            variant="primary"
            onClick={() => (last ? onClose() : setIndex(index + 1))}
          >
            {last ? t.done : t.next}
          </Button>
        </div>
      </div>
    </div>
  )
}
