import { render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { TimetableAlternatives } from '@/features/schedule/TimetableAlternatives'

it('qualifies live construction results with the unverified pairing assumption', () => {
  render(
    <TimetableAlternatives
      onApply={vi.fn()}
      result={{
        found: false,
        combinations_examined: 0,
        unavailable_courses: ['CSS410'],
        section_combinations_verified: false,
        construction_assumption:
          'One section per offered type; permitted SDU pairings are unknown.',
      }}
    />,
  )
  expect(screen.getByText('Section pairing and requirements are not verified')).toBeInTheDocument()
  expect(
    screen.getByText('One section per offered type; permitted SDU pairings are unknown.'),
  ).toBeInTheDocument()
  expect(screen.getByText('No variant under construction assumptions')).toBeInTheDocument()
  expect(screen.getByText('No candidate under these assumptions: CSS410')).toBeInTheDocument()
  expect(screen.queryByText('No feasible variant returned')).not.toBeInTheDocument()
})
