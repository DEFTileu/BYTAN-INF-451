import { useRef, useState, type FormEvent } from 'react'

import type { StudentStudiesRead } from '@/api/generated'
import { FormField } from '@/components/ui/FormField'
import { Input } from '@/components/ui/Input'
import { saveErrorsByField } from '@/features/account/saveError'
import { SaveErrorAlert } from '@/features/account/SaveErrorAlert'
import { SaveRow } from '@/features/account/SaveRow'
import { useSaveErrorFocus } from '@/features/account/useSaveErrorFocus'
import { useUpdateStudies } from '@/features/account/useUpdateStudies'
import { characterCount } from '@/lib/validation'

const FIELDS = ['program', 'year'] as const

/** `PROGRAM_MIN_LENGTH`/`PROGRAM_MAX_LENGTH` and `YEAR_MIN`/`YEAR_MAX` in `backend/app/schemas/account.py`. */
const PROGRAM_MIN_LENGTH = 2
const PROGRAM_MAX_LENGTH = 120
const YEAR_MIN = 1
const YEAR_MAX = 6

function validateProgram(value: string): string | undefined {
  const trimmed = value.trim()
  if (!trimmed) return 'Enter your degree programme.'
  if (characterCount(trimmed) < PROGRAM_MIN_LENGTH) {
    return 'Enter your programme as you would recognise it on your profile.'
  }
  if (characterCount(trimmed) > PROGRAM_MAX_LENGTH) {
    return `Programme can be at most ${PROGRAM_MAX_LENGTH} characters.`
  }
  return undefined
}

function validateYear(value: string): string | undefined {
  const year = Number(value.trim())
  if (!value.trim() || !Number.isInteger(year) || year < YEAR_MIN || year > YEAR_MAX) {
    return `Enter your year of study as a whole number between ${YEAR_MIN} and ${YEAR_MAX}.`
  }
  return undefined
}

/**
 * The studies fields and their save, mounted only once the stored values are known so the inputs
 * start from them. No current-password gate: these are not credentials.
 *
 * `saved === null` is the empty state — nothing stored yet. There, "Nothing changed yet" would be
 * false (any valid pair is a change), so the reason goes; `Save` is present, and waits only for
 * both fields to hold something, saying so in words, as every disabled control on this screen does.
 */
export function StudiesForm({ saved }: { saved: StudentStudiesRead | null }) {
  const mutation = useUpdateStudies()
  const savedProgram = saved?.program ?? ''
  const savedYear = saved ? String(saved.year) : ''
  const [program, setProgram] = useState(savedProgram)
  const [year, setYear] = useState(savedYear)
  const [programError, setProgramError] = useState<string>()
  const [yearError, setYearError] = useState<string>()

  const programRef = useRef<HTMLInputElement>(null)
  const yearRef = useRef<HTMLInputElement>(null)
  const alertRef = useRef<HTMLDivElement>(null)
  useSaveErrorFocus(mutation.error, FIELDS, { program: programRef, year: yearRef }, alertRef)

  const isSaving = mutation.isPending
  const disabledReason =
    saved === null
      ? program.trim() && year.trim()
        ? undefined
        : 'Fill in both fields to create your study record.'
      : program.trim() !== savedProgram || year.trim() !== savedYear
        ? undefined
        : 'Nothing changed yet'

  const serverErrors = saveErrorsByField(mutation.error, FIELDS)
  const alertError = mutation.error && !Object.keys(serverErrors).length ? mutation.error : null
  const shownProgramError = programError ?? serverErrors.program
  const shownYearError = yearError ?? serverErrors.year

  function retire() {
    if (mutation.isSuccess || mutation.isError) mutation.reset()
  }

  function submit() {
    const nextProgram = validateProgram(program)
    const nextYear = validateYear(year)
    setProgramError(nextProgram)
    setYearError(nextYear)
    if (nextProgram) return programRef.current?.focus()
    if (nextYear) return yearRef.current?.focus()

    mutation.mutate(
      { program: program.trim(), year: Number(year.trim()) },
      {
        onSuccess: (stored) => {
          setProgram(stored.program ?? '')
          setYear(String(stored.year))
        },
      },
    )
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    submit()
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      aria-busy={isSaving || undefined}
      className="space-y-4"
    >
      {alertError ? (
        <SaveErrorAlert
          alertRef={alertRef}
          title="Could not save your studies"
          error={alertError}
          onRetry={submit}
        />
      ) : null}

      <FormField id="program" label="Program" error={shownProgramError}>
        {(inputProps) => (
          <Input
            {...inputProps}
            ref={programRef}
            name="program"
            invalid={Boolean(shownProgramError)}
            value={program}
            disabled={isSaving}
            onChange={(event) => {
              setProgram(event.target.value)
              retire()
              if (programError) setProgramError(validateProgram(event.target.value))
            }}
            onBlur={() => setProgramError(validateProgram(program))}
          />
        )}
      </FormField>

      <FormField id="year" label="Year of study" error={shownYearError}>
        {(inputProps) => (
          <Input
            {...inputProps}
            ref={yearRef}
            type="number"
            inputMode="numeric"
            min={YEAR_MIN}
            max={YEAR_MAX}
            step={1}
            name="year"
            invalid={Boolean(shownYearError)}
            value={year}
            disabled={isSaving}
            onChange={(event) => {
              setYear(event.target.value)
              retire()
              if (yearError) setYearError(validateYear(event.target.value))
            }}
            onBlur={() => setYearError(validateYear(year))}
          />
        )}
      </FormField>

      <SaveRow
        id="studies"
        isSaving={isSaving}
        disabledReason={disabledReason}
        savedMessage={mutation.isSuccess ? 'Studies saved' : undefined}
      />
    </form>
  )
}
