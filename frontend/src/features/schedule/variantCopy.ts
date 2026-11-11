import type { PreferencesRequest } from '@/api/generated'
import { formatTime, formatWeekdayLong } from '@/lib/time'

// ru and kk strings are short first drafts and need a native-speaker review.
const EN = {
  met: 'Met',
  missed: 'Missed',
  bestMatch: 'Best match',
  tiedBest: 'Tied for best',
  onlyVariant: 'Only variant found',
  metCount: (n: number, m: number) => `${n} of ${m} preferences met`,
  scoreLine: (s: string, max: string) => `Score ${s} of ${max}`,
  scoreHelp: 'Score adds up the weight of each preference met. It only orders these variants.',
  viewOnly:
    'View only: nothing here is saved to your plan. Download an image and register manually in SDU.',
  alsoCounted: 'Also counted',
  reasonsHeading: 'Why this rank',
  tiedWith: (n: number) => `Same score as Variant ${n}`,
  prefsUsed: 'Preferences used',
  prefEarliest: (t: string) => `Earliest start: ${t}`,
  prefLatest: (t: string) => `Latest end: ${t}`,
  prefFree: (day: string, required: boolean) =>
    `Free day (${required ? 'required' : 'preferred'}): ${day}`,
  prefInstructors: (names: string, more: number) =>
    `Instructors: ${names}${more > 0 ? ` +${more}` : ''}`,
  noPrefs: 'No preferences set. Variants are ordered by gaps between classes.',
  changePrefs: 'Change preferences',
  setPrefs: 'Set preferences',
  changeCourses: 'Change courses',
  waitBuild: 'Available when the assistant finishes.',
  pairLine: (a: string, b: string) => `${a} and ${b} always overlap`,
  setLine: (codes: string) => `These courses cannot be scheduled together: ${codes}`,
  nextDrop: 'Drop or swap one of them, then build again.',
  nextDropSet: 'Drop or swap one of these courses, then build again.',
  nextDropOne: 'Drop or swap this course, then build again.',
  singleLine: (code: string) => `${code} cannot be scheduled: its own sections overlap`,
  moreSets: (n: number) => `and ${n} more`,
  amongOthers: 'Among the other courses:',
  requiredMayCause: (days: string) => `Required free days can remove sections: ${days}`,
  incompleteTitle: 'Data incomplete: timetable not built',
  incompleteBody:
    'Some sections have no meeting times or seat capacity, so BYTAN cannot say whether a timetable exists. This does not mean none exists.',
  incompleteNext: 'Remove these courses, or try again after SDU updates the data.',
  requestedCourses: 'Courses',
  buildingTitle: 'Working on your request',
  readyAnnounce: (n: number, tied: boolean) =>
    `Variants ready: ${n}. ${tied ? 'Variant 1 is tied for best.' : 'Best match: Variant 1.'}`,
  tabName: (variant: string, status: string | null, met: string | null) =>
    [variant, status, met].filter(Boolean).join(', '),
  shownBelow: 'shown below',
  compareCaption: 'Preferences met by each variant',
  preferenceColumn: 'Preference',
  scoreRow: 'Score',
  notApplicable: 'Not in this variant',
  nameEarliest: 'Earliest start',
  nameLatest: 'Latest end',
  nameFree: (day: string) => `Free day: ${day}`,
  nameInstructor: 'Preferred instructor',
  nameCompactness: 'Gaps between classes',
  reason: {
    earliest: (t: string, ok: boolean): string =>
      ok ? `Nothing starts before ${t}` : `Some classes start before ${t}`,
    latest: (t: string, ok: boolean): string =>
      ok ? `Nothing ends after ${t}` : `Some classes end after ${t}`,
    free: (day: string, ok: boolean): string => (ok ? `${day}: no classes` : `${day}: has classes`),
    instructor: (ok: boolean): string =>
      ok ? 'A section with your preferred instructor' : 'No section with your preferred instructor',
    compactness: (ok: boolean): string => (ok ? 'No gaps between classes' : 'Gaps between classes'),
  },
}

type VariantCopy = typeof EN

