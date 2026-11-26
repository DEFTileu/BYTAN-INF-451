/** Next steps and short answers: one pill each, stacked, a tap is the answer. */
export function StepButtons({
  steps,
  label,
  disabled = false,
  onPick,
}: {
  steps: { id: string; label: string }[]
  label: string
  disabled?: boolean
  onPick: (id: string, label: string) => void
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-col items-start gap-1.5">
      {steps.map((s) => (
        <button
          key={s.id}
          type="button"
          disabled={disabled}
          onClick={() => onPick(s.id, s.label)}
          className="press inline-flex min-h-[34px] max-w-full cursor-pointer items-center rounded-full border border-line-strong bg-surface px-3.5 py-1 text-left text-[13px] hover:border-accent-soft disabled:cursor-not-allowed disabled:opacity-50 max-sm:min-h-11"
        >
          {s.label}
        </button>
      ))}
    </div>
  )
}
