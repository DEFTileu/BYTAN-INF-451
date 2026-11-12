import type { ReactNode } from 'react'
import type { BuildTimetableResponse, PreferencesRequest } from '@/api/generated'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { formatWeekdayLong } from '@/lib/time'
import { scheduleCopy } from '@/features/schedule/scheduleCopy'
import { variantCopy } from '@/features/schedule/variantCopy'

const MAX_SETS = 3

/** Why there is no timetable and the one thing to change, from what the backend returned. */
export function NoTimetableCause({
  result,
  preferences,
  language = 'en',
  chatBusy = false,
  onChangeCourses,
  onChangePreferences,
}: {
  result: BuildTimetableResponse
  preferences?: PreferencesRequest | null
  language?: string
  chatBusy?: boolean
  onChangeCourses?: () => void
  onChangePreferences?: () => void
}) {
  const copy = variantCopy(language)
  const names = scheduleCopy(language)
  const unavailable = result.unavailable_courses ?? []
  // A course whose own sections overlap also arrives as a same-course pair; the one-course set says it.
  const pairs = (result.blocking_pairs ?? []).filter(
    (pair) => pair.first_course !== pair.second_course,
  )
  const pairKeys = new Set(
    pairs.map((pair) => [pair.first_course, pair.second_course].sort().join('+')),
  )
  // A two-course set that is already a blocking pair says nothing new; one course or 3+ do.
  const informativeSets = (result.blocking_course_sets ?? []).filter(
    (set) => set.courses.length !== 2 || !pairKeys.has([...set.courses].sort().join('+')),
  )
  const sets = informativeSets.slice(0, MAX_SETS)
  const hiddenSets = informativeSets.length - sets.length
  // Backend explanations are English; a localized lead sentence already says the same.
  const showBackendText = language === 'en'
  const requiredDays = preferences?.required_free_days ?? []
  const searchIncomplete = result.search_limit_reached === true || result.search_complete === false
  const hasConflicts = pairs.length > 0 || sets.length > 0
  const wantsPreferences = (unavailable.length > 0 && requiredDays.length > 0) || searchIncomplete
  const wantsCourses = hasConflicts || unavailable.length > 0 || !wantsPreferences

  const title =
    result.section_combinations_verified === false
      ? names.noVariantAssumptions
      : result.search_complete === false
        ? names.noVariantSearch
        : names.noVariant

  const nextStep = pairs.length
    ? copy.nextDrop
    : sets.every((set) => set.courses.length === 1)
      ? copy.nextDropOne
      : copy.nextDropSet

  const conflicts: ReactNode = hasConflicts ? (
    <div className="space-y-2">
      {unavailable.length ? <p className="font-medium">{copy.amongOthers}</p> : null}
      <ul className="space-y-2">
        {pairs.map((pair) => (
          <li key={`${pair.first_section_id}/${pair.second_section_id}`}>
            <p>{copy.pairLine(pair.first_course, pair.second_course)}</p>
            <p className="text-xs">
              {pair.first_section_id} / {pair.second_section_id}
              {showBackendText ? `: ${pair.explanation}` : ''}
            </p>
          </li>
        ))}
        {sets.map((set) => (
          <li key={set.courses.join('+')}>
            <p>
              {set.courses.length === 1
                ? copy.singleLine(set.courses.join(', '))
                : copy.setLine(set.courses.join(', '))}
            </p>
            {showBackendText ? <p className="text-xs">{set.explanation}</p> : null}
          </li>
        ))}
      </ul>
      {hiddenSets > 0 ? <p className="text-xs">{copy.moreSets(hiddenSets)}</p> : null}
      <p>{nextStep}</p>
    </div>
  ) : null

  const actions = (
    <div className="space-y-1">
      <div className="flex flex-wrap gap-2">
        {wantsCourses && onChangeCourses ? (
          <Button variant="secondary" disabled={chatBusy} onClick={onChangeCourses}>
            {copy.changeCourses}
          </Button>
        ) : null}
        {wantsPreferences && onChangePreferences ? (
          <Button variant="secondary" disabled={chatBusy} onClick={onChangePreferences}>
            {copy.changePrefs}
          </Button>
        ) : null}
      </div>
      {chatBusy ? <p className="text-xs">{copy.waitBuild}</p> : null}
    </div>
  )

  return (
    <Alert
      tone="warning"
      title={title}
      action={onChangeCourses || onChangePreferences ? actions : undefined}
    >
      {unavailable.length || hasConflicts ? (
        <div className="space-y-3">
          {unavailable.length ? (
            <div className="space-y-1">
              <p>
                {result.section_combinations_verified === false
                  ? names.noCandidate
                  : names.unavailableCourses}
                : {unavailable.join(', ')}
              </p>
              {requiredDays.length ? (
                <p>
                  {copy.requiredMayCause(
                    requiredDays.map((day) => formatWeekdayLong(day, language)).join(', '),
                  )}
                </p>
              ) : null}
            </div>
          ) : null}
          {conflicts}
        </div>
      ) : null}
    </Alert>
  )
}
