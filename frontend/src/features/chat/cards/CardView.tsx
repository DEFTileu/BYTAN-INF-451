import type { Card } from '@/api/types'
import { ConflictCard } from './ConflictCard'
import { CourseCard } from './CourseCard'
import { LockedCard } from './LockedCard'
import { MissingDataCard } from './MissingDataCard'
import { PlanCard } from './PlanCard'
import { PreferencesCard } from './PreferencesCard'
import { RecommendCard } from './RecommendCard'
import { SavedCard } from './SavedCard'
import { type CardActions } from './shared'
import { VariantsCard } from './VariantsCard'

export function CardView({ card, ...actions }: { card: Card } & CardActions) {
  switch (card.kind) {
    case 'plan':
      return <PlanCard data={card.data} {...actions} />
    case 'course':
      return <CourseCard data={card.data} {...actions} />
    case 'locked':
      return <LockedCard data={card.data} {...actions} />
    case 'recommend':
      return <RecommendCard data={card.data} {...actions} />
    case 'conflict':
      return <ConflictCard data={card.data} {...actions} />
    case 'preferences':
      return <PreferencesCard data={card.data} {...actions} />
    case 'variants':
      return <VariantsCard data={card.data} {...actions} />
    case 'saved':
      return <SavedCard data={card.data} {...actions} />
    case 'missing_data':
      return <MissingDataCard data={card.data} {...actions} />
  }
}
