import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import type { AssistantDraftRead, SectionRead } from '@/api/generated'
import { ConflictAlternatives } from '@/features/schedule/ConflictAlternatives'
import { DraftChecks } from '@/features/schedule/DraftChecks'

const TUESDAY: SectionRead = {
  id: 'A100-02N',
  course_code: 'A100',
  kind: 'N',
  number: '02',
  capacity: 30,
  enrolled: 25,
  free_seats: 5,
  slots: [{ weekday: 'tuesday', start: '14:00:00', end: '15:50:00' }],
  seats_fetched_at: '2026-10-28T09:05:00Z',
}

describe('ConflictAlternatives', () => {
  it('renders nothing without suggestions', () => {
    const { container } = render(<ConflictAlternatives items={[]} />)

    expect(container).toBeEmptyDOMElement()
  })

  it('offers each replacement with its meeting time and free seats, and says when none fits', () => {
    render(
      <ConflictAlternatives
        items={[
          { section_id: 'A100-01N', course_code: 'A100', kind: 'N', alternatives: [TUESDAY] },
          { section_id: 'B200-01P', course_code: 'B200', kind: 'P', alternatives: [] },
        ]}
      />,
    )

    expect(screen.getByRole('region', { name: 'Alternative sections' })).toBeInTheDocument()
    expect(screen.getByText('Instead of A100-01N:')).toBeInTheDocument()
    expect(screen.getByText(/A100-02N \(Tue 14:00–15:50 · 5 seats free\)/)).toBeInTheDocument()
    expect(
      screen.getByText('no other B200 practice section fits this selection'),
    ).toBeInTheDocument()
    expect(screen.getByText(/Seats as of/)).toBeInTheDocument()
  })

  it('does not claim nothing fits when candidates lack meeting times or seat counts', () => {
    render(
      <ConflictAlternatives
        items={[
          {
            section_id: 'A100-01N',
            course_code: 'A100',
            kind: 'N',
            alternatives: [],
            unverified_section_ids: ['A100-03N'],
          },
        ]}
      />,
    )

    expect(screen.getByText('no confirmed A100 lecture section')).toBeInTheDocument()
    expect(screen.getByText('Meeting times or seats unknown: A100-03N')).toBeInTheDocument()
    expect(screen.queryByText(/fits this selection/)).not.toBeInTheDocument()
  })

  it('appears under draft conflicts', () => {
    const meeting = { weekday: 'monday' as const, start: '09:00:00', end: '10:00:00' }
    const draft: AssistantDraftRead = {
      id: 'draft',
      title: 'Plan',
      revision: 1,
      updated_at: '2026-10-28T09:00:00Z',
      data_source: 'fixture',
      course_codes: ['A100', 'B200'],
      section_ids: ['A100-01N', 'B200-01N'],
      sections: [],
      preferences: {},
      note: '',
      validation: {
        valid: false,
        complete: true,
        conflicts: [
          {
            first_section_id: 'A100-01N',
            second_section_id: 'B200-01N',
            first_slot: meeting,
            second_slot: meeting,
            description: 'Monday meetings overlap',
          },
        ],
        conflict_alternatives: [
          { section_id: 'A100-01N', course_code: 'A100', kind: 'N', alternatives: [TUESDAY] },
        ],
      },
    }

    render(<DraftChecks draft={draft} />)

    expect(screen.getByText('Monday meetings overlap')).toBeInTheDocument()
    expect(screen.getByText('Instead of A100-01N:')).toBeInTheDocument()
  })
})
