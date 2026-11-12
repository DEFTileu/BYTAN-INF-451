import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import type { Course } from '@/api/types'
import { CourseCard } from './CourseCard'

const actions = { plan: [], limit: 30, onSend: () => {} }

const base: Course = {
  code: 'CSC201',
  title: 'Algorithms',
  credits: 6,
  kind: 'elective',
  department: '',
  requires: ['MAT161'],
  corequires: [],
  prerequisites_known: true,
  semester: 4,
  year: 2,
  ects: 8,
  theory_hours: 2,
  practice_hours: '1',
  sections: [],
}

describe('CourseCard', () => {
  it('shows the semester, year, ECTS, hours and prerequisites SDU gives', () => {
    render(<CourseCard data={base} {...actions} />)
    expect(screen.getByText('CSC201 · Semester 4, year 2 · 8 ECTS')).toBeInTheDocument()
    expect(screen.getByText('Lectures 2 h · Practice 1 h')).toBeInTheDocument()
    expect(screen.getByText('Prerequisites: MAT161')).toBeInTheDocument()
  })

  it('shows SDU’s own text when BYTAN cannot read the prerequisites', () => {
    render(
      <CourseCard
        data={{ ...base, prerequisites_known: false, requires: [], requisites_text: 'Some course' }}
        {...actions}
      />,
    )
    expect(screen.getByText('Prerequisites (from SDU): Some course')).toBeInTheDocument()
  })
})
