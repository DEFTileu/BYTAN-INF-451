import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import type { SourceCard } from '@/api/assistantV2'
import type { Lang } from '@/features/plan/types'
import { SourceCardView } from './SourceCards'

const show = (card: SourceCard, lang: Lang = 'ru', planCodes: string[] = ['INF271']) => {
  const onJump = vi.fn()
  const view = render(
    <SourceCardView card={card} lang={lang} planCodes={new Set(planCodes)} onJump={onJump} />,
  )
  return { onJump, ...view }
}

const LOCKED: SourceCard = {
  kind: 'locked',
  tool: 'get_course',
  ref: 'INF451',
  data: {
    code: 'INF451',
    title: 'Project Management',
    credits: 6,
    status: 'locked',
    reason_code: 'missing_prereq',
    params: { missing: 'INF353' },
    missing: [{ code: 'INF353', title: 'Information Security' }],
    chain: [
      {
        code: 'INF353',
        title: 'Information Security',
        passed: false,
        requires: [{ code: 'INF271', title: 'Operating Systems', passed: true }],
      },
    ],
    opens: [],
    sections: { lectures: 1, practices: 2, labs: 0, with_seats: 2, seats_left: 30 },
  },
}

describe('SourceCardView', () => {
  it('a locked course names what is missing with an icon, a word and a link into the plan', async () => {
    const { onJump } = show(LOCKED)
    expect(screen.getByRole('heading', { name: /INF451\s+Project Management/ })).toBeInTheDocument()
    expect(screen.getByText('заблокирован')).toBeInTheDocument()
    expect(screen.getByText(/нужен INF353, он ещё не сдан/)).toBeInTheDocument()
    // The chain: the missing course, then what it needs, passed or not.
    expect(screen.getByText('Information Security')).toBeInTheDocument()
    expect(screen.getByText('не сдан')).toBeInTheDocument()
    expect(screen.getByText('сдан')).toBeInTheDocument()
    // Only a course the plan pane has a row for is a link.
    expect(screen.queryByRole('button', { name: 'INF353' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'INF271' }))
    expect(onJump).toHaveBeenCalledWith({ kind: 'course', code: 'INF271' })
  })

  it('a locked card made from the answer alone lists the missing courses', () => {
    show(
      {
        kind: 'locked',
        tool: 'plan',
        ref: 'INF451',
        data: {
          code: 'INF451',
          title: 'Project Management',
          credits: 6,
          missing: [{ code: 'INF353', title: 'Information Security' }],
        },
      },
      'en',
      ['INF353'],
    )
    expect(screen.getByText('locked')).toBeInTheDocument()
    expect(screen.getByText('Missing')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'INF353' })).toBeInTheDocument()
  })

  it('an open course shows its status, reason, section counts and what it opens', () => {
    show(
      {
        kind: 'course',
        tool: 'get_course',
        ref: 'INF361',
        data: {
          code: 'INF361',
          title: 'Machine Learning',
          credits: 5,
          status: 'available',
          reason_code: 'elective_open',
          params: {},
          opens: [{ code: 'INF470', title: 'Deep Learning' }],
          sections: { lectures: 1, practices: 2, labs: 0, with_seats: 2, seats_left: 12 },
        },
      },
      'en',
    )
    expect(screen.getByText('available')).toBeInTheDocument()
    expect(screen.getByText(/an elective of this semester/)).toBeInTheDocument()
    expect(screen.getByText('lectures: 1 · practices: 2 · with seats: 2')).toBeInTheDocument()
    expect(screen.getByText('Opens: INF470')).toBeInTheDocument()
  })

  it('a v1 course card in an old chat keeps its header and does not break', () => {
    show({
      kind: 'course',
      tool: '',
      ref: null,
      data: { code: 'INF351', title: 'Algorithms', credits: 6, sections: [] } as never,
    })
    expect(screen.getByRole('heading', { name: /INF351/ })).toBeInTheDocument()
  })

  it('the record card gives the standing and the courses behind it', () => {
    show({
      kind: 'record',
      tool: 'get_academic_record',
      ref: null,
      data: {
        program: 'Information Systems',
        year: 3,
        semesters_closed: 4,
        credits_earned: 112,
        gpa: 3.21,
        failed: [{ code: 'INF271', title: 'Operating Systems' }],
        in_progress: [],
      },
    })
    expect(screen.getByText('Information Systems · 3-й курс')).toBeInTheDocument()
    expect(screen.getByText('Закрыто семестров: 4')).toBeInTheDocument()
    expect(screen.getByText('GPA (оценка): 3.21')).toBeInTheDocument()
    expect(screen.getByText('Не сдан')).toBeInTheDocument()
    expect(screen.getByText('INF271')).toBeInTheDocument()
  })

  it('the electives card ranks options with the plan reasons, not a bare score', () => {
    show(
      {
        kind: 'electives',
        tool: 'get_elective_options',
        ref: 'INF3XX',
        data: {
          slot: 'INF3XX',
          group: 'Technical elective',
          current: 'INF361',
          ranked: [
            {
              code: 'INF361',
              title: 'Machine Learning',
              credits: 5,
              eligible: true,
              reason: '',
              reason_code: 'elective_open',
              params: {},
              seats_left: 12,
              fits: true,
              fits_unchanged: true,
              unlocks: ['INF470'],
              signals: [
                { name: 'interest', weight: 2, detail: 'interest ai_ml' },
                { name: 'fits_unchanged', weight: 1, detail: 'fits' },
                { name: 'unlocks', weight: 1, detail: 'INF470' },
                { name: 'seats_open', weight: 1, detail: 'seats' },
              ],
              score: 3,
            },
          ],
          unavailable: [
            {
              code: 'INF490',
              title: 'Thesis',
              credits: 6,
              eligible: false,
              reason: '',
              reason_code: 'missing_prereq',
              params: { missing: 'INF353' },
              seats_left: 0,
              fits: false,
              fits_unchanged: false,
              unlocks: [],
              signals: [],
              score: 0,
            },
          ],
        },
      },
      'en',
    )
    expect(
      screen.getByRole('heading', { name: /Elective options · Technical elective/ }),
    ).toBeInTheDocument()
    expect(screen.getByText('chosen now')).toBeInTheDocument()
    // Fit, seats and unlocks are said once, not again as rank signals.
    expect(screen.getByText(/fits as is/)).toBeInTheDocument()
    expect(screen.getByText(/interest/)).toBeInTheDocument()
    expect(screen.getByText(/opens INF470/)).toBeInTheDocument()
    expect(screen.queryByText(/unlocks a course|seats open/)).not.toBeInTheDocument()
    // An option the student cannot take says why, in the plan pane's words.
    expect(screen.getByText(/needs INF353, not passed yet/)).toBeInTheDocument()
  })

  it('the sections card lists times, teachers and seats and opens the timetable', async () => {
    const { onJump } = show({
      kind: 'sections',
      tool: 'get_sections',
      ref: 'INF351',
      data: {
        code: 'INF351',
        sections: [
          {
            id: 'INF351-02P',
            kind: 'practice',
            instructor: 'S. Aigerim',
            seats_left: 3,
            meetings: [{ day: 'wed', start: '10:30', end: '12:20', room: 'C-201' }],
            children: [],
            in_timetable: true,
            pinned: false,
          },
        ],
        bundles: [],
        bundles_total: 4,
        registered: [],
        links_known: true,
      },
    })
    expect(screen.getByText('INF351-02P')).toBeInTheDocument()
    expect(screen.getByText('в расписании')).toBeInTheDocument()
    expect(screen.getByText('ср 10:30–12:20 · S. Aigerim · 3 места')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Открыть в плане/ }))
    expect(onJump).toHaveBeenCalledWith({ kind: 'timetable' })
  })

  it('the alternatives card words the labels and the metrics', () => {
    show({
      kind: 'alternatives',
      tool: 'get_alternatives',
      ref: null,
      data: {
        alternatives: [
          {
            id: 'A',
            labels: ['fewest_gaps', 'free_day:mon'],
            penalty: 1,
            sections: 6,
            metrics: {
              gaps: 0,
              days: ['tue', 'wed'],
              earliest_start: '10:30',
              latest_end: '15:20',
              min_seats: 4,
            },
          },
        ],
      },
    })
    expect(screen.getByText('Вариант A')).toBeInTheDocument()
    expect(screen.getByText('меньше всего окон')).toBeInTheDocument()
    expect(screen.getByText('свободный понедельник')).toBeInTheDocument()
    expect(
      screen.getByText(/окон: 0 · 10:30–15:20 · дни: вт, ср · мин. мест: 4/),
    ).toBeInTheDocument()
  })

  it('the checklist card takes either shape: what finalize made, or the shown rows', async () => {
    const done = show({
      kind: 'checklist',
      tool: 'finalize_plan',
      ref: null,
      data: {
        status: 'done',
        sections: 7,
        riskiest: [{ section: 'INF361-01P', course: 'INF361', seats_left: 2, backups: 1 }],
        warnings: [],
      },
    })
    expect(
      screen.getByRole('heading', { name: 'Чеклист регистрации · 7 секций' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Регистрируйте первыми')).toBeInTheDocument()
    expect(screen.getByText('INF361-01P')).toBeInTheDocument()
    done.unmount()

    const { onJump } = show(
      {
        kind: 'checklist',
        tool: 'show',
        ref: null,
        data: {
          outdated: true,
          rows: [
            {
              section: 'MAT271-01N',
              course: 'MAT271',
              seats_left: null,
              registered: true,
              backups: 0,
            },
          ],
        },
      },
      'en',
    )
    expect(
      screen.getByRole('heading', { name: 'Registration checklist · 1 section' }),
    ).toBeInTheDocument()
    expect(screen.getByText('already registered · no backups')).toBeInTheDocument()
    expect(screen.getByText(/plan changed after/i)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Open in the plan/ }))
    expect(onJump).toHaveBeenCalledWith({ kind: 'checklist' })
  })

  it('the issues card shows each problem with a word, not only a colour', () => {
    show({
      kind: 'issues',
      tool: 'show',
      ref: null,
      data: {
        issues: [
          { code: 'over_credit_limit', severity: 'warning', ref: null },
          { code: 'slot_unchosen', severity: 'blocking', ref: 'INF3XX' },
        ],
      },
    })
    const items = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(items[0]).toHaveTextContent('кредитов больше ориентира')
    expect(items[0]).toHaveTextContent('предупреждение')
    expect(items[1]).toHaveTextContent('не выбран электив')
    expect(items[1]).toHaveTextContent('блокирует')
  })

  it('a kind this build does not know shows nothing', () => {
    const { container } = show({ kind: 'plan', tool: '', ref: null, data: {} } as never)
    expect(container).toBeEmptyDOMElement()
  })
})
