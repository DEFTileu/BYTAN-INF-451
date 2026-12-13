import type { Me, TranscriptRow } from '@/api/types'

export function displayName(me: Me): string {
  return [me.first_name, me.last_name]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(' ')
}

export function initials(me: Me): string {
  const name = displayName(me)
  const letters = name ? name.split(/\s+/).map((part) => part.charAt(0)) : [me.email.charAt(0)]
  return letters.slice(0, 2).join('').toUpperCase()
}

/** "3 hours ago", "today": the sync time as the student would say it. */
export function syncedAgo(iso: string, lang = 'en', now = Date.now()): string {
  const seconds = Math.max(0, (now - new Date(iso).getTime()) / 1000)
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' })
  if (seconds < 3600) return rtf.format(-Math.max(1, Math.floor(seconds / 60)), 'minute')
  if (seconds < 86400) return rtf.format(-Math.floor(seconds / 3600), 'hour')
  return rtf.format(-Math.floor(seconds / 86400), 'day')
}

/** Failed courses the student has put back in the study plan. */
export function retakeCodes(transcript: TranscriptRow[], studyPlan: string[]): string[] {
  return transcript
    .filter((row) => !row.passed && !row.in_progress && studyPlan.includes(row.code))
    .map((row) => row.code)
}

/** Transcript rows split by semester, keeping the server's order. */
export function bySemester(
  transcript: TranscriptRow[],
): { semester: number | null; rows: TranscriptRow[] }[] {
  const groups = new Map<number | null, TranscriptRow[]>()
  for (const row of transcript) {
    const key = row.semester ?? null
    groups.set(key, [...(groups.get(key) ?? []), row])
  }
  return [...groups].map(([semester, rows]) => ({ semester, rows }))
}
