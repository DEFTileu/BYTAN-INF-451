import type { Chat, Me, Message, Profile, Variant } from '@/api/types'

export const ME: Me = {
  id: 'u1',
  email: 'student@sdu.edu.kz',
  first_name: 'Dana',
  last_name: 'Serikova',
  program: 'Information Systems',
  year: 3,
  credit_limit: 21,
  source: 'email',
  language: 'en',
  theme: 'system',
  is_admin: false,
  demo_data: true,
  synced_at: null,
}

export const PROFILE: Profile = {
  me: ME,
  transcript: [],
  study_plan: ['INF271', 'INF351', 'MAT271', 'INF372'],
  preferences: { earliest_start: null, free_days: [] },
}

export const VARIANT: Variant = {
  id: 'v-c',
  section_ids: ['INF271-01P'],
  meetings: [
    {
      section_id: 'INF271-01P',
      course_code: 'INF271',
      kind: 'practice',
      weekday: 'thu',
      start: '08:30',
      end: '10:20',
      room: 'B-115',
    },
  ],
  metrics: {
    early_days: 1,
    free_day_classes: 0,
    gaps: 0,
    tightest_section: null,
    tightest_seats: null,
  },
  conflicts: [],
}

export const ASSISTANT_REPLY: Message = {
  id: 'm-2',
  role: 'assistant',
  text: 'Here is a plan.',
  tools: [],
  cards: [],
  question: null,
  created_at: '2026-11-12T09:00:00Z',
}

export function chatFixture(id: string, messages: Message[] = []): Chat {
  return { id, title: 'Spring plan', messages, variants: [], saved: null }
}
