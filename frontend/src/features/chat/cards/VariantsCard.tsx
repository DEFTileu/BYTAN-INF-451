import type { Card } from '@/api/types'
import type { CardActions } from './shared'

type Data = Extract<Card, { kind: 'variants' }>['data']

export function VariantsCard({ data }: { data: Data } & CardActions) {
  const n = data.variants.length
  return (
    <p>
      {n} {n === 1 ? 'timetable' : 'timetables'} ready. Compare them in the timetable.
    </p>
  )
}
