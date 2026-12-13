import { useId, useRef, useState } from 'react'

import type { PlanIssue } from '@/api/types'
import { Button, Tag } from '@/components/ui/primitives'
import { cn } from '@/lib/cn'
import { keepFocusInside } from '@/lib/keepFocusInside'

import { splitIssues } from './format'
import { usePlan } from './PlanContext'
import { StatusLine } from './StatusLine'
import { TONE_BOX } from './tone'

const FOOTER = 'flex shrink-0 items-center gap-3 border-t border-line-2 bg-surface py-3'

/** The pinned footer of the pane: how many problems are open, and «Готово». Warnings are asked about in a sheet over the pane. */
export function FinalizeBar({ onOpenChecklist }: { onOpenChecklist: () => void }) {
  const { t, view, actions, compact } = usePlan()
  const [confirming, setConfirming] = useState(false)
  const statusId = useId()
  const opener = useRef<HTMLElement | null>(null)
  const sheetRef = useRef<HTMLDivElement>(null)
  const titleId = useId()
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
  const blockers = blocking.filter((i) => i.code !== 'preview_term')

  const fresh = view.final !== null && !view.final.outdated
  // Warnings the student has already confirmed stay listed; they do not make a built checklist unbuilt.
  const built = fresh && blocking.length === 0
  const blocked = blocking.length > 0
  const closeSheet = () => {
    setConfirming(false)
    opener.current?.focus()
  }
  const label = built
    ? t.finalize.open
    : view.final?.outdated
      ? t.finalize.again
      : compact
        ? t.finalize.buttonShort
        : t.finalize.button

  return (
    <>
      <footer data-tour="finalize" className={cn(FOOTER, compact ? 'px-4 pb-6' : 'px-5')}>
        <div id={statusId} className="flex min-w-0 flex-1 flex-col text-xs">
          {preview ? (
            <>
              <span className="text-fg-muted">{t.finalize.previewReason}</span>
              {blockers.length > 0 && (
                <Detail>{t.finalize.blockedReason(blockers.map(line).join('; '))}</Detail>
              )}
            </>
          ) : blocked ? (
            <>
              <StatusLine icon="close" tone="danger" className="font-medium">
                {t.finalize.blocking(blocking.length)}
              </StatusLine>
              <Detail>{t.finalize.blockedReason(blocking.map(line).join('; '))}</Detail>
            </>
          ) : warnings.length > 0 ? (
            <>
              <StatusLine icon="alert" tone="warning" className="font-medium">
                {t.finalize.warnings(warnings.length)}
              </StatusLine>
              <Detail>{warnings.map(line).join('; ')}</Detail>
            </>
          ) : (
            <StatusLine icon="check" tone="success">
              {built ? t.finalize.doneReason : t.finalize.noIssues}
            </StatusLine>
          )}
        </div>
        <Button
          variant="primary"
          className="shrink-0 max-sm:min-h-11"
          disabled={preview || blocked}
          aria-describedby={preview || blocked ? statusId : undefined}
          onClick={(e) => {
            if (built) onOpenChecklist()
            else if (warnings.length > 0) {
              opener.current = e.currentTarget
              setConfirming(true)
            } else actions.onFinalize(false)
          }}
        >
          {label}
        </Button>
      </footer>

      {confirming && warnings.length > 0 && (
        <div
          className="absolute inset-0 z-10 flex items-end bg-ink/30"
          onClick={closeSheet}
          onKeyDown={(e) => {
            if (e.key === 'Escape') closeSheet()
            else if (e.key === 'Tab' && sheetRef.current) keepFocusInside(e, sheetRef.current)
          }}
        >
          <div
            ref={sheetRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            onClick={(e) => e.stopPropagation()}
            className="anim-sheet flex w-full flex-col gap-3 rounded-t-2xl bg-surface p-5 shadow-[0_-8px_24px_rgba(23,20,31,0.12)]"
          >
            <b id={titleId} className="text-base font-semibold">
              {t.finalize.confirmTitle}
            </b>
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {warnings.map((i) => (
                <li key={`${i.code}-${i.ref}`} className="flex items-center gap-2">
                  <Tag className={cn('shrink-0', TONE_BOX.warning)}>{t.finalize.tag.warning}</Tag>
                  <span>{line(i)}</span>
                </li>
              ))}
              {!view.search_complete && (
                <li className="flex items-center gap-2">
                  <Tag className="shrink-0">{t.finalize.tag.info}</Tag>
                  <span>{t.timetable.incomplete}</span>
                </li>
              )}
            </ul>
            <div className="mt-1 flex flex-wrap justify-end gap-2">
              <Button className="max-sm:min-h-11" onClick={closeSheet}>
                {t.finalize.back}
              </Button>
              <Button
                variant="primary"
                className="max-sm:min-h-11"
                // The sheet replaces the pane's controls; focus follows it.
                autoFocus
                onClick={() => {
                  setConfirming(false)
                  actions.onFinalize(true)
                }}
              >
                {t.finalize.confirm}
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

function Detail({ children }: { children: string }) {
  return (
    <span className="truncate text-fg-muted" title={children}>
      {children}
    </span>
  )
}
