import type { Meeting, PlanCourse, SectionKind, Unplaced, Weekday } from '@/api/types'
import { FIRST_START, PERIOD_COUNT, PERIODS, periodSpan, toMinutes } from '@/lib/periods'
import { toneOf } from '@/lib/tone'

import mark from '../../../../public/brand/bytan-mark.svg?raw'

export type ExportFormat = 'phone' | 'wide'

export const EXPORT_SIZE: Record<ExportFormat, { width: number; height: number }> = {
  phone: { width: 1080, height: 1350 },
  wide: { width: 1600, height: 900 },
}

export interface ExportText {
  title: string
  summary: string
  term: string
  footer: string
  date: string
  free: string
  kindShort: Record<SectionKind, string>
  day: (d: Weekday) => string
  credits: (n: number) => string
  noTime: (section: string) => string
  outside: (code: string, day: string, range: string) => string
  unplaced: (code: string, reason: Unplaced['reason']) => string
}

export interface TimetableImageInput {
  format: ExportFormat
  meetings: Meeting[]
  sectionIds: string[]
  courses: PlanCourse[]
  /** Plan courses the timetable does not hold; each gets a note, since the picture lacks them. */
  unplaced: Unplaced[]
  /** Weekdays with no class, as the server reports them in the timetable metrics. */
  freeDays: Weekday[]
  text: ExportText
}

// The image is rasterised outside the page, where CSS variables do not resolve: these mirror the
// course tones of index.css (light theme); the image is always light.
const TONES = [
  { bg: '#efe7fd', stripe: '#773ae2' },
  { bg: '#e3f6fe', stripe: '#1593c6' },
  { bg: '#fdf1de', stripe: '#c77a0a' },
  { bg: '#e6f4ea', stripe: '#2f7d3a' },
  { bg: '#f1f0f5', stripe: '#6b6778' },
]
const FALLBACK_TONE = { bg: '#f1f0f5', stripe: '#6b6778' }
const INK = '#17141F'
const MUTED = '#5F5B6B'
const FAINT = '#8A8696'
const LINE = '#DCDAE5'
const HEAD_BG = '#F1F0F5'
const SIDE_BG = '#F7F6FA'
const SANS = 'Arial, Helvetica, sans-serif'
const SERIF = 'Georgia, serif'
const MONO = 'Menlo, Consolas, monospace'
const KIND_ORDER: SectionKind[] = ['lecture', 'practice', 'lab']
const KEY_ROW = 58

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

// shortcut: width is guessed at 0.55em per character, not measured; fine for a clipped line.
function fit(text: string, width: number, size: number): string {
  const max = Math.max(4, Math.floor(width / (size * 0.55)))
  const chars = Array.from(text)
  return chars.length > max ? `${chars.slice(0, max - 1).join('')}…` : text
}

/** "INF351-02N" -> "02N": the course code is printed beside it. */
const sectionLabel = (m: Meeting) =>
  m.section_id.startsWith(`${m.course_code}-`)
    ? m.section_id.slice(m.course_code.length + 1)
    : m.section_id

interface TextOptions {
  fill?: string
  weight?: number
  family?: string
  anchor?: 'middle' | 'end'
}

