import { cn } from '@/lib/cn'

/** The brand panel behind the public pages: a slow glow and a faint timetable grid. */
export function Backdrop({ className }: { className: string }) {
  return (
    <div aria-hidden="true" className={cn('absolute overflow-hidden bg-brand', className)}>
      <div className="hero-glow absolute -inset-[10%]" />
      <div className="hero-grid absolute inset-0" />
    </div>
  )
}
