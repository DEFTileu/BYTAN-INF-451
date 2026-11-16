import { useState } from 'react'

import { useTerms } from '@/api/plan'

const TERM_KEY = 'bytan.planTerm'

// Storage can be blocked; the pane then opens on the server's default term.
function readTerm(): string | undefined {
  try {
    return window.localStorage.getItem(TERM_KEY) ?? undefined
  } catch {
    return undefined
  }
}

function rememberTerm(id: string) {
  try {
    window.localStorage.setItem(TERM_KEY, id)
  } catch {
    // The choice still holds for this visit.
  }
}

export interface PlanTerm {
  terms: ReturnType<typeof useTerms>
  /** The term the pane shows; undefined until the server has said which terms exist. */
  term: string | undefined
  select: (id: string) => void
}

/** The term the plan pane shows, remembered between visits. The chat reads the same value so both talk about one semester. */
export function usePlanTerm(enabled = true): PlanTerm {
  const [chosen, setChosen] = useState(readTerm)
  const terms = useTerms(enabled)
  // A remembered term the server no longer offers falls back to the default.
  const term = terms.data
    ? terms.data.terms.some((t) => t.term_id === chosen)
      ? chosen
      : terms.data.default_term_id
    : undefined
  return {
    terms,
    term,
    select: (id) => {
      setChosen(id)
      rememberTerm(id)
    },
  }
}
