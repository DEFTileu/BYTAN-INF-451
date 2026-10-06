import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import type { ReasonRead } from '@/api/generated'
import { EligibilityBadge } from '@/components/EligibilityBadge'
import { ReasonList } from '@/components/ReasonList'

const BLOCKING: ReasonRead = {
  code: 'missing_prerequisite',
  message: 'Locked: you have not passed INF351 (Software Engineering).',
  blocking: true,
  courses: ['INF351'],
  details: {},
}

const SUPPORTING: ReasonRead = {
  code: 'in_study_plan',
  message: 'INF451 is in your study plan for this semester.',
  blocking: false,
  courses: ['INF451'],
  details: {},
}

describe('ReasonList', () => {
  it('renders the message the API sent, verbatim', () => {
    render(<ReasonList reasons={[BLOCKING]} />)

    // The frontend must never compose its own explanation — it would drift from the verdict.
    expect(screen.getByText(BLOCKING.message)).toBeInTheDocument()
  })

  it('distinguishes blocking from supporting reasons in text, not only by colour', () => {
    render(<ReasonList reasons={[BLOCKING, SUPPORTING]} />)

    expect(screen.getByText('Blocking:')).toBeInTheDocument()
    expect(screen.getByText('Satisfied:')).toBeInTheDocument()
  })

  it('renders nothing when there are no reasons', () => {
    const { container } = render(<ReasonList reasons={[]} />)

    expect(container).toBeEmptyDOMElement()
  })
})

describe('EligibilityBadge', () => {
  it('says "Locked" in words, so colour is never the only signal', () => {
    render(<EligibilityBadge eligible={false} />)

    expect(screen.getByText('Locked')).toBeInTheDocument()
  })

  it('says "Eligible" in words', () => {
    render(<EligibilityBadge eligible />)

    expect(screen.getByText('Eligible')).toBeInTheDocument()
  })

  it.each([true, false])(
    'shows missing data instead of a verdict when incomplete (%s)',
    (eligible) => {
      render(<EligibilityBadge eligible={eligible} complete={false} />)

      expect(screen.getByText('Needs data')).toBeInTheDocument()
      expect(screen.queryByText('Eligible')).not.toBeInTheDocument()
      expect(screen.queryByText('Locked')).not.toBeInTheDocument()
    },
  )
})
