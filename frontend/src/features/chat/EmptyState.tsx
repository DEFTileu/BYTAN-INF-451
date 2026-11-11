import { BrandMark } from '@/components/ui/BrandMark'

const SUGGESTIONS = [
  {
    title: 'Build my timetable',
    detail: 'Conflict-free, from your plan',
    text: 'Build a conflict-free timetable from my study plan',
  },
  {
    title: 'Why is INF451 locked?',
    detail: 'See the missing prerequisite',
    text: 'Why is INF451 locked?',
  },
  {
    title: 'Suggest an elective',
    detail: 'Ranked by your interests',
    text: "Suggest an elective I'd like",
  },
  {
    title: 'Check my credits',
    detail: 'Against your credit limit',
    text: 'Check my credits against my limit',
  },
]

export function EmptyState({
  courses,
  credits,
  onSuggest,
  disabled,
}: {
  courses: number
  credits: number
  onSuggest: (text: string) => void
  disabled: boolean
}) {
  return (
    <div className="anim-rise flex flex-1 flex-col justify-center gap-6 pb-12">
      <span
        aria-hidden="true"
        className="flex h-12 w-12 items-center justify-center rounded-[14px] bg-brand"
      >
        <BrandMark className="h-8" />
      </span>
      <div className="flex flex-col gap-2">
        <h2 className="font-display text-[28px] leading-tight font-medium sm:text-[32px]">
          What should we plan?
        </h2>
        <p className="text-fg-muted">
          {courses > 0
            ? `Your study plan has ${courses} courses for ${credits} credits. Ask anything about them`
            : 'Ask anything about your courses and timetable'}
        </p>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {SUGGESTIONS.map((s) => (
          <button
            key={s.title}
            type="button"
            disabled={disabled}
            onClick={() => onSuggest(s.text)}
            className="press flex flex-col items-start gap-0.5 rounded-xl border border-line bg-surface-2 px-4 py-3 text-left hover:border-accent-soft hover:bg-surface disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span className="font-medium">{s.title}</span>
            <span className="text-xs text-fg-muted">{s.detail}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
