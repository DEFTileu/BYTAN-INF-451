import { Check, ChevronDown, X } from 'lucide-react'
import { useId, useRef, useState, type KeyboardEvent } from 'react'

import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'

export interface QuestionOption {
  id: string
  title: string
  /** One line under the title. Not decoration — it is where a choice explains itself. */
  description?: string
  /**
   * Why this option cannot be picked, in text. The design system does not accept a disabled
   * control whose reason lives only in a tooltip, so passing a reason is what disables an option;
   * there is no separate `disabled` flag to get out of sync with it.
   */
  disabledReason?: string
}

export interface QuestionAnswer {
  /** Option ids, in the order the options were given. Empty when only `other` was filled in. */
  selected: string[]
  /** Free text from the "Other" row, trimmed. Absent when the row was left empty. */
  other?: string
}

const OTHER_ID = '__other__'
/** Only 1–9 get a shortcut; a tenth option would need a two-key sequence nobody would discover. */
const MAX_SHORTCUT = 9

/**
 * The assistant's structured question: a list of options the student answers, then submits.
 *
 * A primitive on purpose — it knows about options and selection, never about courses, sections or
 * eligibility. The assistant decides *what* to ask; this decides how asking looks. That split is
 * the frontend half of the rule in CLAUDE.md §4: deterministic services decide, the LLM explains,
 * and neither of them gets to invent a control.
 *
 * `single` renders a real radio group and `multi` real checkboxes, so arrow keys, Space, screen
 * reader group semantics and form labelling all come from the platform rather than from
 * `aria-*` guesswork. The number badges are an affordance for the 1–9 shortcut, not the mechanism.
 *
 * The 1–9 shortcut is scoped to the card, which has to hold focus for it to fire — deliberately
 * not a document-level listener. The assistant thread can show more than one open question at a
 * time, and a global handler would make "2" answer all of them at once; it would also fight the
 * composer the student types into. Tab reaches the card, and from there the digits work.
 */
