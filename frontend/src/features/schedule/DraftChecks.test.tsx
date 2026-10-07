import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import type { AssistantDraftRead } from '@/api/generated'
import { DraftChecks } from '@/features/schedule/DraftChecks'

const DRAFT: AssistantDraftRead = {
  id: 'draft-checks',
  title: 'Semester plan',
  revision: 1,
  updated_at: '2026-10-07T04:00:00Z',
  data_source: 'live',
  course_codes: ['A100', 'B200'],
  section_ids: [],
  sections: [],
  preferences: {},
  note: '',
  validation: {
    valid: false,
    complete: false,
    prerequisites_known: false,
    section_combination_known: false,
    eligibility: ['A100', 'B200'].map((course_code) => ({
      course_code,
      eligible: false,
      complete: false,
      reasons: [{ code: 'data_unavailable', message: 'Prerequisites unavailable', blocking: true }],
    })),
  },
}

describe('DraftChecks', () => {
  it('shows one compact note for unknown rules without repeating every course or credit warning', () => {
    render(<DraftChecks draft={DRAFT} />)

    expect(
      screen.getAllByText('Not verified: prerequisites, required section combinations.'),
    ).toHaveLength(1)
    expect(
      screen.queryByText('Eligibility not fully verified', { exact: false }),
    ).not.toBeInTheDocument()
    expect(screen.queryByText('Prerequisites unavailable')).not.toBeInTheDocument()
    expect(screen.queryByText(/Some checks are incomplete/)).not.toBeInTheDocument()
    expect(screen.queryByText(/credit/i)).not.toBeInTheDocument()
  })

  it('keeps confirmed academic blockers and observable schedule problems visible alongside the note', () => {
    const meeting = { weekday: 'monday' as const, start: '09:00:00', end: '10:00:00' }
    render(
      <DraftChecks
        draft={{
          ...DRAFT,
          validation: {
            ...DRAFT.validation,
            conflicts: [
              {
                first_section_id: 'A100-01N',
                second_section_id: 'B200-01N',
                first_slot: meeting,
                second_slot: meeting,
                description: 'Monday meetings overlap',
              },
            ],
            full_section_ids: ['A100-01N'],
            eligibility: [
              ...(DRAFT.validation.eligibility?.slice(0, 1) ?? []),
              {
                course_code: 'B200',
                eligible: false,
                complete: true,
                reasons: [
                  { code: 'missing_prerequisite', message: 'Pass C300 first', blocking: true },
                ],
              },
            ],
          },
        }}
      />,
    )

    expect(screen.getByText('Monday meetings overlap')).toBeInTheDocument()
    expect(screen.getByText('Reported full: A100-01N')).toBeInTheDocument()
    expect(screen.getByText('Pass C300 first')).toBeInTheDocument()
    expect(screen.getByText('B200: Not eligible under available rules')).toBeInTheDocument()
    expect(
      screen.getByText('Not verified: prerequisites, required section combinations.'),
    ).toBeInTheDocument()
  })
})
