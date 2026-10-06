import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'

import { AuthLayout } from '@/components/AuthLayout'

function renderLayout() {
  return render(
    <MemoryRouter>
      <AuthLayout
        title="Log in to BYTAN"
        subtitle="Use your SDU account."
        panelHeadline="Sign in without the guesswork"
        footer="No account yet?"
      >
        <form aria-label="Log in" />
      </AuthLayout>
    </MemoryRouter>,
  )
}

/**
 * What the boot intro (features/boot-intro) needs from a signed-out screen. The hooks are data
 * attributes with no accessible handle, so they are queried directly.
 */
describe('AuthLayout as a boot intro landing', () => {
  it('exposes its brand lockup as the place the mark and wordmark land', () => {
    const { container } = renderLayout()

    const mark = container.querySelector('[data-bi="tMark"]')
    expect(mark).toHaveAttribute('src', '/brand/bytan-mark.svg')
    // The intro draws the same artwork in a tighter viewBox and lines the two up from this.
    expect(mark).toHaveAttribute('data-bi-viewbox', '240 395 544 232')

    const word = container.querySelector('[data-bi="tWord"]')
    expect(word).toHaveTextContent('BYTAN')
    // The class that keeps face, size and tracking identical to the copy that lands on it.
    expect(word).toHaveClass('brand-wordmark')
  })

  it('keeps the lockup outside every staggered region, so the landing spot never moves', () => {
    const { container } = renderLayout()

    for (const el of container.querySelectorAll('[data-bi="tMark"], [data-bi="tWord"]')) {
      expect(el.closest('[data-bi-layer]')).toBeNull()
    }
  })

  it('staggers the panel copy, the form column and the trust line, in that order', () => {
    const { container } = renderLayout()

    const layers = [...container.querySelectorAll<HTMLElement>('[data-bi-layer]')]
    expect(layers.map((el) => el.dataset.biLayer)).toEqual(['1', '3', '2'])
    // Not `main` itself: it fills the viewport row, and offsetting it would make the page scroll.
    expect(container.querySelector('main')).not.toHaveAttribute('data-bi-layer')
    expect(container.querySelector('main > [data-bi-layer="2"]')).not.toBeNull()
    // A CSS animation outranks the inline styles the intro drives a region with, so a region is
    // never one of the elements that rise in on their own.
    for (const layer of layers) expect(layer).not.toHaveClass('animate-rise')
  })
})