export function QuestionCard({
  question,
  options,
  mode,
  allowOther = true,
  submitLabel = 'Submit',
  answer,
  initialSelected,
  onSubmit,
  onSkip,
  onDismiss,
  onReopen,
}: {
  question: string
  options: QuestionOption[]
  mode: 'single' | 'multi'
  allowOther?: boolean
  submitLabel?: string
  /** Set once answered: the card becomes a record of the answer and stops accepting input. */
  answer?: QuestionAnswer
  /** Pre-ticked option ids. Used when a question is reopened, so "Change" is an edit, not a redo. */
  initialSelected?: string[]
  onSubmit: (answer: QuestionAnswer) => void
  onSkip?: () => void
  onDismiss?: () => void
  /** Given only where an answer can still be changed; without it the record has no controls. */
  onReopen?: () => void
}) {
  const groupName = useId()
  const questionId = `${groupName}-question`
  const [draft, setDraft] = useState<string[]>(() => initialSelected ?? [])
  const [other, setOther] = useState('')
  const [collapsed, setCollapsed] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  const answered = answer !== undefined
  const otherFilled = allowOther && other.trim().length > 0
  // "Other" ticked with an empty field is not an answer — it is an empty one. Submit stays inert
  // and the hint below says what is missing, rather than accepting a blank and calling it a choice.
  const realSelection = draft.filter((id) => id !== OTHER_ID)
  const otherChosen = draft.includes(OTHER_ID)
  const canSubmit = realSelection.length > 0 || otherFilled

  function toggle(optionId: string) {
    setDraft((current) => {
      if (mode === 'single') return current.includes(optionId) ? [] : [optionId]
      return current.includes(optionId)
        ? current.filter((id) => id !== optionId)
        : [...current, optionId]
    })
  }

  function submit() {
    if (!canSubmit) return
    const ordered = options
      .filter((option) => realSelection.includes(option.id))
      .map((option) => option.id)
    onSubmit(otherFilled ? { selected: ordered, other: other.trim() } : { selected: ordered })
  }

  // 1–9 pick the nth option, Enter submits. Both are ignored while the caret is in the "Other"
  // field, or typing "1" into a free-text answer would silently select a different row.
  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (answered || collapsed) return
    if (event.target instanceof HTMLInputElement && event.target.type === 'text') {
      if (event.key === 'Enter') {
        event.preventDefault()
        submit()
      }
      return
    }
    if (event.key === 'Enter' && canSubmit) {
      event.preventDefault()
      submit()
      return
    }
    const index = Number(event.key) - 1
    if (!Number.isInteger(index) || index < 0 || index >= MAX_SHORTCUT) return
    const rows = allowOther ? [...options, { id: OTHER_ID, title: 'Other' }] : options
    const target = rows[index]
    if (!target) return
    if ('disabledReason' in target && target.disabledReason) return
    event.preventDefault()
    toggle(target.id)
  }

  return (
    <div
      ref={rootRef}
      onKeyDown={handleKeyDown}
      // Focusable so the thread can move focus to a newly asked question; -1 keeps it out of the
      // tab sequence, since the controls inside are already tab stops of their own.
      tabIndex={-1}
      className={cn(
        'rounded-[var(--radius-md)] border',
        // An answered question is a record, not a control. It reads as a quieter surface so it is
        // not mistaken for something still waiting to be filled in.
        answered
          ? 'border-transparent bg-[var(--color-surface-muted)]'
          : 'border-[var(--color-border)] bg-[var(--color-surface)] shadow-[var(--shadow-sm)]',
      )}
    >
      <div className="flex items-start gap-2 px-4 pt-3.5 pb-1">
        <p
          id={questionId}
          className={cn(
            'min-w-0 flex-1 text-sm',
            answered
              ? 'font-medium text-[var(--color-fg-muted)]'
              : 'font-semibold text-[var(--color-fg)]',
          )}
        >
          {question}
        </p>

        {answered ? (
          // No collapse control here: with the options gone there is nothing left to collapse, and
          // a chevron that changes nothing is worse than no chevron.
          onReopen ? (
            <button
              type="button"
              onClick={onReopen}
              className="shrink-0 rounded-[var(--radius-sm)] px-2 py-1 text-xs font-medium text-[var(--color-primary)] transition-colors duration-150 ease-fluid hover:bg-[var(--color-surface)]"
            >
              Change
            </button>
          ) : null
        ) : (
          <>
            <button
              type="button"
              onClick={() => setCollapsed((value) => !value)}
              aria-expanded={!collapsed}
              aria-label={collapsed ? 'Expand question' : 'Collapse question'}
              className="grid size-7 shrink-0 place-items-center rounded-[var(--radius-sm)] text-[var(--color-fg-muted)] transition-colors duration-150 ease-fluid hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-fg)]"
            >
              <ChevronDown
                className={cn(
                  'size-4 transition-transform duration-200 ease-fluid',
                  collapsed && '-rotate-90',
                )}
                aria-hidden="true"
              />
            </button>
            {onDismiss ? (
              <button
                type="button"
                onClick={onDismiss}
                aria-label="Dismiss question"
                className="grid size-7 shrink-0 place-items-center rounded-[var(--radius-sm)] text-[var(--color-fg-muted)] transition-colors duration-150 ease-fluid hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-fg)]"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            ) : null}
          </>
        )}
      </div>

      {answered ? (
        <AnsweredSummary options={options} answer={answer} />
      ) : collapsed ? null : (
        <>
          <fieldset aria-labelledby={questionId} className="space-y-1.5 px-3 pt-1.5 pb-3">
            {options.map((option, index) => (
              <OptionRow
                key={option.id}
                option={option}
                mode={mode}
                groupName={groupName}
                shortcut={index < MAX_SHORTCUT ? index + 1 : undefined}
                checked={draft.includes(option.id)}
                onToggle={() => toggle(option.id)}
              />
            ))}

            {allowOther ? (
              <OptionRow
                option={{ id: OTHER_ID, title: 'Other' }}
                mode={mode}
                groupName={groupName}
                shortcut={options.length < MAX_SHORTCUT ? options.length + 1 : undefined}
                checked={draft.includes(OTHER_ID) || otherFilled}
                onToggle={() => toggle(OTHER_ID)}
              >
                <input
                  type="text"
                  value={other}
                  aria-label="Your own answer"
                  placeholder="Type your own answer here"
                  // Typing is the choice — not focusing. Merely tabbing through the field used to
                  // pick this row, which silently changed a `single` answer on the way past.
                  onChange={(event) => {
                    const value = event.target.value
                    setOther(value)
                    // In `single`, free text competes with the options: it takes the slot, and
                    // clearing it hands the slot back.
                    if (mode === 'single') setDraft(value.trim() ? [OTHER_ID] : [])
                  }}
                  className="mt-2 h-10 w-full rounded-[var(--radius-sm)] border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-fg)] transition-colors duration-150 ease-fluid placeholder:text-[var(--color-fg-subtle)]"
                />
              </OptionRow>
            ) : null}
          </fieldset>

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--color-border)] px-3 py-2.5">
            {/* The reason Submit is inert is in text, never only in the button's dimmed state. */}
            {!canSubmit ? (
              <p className="mr-auto text-xs text-[var(--color-fg-muted)]">
                {otherChosen
                  ? 'Type your answer, or pick an option.'
                  : mode === 'single'
                    ? 'Pick one option to continue.'
                    : 'Pick at least one to continue.'}
              </p>
            ) : null}
            {onSkip ? (
              <Button type="button" variant="secondary" size="sm" onClick={onSkip}>
                Skip
              </Button>
            ) : null}
            <Button type="button" size="sm" disabled={!canSubmit} onClick={submit}>
              {submitLabel}
            </Button>
          </div>
        </>
      )}
    </div>
  )
}

