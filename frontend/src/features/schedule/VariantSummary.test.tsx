import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { VariantSummary } from '@/features/schedule/VariantSummary'
import { VARIANT_1 } from '@/features/schedule/variantFixtures'

const first = VARIANT_1

it('marks the best variant with a word, shows N of M met and the score without percent', () => {
  render(<VariantSummary timetable={first} rank="best" />)
  expect(screen.getByText('Best match')).toBeInTheDocument()
  expect(screen.getByText('2 of 3 preferences met')).toBeInTheDocument()
  expect(screen.getByText('Score 7 of 9.5')).toBeInTheDocument()
  expect(screen.getByText(/only orders these variants/)).toBeInTheDocument()
  expect(document.body.textContent).not.toContain('%')
})

it('says tied, only-variant, or the earlier variant it matches', () => {
  const { rerender } = render(<VariantSummary timetable={first} rank="tied" />)
  expect(screen.getByText('Tied for best')).toBeInTheDocument()
  rerender(<VariantSummary timetable={first} rank="only" />)
  expect(screen.getByText('Only variant found')).toBeInTheDocument()
  rerender(<VariantSummary timetable={first} rank="other" sameScoreAs={2} />)
  expect(screen.getByText('Same score as Variant 2')).toBeInTheDocument()
  expect(screen.queryByText('Best match')).not.toBeInTheDocument()
})

it('is localized', () => {
  render(<VariantSummary timetable={first} rank="best" language="ru" />)
  expect(screen.getByText('Лучший вариант')).toBeInTheDocument()
  expect(screen.getByText('Выполнено 2 из 3 пожеланий')).toBeInTheDocument()
})
