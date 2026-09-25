import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { Alert } from '@/components/ui/Alert'

describe('Alert', () => {
  it('is a live region by default', () => {
    render(<Alert tone="warning" title="Heads up" />)

    expect(screen.getByRole('status')).toHaveTextContent('Heads up')
  })

  it('has no live role when announce is false, but keeps the tone label', () => {
    render(<Alert tone="warning" title="No sections available" announce={false} />)

    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByText('Warning:')).toBeInTheDocument()
    expect(screen.getByText('No sections available')).toBeInTheDocument()
  })
})
