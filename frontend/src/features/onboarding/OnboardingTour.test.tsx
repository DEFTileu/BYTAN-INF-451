import { act, render, renderHook, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { findTarget } from './findTarget'
import { OnboardingTour } from './OnboardingTour'
import { TOUR } from './strings'
import { useOnboarding } from './useOnboarding'

beforeEach(() => {
  window.localStorage.clear()
  document.documentElement.dataset.boot = 'done'
})
afterEach(() => vi.restoreAllMocks())

it('opens once for a new visitor and remembers it was closed', () => {
  const first = renderHook(() => useOnboarding())
  expect(first.result.current.open).toBe(true)
  act(() => first.result.current.finish())
  expect(first.result.current.open).toBe(false)
  expect(renderHook(() => useOnboarding()).result.current.open).toBe(false)
})

it('waits for the boot intro to finish before opening', async () => {
  delete document.documentElement.dataset.boot
  const { result } = renderHook(() => useOnboarding())
  expect(result.current.open).toBe(false)
  document.documentElement.dataset.boot = 'done'
  await waitFor(() => expect(result.current.open).toBe(true))
})

it('walks the steps forward and back, skipping optional steps with nothing to point at', async () => {
  const user = userEvent.setup()
  const onClose = vi.fn()
  const steps = TOUR.ru.steps.filter((s) => !s.optional)
  const title = (i: number) => steps[i]?.title ?? ''
  render(<OnboardingTour lang="ru" onClose={onClose} />)

  expect(screen.getByRole('dialog', { name: title(0) })).toBeInTheDocument()
  expect(screen.getByText(`1 / ${steps.length}`)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Далее' }))
  expect(screen.getByRole('dialog', { name: title(1) })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Назад' }))
  expect(screen.getByRole('dialog', { name: title(0) })).toBeInTheDocument()

  for (let i = 1; i < steps.length; i++)
    await user.click(screen.getByRole('button', { name: 'Далее' }))
  await user.click(screen.getByRole('button', { name: 'Начать' }))
  expect(onClose).toHaveBeenCalledTimes(1)
})

it('closes on Escape and gives focus back to what opened it', async () => {
  const user = userEvent.setup()
  const onClose = vi.fn()
  const opener = <button type="button">How to use</button>
  const { rerender } = render(opener)
  screen.getByRole('button', { name: 'How to use' }).focus()
  rerender(
    <>
      {opener}
      <OnboardingTour lang="en" onClose={onClose} />
    </>,
  )
  await user.keyboard('{Escape}')
  expect(onClose).toHaveBeenCalledTimes(1)
  rerender(opener)
  expect(screen.getByRole('button', { name: 'How to use' })).toHaveFocus()
})

it('points at the visible copy of a control, not the inert one, and falls back by name', () => {
  // jsdom lays nothing out; every element counts as on screen here.
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList)
  render(
    <>
      <div inert>
        <button type="button" data-tour="new-chat">
          rail
        </button>
      </div>
      <button type="button" data-tour="new-chat">
        full
      </button>
      <button type="button" data-tour="menu">
        menu
      </button>
    </>,
  )
  expect(findTarget('new-chat')).toHaveTextContent('full')
  expect(findTarget('catalog menu')).toHaveTextContent('menu')
  expect(findTarget(undefined)).toBeNull()
})
