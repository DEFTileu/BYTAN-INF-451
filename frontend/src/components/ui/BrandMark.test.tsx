import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { BrandMark } from '@/components/ui/BrandMark'

describe('BrandMark', () => {
  it('is decorative by default, so it never duplicates the product name beside it', () => {
    const { container } = render(
      <span>
        <BrandMark />
        BYTAN
      </span>,
    )

    // Nothing to announce: the wordmark next to it already says BYTAN.
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    expect(container.querySelector('img')).toHaveAttribute('alt', '')
  })

  it('renders the official asset rather than a second copy of the drawing', () => {
    const { container } = render(<BrandMark />)

    const mark = container.querySelector('img')
    expect(mark).toHaveAttribute('src', '/brand/bytan-mark.svg')
    // The intrinsic size is what reserves the box before the file arrives.
    expect(mark).toHaveAttribute('width', '544')
    expect(mark).toHaveAttribute('height', '232')
  })

  it('names the product itself when it stands alone', () => {
    render(<BrandMark label="BYTAN" />)

    expect(screen.getByRole('img', { name: 'BYTAN' })).toBeInTheDocument()
  })

  it('keeps its default height and shrink behaviour when a caller adds classes', () => {
    const { container } = render(<BrandMark className="opacity-0" />)

    const mark = container.querySelector('img')
    expect(mark).toHaveClass('w-auto', 'shrink-0', 'opacity-0')
  })
})
