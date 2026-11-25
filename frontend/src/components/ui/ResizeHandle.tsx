import { useEffect, useRef } from 'react'

import { cn } from '@/lib/cn'

/**
 * Vertical drag handle on one edge of a pane. `edge` is the edge of the pane it sits on: dragging
 * towards the pane's content shrinks it. Pointer, arrow keys (Shift = bigger steps), Home/End and a
 * double click that resets, so the pane stays resizable without a mouse.
 */
export function ResizeHandle({
  edge,
  width,
  min,
  max,
  label,
  onChange,
  onReset,
  onDragChange,
}: {
  edge: 'left' | 'right'
  width: number
  min: number
  max: number
  label: string
  onChange: (width: number) => void
  onReset: () => void
  onDragChange?: (dragging: boolean) => void
}) {
  const start = useRef<{ x: number; width: number } | null>(null)
  // The pane grows when the pointer moves away from it.
  const sign = edge === 'right' ? 1 : -1

  const stop = () => {
    start.current = null
    document.body.style.cursor = ''
    document.body.style.userSelect = ''
    onDragChange?.(false)
  }
  // The page can unmount mid-drag (navigation); never leave the body locked.
  useEffect(
    () => () => {
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    },
    [],
  )

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      onPointerDown={(e) => {
        // Absent in jsdom; the browser keeps the drag alive when the pointer leaves the thin handle.
        e.currentTarget.setPointerCapture?.(e.pointerId)
        start.current = { x: e.clientX, width }
        document.body.style.cursor = 'col-resize'
        document.body.style.userSelect = 'none'
        onDragChange?.(true)
      }}
      onPointerMove={(e) => {
        if (start.current) onChange(start.current.width + sign * (e.clientX - start.current.x))
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onDoubleClick={onReset}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 64 : 16
        if (e.key === 'ArrowRight') onChange(width + sign * step)
        else if (e.key === 'ArrowLeft') onChange(width - sign * step)
        else if (e.key === 'Home') onChange(min)
        else if (e.key === 'End') onChange(max)
        else return
        e.preventDefault()
      }}
      className={cn(
        'absolute inset-y-0 z-10 w-2 cursor-col-resize touch-none outline-none',
        'after:absolute after:inset-y-0 after:left-1/2 after:w-0.5 after:-translate-x-1/2 after:rounded-full after:bg-accent after:opacity-0 after:transition-opacity',
        'hover:after:opacity-100 focus-visible:after:opacity-100 active:after:opacity-100',
        edge === 'right' ? 'right-0' : 'left-0',
      )}
    />
  )
}
