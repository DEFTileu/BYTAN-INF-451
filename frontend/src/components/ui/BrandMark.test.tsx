import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'

import { BrandWord } from '@/components/ui/BrandMark'

it('keeps the boot intro drawing of the wordmark at any size', () => {
  render(<BrandWord className="text-xl" />)
  expect(screen.getByText('BYTAN')).toHaveClass('text-xl', 'leading-none', 'font-normal')
  expect(screen.getByText('BYTAN')).toHaveAttribute('data-bi', 'tWord')
})
