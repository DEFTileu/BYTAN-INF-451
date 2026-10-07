import { useId, useState } from 'react'
import type { PreferencesRequest, Weekday } from '@/api/generated'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Label } from '@/components/ui/Label'
import { formatWeekdayLong } from '@/lib/time'

const DAYS: Weekday[] = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']

export function DraftPreferences({
  preferences,
  onSave,
  busy,
}: {
  preferences: PreferencesRequest
  onSave: (preferences: PreferencesRequest) => void
  busy: boolean
}) {
  const [values, setValues] = useState(preferences)
  const id = useId()
  const [instructors, setInstructors] = useState(
    preferences.preferred_instructors?.join(', ') ?? '',
  )
  const [errors, setErrors] = useState<{ time?: string; instructors?: string }>({})
  function toggle(field: 'preferred_free_days' | 'required_free_days', day: Weekday) {
    setValues((current) => ({
      ...current,
      [field]: current[field]?.includes(day)
        ? current[field]?.filter((value) => value !== day)
        : [...(current[field] ?? []), day],
    }))
  }
  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault()
        const names = instructors
          .split(',')
          .map((value) => value.trim())
          .filter(Boolean)
        const nextErrors: typeof errors = {}
        if (
          values.earliest_start &&
          values.latest_end &&
          values.earliest_start.slice(0, 5) >= values.latest_end.slice(0, 5)
        )
          nextErrors.time = 'Starting time must be earlier than finishing time.'
        if (names.length > 20) nextErrors.instructors = 'Enter at most 20 preferred instructors.'
        else if (names.some((name) => name.length > 120))
          nextErrors.instructors = 'Each instructor name must be 120 characters or fewer.'
        setErrors(nextErrors)
        if (Object.keys(nextErrors).length) return
        onSave({
          ...values,
          preferred_instructors: names,
        })
      }}
    >
      <h3 className="font-semibold">Draft preferences</h3>
      <p className="text-xs text-[var(--color-fg-muted)]">
        Time and teacher preferences rank variants. Required free days exclude classes on those
        days.
      </p>
      {(['preferred_free_days', 'required_free_days'] as const).map((field) => (
        <fieldset key={field} disabled={busy}>
          <legend className="text-sm font-medium">
            {field === 'preferred_free_days'
              ? 'Prefer free days (soft)'
              : 'Require free days (hard)'}
          </legend>
          <div className="flex flex-wrap gap-2">
            {DAYS.map((day) => (
              <label key={day} className="flex min-h-11 items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={values[field]?.includes(day) ?? false}
                  onChange={() => toggle(field, day)}
                />
                {formatWeekdayLong(day)}
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <div>
        <Label htmlFor={`${id}-earliest`}>Prefer starting after</Label>
        <Input
          id={`${id}-earliest`}
          type="time"
          value={values.earliest_start ?? ''}
          onChange={(event) =>
            setValues({ ...values, earliest_start: event.currentTarget.value || null })
          }
          disabled={busy}
          invalid={Boolean(errors.time)}
          aria-invalid={Boolean(errors.time)}
          aria-describedby={errors.time ? `${id}-time-error` : undefined}
        />
      </div>
      <div>
        <Label htmlFor={`${id}-latest`}>Prefer finishing before</Label>
        <Input
          id={`${id}-latest`}
          type="time"
          value={values.latest_end ?? ''}
          onChange={(event) =>
            setValues({ ...values, latest_end: event.currentTarget.value || null })
          }
          disabled={busy}
          invalid={Boolean(errors.time)}
          aria-invalid={Boolean(errors.time)}
          aria-describedby={errors.time ? `${id}-time-error` : undefined}
        />
        {errors.time ? (
          <p id={`${id}-time-error`} role="alert" className="text-sm text-[var(--color-danger)]">
            {errors.time}
          </p>
        ) : null}
      </div>
      <div>
        <Label htmlFor={`${id}-instructors`}>Preferred instructors (comma separated)</Label>
        <Input
          id={`${id}-instructors`}
          value={instructors}
          onChange={(event) => setInstructors(event.currentTarget.value)}
          disabled={busy}
          invalid={Boolean(errors.instructors)}
          aria-invalid={Boolean(errors.instructors)}
          aria-describedby={errors.instructors ? `${id}-instructors-error` : undefined}
        />
        {errors.instructors ? (
          <p
            id={`${id}-instructors-error`}
            role="alert"
            className="text-sm text-[var(--color-danger)]"
          >
            {errors.instructors}
          </p>
        ) : null}
      </div>
      <Button variant="secondary" type="submit" disabled={busy}>
        Save preferences
      </Button>
    </form>
  )
}
