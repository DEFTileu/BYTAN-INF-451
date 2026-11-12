import { useState } from 'react'
import type { BuildTimetableResponse, PreferencesRequest } from '@/api/generated'
import { DownloadScheduleButton } from '@/features/schedule/DownloadScheduleButton'
import { LiveScheduleView } from '@/features/schedule/LiveScheduleView'
import { BuildNotices } from '@/features/schedule/BuildNotices'
import { BuildingSkeleton } from '@/features/schedule/BuildingSkeleton'
import { BuildingStatus } from '@/features/schedule/BuildingStatus'
import { IncompleteBuild, type IncompleteBuildData } from '@/features/schedule/IncompleteBuild'
import { NoTimetableCause } from '@/features/schedule/NoTimetableCause'
import { PreferencesUsed } from '@/features/schedule/PreferencesUsed'
import { VariantComparison } from '@/features/schedule/VariantComparison'
import { VariantReasons } from '@/features/schedule/VariantReasons'
import { VariantSummary } from '@/features/schedule/VariantSummary'
import { VariantTabs } from '@/features/schedule/VariantTabs'
import { scheduleCopy } from '@/features/schedule/scheduleCopy'
import { variantCopy } from '@/features/schedule/variantCopy'
import { metCount, sameScoreAs, variantRanks } from '@/features/schedule/variantRanking'

export interface BuildCanvasViewProps {
  /** The latest completed build, as the chat returned it. */
  result?: BuildTimetableResponse | null
  /** Set when the latest build stopped on incomplete data; takes the place of a result. */
  incompleteBuild?: IncompleteBuildData
  /** An assistant turn is running: show the skeleton, and disable the actions. */
  chatBusy: boolean
  language?: string
  /** The preferences the build used (the effective ones the response echoed). */
  preferences?: PreferencesRequest | null
  onChangeCourses?: () => void
  onChangePreferences?: () => void
}

/**
 * The canvas while a build runs, after it found variants, found none, or stopped on incomplete
 * data. Variants are view only: nothing here saves a timetable into the plan.
 */
export function BuildCanvasView({
  result,
  incompleteBuild,
  chatBusy,
  language = 'en',
  preferences,
  onChangeCourses,
  onChangePreferences,
}: BuildCanvasViewProps) {
  const copy = variantCopy(language)
  const names = scheduleCopy(language)
  const timetables = result?.timetables ?? []
  const resultKey = JSON.stringify(timetables)
  const [choice, setChoice] = useState<{ key: string; index: number } | null>(null)
  const touched = choice?.key === resultKey && choice.index < timetables.length
  const index = touched && choice ? choice.index : 0
  const timetable = timetables[index]
  const ranks = variantRanks(timetables)
  const showVariants = !incompleteBuild && result?.found === true && timetable !== undefined

  let announcement = ''
  if (showVariants) {
    const { met, total } = metCount(timetable)
    announcement = touched
      ? [names.previewVariant(index + 1), total ? copy.metCount(met, total) : ''].join('. ')
      : copy.readyAnnounce(timetables.length, ranks[0] === 'tied')
  }

  const prefsLine = (
    <PreferencesUsed
      preferences={preferences}
      language={language}
      onChange={onChangePreferences}
      busy={chatBusy}
    />
  )
  let body = null
  if (incompleteBuild) {
    body = (
      <IncompleteBuild
        data={incompleteBuild}
        language={language}
        chatBusy={chatBusy}
        onChangeCourses={onChangeCourses}
      />
    )
  } else if (!result) {
    body = chatBusy ? <BuildingSkeleton language={language} /> : null
  } else if (!showVariants) {
    body = (
      <>
        {prefsLine}
        <NoTimetableCause
          result={result}
          preferences={preferences}
          language={language}
          chatBusy={chatBusy}
          onChangeCourses={onChangeCourses}
          onChangePreferences={onChangePreferences}
        />
        <BuildNotices result={result} language={language} />
      </>
    )
  } else {
    const downloadNotes = [
      ...(result.section_combinations_verified === false ? [names.pairingNotVerifiedNote] : []),
      ...(result.construction_assumption ? [result.construction_assumption] : []),
      ...(result.search_limit_reached || result.search_complete === false
        ? [names.searchIncompleteNote]
        : []),
      copy.viewOnly,
    ]
    body = (
      <>
        {prefsLine}
        <div className="flex flex-wrap items-start justify-between gap-2">
          <VariantTabs
            timetables={timetables}
            selected={index}
            onSelect={(next) => setChoice({ key: resultKey, index: next })}
            language={language}
          />
          <DownloadScheduleButton
            sections={timetable.sections}
            notes={downloadNotes}
            title={`BYTAN · ${names.variant(index + 1)}`}
            language={language}
          />
        </div>
        <VariantSummary
          timetable={timetable}
          rank={ranks[index] ?? 'other'}
          sameScoreAs={sameScoreAs(timetables, index)}
          language={language}
        />
        <div className="@min-[42rem]:hidden">
          <VariantReasons timetable={timetable} preferences={preferences} language={language} />
        </div>
        <div className="hidden @min-[42rem]:block">
          <VariantComparison
            timetables={timetables}
            selected={index}
            preferences={preferences}
            language={language}
          />
        </div>
        <LiveScheduleView sections={timetable.sections} language={language} />
        <BuildNotices result={result} language={language} />
        <p className="text-xs text-[var(--color-fg-muted)]">{copy.viewOnly}</p>
      </>
    )
  }

  return (
    <section aria-label={names.alternatives} className="space-y-3">
      {chatBusy && (result || incompleteBuild) ? <BuildingStatus language={language} /> : null}
      {body}
      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>
    </section>
  )
}
