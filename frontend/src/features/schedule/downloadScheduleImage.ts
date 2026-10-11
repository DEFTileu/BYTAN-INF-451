import type { SectionRead } from '@/api/generated'
import { formatTime, formatWeekdayLong } from '@/lib/time'

const escape = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (char) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char] ?? char,
  )
const minute = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))
const wrap = (value: string, width: number) =>
  value
    .match(new RegExp(`.{1,${width}}(?:\\s|$)|.{1,${width}}`, 'g'))
    ?.map((line) => line.trim()) ?? ['']

/** Render normalized meeting facts only; downloading never updates the account or SDU. */
export function scheduleImageSvg(sections: SectionRead[], notes: string[], title: string): string {
  const meetings = sections.flatMap((section) =>
    (section.slots ?? []).map((slot) => ({ section, slot })),
  )
  const days = [
    'monday',
    'tuesday',
    'wednesday',
    'thursday',
    'friday',
    'saturday',
    ...(meetings.some(({ slot }) => slot.weekday === 'sunday') ? ['sunday'] : []),
  ]
  const cellWidth = 190,
    timeWidth = 135,
    left = 30,
    top = 105
  const width = left * 2 + timeWidth + days.length * cellWidth
  const lines: string[] = []
  const text = (x: number, y: number, value: string, size = 14, bold = false) =>
    `<text x="${x}" y="${y}" font-size="${size}"${bold ? ' font-weight="600"' : ''}>${escape(value)}</text>`
  const rect = (x: number, y: number, w: number, h: number, fill = '#ffffff') =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="#cdd1da"/>`
  lines.push(
    text(left, 38, title, 24, true),
    text(left, 66, 'BYTAN · timetable preview · register manually in SDU'),
  )
  lines.push(rect(left, top, timeWidth, 40), text(left + 10, top + 26, 'Time', 14, true))
  days.forEach((day, index) =>
    lines.push(
      rect(left + timeWidth + index * cellWidth, top, cellWidth, 40),
      text(left + timeWidth + index * cellWidth + 10, top + 26, formatWeekdayLong(day), 14, true),
    ),
  )
  let y = top + 40
  for (let period = 0; period < 11; period++) {
    const start = 510 + period * 60,
      end = start + 50
    const cells = days.map((day) =>
      meetings
        .filter(
          ({ slot }) =>
            slot.weekday === day && minute(slot.start) < end && minute(slot.end) > start,
        )
        .flatMap(({ section, slot }) => [
          ...wrap(`${section.course_code} · ${section.id}`, 23),
          `${formatTime(slot.start)}–${formatTime(slot.end)}`,
          ...wrap(section.instructor || 'Instructor not announced', 23),
          ...wrap(slot.room || 'Room not announced', 23),
          '',
        ]),
    )
    const rowHeight = Math.max(95, ...cells.map((cell) => cell.length * 19 + 18))
    const label = `${String(8 + period).padStart(2, '0')}:30–${String(9 + period).padStart(2, '0')}:20`
    lines.push(rect(left, y, timeWidth, rowHeight, '#f5f6fa'), text(left + 10, y + 25, label))
    cells.forEach((cell, index) => {
      const x = left + timeWidth + index * cellWidth
      lines.push(rect(x, y, cellWidth, rowHeight, cell.length ? '#eef0ff' : '#ffffff'))
      cell.forEach((value, line) => lines.push(text(x + 9, y + 24 + line * 19, value)))
    })
    y += rowHeight
  }
  const extra = [
    ...sections
      .filter((section) => !section.slots?.length)
      .map((section) => `${section.course_code} · ${section.id}: meeting time not announced`),
    ...meetings
      .filter(({ slot }) => minute(slot.start) < 510 || minute(slot.end) > 1160)
      .map(
        ({ section, slot }) =>
          `${section.course_code} · ${formatWeekdayLong(slot.weekday)} · ${formatTime(slot.start)}–${formatTime(slot.end)}: outside displayed periods`,
      ),
    ...meetings
      .filter(
        ({ slot }) =>
          minute(slot.start) >= 510 &&
          minute(slot.end) <= 1160 &&
          !Array.from({ length: 11 }, (_, index) => 510 + index * 60).some(
            (start) => minute(slot.start) < start + 50 && minute(slot.end) > start,
          ),
      )
      .map(
        ({ section, slot }) =>
          `${section.course_code} · ${formatWeekdayLong(slot.weekday)} · ${formatTime(slot.start)}–${formatTime(slot.end)}: between displayed periods`,
      ),
    ...notes,
  ]
  for (const note of extra)
    for (const line of wrap(note, Math.floor((width - 60) / 8))) {
      y += 22
      lines.push(text(left, y + 12, line))
    }
  const height = y + 45
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#fff"/><g fill="#202432" font-family="Arial, sans-serif">${lines.join('')}</g></svg>`
}

export async function downloadScheduleImage(
  sections: SectionRead[],
  notes: string[],
  title: string,
): Promise<void> {
  const svg = scheduleImageSvg(sections, notes, title)
  const source = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }))
  let output: string | undefined
  try {
    const image = new Image()
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () => reject(new Error('Could not render the timetable image.'))
      image.src = source
    })
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Image download is unavailable in this browser.')
    context.drawImage(image, 0, 0)
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (value) =>
          value ? resolve(value) : reject(new Error('Could not create the timetable image.')),
        'image/png',
      ),
    )
    output = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = output
    anchor.download = 'bytan-timetable.png'
    document.body.append(anchor)
    anchor.click()
    anchor.remove()
    // Let the browser consume the object URL before revoking it.
    const downloadUrl = output
    setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000)
    output = undefined
  } finally {
    URL.revokeObjectURL(source)
    if (output) URL.revokeObjectURL(output)
  }
}
