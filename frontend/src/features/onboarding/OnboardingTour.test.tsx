import { act, render, renderHook, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'

import { OnboardingTour } from './OnboardingTour'
import { useOnboarding } from './useOnboarding'
import { TOUR } from './strings'

beforeEach(() => window.localStorage.clear())

it('opens once for a new visitor and remembers it was closed', () => {
  const first = renderHook(() => useOnboarding())
  expect(first.result.current.open).toBe(true)
  act(() => first.result.current.finish())
  expect(first.result.current.open).toBe(false)
  expect(renderHook(() => useOnboarding()).result.current.open).toBe(false)
})

it('walks the steps forward and back, and closes on the last one', async () => {
  const user = userEvent.setup()
  const onClose = vi.fn()
  const steps = TOUR.ru.steps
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

it('closes on Escape', async () => {
  const user = userEvent.setup()
  const onClose = vi.fn()
  render(<OnboardingTour lang="en" onClose={onClose} />)
  await user.keyboard('{Escape}')
  expect(onClose).toHaveBeenCalledTimes(1)
})
