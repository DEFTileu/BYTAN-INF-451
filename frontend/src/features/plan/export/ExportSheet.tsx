import { useEffect, useId, useMemo, useRef, useState } from 'react'

import type { Timetable, Weekday } from '@/api/types'
import { Icon } from '@/components/icons/Icon'
import { Button, IconButton, Segmented } from '@/components/ui/primitives'
import { gridText } from '@/features/timetable/gridText'
import { keepFocusInside } from '@/lib/keepFocusInside'
import { WEEKDAYS } from '@/lib/periods'

import { usePlan } from '../PlanContext'
import { termLabel } from '../format'
import { saveBlob, svgToPng, svgUrl } from './rasterise'
import { buildTimetableSvg, type ExportFormat } from './timetableImage'

const FILE_NAME = 'bytan-timetable.png'

/** A save-as-image sheet; the picture carries the plan's timetable and nothing about the student. */
export function ExportSheet({ timetable, onClose }: { timetable: Timetable; onClose: () => void }) {
  const { t, lang, view, compact, now } = usePlan()
  const [format, setFormat] = useState<ExportFormat>('phone')
  const [message, setMessage] = useState<{ text: string; bad: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const titleId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)

  const image = useMemo(() => {
    const grid = gridText(lang)
    return buildTimetableSvg({
      format,
      meetings: timetable.meetings,
      sectionIds: timetable.section_ids,
      courses: view.courses,
      unplaced: view.unplaced,
      freeDays: WEEKDAYS.filter((d) => !timetable.metrics.days.includes(d as Weekday)),
      text: {
        ...t.export.image,
        summary: t.export.image.summary(view.credits, view.courses.length, timetable.metrics.gaps),
        unplaced: (code, reason) =>
          t.export.image.unplaced(code, t.timetable.unplacedReason[reason]),
        term: termLabel(view.term, t),
        date: new Intl.DateTimeFormat(lang === 'ru' ? 'ru-RU' : 'en-GB', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        }).format(now),
        kindShort: t.grid.kindShort,
        day: grid.day,
      },
    })
  }, [format, timetable, view, t, lang, now])

  useEffect(() => {
    const opener = document.activeElement
    dialogRef.current?.focus()
    return () => {
      if (opener instanceof HTMLElement) opener.focus()
    }
  }, [])

  const toPng = () => svgToPng(image.svg, image.width, image.height)
  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    setMessage(null)
    try {
      await action()
    } catch {
      setMessage({ text: t.export.failed, bad: true })
    } finally {
      setBusy(false)
    }
  }

  const download = () => run(async () => saveBlob(await toPng(), FILE_NAME))
  const copy = () =>
    run(async () => {
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': toPng() })])
        setMessage({ text: t.export.copied, bad: false })
      } catch {
        setMessage({ text: t.export.copyFailed, bad: true })
      }
    })
  const share = () =>
    run(async () => {
      const file = new File([await toPng()], FILE_NAME, { type: 'image/png' })
      try {
        await navigator.share({ files: [file], title: t.export.image.title })
      } catch (e) {
        // Closing the phone's share menu is a choice, not a failure.
        if (!(e instanceof DOMException && e.name === 'AbortError')) throw e
      }
    })

  const canCopy = !compact && typeof ClipboardItem !== 'undefined' && !!navigator.clipboard?.write
  const canShare =
    compact &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [new File([], FILE_NAME, { type: 'image/png' })] })

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/30 anim-fade"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose()
          else if (e.key === 'Tab' && dialogRef.current) keepFocusInside(e, dialogRef.current)
        }}
        className="anim-sheet flex outline-none max-h-full w-full max-w-[520px] flex-col gap-3.5 overflow-y-auto rounded-t-2xl bg-surface p-5 shadow-[0_-8px_24px_rgba(23,20,31,0.12)]"
      >
        <div className="flex items-center">
          <h2 id={titleId} className="text-base font-semibold">
            {t.export.title}
          </h2>
          <IconButton label={t.export.close} size={36} className="ml-auto" onClick={onClose}>
            <Icon name="close" size={16} />
          </IconButton>
        </div>
        <div className="flex justify-center py-1">
          <img
            src={svgUrl(image.svg)}
            alt={t.export.previewAlt}
            width={image.width}
            height={image.height}
            className="h-auto max-h-[38vh] w-auto max-w-full rounded-[10px] shadow-[0_0_0_1px_var(--color-line),0_8px_24px_rgba(23,20,31,0.1)]"
          />
        </div>
        <Segmented
          label={t.export.format}
          value={format}
          onChange={setFormat}
          items={[
            { id: 'phone', label: t.export.phone },
            { id: 'wide', label: t.export.wide },
          ]}
        />
        <p className="m-0 text-[13px] text-fg-muted">{t.export.privacy}</p>
        <p
          role="status"
          className={
            message?.bad ? 'm-0 text-[13px] text-danger-ink' : 'm-0 text-[13px] text-fg-muted'
          }
        >
          {message?.text}
        </p>
        <div className="flex justify-end gap-2">
          {canCopy && (
            <Button disabled={busy} onClick={copy}>
              {t.export.copy}
            </Button>
          )}
          {compact ? (
            <>
              <Button size="lg" disabled={busy} onClick={download}>
                {t.export.downloadShort}
              </Button>
              {canShare && (
                <Button
                  variant="primary"
                  size="lg"
                  className="flex-1"
                  disabled={busy}
                  onClick={share}
                >
                  {t.export.share}
                </Button>
              )}
            </>
          ) : (
            <Button variant="primary" disabled={busy} onClick={download}>
              {t.export.download}
            </Button>
          )}
        </div>
        {compact && canShare && (
          <p className="m-0 text-center text-[13px] text-fg-muted">{t.export.shareHint}</p>
        )}
      </div>
    </div>
  )
}
