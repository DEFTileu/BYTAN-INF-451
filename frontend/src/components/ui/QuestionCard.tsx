import { Check, ChevronDown, MessageCircleQuestion, X } from 'lucide-react'
import { useId, useState, type KeyboardEvent } from 'react'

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

/**
 * What the student has picked and typed but not yet submitted.
 *
 * Opaque to the caller: `selected` holds option ids plus, possibly, the card's own marker for the
 * "Other" row, so a caller must hold this value and hand it back rather than read it. It exists so
 * a thread that re-renders the same question somewhere else — a viewport crossing a breakpoint
 * moves the card between two subtrees, which remounts it — can keep the answer in progress instead
 * of silently dropping it.
 */
export interface QuestionDraft {
  selected: string[]
  other: string
}

/**
 * Who holds the answer in progress — the card, or the caller. All or nothing: a `draft` with no
 * `onDraftChange` would render a card that shows the caller's value and can never change it, so
 * the type does not allow one without the other.
 *
 * The caller takes it when the same open question is rendered in more than one place, because the
 * card is then not always the same card. It receives an updater rather than a value for the same
 * reason `useState` does: two changes inside one render must not lose the first.
 */
export type QuestionDraftControl =
  | {
      draft: QuestionDraft
      onDraftChange: (update: (current: QuestionDraft) => QuestionDraft) => void
    }
  | { draft?: undefined; onDraftChange?: undefined }

export type QuestionLabels = {
  question: string
  answered: string
  other: string
  ownAnswer: string
  otherPlaceholder: string
  skip: string
  change: string
  collapse: string
  expand: string
  hintSingle: string
  hintMulti: string
  hintOther: string
  skipped: string
}
const DEFAULT_LABELS: QuestionLabels = {
  question: 'Question',
  answered: 'Answered',
  other: 'Other',
  ownAnswer: 'Your own answer',
  otherPlaceholder: 'Other — type your own answer',
  skip: 'Skip',
  change: 'Change',
  collapse: 'Collapse question',
  expand: 'Expand question',
  hintSingle: 'Pick one option to continue.',
  hintMulti: 'Pick at least one to continue.',
  hintOther: 'Type your answer, or pick an option.',
  skipped: 'Skipped.',
}

const OTHER_ID = '__other__'
/** Only 1–9 get a shortcut; a tenth option would need a two-key sequence nobody would discover. */
const MAX_SHORTCUT = 9
/**
 * Choices arrive one after another, in reading order. The stagger stops growing after the fifth
 * row, so a long list still settles inside the 300ms product-motion budget (docs/design-system.md):
 * 4 × 25ms of delay plus the 200ms `option` animation.
 */
const STAGGER_MS = 25
const STAGGER_STEPS = 4

