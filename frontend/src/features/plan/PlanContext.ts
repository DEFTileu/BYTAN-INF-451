import { createContext, useContext } from 'react'

import type { Strings } from './strings'
import type { PlanActions, PlanViewX } from './types'

export interface PlanContextValue {
  t: Strings
  view: PlanViewX
  actions: PlanActions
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
