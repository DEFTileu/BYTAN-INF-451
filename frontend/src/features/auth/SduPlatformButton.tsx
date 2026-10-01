import { ArrowRight } from 'lucide-react'
import { useState } from 'react'

import { apiUrl } from '@/api/client'
import { Button } from '@/components/ui/Button'
import { SDU_PLATFORM_START_PATH } from '@/routes/paths'

export function SduPlatformButton() {
  const [pending, setPending] = useState(false)

  function start() {
    setPending(true)
    window.location.assign(apiUrl(SDU_PLATFORM_START_PATH))
  }

  return (
    <div className="space-y-2">
      <Button type="button" isLoading={pending} className="group w-full" onClick={start}>
        {pending ? (
          'Redirecting to SDU Platform…'
        ) : (
          <>
            Sign in with SDU Platform
            <span className="flex size-6 items-center justify-center rounded-full bg-[var(--color-primary-fg)]/15 transition-transform duration-300 ease-fluid group-hover:translate-x-0.5">
              <ArrowRight className="size-3.5" strokeWidth={2} aria-hidden="true" />
            </span>
          </>
        )}
      </Button>
      <p className="text-sm text-[var(--color-fg-muted)]">
        Uses your SDU Platform account — no portal password or code here.
      </p>
    </div>
  )
}
