import { createContext, useContext } from 'react'

import type { CourseFacts, CourseSections, PlanView } from '@/api/types'

import type { Strings } from './strings'
import type { Lang, Lookup, PinPreview, PlanActions } from './types'

export interface PlanContextValue {
  t: Strings
  lang: Lang
  view: PlanView
  actions: PlanActions
  sections: Record<string, Lookup<CourseSections>>
  facts: Record<string, Lookup<CourseFacts>>
  /** The course whose facts the pane shows on top; null: none. */
  factsOf: string | null
  openFacts: (code: string | null) => void
  preview: PinPreview | null
  compact: boolean
  now: Date
}

const PlanContext = createContext<PlanContextValue | null>(null)

export const PlanProvider = PlanContext.Provider

export function usePlan(): PlanContextValue {
  const value = useContext(PlanContext)
  if (!value) throw new Error('usePlan must be used inside <PlanPane>')
  return value
}
