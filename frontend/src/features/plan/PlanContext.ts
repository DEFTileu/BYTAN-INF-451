import { createContext, useContext } from 'react'

import type { PlanView } from '@/api/types'

import type { Strings } from './strings'
import type { PlanActions } from './types'

export interface PlanContextValue {
  t: Strings
  view: PlanView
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
