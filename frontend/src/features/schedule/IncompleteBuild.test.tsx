import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { IncompleteBuild } from '@/features/schedule/IncompleteBuild'

it('says the data is incomplete, not that no timetable exists, and lists the sections', () => {
  render(
    <IncompleteBuild
      data={{ sectionIds: ['INF271-01N'], courseCodes: ['INF271'] }}
      onChangeCourses={() => {}}
    />,
  )
  expect(screen.getByText('Data incomplete: timetable not built')).toBeInTheDocument()
  expect(screen.getByText(/This does not mean none exists/)).toBeInTheDocument()
  expect(screen.getByText('Meeting times or seats unknown')).toBeInTheDocument()
  expect(screen.getByText('INF271-01N')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Change courses' })).toBeInTheDocument()
  expect(screen.queryByText(/No feasible variant/)).not.toBeInTheDocument()
})
