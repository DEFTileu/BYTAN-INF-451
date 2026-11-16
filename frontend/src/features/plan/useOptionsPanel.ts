import { useId, useState } from 'react'

import { usePlan } from './PlanContext'
import type { ElectiveOptionsState } from './types'

/** The open/closed state of a slot's options panel; opening it asks the caller for the options once. */
export function useOptionsPanel(slot: string, options: ElectiveOptionsState | undefined) {
  const { actions } = usePlan()
  const [open, setOpen] = useState(false)
  const panel = useId()
  const toggle = () => {
    if (!open && (!options || options.status === 'error')) actions.onRequestElectiveOptions?.(slot)
    setOpen((o) => !o)
  }
  return { open, panel, toggle }
}
