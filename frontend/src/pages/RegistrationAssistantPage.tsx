import { useRef, useState, type AnimationEvent, type CSSProperties } from 'react'
import { flushSync } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { CalendarDays, PanelLeftOpen } from 'lucide-react'

import type { AccountRead } from '@/api/generated'
import { ResizeHandle } from '@/components/ui/ResizeHandle'
import { useAuth } from '@/features/auth/useAuth'
import { useLogout } from '@/features/auth/useLogout'
import { PlannerContent } from '@/features/registration/PlannerContent'
import { PlannerNavigation } from '@/features/registration/PlannerNavigation'
import { useRegistrationPlanner } from '@/features/registration/useRegistrationPlanner'
import { ScheduleCanvas } from '@/features/schedule/ScheduleCanvas'
import { scheduleMeetings } from '@/features/schedule/types'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { useStoredSize } from '@/hooks/useStoredSize'
import { cn } from '@/lib/cn'
import { LOGIN_PATH } from '@/routes/paths'
import '@/styles/workspace.css'
import './RegistrationAssistantPage.css'

/** A principal change remounts all local selection and result state on shared computers. */
export function RegistrationAssistantPage() {
  const { account } = useAuth()
  return account ? <RegistrationWorkspace key={account.id} account={account} /> : null
}