function AnsweredSummary({
  options,
  answer,
}: {
  options: QuestionOption[]
  answer: QuestionAnswer
}) {
  const titles = options
    .filter((option) => answer.selected.includes(option.id))
    .map((option) => option.title)
  if (answer.other) titles.push(answer.other)

  return (
    <div className="px-4 pb-3.5">
      {titles.length === 0 ? (
        <p className="text-sm text-[var(--color-fg-muted)]">Skipped.</p>
      ) : (
        // A list, not a row of chips: these are what was answered, and nothing here is pressable.
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {titles.map((title) => (
            <li
              key={title}
              className="inline-flex items-center gap-1.5 text-sm text-[var(--color-fg)]"
            >
              <Check className="size-3.5 shrink-0 text-[var(--color-success)]" aria-hidden="true" />
              {title}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function OptionRow({
  option,
  mode,
  groupName,
  shortcut,
  checked,
  onToggle,
  children,
}: {
  option: QuestionOption
  mode: 'single' | 'multi'
  groupName: string
  shortcut?: number
  checked: boolean
  onToggle: () => void
  children?: React.ReactNode
}) {
  const disabled = Boolean(option.disabledReason)

  return (
    <div
      className={cn(
        // 44px minimum touch target comes from the padding plus two text lines.
        'rounded-[var(--radius-sm)] border p-3 transition-colors duration-150 ease-fluid',
        checked
          ? 'border-[var(--color-primary)] bg-[var(--color-surface)]'
          : 'border-transparent bg-[var(--color-surface-muted)] hover:border-[var(--color-border-strong)]',
        disabled && 'opacity-60 hover:border-transparent',
      )}
    >
      {/* The label covers the title and the indicator, and deliberately NOT `children`: the
          "Other" row holds a text field, and a field inside its own label hands every click and
          caret placement to the control the label points at. */}
      <label
        className={cn('flex items-start gap-3', disabled ? 'cursor-not-allowed' : 'cursor-pointer')}
      >
        <input
          type={mode === 'single' ? 'radio' : 'checkbox'}
          name={mode === 'single' ? groupName : undefined}
          checked={checked}
          disabled={disabled}
          onChange={onToggle}
          className="sr-only"
        />

        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-[var(--color-fg)]">{option.title}</span>
          {option.description ? (
            <span className="mt-0.5 block text-xs leading-relaxed text-[var(--color-fg-muted)]">
              {option.description}
            </span>
          ) : null}
          {option.disabledReason ? (
            <span className="mt-1 block text-xs leading-relaxed text-[var(--color-fg-muted)]">
              {option.disabledReason}
            </span>
          ) : null}
        </span>

        {mode === 'multi' ? (
          <span
            aria-hidden="true"
            className={cn(
              'mt-0.5 grid size-5 shrink-0 place-items-center rounded-[var(--radius-sm)] border transition-colors duration-150 ease-fluid',
              checked
                ? 'border-[var(--color-primary)] bg-[var(--color-primary)] text-[var(--color-primary-fg)]'
                : 'border-[var(--color-border-strong)] bg-[var(--color-surface)]',
            )}
          >
            {/* Mounts only when checked, so the pop plays once per press rather than on re-render. */}
            {checked ? (
              <Check className="size-3 animate-pop" strokeWidth={3} aria-hidden="true" />
            ) : null}
          </span>
        ) : checked ? (
          // Round, and a dot rather than a tick. A square check here would read as a checkbox and
          // promise that a second option can be added — which in `single` it cannot.
          <span
            aria-hidden="true"
            className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border border-[var(--color-primary)] bg-[var(--color-surface)]"
          >
            <span className="size-2.5 animate-pop rounded-full bg-[var(--color-primary)]" />
          </span>
        ) : shortcut ? (
          <span
            aria-hidden="true"
            className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-[var(--radius-sm)] border border-[var(--color-border)] text-[11px] font-medium text-[var(--color-fg-subtle)]"
          >
            {shortcut}
          </span>
        ) : null}
      </label>

      {children}
    </div>
  )
}
