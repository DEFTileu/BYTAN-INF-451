import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from 'react'

import { cn } from '@/lib/cn'

/** One arrow press; Shift makes it a big step. */
const STEP = 16
const BIG_STEP = 64

/**
 * A vertical drag handle between two panes — a `separator` in the WAI-ARIA sense, so it is
 * focusable and resizable from the keyboard, not only by dragging.
 *
 * It owns no size: the caller holds it (`useStoredSize`) and turns it into layout. Every drag and
 * key step starts from `measure()` — the pane's *rendered* width — not from the stored value: a
 * pane still on its CSS default is a fraction, not a pixel value, and a stored width the CSS has
 * since capped (the window narrowed) would otherwise leave the handle dead until the pointer had
 * travelled back across the difference.
 *
 * ArrowLeft/ArrowRight nudge by 16px (64px with Shift), Home/End jump to the bounds, and Enter or a
 * double-click hands the pane back to its default.
 */
export function ResizeHandle({
  label,
  controls,
  value,
  min,
  max,
  measure,
  onResize,
  onReset,
  className,
  style,
}: {
  label: string
  /** Id of the pane this resizes, for `aria-controls`. */
  controls?: string
  /** The size the caller holds, or `null` while the pane is on its CSS default. */
  value: number | null
  min: number
  /** A function when the ceiling depends on the container, which only the DOM knows. */
  max: number | (() => number)
  measure: () => number
  onResize: (size: number) => void
  onReset: () => void
  className?: string
  style?: CSSProperties
}) {
  const drag = useRef<{ startX: number; startSize: number } | null>(null)
  // What a screen reader hears before the first resize, when there is no stored value to report.
  const [measured, setMeasured] = useState<number | null>(null)

  // A drag that ends by unmount (the viewport crossing 1024px hides the handle) never gets its
  // pointerup; without this, <html> would keep the resize cursor and no-select for the whole app.
  useEffect(
    () => () => {
      if (drag.current) delete document.documentElement.dataset.resizing
    },
    [],
  )

  function clamp(size: number) {
    const ceiling = typeof max === 'function' ? max() : max
    return Math.round(Math.min(Math.max(size, min), Math.max(min, ceiling)))
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return
    event.preventDefault()
    // Optional-called: jsdom has no pointer capture. Every browser BYTAN targets does.
    event.currentTarget.setPointerCapture?.(event.pointerId)
    drag.current = { startX: event.clientX, startSize: measure() }
    // Held for the whole drag, so the cursor does not flicker and text is not selected as the
    // pointer crosses the panes.
    document.documentElement.dataset.resizing = 'true'
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return
    onResize(clamp(drag.current.startSize + event.clientX - drag.current.startX))
  }

  function endDrag(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return
    drag.current = null
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    delete document.documentElement.dataset.resizing
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const current = measure()
    const step = event.shiftKey ? BIG_STEP : STEP
    let next: number | null = null
    if (event.key === 'ArrowLeft') next = current - step
    else if (event.key === 'ArrowRight') next = current + step
    else if (event.key === 'Home') next = min
    else if (event.key === 'End') next = typeof max === 'function' ? max() : max
    else if (event.key === 'Enter') {
      event.preventDefault()
      onReset()
      return
    }
    if (next === null) return
    event.preventDefault()
    onResize(clamp(next))
  }

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-controls={controls}
      aria-valuenow={value ?? measured ?? undefined}
      aria-valuemin={min}
      aria-valuemax={typeof max === 'number' ? max : undefined}
      tabIndex={0}
      title="Drag to resize · double-click to reset"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onLostPointerCapture={endDrag}
      onFocus={() => setMeasured(Math.round(measure()))}
      onDoubleClick={onReset}
      onKeyDown={handleKeyDown}
      style={style}
      className={cn(
        // A 12px hit area around a 2px line: easy to grab, quiet until you reach for it. The line
        // at full opacity *is* the focus indicator, which is why the default outline is dropped.
        'group absolute inset-y-0 z-10 flex w-3 cursor-col-resize touch-none justify-center outline-none',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="my-6 w-0.5 rounded-full bg-[var(--color-primary)] opacity-0 transition-opacity duration-150 ease-fluid group-hover:opacity-60 group-focus-visible:opacity-100 group-active:opacity-100"
      />
    </div>
  )
}