function RegistrationWorkspace({ account }: { account: AccountRead }) {
  const planner = useRegistrationPlanner(account.id)
  const navigate = useNavigate()
  const logout = useLogout()
  const splitView = useMediaQuery('(min-width: 1024px)')
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const [canvasOpen, setCanvasOpen] = useState(() => window.innerWidth >= 1024)
  const [canvasExpanded, setCanvasExpanded] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(() => window.innerWidth >= 1024)
  const [arrivingPane, setArrivingPane] = useState<'planner' | 'schedule' | null>(null)
  const [sidebarWidth, setSidebarWidth] = useStoredSize('bytan.assistant.sidebar-width')
  const [plannerWidth, setPlannerWidth] = useStoredSize('bytan.assistant.chat-width')
  const workspaceRef = useRef<HTMLDivElement>(null)
  const navigationRef = useRef<HTMLElement>(null)
  const conversationRef = useRef<HTMLDivElement>(null)
  const plannerRef = useRef<HTMLElement>(null)
  const plannerHeading = useRef<HTMLHeadingElement>(null)
  const scheduleHeading = useRef<HTMLHeadingElement>(null)
  const result =
    planner.submitted && !planner.timetable.isFetching && !planner.timetable.error
      ? planner.timetable.data?.timetables?.[planner.variant]
      : undefined
  const meetings = scheduleMeetings(
    result?.sections ?? [],
    planner.context.data?.offered_courses ?? [],
  )

  function showPane(pane: 'planner' | 'schedule') {
    flushSync(() => {
      setCanvasOpen(pane === 'schedule')
      setCanvasExpanded(false)
      if (!splitView && !reduceMotion) setArrivingPane(pane)
    })
    if (!splitView) (pane === 'planner' ? plannerHeading.current : scheduleHeading.current)?.focus()
  }
  function endArrival(event: AnimationEvent<HTMLElement>) {
    if (event.target === event.currentTarget) setArrivingPane(null)
  }
  function handleLogout() {
    planner.reset()
    logout.mutate(undefined, { onSettled: () => void navigate(LOGIN_PATH, { replace: true }) })
  }

  return (
    <main className="relative min-h-dvh overflow-hidden bg-[var(--color-bg)] p-2 sm:p-3">
      <h1 className="sr-only">BYTAN registration workspace</h1>
      {sidebarOpen ? (
        <button
          type="button"
          aria-label="Close navigation"
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-20 bg-[var(--color-fg)]/20 sm:hidden"
        />
      ) : null}
      <div
        ref={workspaceRef}
        className={cn('registration-workspace', !sidebarOpen && 'sidebar-collapsed')}
        style={
          {
            '--sidebar-width': sidebarWidth ? `${sidebarWidth}px` : undefined,
            '--chat-width': plannerWidth ? `${plannerWidth}px` : undefined,
          } as CSSProperties
        }
      >
        <PlannerNavigation
          account={account}
          open={sidebarOpen}
          navigationRef={navigationRef}
          onToggle={() => setSidebarOpen((open) => !open)}
          onReset={planner.reset}
          onLogout={handleLogout}
          loggingOut={logout.isPending}
        />
        {sidebarOpen ? (
          <ResizeHandle
            label="Resize navigation"
            controls="workspace-navigation"
            value={sidebarWidth}
            min={288}
            max={() =>
              Math.min(440, (workspaceRef.current?.getBoundingClientRect().width ?? 0) - 714)
            }
            measure={() => navigationRef.current?.getBoundingClientRect().width ?? 288}
            onResize={setSidebarWidth}
            onReset={() => setSidebarWidth(null)}
            className="hidden lg:flex"
            style={{ left: 'clamp(18rem, var(--sidebar-width, 18rem), 100% - 714px)' }}
          />
        ) : null}
        <div
          ref={conversationRef}
          className={cn(
            'workspace-island conversation-island',
            canvasOpen && 'canvas-open',
            canvasExpanded && canvasOpen && 'canvas-expanded',
            plannerWidth !== null && 'chat-resized',
          )}
        >
          <section
            ref={plannerRef}
            id="planner-pane"
            aria-labelledby="planner-heading"
            className={cn(
              'chat-pane relative flex min-w-0 flex-col overflow-hidden',
              arrivingPane === 'planner' && 'pane-arriving',
            )}
            onAnimationEnd={endArrival}
          >
            {canvasOpen && !canvasExpanded ? (
              <ResizeHandle
                label="Resize planner and schedule"
                controls="planner-pane"
                value={plannerWidth}
                min={340}
                max={() => (conversationRef.current?.getBoundingClientRect().width ?? 1000) - 360}
                measure={() => plannerRef.current?.getBoundingClientRect().width ?? 420}
                onResize={setPlannerWidth}
                onReset={() => setPlannerWidth(null)}
                className="right-0 hidden lg:flex"
              />
            ) : null}
            <header className="flex min-h-16 shrink-0 items-center gap-2 border-b border-[var(--color-border)] px-3">
              <button
                type="button"
                aria-label="Open navigation"
                aria-expanded={sidebarOpen}
                onClick={() => setSidebarOpen(true)}
                className="workspace-icon shrink-0 sm:hidden"
              >
                <PanelLeftOpen className="size-5" aria-hidden="true" />
              </button>
              <h2
                id="planner-heading"
                ref={plannerHeading}
                tabIndex={-1}
                className="min-w-0 flex-1 text-base font-semibold"
              >
                Registration planner
              </h2>
              <button
                type="button"
                aria-label={canvasOpen ? 'Hide schedule' : 'Open schedule'}
                aria-expanded={canvasOpen}
                onClick={() => showPane(canvasOpen ? 'planner' : 'schedule')}
                className="workspace-icon shrink-0"
              >
                <CalendarDays className="size-5" aria-hidden="true" />
              </button>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
              <PlannerContent planner={planner} />
            </div>
          </section>
          {canvasOpen ? (
            <ScheduleCanvas
              sections={meetings}
              feasible={Boolean(result)}
              steps={[
                { label: 'Choose courses', done: planner.selected.length > 0 },
                {
                  label: 'Academic checks returned',
                  done:
                    planner.submitted &&
                    !planner.eligibility.isFetching &&
                    !planner.eligibility.error &&
                    Boolean(planner.eligibility.data?.results.length) &&
                    !planner.eligibility.data?.results.some((item) => item.complete === false),
                },
                { label: 'Timetable feasible', done: Boolean(result) },
              ]}
              expanded={canvasExpanded}
              arriving={arrivingPane === 'schedule'}
              headingRef={scheduleHeading}
              onArrivalEnd={endArrival}
              onCollapse={() => showPane('planner')}
              onToggleExpand={() => setCanvasExpanded((expanded) => !expanded)}
            />
          ) : null}
        </div>
      </div>
    </main>
  )
}
