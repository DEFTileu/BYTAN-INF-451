import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { PreferencesUsed } from '@/features/schedule/PreferencesUsed'

it('lists every preference the build used, marking required and preferred days', () => {
  render(
    <PreferencesUsed
      preferences={{
        earliest_start: '10:00:00',
        latest_end: '18:00',
        preferred_free_days: ['friday'],
        required_free_days: ['wednesday'],
        preferred_instructors: ['Ann', 'Bob', 'Cy', 'Di'],
      }}
    />,
  )
  expect(screen.getByText('Preferences used')).toBeInTheDocument()
  expect(screen.getByText('Earliest start: 10:00')).toBeInTheDocument()
  expect(screen.getByText('Latest end: 18:00')).toBeInTheDocument()
  expect(screen.getByText('Free day (preferred): Friday')).toBeInTheDocument()
  expect(screen.getByText('Free day (required): Wednesday')).toBeInTheDocument()
  expect(screen.getByText('Instructors: Ann, Bob +2')).toBeInTheDocument()
})

it('says nothing was set and offers to set preferences', async () => {
  const onChange = vi.fn()
  render(<PreferencesUsed preferences={{}} onChange={onChange} />)
  expect(screen.getByText(/No preferences set/)).toBeInTheDocument()
  await userEvent.setup().click(screen.getByRole('button', { name: 'Set preferences' }))
  expect(onChange).toHaveBeenCalledOnce()
})

it('has no button without a handler', () => {
  render(<PreferencesUsed preferences={{ earliest_start: '10:00' }} />)
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
})

it('disables the button with visible text while the assistant is busy', () => {
  render(<PreferencesUsed preferences={{ earliest_start: '10:00' }} onChange={() => {}} busy />)
  expect(screen.getByRole('button', { name: 'Change preferences' })).toBeDisabled()
  expect(screen.getByText('Available when the assistant finishes.')).toBeInTheDocument()
})

it('is localized', () => {
  render(
    <PreferencesUsed
      preferences={{ preferred_free_days: ['friday'] }}
      language="kk"
      onChange={() => {}}
    />,
  )
  expect(screen.getByText('Ескерілген қалаулар')).toBeInTheDocument()
  expect(screen.getByText('Бос күн (қалау): Жұма')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Қалауларды өзгерту' })).toBeInTheDocument()
})