function staggerDelay(index: number) {
  return { animationDelay: `${Math.min(index, STAGGER_STEPS) * STAGGER_MS}ms` }
}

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
  draft,
  onDraftChange,
  onSubmit,
  onSkip,
  onDismiss,
  onReopen,
  onBack,
  backLabel = 'Back',
  disabled = false,
  maxOtherLength = 500,
  labels = DEFAULT_LABELS,
}: {
  question: string
  options: QuestionOption[]
  mode: 'single' | 'multi'
  allowOther?: boolean
  submitLabel?: string
  disabled?: boolean
  maxOtherLength?: number
  labels?: QuestionLabels
  /** Set once answered: the card becomes a record of the answer and stops accepting input. */
  answer?: QuestionAnswer
  /**
   * Pre-ticked option ids. Used when a question is reopened, so "Change" is an edit, not a redo.
   * The seed for the card's own draft; ignored when the caller holds the draft itself, which then
   * seeds it instead.
   */
  initialSelected?: string[]
  onSubmit: (answer: QuestionAnswer) => void
  onSkip?: () => void
  onDismiss?: () => void
  /** Given only where an answer can still be changed; without it the record has no controls. */
  onReopen?: () => void
  onBack?: () => void
  backLabel?: string
} & QuestionDraftControl) {
  const groupName = useId()
  const questionId = `${groupName}-question`
  const [ownDraft, setOwnDraft] = useState<QuestionDraft>(() => ({
    selected: initialSelected ?? [],
    other: '',
  }))
  const [collapsed, setCollapsed] = useState(false)

  // One of the two, never a mix: a caller either holds the draft or it does not.
  const current = draft ?? ownDraft
  const other = current.other

  function updateDraft(update: (current: QuestionDraft) => QuestionDraft) {
    if (onDraftChange === undefined) setOwnDraft(update)
    else onDraftChange(update)
  }

  const answered = answer !== undefined
  const otherFilled = allowOther && other.trim().length > 0
  // "Other" ticked with an empty field is not an answer — it is an empty one. Submit stays inert
  // and the hint below says what is missing, rather than accepting a blank and calling it a choice.
  const realSelection = current.selected.filter((id) => id !== OTHER_ID)
  const otherChosen = current.selected.includes(OTHER_ID)
  const canSubmit = realSelection.length > 0 || otherFilled
  const hint = canSubmit
    ? null
    : otherChosen
      ? labels.hintOther
      : mode === 'single'
        ? labels.hintSingle
        : labels.hintMulti

  function toggle(optionId: string) {
    updateDraft((value) => ({
      ...value,
      selected:
        mode === 'single'
          ? value.selected.includes(optionId)
            ? []
            : [optionId]
          : value.selected.includes(optionId)
            ? value.selected.filter((id) => id !== optionId)
            : [...value.selected, optionId],
    }))
  }

  function onOtherChange(text: string) {
    updateDraft((value) => ({
      selected: mode === 'single' ? (text.trim() ? [OTHER_ID] : []) : value.selected,
      other: text,
    }))
  }

  function submit() {
    if (!canSubmit || disabled) return
    const ordered = options
      .filter((option) => realSelection.includes(option.id))
      .map((option) => option.id)
    onSubmit(otherFilled ? { selected: ordered, other: other.trim() } : { selected: ordered })
  }

  // 1–9 pick the nth option, Enter submits. Both are ignored while the caret is in the "Other"
  // field, or typing "1" into a free-text answer would silently select a different row.
  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (answered || collapsed || disabled) return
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
    const rows = allowOther ? [...options, { id: OTHER_ID, title: labels.other }] : options
    const target = rows[index]
    if (!target) return
    if ('disabledReason' in target && target.disabledReason) return
    event.preventDefault()
    toggle(target.id)
  }

  return (
    <div
      onKeyDown={handleKeyDown}
      // Focusable so the thread can move focus to a newly asked question; -1 keeps it out of the
      // tab sequence, since the controls inside are already tab stops of their own.
      tabIndex={-1}
      className={cn(
        'overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-border)] transition-colors duration-200 ease-fluid',
        // An answered question is a record, not a control. It reads as a quieter surface so it is
        // not mistaken for something still waiting to be filled in.
        answered ? 'bg-[var(--color-surface-muted)]' : 'bg-[var(--color-surface)]',
      )}
    >
      {/* A thin label strip, not a heading: it says what kind of thing this is, and holds the
          card-level controls so they never compete with the question text for space. */}
      <div className="flex h-11 items-center gap-1.5 border-b sm:h-8 border-[var(--color-border)] pr-1 pl-3 text-xs text-[var(--color-fg-muted)]">
        <MessageCircleQuestion className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="mr-auto">{answered ? labels.answered : labels.question}</span>

        {answered ? (
          // No collapse control here: with the options gone there is nothing left to collapse, and
          // a chevron that changes nothing is worse than no chevron.
          onReopen ? (
            <button
              type="button"
              onClick={onReopen}
              className="h-11 rounded-[var(--radius-sm)] px-2 text-xs font-medium sm:h-6 text-[var(--color-primary)] transition-colors duration-150 ease-fluid hover:bg-[var(--color-surface)]"
            >
              {labels.change}
            </button>
          ) : null
        ) : (
          <>
            <button
              type="button"
              onClick={() => setCollapsed((value) => !value)}
              aria-expanded={!collapsed}
              aria-label={collapsed ? labels.expand : labels.collapse}
              className={HEADER_ICON_BUTTON}
            >
              <ChevronDown
                className={cn(
                  'size-3.5 transition-transform duration-200 ease-fluid',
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
                className={HEADER_ICON_BUTTON}
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </>
        )}
      </div>

      <div className="space-y-2 px-3 py-2.5">
        <p
          id={questionId}
          className={cn(
            'text-sm',
            answered ? 'text-[var(--color-fg-muted)]' : 'text-[var(--color-fg)]',
          )}
        >
          {question}
        </p>

        {answered ? (
          <AnsweredSummary options={options} answer={answer} skippedLabel={labels.skipped} />
        ) : collapsed ? null : (
          <>
            <fieldset disabled={disabled} aria-labelledby={questionId} className="space-y-px">
              {options.map((option, index) => (
                <OptionRow
                  key={option.id}
                  index={index}
                  option={option}
                  mode={mode}
                  groupName={groupName}
                  shortcut={index < MAX_SHORTCUT ? index + 1 : undefined}
                  checked={current.selected.includes(option.id)}
                  onToggle={() => toggle(option.id)}
                />
              ))}

              {allowOther ? (
                <OptionRow
                  index={options.length}
                  option={{ id: OTHER_ID, title: labels.other }}
                  mode={mode}
                  groupName={groupName}
                  shortcut={options.length < MAX_SHORTCUT ? options.length + 1 : undefined}
                  checked={current.selected.includes(OTHER_ID) || otherFilled}
                  onToggle={() => toggle(OTHER_ID)}
                  titleHidden
                >
                  <input
                    type="text"
                    value={other}
                    aria-label={labels.ownAnswer}
                    placeholder={labels.otherPlaceholder}
                    maxLength={maxOtherLength}
                    // Typing is the choice — not focusing. Merely tabbing through the field used to
                    // pick this row, which silently changed a `single` answer on the way past.
                    onChange={(event) => {
                      const value = event.target.value
                      // In `single`, free text competes with the options: it takes the slot, and
                      // clearing it hands the slot back.
                      onOtherChange(value)
                    }}
                    className="h-11 min-w-0 flex-1 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] px-2 text-sm text-[var(--color-fg)] transition-colors duration-150 ease-fluid placeholder:text-[var(--color-fg-subtle)] hover:border-[var(--color-border-strong)] sm:h-8"
                  />
                </OptionRow>
              ) : null}
            </fieldset>

            <div
              className="flex flex-wrap items-center justify-end gap-2 pt-0.5"
              role="group"
              aria-label="Question actions"
            >
              {onBack ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="mr-auto min-h-11 px-2"
                  onClick={onBack}
                  disabled={disabled}
                >
                  {backLabel}
                </Button>
              ) : null}
              {/* The reason Submit is inert is in text, never only in the button's dimmed state. */}
              {hint ? (
                // Keyed by its text, so a changed reason arrives visibly instead of swapping in place.
                <p
                  key={hint}
                  className={cn(
                    'animate-option text-xs text-[var(--color-fg-muted)]',
                    onBack ? 'order-first w-full' : 'mr-auto',
                  )}
                >
                  {hint}
                </p>
              ) : null}
              {onSkip ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-11 px-2"
                  onClick={onSkip}
                  disabled={disabled}
                >
                  {labels.skip}
                </Button>
              ) : null}
              <Button
                type="button"
                size="sm"
                className="h-11 px-2.5"
                disabled={!canSubmit || disabled}
                onClick={submit}
              >
                {submitLabel}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

const HEADER_ICON_BUTTON =
  'grid size-11 shrink-0 place-items-center rounded-[var(--radius-sm)] sm:size-6 text-[var(--color-fg-muted)] transition-colors duration-150 ease-fluid hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-fg)]'

function AnsweredSummary({
  options,
  answer,
  skippedLabel,
}: {
  options: QuestionOption[]
  answer: QuestionAnswer
  skippedLabel: string
}) {
  const titles = options
    .filter((option) => answer.selected.includes(option.id))
    .map((option) => option.title)
  if (answer.other) titles.push(answer.other)

  return titles.length === 0 ? (
    <p className="animate-option text-sm text-[var(--color-fg-muted)]">{skippedLabel}</p>
  ) : (
    // A list, not a row of chips: these are what was answered, and nothing here is pressable.
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1">
      {titles.map((title, index) => (
        <li
          key={title}
          style={staggerDelay(index)}
          className="inline-flex animate-option items-center gap-1.5 text-sm text-[var(--color-fg)]"
        >
          <Check className="size-3.5 shrink-0 text-[var(--color-success)]" aria-hidden="true" />
          {title}
        </li>
      ))}
    </ul>
  )
}

function OptionRow({
  index,
  option,
  mode,
  groupName,
  shortcut,
  checked,
  onToggle,
  titleHidden = false,
  children,
}: {
  /** Position in the list, for the entrance stagger. */
  index: number
  option: QuestionOption
  mode: 'single' | 'multi'
  groupName: string
  shortcut?: number
  checked: boolean
  onToggle: () => void
  /** The title stays the control's accessible name but is not drawn — the "Other" row shows its field instead. */
  titleHidden?: boolean
  children?: React.ReactNode
}) {
  const disabled = Boolean(option.disabledReason)

  return (
    <div
      style={staggerDelay(index)}
      className={cn(
        '-mx-1.5 flex animate-option items-center gap-2 rounded-[var(--radius-sm)] px-1.5 transition-[background-color,transform] duration-150 ease-fluid',
        // The native input is visually hidden, so the row carries its focus ring.
        'has-[input:not([type=text]):focus-visible]:outline-2 has-[input:not([type=text]):focus-visible]:outline-[var(--color-primary)]',
        // The press registers before the state does. Not on the "Other" row: pressing into its text
        // field is typing, not choosing.
        disabled
          ? 'opacity-60'
          : !children && 'hover:bg-[var(--color-surface-muted)] active:scale-[0.99]',
      )}
    >
      {/* The label covers the badge and title, and deliberately NOT `children`: the "Other" row
          holds a text field, and a field inside its own label hands every click and caret
          placement to the control the label points at. */}
      <label
        className={cn(
          // The height is on the label, not the row: only the label toggles the input, so a
          // 44px row around a one-line label left its top and bottom dead to a thumb. Compact on
          // a pointer, 44px on a phone — docs/design-system.md, mobile.
          'flex min-h-11 items-center gap-2.5 py-1 sm:min-h-8',
          // The "Other" row draws only its badge here (the field sits beside the label), so the
          // label gets a 44px width of its own on a phone rather than the badge's 20px.
          children ? 'min-w-11 justify-center sm:min-w-0' : 'min-w-0 flex-1',
          disabled ? 'cursor-not-allowed' : 'cursor-pointer',
        )}
      >
        <input
          type={mode === 'single' ? 'radio' : 'checkbox'}
          name={mode === 'single' ? groupName : undefined}
          checked={checked}
          disabled={disabled}
          onChange={onToggle}
          className="sr-only"
        />

        {/* The badge is the indicator: it names the 1–9 shortcut, and fills when picked. `multi`
            swaps the digit for a tick, so a filled badge there reads as "one of several". */}
        <span
          aria-hidden="true"
          className={cn(
            'mt-px grid size-5 shrink-0 place-items-center rounded-[var(--radius-sm)] border text-xs font-medium transition-colors duration-150 ease-fluid',
            checked
              ? 'border-[var(--color-primary)] bg-[var(--color-primary)] text-[var(--color-primary-fg)]'
              : 'border-[var(--color-border-strong)] text-[var(--color-fg-muted)]',
          )}
        >
          {/* Both mount fresh when checked, so the pop plays once per press, not on re-render. */}
          {checked && mode === 'multi' ? (
            <Check className="size-3 animate-pop" strokeWidth={3} aria-hidden="true" />
          ) : (
            <span key={checked ? 'on' : 'off'} className={cn(checked && 'animate-pop')}>
              {shortcut}
            </span>
          )}
        </span>

        <span className={cn('min-w-0 flex-1 text-sm', titleHidden && 'sr-only')}>
          <span className="text-[var(--color-fg)]">{option.title}</span>
          {option.description ? (
            <span className="text-[var(--color-fg-muted)]"> {option.description}</span>
          ) : null}
          {option.disabledReason ? (
            <span className="mt-0.5 block text-xs text-[var(--color-fg-muted)]">
              {option.disabledReason}
            </span>
          ) : null}
        </span>
      </label>

      {children}
    </div>
  )
}
