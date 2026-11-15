import { useId, useState } from 'react'

import type { PlanIssue } from '@/api/types'
import { Button } from '@/components/ui/primitives'

import { splitIssues } from './format'
import { Notice } from './Notice'
import { PaneSection } from './PaneSection'
import { usePlan } from './PlanContext'
import { StatusLine } from './StatusLine'

export function FinalizeBar() {
  const { t, view, actions } = usePlan()
  const [confirming, setConfirming] = useState(false)
  const reasonId = useId()
  const { blocking: listed, warnings: all } = splitIssues(view.issues)
  const preview = view.term.mode === 'preview'
  // The server lists preview_term only after a refused «Готово»; the term already says it is a preview.
  const blocking: PlanIssue[] =
    preview && !listed.some((i) => i.code === 'preview_term')
      ? [{ code: 'preview_term', severity: 'blocking', ref: null, message: '' }, ...listed]
      : listed
  // Outdated is what rebuilding the checklist fixes; asking about it first would be circular.
  const warnings = all.filter((i) => i.code !== 'final_outdated')
  // preview_term's ref is the term id, which says nothing the line does not.
  const line = (i: PlanIssue) =>
    `${t.issue[i.code]}${i.ref && i.code !== 'preview_term' ? `: ${i.ref}` : ''}`

  const reason = preview
    ? t.finalize.previewReason
    : blocking.length > 0
      ? t.finalize.blockedReason(blocking.map(line).join('; '))
      : view.final && !view.final.outdated && warnings.length === 0
        ? t.finalize.doneReason
        : null
  const asking = confirming && reason === null

  return (
    <PaneSection title={t.finalize.title}>
      {blocking.length > 0 && (
        <Notice tone="danger" icon="lock">
          <b className="font-semibold">{t.finalize.blockedTitle}</b>
          <ul className="m-0 mt-1 list-none p-0">
            {blocking.map((i) => (
              <li key={`${i.code}-${i.ref}`}>{line(i)}</li>
            ))}
          </ul>
        </Notice>
      )}
      {warnings.length > 0 && (
        <Notice tone="warning">
          <b className="font-semibold">{t.finalize.warningsTitle}</b>
          <ul className="m-0 mt-1 list-none p-0">
            {warnings.map((i) => (
              <li key={`${i.code}-${i.ref}`}>{line(i)}</li>
            ))}
          </ul>
        </Notice>
      )}
      {blocking.length === 0 && warnings.length === 0 && (
        <StatusLine icon="check" tone="success">
          {t.finalize.noIssues}
        </StatusLine>
      )}

      {asking ? (
        <div
          role="group"
          aria-label={t.finalize.confirmTitle}
          className="flex flex-col gap-2 rounded-xl border border-warning bg-surface p-3"
        >
          <b className="font-semibold">{t.finalize.confirmTitle}</b>
          <p className="m-0 text-[13px] text-fg-muted">{t.finalize.confirmBody(warnings.length)}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              className="max-sm:min-h-11"
              // The question replaces the button that was just pressed; focus follows it.
              autoFocus
              onClick={() => {
                setConfirming(false)
                actions.onFinalize(true)
              }}
            >
              {t.finalize.confirm}
            </Button>
            <Button className="max-sm:min-h-11" onClick={() => setConfirming(false)}>
              {t.finalize.back}
            </Button>
          </div>
        </div>
      ) : (
        <>
          <Button
            variant="primary"
            size="lg"
            disabled={reason !== null}
            aria-describedby={reason ? reasonId : undefined}
            onClick={() => (warnings.length > 0 ? setConfirming(true) : actions.onFinalize(false))}
          >
            {view.final?.outdated ? t.finalize.again : t.finalize.button}
          </Button>
          {reason && (
            <p id={reasonId} className="m-0 text-[13px] text-fg-muted">
              {reason}
            </p>
          )}
        </>
      )}
    </PaneSection>
  )
}
