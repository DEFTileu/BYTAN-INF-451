import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'

import { AuthBrandPanel } from '@/components/AuthBrandPanel'

function renderPanel() {
  return render(
    <MemoryRouter>
      <AuthBrandPanel headline="Register without the guesswork" />
    </MemoryRouter>,
  )
}

describe('AuthBrandPanel', () => {
  it('carries the BYTAN logo in its wordmark lockup', () => {
    renderPanel()

    const brand = screen.getByRole('link', { name: 'BYTAN' })
    expect(brand).toHaveAttribute('href', '/')
    expect(within(brand).getByText('BYTAN')).toBeInTheDocument()
    expect(brand.querySelector('img')).toHaveAttribute('src', '/brand/bytan-mark.svg')
  })

  it('leaves the mark decorative, so the link is not named "BYTAN BYTAN"', () => {
    renderPanel()

    // The dark panel is a public surface, but the accessibility floor is the same: one name.
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'BYTAN' })).toBeInTheDocument()
  })
})
