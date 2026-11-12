import { expect, it } from 'vitest'
import { reasonLabel, signalName, variantCopy } from '@/features/schedule/variantCopy'

it('words an earliest-start result from the used preferences in each language', () => {
  const prefs = { earliest_start: '10:00:00' }
  expect(reasonLabel('earliest_start', true, 'x', prefs, 'en')).toBe('Nothing starts before 10:00')
  expect(reasonLabel('earliest_start', false, 'x', prefs, 'ru')).toBe('Есть занятия раньше 10:00')
  expect(reasonLabel('earliest_start', true, 'x', prefs, 'kk')).toBe(
    '10:00 уақытынан ерте сабақ жоқ',
  )
})

it('takes the weekday of a free-day signal from the signal and localizes it', () => {
  expect(reasonLabel('free_friday', true, 'x', null, 'en')).toBe('Friday: no classes')
  expect(reasonLabel('free_friday', false, 'x', null, 'ru')).toBe('Пятница: есть занятия')
  expect(reasonLabel('free_friday', true, 'x', null, 'kk')).toBe('Жұма: сабақ жоқ')
})

it('words latest end, instructor and compactness', () => {
  expect(reasonLabel('latest_end', false, 'x', { latest_end: '18:00' }, 'en')).toBe(
    'Some classes end after 18:00',
  )
  expect(reasonLabel('preferred_instructor', true, 'x', null, 'en')).toBe(
    'A section with your preferred instructor',
  )
  expect(reasonLabel('compactness', false, 'x', null, 'ru')).toBe('Между парами есть окна')
})

it('falls back to the backend detail for an unknown signal or a time the preferences lack', () => {
  expect(reasonLabel('lunch_break', true, 'Lunch kept free', null, 'ru')).toBe('Lunch kept free')
  expect(reasonLabel('earliest_start', true, 'No class before 10:00', {}, 'kk')).toBe(
    'No class before 10:00',
  )
})

it('falls back to the raw suffix for a free-day name it does not know', () => {
  expect(reasonLabel('free_sunday', true, 'x', null, 'en')).toBe('Sunday: no classes')
  expect(reasonLabel('free_holiday', true, 'x', null, 'en')).toBe('holiday: no classes')
})

it('names a table row without depending on whether it was met', () => {
  expect(signalName('free_friday', null, 'd', 'en')).toBe('Free day: Friday')
  expect(signalName('earliest_start', { earliest_start: '10:00' }, 'd', 'en')).toBe(
    'Earliest start: 10:00',
  )
  expect(signalName('earliest_start', null, 'd', 'en')).toBe('Earliest start')
  expect(signalName('mystery', null, 'Backend text', 'ru')).toBe('Backend text')
})

it('has Russian and Kazakh words for met and missed', () => {
  expect(variantCopy('ru').missed).toBe('Не выполнено')
  expect(variantCopy('kk').met).toBe('Орындалды')
  expect(variantCopy('xx').met).toBe('Met')
})

it('words the Kazakh met count without a number-dependent suffix', () => {
  for (const n of [1, 2, 6, 7, 9])
    expect(variantCopy('kk').metCount(n, 10)).toBe(`${n} / 10 қалау орындалды`)
  expect(variantCopy('kk').setLine('A, B')).toContain('пәндерді')
})
