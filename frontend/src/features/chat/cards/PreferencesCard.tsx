import { Tag } from '@/components/ui/primitives'
import { WEEKDAY_LABEL } from '@/lib/periods'
import type { Preferences } from '@/api/types'

export function PreferencesCard({ data }: { data: Preferences }) {
  if (!data.earliest_start && data.free_days.length === 0) return <Tag>No preferences set</Tag>
  return (
    <div className="flex flex-wrap gap-2">
      {data.earliest_start && <Tag>Starts after {data.earliest_start}</Tag>}
      {data.free_days.map((d) => (
        <Tag key={d}>Free {WEEKDAY_LABEL[d] ?? d}</Tag>
      ))}
    </div>
  )
}
