import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { scheduleCopy } from '@/features/schedule/scheduleCopy'
import { variantCopy } from '@/features/schedule/variantCopy'

/** A build that stopped on incomplete data: the sections the backend could not read. */
export interface IncompleteBuildData {
  sectionIds: string[]
  courseCodes: string[]
}

/** Informational, and worded so it is never mistaken for "no timetable exists". */
export function IncompleteBuild({
  data,
  language = 'en',
  chatBusy = false,
  onChangeCourses,
}: {
  data: IncompleteBuildData
  language?: string
  chatBusy?: boolean
  onChangeCourses?: () => void
}) {
  const copy = variantCopy(language)
  return (
    <Alert
      tone="info"
      title={copy.incompleteTitle}
      action={
        onChangeCourses ? (
          <div className="space-y-1">
            <Button variant="secondary" disabled={chatBusy} onClick={onChangeCourses}>
              {copy.changeCourses}
            </Button>
            {chatBusy ? <p className="text-xs">{copy.waitBuild}</p> : null}
          </div>
        ) : null
      }
    >
      <p>{copy.incompleteBody}</p>
      {data.courseCodes.length ? (
        <p className="mt-2">
          {copy.requestedCourses}: {data.courseCodes.join(', ')}
        </p>
      ) : null}
      {data.sectionIds.length ? (
        <div className="mt-2">
          <p className="font-medium">{scheduleCopy(language).unknownTimes}</p>
          <ul className="list-inside list-disc">
            {data.sectionIds.map((id) => (
              <li key={id}>{id}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <p className="mt-2">{copy.incompleteNext}</p>
    </Alert>
  )
}
