import type { PreferenceScoreRead, PreferencesRequest, TimetableRead } from '@/api/generated'
import { ReasonStatus } from '@/features/schedule/ReasonStatus'
import { alsoCountedScores, formatNumber, statedScores } from '@/features/schedule/variantRanking'
import { reasonLabel, variantCopy } from '@/features/schedule/variantCopy'

function Rows({
  scores,
  neutral,
  preferences,
  language,
}: {
  scores: PreferenceScoreRead[]
  neutral: boolean
  preferences?: PreferencesRequest | null
  language: string
}) {
  return (
    <ul className="divide-y divide-[var(--color-border)]">
      {scores.map((item) => (
        <li key={item.signal} className="flex items-start gap-3 py-2 text-sm">
          <span className="w-28 shrink-0">
            <ReasonStatus satisfied={item.satisfied} neutral={neutral} language={language} />
          </span>
          <span className="min-w-0 flex-1">
            {reasonLabel(item.signal, item.satisfied, item.detail, preferences, language)}
          </span>
          <span className="shrink-0 text-xs tabular-nums text-[var(--color-fg-muted)]">
            +{formatNumber(item.contribution, language)}
          </span>
        </li>
      ))}
    </ul>
  )
}

/** One line per preference for the selected variant: the narrow-width counterpart of the table. */
export function VariantReasons({
  timetable,
  preferences,
  language = 'en',
}: {
  timetable: TimetableRead
  preferences?: PreferencesRequest | null
  language?: string
}) {
  const copy = variantCopy(language)
  const stated = statedScores(timetable)
  const neutral = alsoCountedScores(timetable)
  if (!stated.length && !neutral.length) return null
  return (
    <section aria-label={copy.reasonsHeading} className="space-y-2">
      <h3 className="text-sm font-semibold">{copy.reasonsHeading}</h3>
      {stated.length ? (
        <Rows scores={stated} neutral={false} preferences={preferences} language={language} />
      ) : null}
      {neutral.length ? (
        <div className="space-y-1">
          <h4 className="text-xs font-medium text-[var(--color-fg-muted)]">{copy.alsoCounted}</h4>
          <Rows scores={neutral} neutral preferences={preferences} language={language} />
        </div>
      ) : null}
    </section>
  )
}
