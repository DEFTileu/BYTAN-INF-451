import type { PreferencesRequest } from '@/api/generated'
import { Button } from '@/components/ui/Button'
import { formatTime, formatWeekdayLong } from '@/lib/time'
import { variantCopy } from '@/features/schedule/variantCopy'

const SHOWN_INSTRUCTORS = 2

function describe(preferences: PreferencesRequest | null | undefined, language: string): string[] {
  const copy = variantCopy(language)
  if (!preferences) return []
  const days = (list: readonly string[] | undefined, required: boolean) =>
    (list ?? []).map((day) => copy.prefFree(formatWeekdayLong(day, language), required))
  const instructors = preferences.preferred_instructors ?? []
  return [
    ...(preferences.earliest_start
      ? [copy.prefEarliest(formatTime(preferences.earliest_start))]
      : []),
    ...(preferences.latest_end ? [copy.prefLatest(formatTime(preferences.latest_end))] : []),
    ...days(preferences.preferred_free_days, false),
    ...days(preferences.required_free_days, true),
    ...(instructors.length
      ? [
          copy.prefInstructors(
            instructors.slice(0, SHOWN_INSTRUCTORS).join(', '),
            instructors.length - SHOWN_INSTRUCTORS,
          ),
        ]
      : []),
  ]
}

/** The preferences the build used, as one wrapped line. The button only exists when a handler does. */
export function PreferencesUsed({
  preferences,
  language = 'en',
  onChange,
  busy = false,
}: {
  preferences?: PreferencesRequest | null
  language?: string
  onChange?: () => void
  busy?: boolean
}) {
  const copy = variantCopy(language)
  const items = describe(preferences, language)
  return (
    <div className="flex flex-col gap-2 text-sm @min-[42rem]:flex-row @min-[42rem]:items-center @min-[42rem]:justify-between">
      <div className="min-w-0 space-y-1">
        <p className="text-xs font-medium text-[var(--color-fg-muted)]">{copy.prefsUsed}</p>
        {items.length ? (
          <ul className="flex flex-wrap gap-x-4 gap-y-1">
            {items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        ) : (
          <p>{copy.noPrefs}</p>
        )}
      </div>
      {onChange ? (
        <div className="space-y-1">
          <Button
            variant="secondary"
            className="w-full @min-[42rem]:w-auto"
            disabled={busy}
            onClick={onChange}
          >
            {items.length ? copy.changePrefs : copy.setPrefs}
          </Button>
          {busy ? <p className="text-xs text-[var(--color-fg-muted)]">{copy.waitBuild}</p> : null}
        </div>
      ) : null}
    </div>
  )
}
