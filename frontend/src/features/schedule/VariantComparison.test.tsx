import { render, screen, within } from '@testing-library/react'
import { expect, it } from 'vitest'
import { VariantComparison } from '@/features/schedule/VariantComparison'
import { VARIANT_1, VARIANT_2 } from '@/features/schedule/variantFixtures'

const timetables = [VARIANT_1, VARIANT_2]

it('compares every variant in one table with a caption, column and row headers', () => {
  render(
    <VariantComparison
      timetables={timetables}
      selected={0}
      preferences={{ earliest_start: '10:00' }}
    />,
  )
  const table = screen.getByRole('table', { name: 'Preferences met by each variant' })
  expect(within(table).getByRole('columnheader', { name: /Variant 1/ })).toBeInTheDocument()
  expect(within(table).getByRole('columnheader', { name: /Variant 2/ })).toBeInTheDocument()
  const friday = within(table).getByRole('row', { name: /Free day: Friday/ })
  expect(within(friday).getByText('Met')).toBeInTheDocument()
  expect(within(friday).getByText('Missed')).toBeInTheDocument()
  expect(within(table).getByRole('row', { name: /Earliest start: 10:00/ })).toBeInTheDocument()
})

it('puts compactness under Also counted and ends with the score row', () => {
  render(<VariantComparison timetables={timetables} selected={0} />)
  expect(screen.getByText('Also counted')).toBeInTheDocument()
  expect(screen.getByRole('row', { name: /Gaps between classes/ })).toBeInTheDocument()
  const score = screen.getByRole('row', { name: /Score/ })
  expect(within(score).getByText('Score 7 of 9.5')).toBeInTheDocument()
  expect(within(score).getByText('Score 3 of 9.5')).toBeInTheDocument()
})

it('marks the selected column with words, not only a border, and the best with a star', () => {
  render(<VariantComparison timetables={timetables} selected={1} />)
  const selected = screen.getByRole('columnheader', { name: /Variant 2/ })
  expect(selected).toHaveTextContent('shown below')
  expect(selected.className).toContain('border-[var(--color-primary)]')
  expect(screen.getByRole('columnheader', { name: /Variant 1/ })).not.toHaveTextContent(
    'shown below',
  )
  expect(
    screen.getByRole('columnheader', { name: /Variant 1/ }).querySelector('svg'),
  ).not.toBeNull()
  expect(selected.querySelector('svg')).toBeNull()
})

it('shows a dash with a spoken reason where a variant has no such signal', () => {
  const uneven = [
    VARIANT_1,
    { ...VARIANT_2, scores: (VARIANT_2.scores ?? []).filter((s) => s.signal !== 'free_friday') },
  ]
  render(<VariantComparison timetables={uneven} selected={0} />)
  expect(screen.getByText('Not in this variant')).toBeInTheDocument()
})
