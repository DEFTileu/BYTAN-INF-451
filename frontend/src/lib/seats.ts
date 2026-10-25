import type { SectionRead } from '@/api/generated'

/** The newest snapshot time among sections; null when the source reports none (demo data). */
export function latestSeatsFetchedAt(sections: readonly SectionRead[]): string | null {
  let latest: string | null = null
  for (const section of sections) {
    const value = section.seats_fetched_at
    if (value && (latest === null || Date.parse(value) > Date.parse(latest))) latest = value
  }
  return latest
}