const RU: VariantCopy = {
  met: 'Выполнено',
  missed: 'Не выполнено',
  bestMatch: 'Лучший вариант',
  tiedBest: 'Делит первое место',
  onlyVariant: 'Единственный вариант',
  metCount: (n, m) => `Выполнено ${n} из ${m} пожеланий`,
  scoreLine: (s, max) => `Оценка ${s} из ${max}`,
  scoreHelp: 'Оценка — сумма весов выполненных пожеланий. Она только упорядочивает эти варианты.',
  viewOnly:
    'Только просмотр: в твой план ничего не сохраняется. Скачай картинку и регистрируйся в SDU вручную.',
  alsoCounted: 'Тоже учитывается',
  reasonsHeading: 'Почему такое место',
  tiedWith: (n) => `Столько же, сколько у варианта ${n}`,
  prefsUsed: 'Учтённые пожелания',
  prefEarliest: (t) => `Самое раннее начало: ${t}`,
  prefLatest: (t) => `Самый поздний конец: ${t}`,
  prefFree: (day, required) =>
    `Свободный день (${required ? 'обязательно' : 'желательно'}): ${day}`,
  prefInstructors: (names, more) => `Преподаватели: ${names}${more > 0 ? ` +${more}` : ''}`,
  noPrefs: 'Пожелания не заданы. Варианты упорядочены по окнам между парами.',
  changePrefs: 'Изменить пожелания',
  setPrefs: 'Задать пожелания',
  changeCourses: 'Изменить курсы',
  waitBuild: 'Станет доступно, когда ассистент закончит.',
  pairLine: (a, b) => `${a} и ${b} всегда пересекаются`,
  setLine: (codes) => `Эти курсы нельзя совместить в одном расписании: ${codes}`,
  nextDrop: 'Убери или замени один из них и построй заново.',
  nextDropSet: 'Убери или замени один из этих курсов и построй заново.',
  nextDropOne: 'Убери или замени этот курс и построй заново.',
  singleLine: (code) => `${code} нельзя поставить в расписание: его секции пересекаются`,
  moreSets: (n) => `и ещё: ${n}`,
  amongOthers: 'Среди остальных курсов:',
  requiredMayCause: (days) => `Обязательные свободные дни могут исключать секции: ${days}`,
  incompleteTitle: 'Данных не хватает: расписание не построено',
  incompleteBody:
    'У некоторых секций нет времени занятий или числа мест, поэтому BYTAN не может сказать, есть ли расписание. Это не значит, что его нет.',
  incompleteNext: 'Убери эти курсы или повтори позже, когда SDU обновит данные.',
  requestedCourses: 'Курсы',
  buildingTitle: 'Обрабатываем запрос',
  readyAnnounce: (n, tied) =>
    `Вариантов готово: ${n}. ${tied ? 'Вариант 1 делит первое место.' : 'Лучший: вариант 1.'}`,
  tabName: EN.tabName,
  shownBelow: 'показан ниже',
  compareCaption: 'Выполнение пожеланий по вариантам',
  preferenceColumn: 'Пожелание',
  scoreRow: 'Оценка',
  notApplicable: 'Нет в этом варианте',
  nameEarliest: 'Самое раннее начало',
  nameLatest: 'Самый поздний конец',
  nameFree: (day) => `Свободный день: ${day}`,
  nameInstructor: 'Выбранный преподаватель',
  nameCompactness: 'Окна между парами',
  reason: {
    earliest: (t, ok) => (ok ? `Ничего не начинается раньше ${t}` : `Есть занятия раньше ${t}`),
    latest: (t, ok) =>
      ok ? `Ничего не заканчивается позже ${t}` : `Есть занятия, которые заканчиваются позже ${t}`,
    free: (day, ok) => (ok ? `${day}: занятий нет` : `${day}: есть занятия`),
    instructor: (ok) =>
      ok ? 'Есть секция с выбранным преподавателем' : 'Нет секции с выбранным преподавателем',
    compactness: (ok) => (ok ? 'Окон между парами нет' : 'Между парами есть окна'),
  },
}

