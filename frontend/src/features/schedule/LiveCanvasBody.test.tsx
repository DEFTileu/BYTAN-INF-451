import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { AssistantDraftRead, SectionRead, TimeSlotRead } from '@/api/generated'
import { LiveCanvasBody } from '@/features/schedule/LiveCanvasBody'

const monday: TimeSlotRead = { weekday: 'monday', start: '09:00:00', end: '10:50:00' }

function section(id: string, course_code: string, slots: TimeSlotRead[] = [monday]): SectionRead {
  return {
    id,
    course_code,
    kind: 'N',
    number: id.slice(-3, -1),
    capacity: 60,
    enrolled: 12,
    free_seats: 48,
    slots,
  }
}

const draft: AssistantDraftRead = {
  id: 'draft',
  title: 'Plan',
  revision: 1,
  updated_at: '2026-10-28T09:00:00Z',
  data_source: 'fixture',
  course_codes: ['INF271', 'INF451'],
  section_ids: ['INF271-01N', 'INF451-01N'],
  sections: [section('INF271-01N', 'INF271'), section('INF451-01N', 'INF451')],
  preferences: {},
  note: '',
  validation: {
    valid: false,
    complete: true,
    conflicts: [
      {
        first_section_id: 'INF271-01N',
        second_section_id: 'INF451-01N',
        first_slot: monday,
        second_slot: monday,
        description: 'INF271-01N overlaps INF451-01N',
      },
    ],
    conflict_alternatives: [
      {
        section_id: 'INF271-01N',
        course_code: 'INF271',
        kind: 'N',
        alternatives: [
          section('INF271-02N', 'INF271', [
            { weekday: 'tuesday', start: '14:00:00', end: '15:50:00' },
          ]),
        ],
      },
    ],
  },
}

describe('LiveCanvasBody', () => {
  it('offers alternative sections under the timetable when the draft has a conflict', () => {
    render(
      <LiveCanvasBody
        state={{ draft, loading: false, error: null, retry: vi.fn() } as never}
        note=""
        onNoteChange={vi.fn()}
        onSendNote={vi.fn()}
        onReplace={vi.fn()}
        onRemove={vi.fn()}
        onPreferences={vi.fn()}
        onApply={vi.fn()}
        chatBusy={false}
        onChoose={vi.fn()}
      />,
    )

    expect(screen.getByRole('region', { name: 'Alternative sections' })).toBeInTheDocument()
    expect(screen.getByText(/INF271-02N \(Tue 14:00–15:50 · 48 seats free\)/)).toBeInTheDocument()
  })

  it('names the alternative sections in the chat language', () => {
    render(
      <LiveCanvasBody
        state={{ draft, loading: false, error: null, retry: vi.fn() } as never}
        note=""
        onNoteChange={vi.fn()}
        onSendNote={vi.fn()}
        onReplace={vi.fn()}
        onRemove={vi.fn()}
        onPreferences={vi.fn()}
        onApply={vi.fn()}
        chatBusy={false}
        onChoose={vi.fn()}
        language="ru"
      />,
    )

    expect(screen.getByRole('region', { name: 'Альтернативные секции' })).toBeInTheDocument()
  })
})
