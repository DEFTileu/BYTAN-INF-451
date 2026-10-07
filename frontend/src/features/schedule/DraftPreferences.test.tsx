import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { DraftPreferences } from '@/features/schedule/DraftPreferences'

describe('draft preference form validation', () => {
  it('rejects an inverted time window with errors linked to both inputs', async () => {
    const user = userEvent.setup()
    const save = vi.fn()
    render(<DraftPreferences preferences={{}} onSave={save} busy={false} />)
    const start = screen.getByLabelText('Prefer starting after')
    const end = screen.getByLabelText('Prefer finishing before')
    fireEvent.change(start, { target: { value: '14:00' } })
    fireEvent.change(end, { target: { value: '10:00' } })
    await user.click(screen.getByRole('button', { name: 'Save preferences' }))
    const error = screen.getByText('Starting time must be earlier than finishing time.')
    expect(start).toHaveAttribute('aria-invalid', 'true')
    expect(end).toHaveAttribute('aria-describedby', error.id)
    expect(save).not.toHaveBeenCalled()
    fireEvent.change(end, { target: { value: '16:00' } })
    await user.click(screen.getByRole('button', { name: 'Save preferences' }))
    expect(save).toHaveBeenCalledWith({
      earliest_start: '14:00',
      latest_end: '16:00',
      preferred_instructors: [],
    })
  })
  it('rejects too many instructors and oversized names, preserving editable input', async () => {
    const user = userEvent.setup()
    const save = vi.fn()
    render(<DraftPreferences preferences={{}} onSave={save} busy={false} />)
    const input = screen.getByLabelText('Preferred instructors (comma separated)')
    fireEvent.change(input, {
      target: { value: Array.from({ length: 21 }, (_, index) => `Teacher ${index}`).join(', ') },
    })
    await user.click(screen.getByRole('button', { name: 'Save preferences' }))
    expect(screen.getByText('Enter at most 20 preferred instructors.')).toBeInTheDocument()
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(save).not.toHaveBeenCalled()
    fireEvent.change(input, { target: { value: 'a'.repeat(121) } })
    await user.click(screen.getByRole('button', { name: 'Save preferences' }))
    const error = screen.getByText('Each instructor name must be 120 characters or fewer.')
    expect(input).toHaveAttribute('aria-describedby', error.id)
    expect(input).toHaveValue('a'.repeat(121))
    expect(save).not.toHaveBeenCalled()
  })
})
