import { BREAK_TICK } from './kindStyle'

const SWATCH = 'h-3 w-4 shrink-0 rounded-[3px]'

/** What the block shapes mean. The swatches use tone 1 only to show the shape, not a course. */
export function Legend() {
  return (
    <ul className="m-0 flex list-none flex-wrap items-center gap-x-4 gap-y-2 p-0 text-xs text-fg-muted">
      <li className="flex items-center gap-1.5">
        <span className={`${SWATCH} border-l-[3px] border-c1 bg-c1-bg`} aria-hidden="true" />
        Lecture
      </li>
      <li className="flex items-center gap-1.5">
        <span
          className={`${SWATCH} box-border border-[1.5px] border-l-[3px] border-c1 bg-surface`}
          aria-hidden="true"
        />
        Practice
      </li>
      <li className="flex items-center gap-1.5">
        <span
          className={`${SWATCH} border-l-[3px] border-c1 bg-surface`}
          style={{
            backgroundImage:
              'repeating-linear-gradient(135deg, var(--color-c1-bg) 0 3px, var(--color-surface) 3px 5px)',
          }}
          aria-hidden="true"
        />
        Lab
      </li>
      <li className="flex items-center gap-1.5">
        <span
          className="h-3 w-1 shrink-0"
          style={{ backgroundImage: BREAK_TICK }}
          aria-hidden="true"
        />
        10-min break
      </li>
    </ul>
  )
}
