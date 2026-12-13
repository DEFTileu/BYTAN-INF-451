import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import type { Profile } from '@/api/types'
import { PROFILE } from '@/features/chat/fixtures'
import { TranscriptPanel } from './ProfilePanels'
import { profileCopy } from './strings'

const profile: Profile = {
  ...PROFILE,
  transcript: [
    {
      code: 'MAT161',
      title: 'Calculus',
      grade: 'B',
      passed: true,
      credits: 5,
      semester: 1,
      ects: 6,
      kind: 'mandatory',
      grade_point: 3,
    },
    {
      code: 'HUM105',
      title: 'Ethics',
      grade: 'A-',
      passed: true,
      credits: 3,
      semester: 2,
      kind: 'elective',
      grade_point: 3.67,
    },
    {
      code: 'INF271',
      title: 'PMIS',
      grade: 'F',
      passed: false,
      credits: 5,
      semester: 2,
      grade_point: 0,
    },
    {
      code: 'INF281',
      title: 'Running now',
      grade: 'IP',
      passed: false,
      credits: 5,
      semester: 3,
      in_progress: true,
    },
  ],
  gpa: 2.05,
  credits_earned: 8,
  semesters: [
    { semester: 1, credits_earned: 5, gpa: 3 },
    { semester: 2, credits_earned: 3, gpa: 1.38 },
    { semester: 3, credits_earned: 0, gpa: null },
  ],
}

describe('TranscriptPanel', () => {
  it('shows totals, then each semester with its credits, GPA and rows', () => {
    render(<TranscriptPanel profile={profile} t={profileCopy.en} />)

    expect(screen.getByText('2.05')).toBeInTheDocument()
    expect(screen.getByText('2 / 3')).toBeInTheDocument()

    const second = screen.getByRole('region', { name: 'Semester 2' })
    expect(within(second).getByText('3 credits · GPA 1.38')).toBeInTheDocument()
    expect(within(second).getByText('3 credits · elective')).toBeInTheDocument()
    expect(within(second).getByText('3.67')).toBeInTheDocument()

    const third = screen.getByRole('region', { name: 'Semester 3' })
    expect(within(third).getByText('In progress')).toBeInTheDocument()
    expect(
      within(screen.getByRole('region', { name: 'Semester 1' })).getByText('5 credits · 6 ECTS'),
    ).toBeInTheDocument()
  })
})
