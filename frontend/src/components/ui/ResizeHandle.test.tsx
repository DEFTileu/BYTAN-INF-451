import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'

import { ResizeHandle } from '@/components/ui/ResizeHandle'

/**
 * Holds the size the way a page would, and shows it so a test can read the outcome. `measure`
 * plays the layout: the pane renders at its size (220 by default), capped at `cap` the way the
 * page's CSS caps a stored width when the window narrows.
 */
function Harness({ initial = null as number | null, cap = Infinity }) {
  const [size, setSize] = useState<number | null>(initial)
  return (
    <>
      <ResizeHandle
        label="Resize chat history"
        value={size}
        min={180}
        max={360}
        measure={() => Math.min(size ?? 220, cap)}
        onResize={setSize}
        onReset={() => setSize(null)}
      />
      <output>{size ?? 'default'}</output>
    </>
  )
}

describe('ResizeHandle', () => {
  it('is a focusable vertical separator with its bounds', () => {
    render(<Harness initial={240} />)

    const handle = screen.getByRole('separator', { name: 'Resize chat history' })
    expect(handle).toHaveAttribute('aria-orientation', 'vertical')
    expect(handle).toHaveAttribute('aria-valuenow', '240')
    expect(handle).toHaveAttribute('aria-valuemin', '180')
    expect(handle).toHaveAttribute('aria-valuemax', '360')
  })

  it('arrow keys nudge from the measured default, and stop at the bounds', async () => {
    const user = userEvent.setup()
    render(<Harness />)

    screen.getByRole('separator').focus()
    await user.keyboard('{ArrowRight}')
    // Started from the measured 220px, not from zero.
    expect(screen.getByRole('status')).toHaveTextContent('236')

    await user.keyboard('{Shift>}{ArrowRight}{ArrowRight}{ArrowRight}{/Shift}')
    expect(screen.getByRole('status')).toHaveTextContent('360')

    await user.keyboard('{Home}')
    expect(screen.getByRole('status')).toHaveTextContent('180')
  })

  it('Enter and double-click hand the pane back to its default', async () => {
    const user = userEvent.setup()
    render(<Harness initial={300} />)

    screen.getByRole('separator').focus()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('status')).toHaveTextContent('default')

    await user.keyboard('{ArrowLeft}')
    expect(screen.getByRole('status')).toHaveTextContent('204')
    await user.dblClick(screen.getByRole('separator'))
    expect(screen.getByRole('status')).toHaveTextContent('default')
  })

  it('dragging follows the pointer from where it started, clamped', () => {
    render(<Harness initial={240} />)
    const handle = screen.getByRole('separator')

    fireEvent.pointerDown(handle, { button: 0, clientX: 500, pointerId: 1 })
    expect(document.documentElement.dataset.resizing).toBe('true')
    fireEvent.pointerMove(handle, { clientX: 540, pointerId: 1 })
    expect(screen.getByRole('status')).toHaveTextContent('280')
    fireEvent.pointerMove(handle, { clientX: 900, pointerId: 1 })
    expect(screen.getByRole('status')).toHaveTextContent('360')
    fireEvent.pointerUp(handle, { clientX: 900, pointerId: 1 })

    expect(document.documentElement.dataset.resizing).toBeUndefined()
  })

  it('steps from the rendered width, not a stored one the layout has since capped', async () => {
    const user = userEvent.setup()
    // Stored 350, but the window narrowed and the CSS renders the pane at 300.
    render(<Harness initial={350} cap={300} />)

    screen.getByRole('separator').focus()
    await user.keyboard('{ArrowLeft}')

    // One press moves the pane that is on screen, instead of vanishing into the stored surplus.
    expect(screen.getByRole('status')).toHaveTextContent('284')
  })

  it('reports a position before the first resize, once focused', () => {
    render(<Harness />)
    const handle = screen.getByRole('separator')
    expect(handle).not.toHaveAttribute('aria-valuenow')

    act(() => handle.focus())
    expect(handle).toHaveAttribute('aria-valuenow', '220')
  })

  it('never leaves the resize state on <html> when unmounted mid-drag', () => {
    const { unmount } = render(<Harness initial={240} />)
    fireEvent.pointerDown(screen.getByRole('separator'), { button: 0, clientX: 500, pointerId: 1 })
    expect(document.documentElement.dataset.resizing).toBe('true')

    unmount()
    expect(document.documentElement.dataset.resizing).toBeUndefined()
  })
})
