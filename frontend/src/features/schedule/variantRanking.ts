import type { PreferenceScoreRead, TimetableRead } from '@/api/generated'

/** Present in every variant whether or not the student asked for it, so it is not a "preference". */
const NEUTRAL_SIGNAL = 'compactness'

export type VariantRank = 'only' | 'best' | 'tied' | 'other'

/** Arithmetic on the fields the backend returned. Which variant ranks first is the backend's call. */
export function variantRanks(timetables: readonly TimetableRead[]): VariantRank[] {
  if (timetables.length === 1) return ['only']
  const top = timetables[0]?.score
  const tied = timetables.length > 1 && timetables.slice(1).some((item) => item.score === top)
  return timetables.map((item, index) =>
    index === 0 ? (tied ? 'tied' : 'best') : item.score === top ? 'tied' : 'other',
  )
}

/** The earlier variant a non-leading one shares its score with, as a 1-based number. */
export function sameScoreAs(timetables: readonly TimetableRead[], index: number): number | null {
  const earlier = timetables.findIndex((item) => item.score === timetables[index]?.score)
  return earlier >= 0 && earlier < index ? earlier + 1 : null
}

export function statedScores(timetable: TimetableRead): PreferenceScoreRead[] {
  return (timetable.scores ?? []).filter((item) => item.signal !== NEUTRAL_SIGNAL)
}

export function alsoCountedScores(timetable: TimetableRead): PreferenceScoreRead[] {
  return (timetable.scores ?? []).filter((item) => item.signal === NEUTRAL_SIGNAL)
}

export function metCount(timetable: TimetableRead): { met: number; total: number } {
  const stated = statedScores(timetable)
  return { met: stated.filter((item) => item.satisfied).length, total: stated.length }
}

export function maxScore(timetable: TimetableRead): number {
  return (timetable.scores ?? []).reduce((sum, item) => sum + item.weight, 0)
}

/** At most one decimal, so a half point is shown and nothing is rounded up to look better. */
export function formatNumber(value: number, language = 'en'): string {
  return new Intl.NumberFormat(language, { maximumFractionDigits: 1 }).format(value)
}

/** The signals present across the variants, in first-seen order, split into asked-for and neutral. */
export function signalRows(timetables: readonly TimetableRead[]): {
  stated: string[]
  neutral: string[]
} {
  const stated: string[] = []
  const neutral: string[] = []
  for (const timetable of timetables) {
    for (const item of timetable.scores ?? []) {
      const bucket = item.signal === NEUTRAL_SIGNAL ? neutral : stated
      if (!bucket.includes(item.signal)) bucket.push(item.signal)
    }
  }
  return { stated, neutral }
}
