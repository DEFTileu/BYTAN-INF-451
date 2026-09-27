import type { ReasonRead } from '@/api/generated'
import { ReasonList } from '@/components/ReasonList'
import { CourseRequirementLink } from '@/features/courses/CourseRequirementLink'

/** Navigation follows structured blocking reasons; verdicts and messages stay authoritative. */
export function CourseLockExplanation({ reasons }: { reasons: ReasonRead[] }) {
  const first = requirementCodes(reasons, 'missing_prerequisite')
  const together = requirementCodes(reasons, 'missing_corequisite')

  return (
    <div className="space-y-2">
      <ReasonList reasons={reasons} />
      {first.length > 0 ? (
        <div>
          <p className="text-sm font-medium text-[var(--color-fg)]">Take first</p>
          <ul aria-label="Missing prerequisites">
            {first.map((code) => (
              <CourseRequirementLink key={code} code={code} />
            ))}
          </ul>
        </div>
      ) : null}
      {together.length > 0 ? (
        <div>
          <p className="text-sm font-medium text-[var(--color-fg)]">Take together</p>
          <ul aria-label="Missing co-requisites">
            {together.map((code) => (
              <CourseRequirementLink key={code} code={code} />
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  )
}

function requirementCodes(reasons: ReasonRead[], code: string) {
  return [
    ...new Set(
      reasons.filter((r) => r.blocking && r.code === code).flatMap((r) => r.courses ?? []),
    ),
  ]
}
