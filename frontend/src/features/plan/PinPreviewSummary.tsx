import { LookupView } from './LookupView'
import { Notice } from './Notice'
import type { PinReading } from './pinPreview'
import { usePlan } from './PlanContext'

/** What pinning the previewed section would do, in one place a screen reader announces when it changes. */
export function PinPreviewSummary({ id, reading }: { id: string; reading: PinReading | null }) {
  const { t, preview, actions } = usePlan()
  const p = t.pin.previewResult
  if (!preview) return <div id={id} aria-live="polite" />
  return (
    <div id={id} aria-live="polite" className="flex flex-col gap-1">
      <LookupView
        state={preview.state}
        code={preview.sectionId}
        request={actions.onPreviewPin}
        labels={t.pin.previewState}
      >
        {() =>
          reading && (
            <>
              <b className="text-[13px] font-semibold text-fg-2">{p.heading(preview.sectionId)}</b>
              {reading.problems.length > 0 && (
                <Notice tone="danger">
                  <b className="font-semibold">{p.blocked}</b>
                  <ul className="m-0 mt-1 list-none p-0">
                    {reading.problems.map((text) => (
                      <li key={text}>{text}</li>
                    ))}
                  </ul>
                </Notice>
              )}
              {reading.unchanged ? (
                <p className="m-0 text-[13px] text-fg-muted">{p.unchanged}</p>
              ) : (
                <>
                  {reading.now && reading.after && (
                    <p className="m-0 text-[13px] text-fg-muted">
                      {p.compare(reading.now, reading.after)}
                    </p>
                  )}
                  {reading.changes.length > 0 && (
                    <ul className="m-0 flex list-none flex-col gap-0.5 p-0 text-[13px] text-fg-2">
                      {reading.changes.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </>
          )
        }
      </LookupView>
    </div>
  )
}
