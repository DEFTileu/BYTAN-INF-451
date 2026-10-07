import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import type { AssistantChatResponse, SectionRead } from '@/api/generated'
import { AssistantSections } from './AssistantSections'

const lecture: SectionRead = {
  id: 'CSS410-03N',
  course_code: 'CSS410',
  kind: 'N',
  number: '03',
  instructor: 'Synthetic Lecturer',
  capacity: 45,
  enrolled: 44,
  free_seats: 1,
  slots: [
    { weekday: 'monday', start: '09:00:00', end: '10:50:00', room: 'C-201' },
    { weekday: 'wednesday', start: '14:00:00', end: '14:50:00', room: null },
  ],
}

function response(sectionDetails: SectionRead[]): AssistantChatResponse {
  return {
    intent: 'list_sections',
    status: 'ok',
    reply: 'Sections from SDU.',
    sections: sectionDetails.map((section) => section.id),
    section_details: sectionDetails,
    sections_fetched_at: { CSS410: '2026-10-07T04:00:00Z' },
  }
}

describe('AssistantSections', () => {
  it('groups lectures, practices and labs with instructor, all meetings, rooms and seat snapshots', () => {
    const practice = {
      ...lecture,
      id: 'CSS410-04P',
      kind: 'P',
      number: '04',
      instructor: 'Synthetic Tutor',
      slots: [],
    }
    const lab = {
      ...practice,
      id: 'CSS410-05L',
      kind: 'L',
      number: '05',
      instructor: 'Synthetic Lab Tutor',
    }
    render(<AssistantSections response={response([lecture, practice, lab])} />)

    const course = screen.getByRole('region', { name: 'CSS410 sections' })
    for (const label of ['Lecture', 'Practice', 'Lab', '03-N', '04-P', '05-L']) {
      expect(within(course).getByText(label)).toBeInTheDocument()
    }
    expect(within(course).getByText('Instructor: Synthetic Lecturer')).toBeInTheDocument()
    expect(within(course).getByText('Instructor: Synthetic Tutor')).toBeInTheDocument()
    expect(within(course).getByText('Instructor: Synthetic Lab Tutor')).toBeInTheDocument()
    expect(within(course).getByText('Mon 09:00–10:50 · C-201')).toBeInTheDocument()
    expect(within(course).getByText('Wed 14:00–14:50 · Room not announced')).toBeInTheDocument()
    expect(within(course).getAllByText('1 of 45 reported free')).toHaveLength(3)
    expect(within(course).getAllByText(/Received/)).toHaveLength(1)
    expect(within(course).getByText(/Seat counts are a source snapshot/)).toBeInTheDocument()
  })

  it('distinguishes missing details from a reported full section without inventing a teacher or time', () => {
    const unknown = {
      ...lecture,
      instructor: null,
      slots: [],
      capacity: 0,
      enrolled: 0,
      free_seats: 0,
    }
    const full = { ...lecture, id: 'CSS410-07N', number: '07', enrolled: 45, free_seats: 0 }
    render(<AssistantSections response={response([unknown, full])} />)

    expect(screen.getByText('Instructor: Not announced')).toBeInTheDocument()
    expect(screen.getByText('Time not announced')).toBeInTheDocument()
    expect(screen.getByText('Seat data unavailable')).toBeInTheDocument()
    expect(screen.getAllByText('Reported full')).toHaveLength(1)
    expect(screen.getByText('0 of 45 reported free')).toBeInTheDocument()
  })

  it('keeps courses separate and shows IDs with missing details individually for an older or partial response', () => {
    const otherCourse = { ...lecture, course_code: 'INF302', id: 'INF302-03N' }
    const result = response([lecture, otherCourse])
    result.sections = [...(result.sections ?? []), 'CSS410-04P', 'CSS410-05P']
    render(<AssistantSections response={result} />)

    expect(screen.getByRole('region', { name: 'CSS410 sections' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'INF302 sections' })).toHaveTextContent(
      'Receipt time unavailable',
    )
    expect(
      screen.getByText(/Instructor, timetable and seat details were not returned/),
    ).toBeInTheDocument()
    expect(screen.getByText('CSS410-04P').tagName).toBe('LI')
    expect(screen.getByText('CSS410-05P').tagName).toBe('LI')
    expect(screen.queryByText('CSS410-03N')).not.toBeInTheDocument()
  })
})
