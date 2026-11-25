import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { ResizeHandle } from './ResizeHandle'

function setup(edge: 'left' | 'right') {
  const onChange = vi.fn()
  const onReset = vi.fn()
  render(
    <ResizeHandle
      edge={edge}
      width={300}
      min={200}
      max={400}
      label="Width"
      onChange={onChange}
      onReset={onReset}
    />,
  )
  return { handle: screen.getByRole('separator', { name: 'Width' }), onChange, onReset }
}

describe('ResizeHandle', () => {
  it('exposes its range to assistive tech', () => {
    const { handle } = setup('right')
    expect(handle).toHaveAttribute('aria-valuenow', '300')
    expect(handle).toHaveAttribute('aria-valuemin', '200')
    expect(handle).toHaveAttribute('aria-valuemax', '400')
  })

  it('grows a pane with its handle on the right edge when the pointer moves right', () => {
    const { handle, onChange } = setup('right')
    fireEvent.pointerDown(handle, { clientX: 100, pointerId: 1 })
    fireEvent.pointerMove(handle, { clientX: 140, pointerId: 1 })
    expect(onChange).toHaveBeenLastCalledWith(340)
  })

  it('grows a pane with its handle on the left edge when the pointer moves left', () => {
    const { handle, onChange } = setup('left')
    fireEvent.pointerDown(handle, { clientX: 100, pointerId: 1 })
    fireEvent.pointerMove(handle, { clientX: 60, pointerId: 1 })
    expect(onChange).toHaveBeenLastCalledWith(340)
  })

  it('ignores pointer moves outside a drag', () => {
    const { handle, onChange } = setup('right')
    fireEvent.pointerMove(handle, { clientX: 140 })
    expect(onChange).not.toHaveBeenCalled()
  })

  it('resizes with the arrow keys, Shift for big steps, Home and End for the ends', async () => {
    const { handle, onChange } = setup('right')
    handle.focus()
    await userEvent.keyboard('{ArrowRight}')
    expect(onChange).toHaveBeenLastCalledWith(316)
    await userEvent.keyboard('{Shift>}{ArrowLeft}{/Shift}')
    expect(onChange).toHaveBeenLastCalledWith(236)
    await userEvent.keyboard('{Home}')
    expect(onChange).toHaveBeenLastCalledWith(200)
    await userEvent.keyboard('{End}')
    expect(onChange).toHaveBeenLastCalledWith(400)
  })

  it('resets on a double click', async () => {
    const { handle, onReset } = setup('left')
    await userEvent.dblClick(handle)
    expect(onReset).toHaveBeenCalledTimes(1)
  })
})
