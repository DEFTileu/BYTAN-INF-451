import { Icon } from '@/components/icons/Icon'
import type { Card } from '@/api/types'
import type { CardActions } from './shared'

type Data = Extract<Card, { kind: 'saved' }>['data']

export function SavedCard({ data }: { data: Data } & CardActions) {
  const n = data.variant.section_ids.length
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <span className="anim-pulse-once flex h-6 w-6 items-center justify-center rounded-full bg-success-bg">
          <Icon name="check" size={14} className="text-success" />
        </span>
        <b>Variant saved</b>
      </div>
      <p>BYTAN never registers for you. Enroll in these {n} sections in the SDU portal yourself.</p>
    </div>
  )
}
