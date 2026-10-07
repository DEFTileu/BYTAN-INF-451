import { useEffect, useState } from 'react'
import type { QuestionDraft } from '@/components/ui/QuestionCard'

export function useQuestionDrafts(accountId: string | undefined) {
  const storageKey = `bytan.assistant.question-drafts:${accountId ?? 'anonymous'}`
  const [drafts, setDrafts] = useState<Record<string, QuestionDraft>>(() => {
    try {
      const value: unknown = JSON.parse(sessionStorage.getItem(storageKey) ?? '{}')
      if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
      return Object.fromEntries(
        Object.entries(value).filter((entry): entry is [string, QuestionDraft] => {
          const draft: unknown = entry[1]
          return Boolean(
            draft &&
            typeof draft === 'object' &&
            'selected' in draft &&
            Array.isArray(draft.selected) &&
            draft.selected.every((id: unknown) => typeof id === 'string') &&
            'other' in draft &&
            typeof draft.other === 'string',
          )
        }),
      )
    } catch {
      return {}
    }
  })
  useEffect(() => {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(drafts))
    } catch {
      // Private browsing may disable storage; in-memory answers still work.
    }
  }, [drafts, storageKey])
  return [drafts, setDrafts] as const
}
