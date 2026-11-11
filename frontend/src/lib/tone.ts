// A course keeps one colour everywhere: chat cards, the timetable, chips. Tone n maps to the
// --color-c{n}, --color-c{n}-bg and --color-c{n}-ink tokens (index.css).
export type Tone = 1 | 2 | 3 | 4 | 5

export function toneOf(code: string, plan: string[]): Tone {
  const i = plan.indexOf(code)
  return i >= 0 && i < 4 ? ((i + 1) as Tone) : 5
}

export const toneVars = (tone: Tone) => ({
  fill: `var(--color-c${tone}-bg)`,
  stripe: `var(--color-c${tone})`,
  ink: `var(--color-c${tone}-ink)`,
})
