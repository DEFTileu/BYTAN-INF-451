import type { QuestionV2 } from '@/api/assistantV2'
import type { PlanView } from '@/api/types'
import { STRINGS } from '@/features/plan/strings'
import type { Lang } from '@/features/plan/types'
import { CHAT } from './strings'

/** What the student's side of the chat says for a click: the option's label, as the server will store it. */
export function saidFor(question: QuestionV2, optionId: string): string {
  const option = question.options.find((o) => o.id === optionId)
  // The server stores the bare id for these four; the label here keeps the bubble the same after a reload.
  const bare = ['choose_elective', 'choose_alternative', 'pick_section', 'relax'].includes(
    question.purpose,
  )
  return bare ? optionId : (option?.label ?? optionId)
}

/**
 * A next step of the plan (`view.next_actions`) in words. The codes are the plan contract's:
 * choose_elective:<slot>, decide_retake:<code>, resolve_issue:<code>, show_timetable,
 * show_alternatives, finalize, refresh_seats.
 */
export function nextStepLabel(action: string, view: PlanView, lang: Lang): string {
  const t = CHAT[lang].empty.next
  const [kind, ...rest] = action.split(':')
  const ref = rest.join(':')
  switch (kind) {
    case 'choose_elective':
      return t.choose_elective(view.slots.find((s) => s.code === ref)?.group ?? ref)
    case 'decide_retake':
      return t.decide_retake(ref)
    case 'resolve_issue': {
      const issue = view.issues.find((i) => i.code === ref)
      return t.resolve_issue(
        STRINGS[lang].issue[ref as keyof typeof STRINGS.ru.issue] ?? issue?.message ?? ref,
      )
    }
    case 'show_timetable':
    case 'show_alternatives':
    case 'finalize':
    case 'refresh_seats':
      return t[kind]
    default:
      return action
  }
}
