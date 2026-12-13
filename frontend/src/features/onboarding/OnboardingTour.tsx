import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'

import { BrandMark } from '@/components/ui/BrandMark'
import { Icon } from '@/components/icons/Icon'
import { Button, IconButton } from '@/components/ui/primitives'
import type { Lang } from '@/features/plan/types'
import { keepFocusInside } from '@/lib/keepFocusInside'
import { findTarget } from './findTarget'
import { TOUR, type TourStep } from './strings'

const GAP = 12
const MARGIN = 12

interface Place {
  hole: DOMRect | null
  top: number
  left: number
}

function place(hole: DOMRect | null, card: { width: number; height: number }): Place {
  const vw = window.innerWidth
  const vh = window.innerHeight
  const clampX = (x: number) => Math.max(MARGIN, Math.min(x, vw - card.width - MARGIN))
  const clampY = (y: number) => Math.max(MARGIN, Math.min(y, vh - card.height - MARGIN))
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
  const [steps, setSteps] = useState<TourStep[]>([])
  const [index, setIndex] = useState(0)
  const [where, setWhere] = useState<Place | null>(null)
  const card = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const step = steps[index]
  const last = index === steps.length - 1

  // After the page has committed, so the targets are in the DOM to be checked.
  useLayoutEffect(() => {
    setSteps(t.steps.filter((s) => !s.optional || findTarget(s.target)))
    setIndex(0)
  }, [t])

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
    // The plan pane can still be loading or resizing under its step.
    const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    if (target) watch?.observe(target)
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    return () => {
      watch?.disconnect()
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
    }
  }, [step])

  useEffect(() => card.current?.querySelector<HTMLElement>('[data-primary]')?.focus(), [step])

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      opener?.focus()
    }
  }, [onClose])

  if (!step) return null
  const hole = where?.hole
  return (
    <div
      className="fixed inset-0 z-50"
      // A click on the dimmed page must not take focus out of the card.
      onMouseDown={(e) => {
        if (!card.current?.contains(e.target as Node)) e.preventDefault()
      }}
    >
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
        tabIndex={-1}
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={(e) => {
          if (e.key === 'Tab' && card.current) keepFocusInside(e, card.current)
        }}
        className="fixed flex max-h-[calc(100dvh-24px)] w-[min(340px,calc(100vw-24px))] flex-col gap-3 overflow-y-auto rounded-2xl border border-line bg-surface p-5 text-fg shadow-xl"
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
        {index === 0 && (
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] bg-brand">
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
          <span className="mr-auto text-xs text-fg-subtle">{t.count(index + 1, steps.length)}</span>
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