const KK: VariantCopy = {
  met: 'Орындалды',
  missed: 'Орындалмады',
  bestMatch: 'Ең үздік нұсқа',
  tiedBest: 'Бірінші орын тең',
  onlyVariant: 'Жалғыз нұсқа',
  metCount: (n, m) => `${n} / ${m} қалау орындалды`,
  scoreLine: (s, max) => `Ұпай: ${s} / ${max}`,
  scoreHelp: 'Ұпай орындалған қалаулардың салмағын қосады. Тек осы нұсқаларды реттейді.',
  viewOnly: 'Тек қарау: жоспарға ештеңе сақталмайды. Суретті жүктеп ал, SDU-да өзің тіркел.',
  alsoCounted: 'Қосымша ескеріледі',
  reasonsHeading: 'Неге осы орын',
  tiedWith: (n) => `${n}-нұсқамен ұпайы тең`,
  prefsUsed: 'Ескерілген қалаулар',
  prefEarliest: (t) => `Ең ерте бастау: ${t}`,
  prefLatest: (t) => `Ең кеш аяқтау: ${t}`,
  prefFree: (day, required) => `Бос күн (${required ? 'міндетті' : 'қалау'}): ${day}`,
  prefInstructors: (names, more) => `Оқытушылар: ${names}${more > 0 ? ` +${more}` : ''}`,
  noPrefs: 'Қалаулар берілмеген. Нұсқалар сабақтар арасындағы бос уақытқа қарай реттелген.',
  changePrefs: 'Қалауларды өзгерту',
  setPrefs: 'Қалауларды беру',
  changeCourses: 'Пәндерді өзгерту',
  waitBuild: 'Ассистент аяқтағанда қолжетімді болады.',
  pairLine: (a, b) => `${a} мен ${b} әрдайым қабаттасады`,
  setLine: (codes) => `Бұл пәндерді бір кестеге сыйғызу мүмкін емес: ${codes}`,
  nextDrop: 'Бірін алып тастап немесе ауыстырып, қайта құр.',
  nextDropSet: 'Осы пәндердің бірін алып тастап немесе ауыстырып, қайта құр.',
  nextDropOne: 'Бұл пәнді алып тастап немесе ауыстырып, қайта құр.',
  singleLine: (code) => `${code} кестеге қойылмайды: оның секциялары қабаттасады`,
  moreSets: (n) => `және тағы ${n}`,
  amongOthers: 'Қалған пәндер арасында:',
  requiredMayCause: (days) => `Міндетті бос күндер секцияларды алып тастауы мүмкін: ${days}`,
  incompleteTitle: 'Дерек жеткіліксіз: кесте құрылмады',
  incompleteBody:
    'Кейбір секцияларда сабақ уақыты немесе орын саны жоқ, сондықтан BYTAN кесте бар-жоғын айта алмайды. Бұл кестенің жоқтығын білдірмейді.',
  incompleteNext: 'Бұл пәндерді алып таста немесе SDU деректі жаңартқаннан кейін қайталап көр.',
  requestedCourses: 'Пәндер',
  buildingTitle: 'Сұрауың өңделуде',
  readyAnnounce: (n, tied) =>
    `Дайын нұсқалар: ${n}. ${tied ? '1-нұсқа бірінші орынды бөліседі.' : 'Ең үздігі: 1-нұсқа.'}`,
  tabName: EN.tabName,
  shownBelow: 'төменде көрсетілген',
  compareCaption: 'Нұсқалар бойынша орындалған қалаулар',
  preferenceColumn: 'Қалау',
  scoreRow: 'Ұпай',
  notApplicable: 'Бұл нұсқада жоқ',
  nameEarliest: 'Ең ерте бастау',
  nameLatest: 'Ең кеш аяқтау',
  nameFree: (day) => `Бос күн: ${day}`,
  nameInstructor: 'Таңдаған оқытушы',
  nameCompactness: 'Сабақ аралығындағы бос уақыт',
  reason: {
    earliest: (t, ok) =>
      ok ? `${t} уақытынан ерте сабақ жоқ` : `${t} уақытынан ерте басталатын сабақ бар`,
    latest: (t, ok) =>
      ok ? `${t} уақытынан кеш аяқталатын сабақ жоқ` : `${t} уақытынан кеш аяқталатын сабақ бар`,
    free: (day, ok) => (ok ? `${day}: сабақ жоқ` : `${day}: сабақ бар`),
    instructor: (ok) =>
      ok ? 'Таңдаған оқытушының секциясы бар' : 'Таңдаған оқытушының секциясы жоқ',
    compactness: (ok) =>
      ok ? 'Сабақтар арасында бос уақыт жоқ' : 'Сабақтар арасында бос уақыт бар',
  },
}

export function variantCopy(language: string = 'en'): VariantCopy {
  return language === 'ru' ? RU : language === 'kk' ? KK : EN
}

const FREE_PREFIX = 'free_'

/**
 * The sentence for one per-preference result, keyed by its `signal`. A signal this build does
 * not know, or a time the used preferences no longer carry, falls back to the backend's own
 * `detail` (English) rather than inventing a translation.
 */
export function reasonLabel(
  signal: string,
  satisfied: boolean,
  detail: string,
  preferences: PreferencesRequest | null | undefined,
  language: string = 'en',
): string {
  const copy = variantCopy(language).reason
  if (signal === 'earliest_start' && preferences?.earliest_start)
    return copy.earliest(formatTime(preferences.earliest_start), satisfied)
  if (signal === 'latest_end' && preferences?.latest_end)
    return copy.latest(formatTime(preferences.latest_end), satisfied)
  if (signal.startsWith(FREE_PREFIX) && signal.length > FREE_PREFIX.length)
    return copy.free(formatWeekdayLong(signal.slice(FREE_PREFIX.length), language), satisfied)
  if (signal === 'preferred_instructor') return copy.instructor(satisfied)
  if (signal === 'compactness') return copy.compactness(satisfied)
  return detail
}

/** A row heading that does not depend on whether the preference was met (comparison table). */
export function signalName(
  signal: string,
  preferences: PreferencesRequest | null | undefined,
  fallback: string,
  language: string = 'en',
): string {
  const copy = variantCopy(language)
  if (signal === 'earliest_start')
    return preferences?.earliest_start
      ? copy.prefEarliest(formatTime(preferences.earliest_start))
      : copy.nameEarliest
  if (signal === 'latest_end')
    return preferences?.latest_end
      ? copy.prefLatest(formatTime(preferences.latest_end))
      : copy.nameLatest
  if (signal.startsWith(FREE_PREFIX) && signal.length > FREE_PREFIX.length)
    return copy.nameFree(formatWeekdayLong(signal.slice(FREE_PREFIX.length), language))
  if (signal === 'preferred_instructor') return copy.nameInstructor
  if (signal === 'compactness') return copy.nameCompactness
  return fallback
}
