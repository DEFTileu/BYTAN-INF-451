import { render, screen, within } from '@testing-library/react'
import { expect, it } from 'vitest'
import { VariantReasons } from '@/features/schedule/VariantReasons'
import { SECTION_A, VARIANT_1, score, variant } from '@/features/schedule/variantFixtures'

const first = VARIANT_1

it('shows each preference as an icon-backed word, a localized label and its points', () => {
  render(<VariantReasons timetable={first} preferences={{ earliest_start: '10:00' }} />)
  const [row0, row1, row2] = screen.getAllByRole('listitem') as [
    HTMLElement,
    HTMLElement,
    HTMLElement,
  ]
  expect(within(row0).getByText('Met')).toBeInTheDocument()
  expect(within(row0).getByText('Nothing starts before 10:00')).toBeInTheDocument()
  expect(within(row0).getByText('+3')).toBeInTheDocument()
  expect(within(row1).getByText('Friday: no classes')).toBeInTheDocument()
  expect(within(row2).getByText('Missed')).toBeInTheDocument()
  expect(within(row2).getByText('+0')).toBeInTheDocument()
})

it('lists compactness apart, under Also counted', () => {
  render(<VariantReasons timetable={first} />)
  expect(screen.getByRole('heading', { name: 'Also counted' })).toBeInTheDocument()
  expect(screen.getByText('Gaps between classes')).toBeInTheDocument()
})

it('uses the backend detail for an unknown signal and still localizes the word', () => {
  const unknown = variant([SECTION_A], [score('lunch_break', false, 2, 'Lunch hour is not free')])
  render(<VariantReasons timetable={unknown} language="ru" />)
  expect(screen.getByText('Lunch hour is not free')).toBeInTheDocument()
  expect(screen.getByText('Не выполнено')).toBeInTheDocument()
})

it('renders nothing for a variant without a breakdown', () => {
  const { container } = render(<VariantReasons timetable={variant([SECTION_A], [])} />)
  expect(container).toBeEmptyDOMElement()
})