export function buildTimetableSvg(input: TimetableImageInput): {
  svg: string
  width: number
  height: number
} {
  const { format, meetings, sectionIds, courses, unplaced, freeDays, text } = input
  const wide = format === 'wide'
  const { width: W, height: H } = EXPORT_SIZE[format]
  const padX = 64
  const padY = wide ? 56 : 64
  const fs = wide ? 17 : 20
  const small = wide ? 14 : 16

  const days: Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri']
  if (meetings.some((m) => m.weekday === 'sat')) days.push('sat')

  const blocks: { meeting: Meeting; day: number; first: number; count: number }[] = []
  const notes: string[] = []
  for (const meeting of meetings) {
    const day = days.indexOf(meeting.weekday)
    const early = toMinutes(meeting.start) < FIRST_START
    const { first, count } = periodSpan(meeting.start, meeting.end)
    if (day < 0 || early || first + count > PERIOD_COUNT) {
      notes.push(
        text.outside(
          `${meeting.course_code} ${sectionLabel(meeting)}`,
          text.day(meeting.weekday),
          `${meeting.start}–${meeting.end}`,
        ),
      )
    } else blocks.push({ meeting, day, first, count })
  }
  const timed = new Set(meetings.map((m) => m.section_id))
  for (const id of sectionIds) if (!timed.has(id)) notes.push(text.noTime(id))
  for (const u of unplaced) notes.push(text.unplaced(u.code, u.reason))

  const rows = Math.max(10, ...blocks.map((b) => b.first + b.count))
  const planCodes = courses.map((c) => c.code)
  const toneFor = (code: string) => TONES[toneOf(code, planCodes) - 1] ?? FALLBACK_TONE
  const keyCodes = [...new Set(meetings.map((m) => m.course_code))].sort(
    (a, b) => planCodes.indexOf(a) - planCodes.indexOf(b),
  )

  const tableX = padX
  const tableW = wide ? W - padX * 2 - 380 - 48 : W - padX * 2
  const headH = wide ? 40 : 44
  const timeW = wide ? 84 : 96
  const noteH = notes.length * 22
  const titleSize = wide ? 52 : 60
  const tableTop = wide ? padY + 36 + 28 : padY + 36 + 32 + titleSize + 44 + 32
  const footerTop = H - padY - 36
  const keyH = wide ? 0 : Math.ceil(keyCodes.length / 2) * KEY_ROW
  const space = footerTop - (wide ? 28 : 32 + keyH + 32) - noteH - tableTop - headH
  const row = Math.max(36, Math.min(wide ? 58 : 66, Math.floor(space / rows)))
  const tableH = headH + rows * row
  const colW = (tableW - timeW) / days.length
  const bodyTop = tableTop + headH

  const out: string[] = []
  const put = (x: number, y: number, size: number, body: string, o: TextOptions = {}) =>
    out.push(
      `<text x="${x}" y="${y}" font-size="${size}" fill="${o.fill ?? INK}"${o.weight ? ` font-weight="${o.weight}"` : ''}${o.family ? ` font-family="${o.family}"` : ''}${o.anchor ? ` text-anchor="${o.anchor}"` : ''}>${body}</text>`,
    )
  const line = (x1: number, y1: number, x2: number, y2: number) =>
    out.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${LINE}"/>`)

  out.push(`<rect width="${W}" height="${H}" fill="#FBFAFD"/>`)
  // The mark is inlined because an SVG rendered through <img> may not load external files.
  out.push(
    mark.replace(/ width="\d+" height="\d+"/, ` x="${padX}" y="${padY}" width="84" height="36"`),
  )
  put(padX + 96, padY + 28, 28, 'BYTAN', { family: SERIF, weight: 500 })
  put(W - padX, padY + 26, 20, esc(text.term), { fill: MUTED, anchor: 'end' })

  const sideX = tableX + tableW + 48
  const titleX = wide ? sideX : padX
  const titleY = wide ? tableTop + titleSize * 0.85 : padY + 36 + 32 + titleSize * 0.9
  put(titleX, titleY, titleSize, esc(text.title), { family: SERIF, weight: 500 })
  put(titleX, titleY + (wide ? 44 : 40), wide ? 22 : 24, esc(text.summary), { fill: MUTED })

  out.push(
    `<clipPath id="tbl"><rect x="${tableX}" y="${tableTop}" width="${tableW}" height="${tableH}" rx="10"/></clipPath>`,
    `<g clip-path="url(#tbl)"><rect x="${tableX}" y="${tableTop}" width="${tableW}" height="${tableH}" fill="#FFFFFF"/>`,
    `<rect x="${tableX}" y="${tableTop}" width="${tableW}" height="${headH}" fill="${HEAD_BG}"/>`,
    `<rect x="${tableX}" y="${tableTop}" width="${timeW}" height="${tableH}" fill="${SIDE_BG}"/>`,
  )
  days.forEach((d, i) => {
    const x = tableX + timeW + i * colW
    const free = freeDays.includes(d)
    if (free)
      out.push(
        `<rect x="${x}" y="${bodyTop}" width="${colW}" height="${rows * row}" fill="${SIDE_BG}"/>`,
      )
    put(
      x + colW / 2,
      tableTop + headH / 2 + fs * 0.35,
      fs,
      `${esc(text.day(d))}${free ? ` · ${esc(text.free)}` : ''}`,
      { weight: 600, anchor: 'middle' },
    )
  })
  for (let r = 0; r <= rows; r++)
    line(tableX, bodyTop + r * row, tableX + tableW, bodyTop + r * row)
  line(tableX, bodyTop, tableX + tableW, bodyTop)
  for (let c = 0; c <= days.length; c++)
    line(tableX + timeW + c * colW, tableTop, tableX + timeW + c * colW, tableTop + tableH)
  for (let r = 0; r < rows; r++) {
    const p = PERIODS[r]
    if (!p) break
    const y = bodyTop + r * row
    put(tableX + 10, y + row / 2 - 2, small, p.start, { weight: 600, family: MONO })
    put(tableX + 10, y + row / 2 + small, small, p.end, { fill: FAINT, family: MONO })
  }
  blocks.forEach(({ meeting: m, day, first, count }, i) => {
    const tone = toneFor(m.course_code)
    const x = tableX + timeW + day * colW + 3
    const y = bodyTop + first * row + 3
    const w = colW - 6
    const h = count * row - 6
    out.push(
      `<clipPath id="b${i}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6"/></clipPath>`,
      `<g clip-path="url(#b${i})"><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${tone.bg}"/><rect x="${x}" y="${y}" width="4" height="${h}" fill="${tone.stripe}"/>`,
    )
    put(
      x + 14,
      y + fs + 4,
      fs,
      `${esc(m.course_code)} <tspan font-weight="400" fill="#4A4657">${esc(sectionLabel(m))}</tspan>`,
      { weight: 600 },
    )
    const sub = [text.kindShort[m.kind], m.room].filter(Boolean).join(' · ')
    put(x + 14, y + fs + small + 10, small, esc(sub), { fill: '#4A4657' })
    out.push('</g>')
  })
  out.push('</g>')
  out.push(
    `<rect x="${tableX + 0.5}" y="${tableTop + 0.5}" width="${tableW - 1}" height="${tableH - 1}" rx="10" fill="none" stroke="${LINE}"/>`,
  )
  notes.forEach((note, i) =>
    put(tableX, tableTop + tableH + 24 + i * 22, 16, esc(fit(note, tableW, 16)), { fill: MUTED }),
  )

  const cols = wide ? 1 : 2
  const keyW = wide ? 380 : (W - padX * 2 - 32) / 2
  const keyX0 = wide ? sideX : padX
  const keyY0 = wide ? titleY + 44 + 40 : tableTop + tableH + noteH + 32
  keyCodes.forEach((code, i) => {
    const x = keyX0 + (i % cols) * (keyW + 32)
    const y = keyY0 + Math.floor(i / cols) * KEY_ROW
    const course = courses.find((c) => c.code === code)
    const ids = [
      ...new Map(
        meetings
          .filter((m) => m.course_code === code)
          .sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind))
          .map((m) => [m.section_id, sectionLabel(m)]),
      ).values(),
    ]
    out.push(
      `<rect x="${x}" y="${y + 6}" width="14" height="14" rx="4" fill="${toneFor(code).stripe}"/>`,
    )
    const title = fit(course?.title ?? '', keyW - 26 - (code.length + 1) * 12, 20)
    put(x + 26, y + 20, 20, `<tspan font-weight="600">${esc(code)}</tspan> ${esc(title)}`)
    const sub = [ids.join(' · '), course ? text.credits(course.credits) : '']
      .filter(Boolean)
      .join(' · ')
    put(x + 26, y + 42, wide ? 15 : 17, esc(sub), { fill: MUTED, family: MONO })
  })

  line(padX, footerTop, W - padX, footerTop)
  put(padX, footerTop + 30, 17, esc(text.footer), { fill: FAINT })
  put(W - padX, footerTop + 30, 17, esc(text.date), { fill: FAINT, anchor: 'end' })

  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${SANS}">${out.join('')}</svg>`,
    width: W,
    height: H,
  }
}
