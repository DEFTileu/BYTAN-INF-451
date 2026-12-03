import type { CatalogNotice, Course, Language, SectionKind, Weekday } from '@/api/types'

function ruPlural(n: number, one: string, few: string, many: string): string {
  const mod100 = n % 100
  const mod10 = n % 10
  if (mod100 >= 11 && mod100 <= 14) return many
  if (mod10 === 1) return one
  return mod10 >= 2 && mod10 <= 4 ? few : many
}

const en = {
  back: 'Back to planner',
  title: 'Course catalog',
  subtitle:
    'The courses of the semester you are planning, with section times, instructors and free seats once they are published.',
  program: (name: string) => `Program: ${name}`,
  demo: 'Demo data · sample courses, not the SDU portal.',
  filters: 'Course filters',
  search: 'Search by course code or title',
  searchPlaceholder: 'Code or title',
  all: 'All',
  credits: 'Credits',
  weekday: 'Day',
  kind: 'Type',
  department: 'Department',
  electiveGroup: 'Elective group',
  notices: {
    electives_not_listed:
      'Elective options are not listed yet. They appear here when registration opens.',
    electives_unavailable: 'Some elective options could not be loaded, so courses may be missing.',
    sections_unavailable: 'Some sections could not be loaded, so times and seats may be missing.',
  } as Record<CatalogNotice, string>,
  clear: 'Clear filters',
  creditCount: (n: number) => `${n} ${n === 1 ? 'credit' : 'credits'}`,
  kinds: { mandatory: 'Mandatory', elective: 'Elective' } as Record<Course['kind'], string>,
  days: {
    mon: 'Monday',
    tue: 'Tuesday',
    wed: 'Wednesday',
    thu: 'Thursday',
    fri: 'Friday',
    sat: 'Saturday',
  } as Record<Weekday, string>,
  daysShort: { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat' } as Record<
    Weekday,
    string
  >,
  sectionKinds: { lecture: 'Lectures', practice: 'Practices', lab: 'Labs' } as Record<
    SectionKind,
    string
  >,
  semester: (n: number) => `semester ${n}`,
  seats: (left: number, capacity: number) => `${left} of ${capacity} free`,
  full: 'Full',
  seatsUnknown: 'Seats not announced',
  timeUnknown: 'Time not announced',
  noSections: 'No sections are listed for this course right now.',
  count: (shown: number, total: number, filtered: boolean) =>
    filtered ? `${shown} of ${total} courses` : `${total} ${total === 1 ? 'course' : 'courses'}`,
  loading: 'Loading courses',
  emptyTitle: 'No courses to show yet',
  emptyBody: 'The list comes from your study plan: the courses of the semester you are planning.',
  noMatchTitle: 'No course matches these filters',
  noMatchBody: 'Try another day or credit value, or clear the filters.',
  errorTitle: 'Could not load the course catalog',
  retry: 'Try again',
}

export type CatalogCopy = typeof en

export const catalogCopy: Record<Language, CatalogCopy> = {
  en,
  ru: {
    back: 'К планировщику',
    title: 'Каталог курсов',
    subtitle:
      'Курсы семестра, который вы планируете: время секций, преподаватели и свободные места, когда они опубликованы.',
    program: (name) => `Программа: ${name}`,
    demo: 'Демо-данные · примеры курсов, не портал SDU.',
    filters: 'Фильтры курсов',
    search: 'Поиск по коду или названию курса',
    searchPlaceholder: 'Код или название',
    all: 'Все',
    credits: 'Кредиты',
    weekday: 'День',
    kind: 'Тип',
    department: 'Кафедра',
    electiveGroup: 'Группа элективов',
    notices: {
      electives_not_listed:
        'Варианты элективов пока не опубликованы. Они появятся здесь, когда откроется регистрация.',
      electives_unavailable:
        'Часть вариантов элективов не загрузилась, поэтому некоторых курсов может не быть.',
      sections_unavailable: 'Часть секций не загрузилась, поэтому времени и мест может не быть.',
    },
    clear: 'Сбросить фильтры',
    creditCount: (n) => `${n} ${ruPlural(n, 'кредит', 'кредита', 'кредитов')}`,
    kinds: { mandatory: 'Обязательный', elective: 'Элективный' },
    days: {
      mon: 'Понедельник',
      tue: 'Вторник',
      wed: 'Среда',
      thu: 'Четверг',
      fri: 'Пятница',
      sat: 'Суббота',
    },
    daysShort: { mon: 'пн', tue: 'вт', wed: 'ср', thu: 'чт', fri: 'пт', sat: 'сб' },
    sectionKinds: { lecture: 'Лекции', practice: 'Практики', lab: 'Лабораторные' },
    semester: (n) => `${n}-й семестр`,
    seats: (left, capacity) => `свободно ${left} из ${capacity}`,
    full: 'Мест нет',
    seatsUnknown: 'Число мест не объявлено',
    timeUnknown: 'Время не объявлено',
    noSections: 'Секции этого курса сейчас не опубликованы.',
    count: (shown, total, filtered) =>
      filtered
        ? `Показано ${shown} из ${total}`
        : `${total} ${ruPlural(total, 'курс', 'курса', 'курсов')}`,
    loading: 'Загружаем курсы',
    emptyTitle: 'Пока нет курсов для показа',
    emptyBody: 'Список берётся из вашего учебного плана: курсы семестра, который вы планируете.',
    noMatchTitle: 'Нет курсов под эти фильтры',
    noMatchBody: 'Выберите другой день или число кредитов либо сбросьте фильтры.',
    errorTitle: 'Не удалось загрузить каталог курсов',
    retry: 'Повторить',
  },
  kk: {
    back: 'Жоспарлағышқа оралу',
    title: 'Курстар каталогы',
    subtitle:
      'Сіз жоспарлап жатқан семестрдің курстары: секция уақыты, оқытушылар және бос орындар (жарияланған кезде).',
    program: (name) => `Бағдарлама: ${name}`,
    demo: 'Демо-деректер · үлгі курстар, SDU порталы емес.',
    filters: 'Курс сүзгілері',
    search: 'Курс коды немесе атауы бойынша іздеу',
    searchPlaceholder: 'Код немесе атау',
    all: 'Барлығы',
    credits: 'Кредит',
    weekday: 'Күн',
    kind: 'Түрі',
    department: 'Кафедра',
    electiveGroup: 'Элективтер тобы',
    notices: {
      electives_not_listed:
        'Элективтер тізімі әзірге жарияланбаған. Тіркеу ашылғанда олар осында пайда болады.',
      electives_unavailable:
        'Кейбір элективтер жүктелмеді, сондықтан кейбір курстар көрінбеуі мүмкін.',
      sections_unavailable:
        'Кейбір секциялар жүктелмеді, сондықтан уақыты мен орындары көрінбеуі мүмкін.',
    },
    clear: 'Сүзгілерді тазалау',
    creditCount: (n) => `${n} кредит`,
    kinds: { mandatory: 'Міндетті', elective: 'Элективті' },
    days: {
      mon: 'Дүйсенбі',
      tue: 'Сейсенбі',
      wed: 'Сәрсенбі',
      thu: 'Бейсенбі',
      fri: 'Жұма',
      sat: 'Сенбі',
    },
    daysShort: { mon: 'дс', tue: 'сс', wed: 'ср', thu: 'бс', fri: 'жм', sat: 'сн' },
    sectionKinds: { lecture: 'Дәрістер', practice: 'Практикалар', lab: 'Зертханалық сабақтар' },
    semester: (n) => `${n}-семестр`,
    seats: (left, capacity) => `бос орын: ${left} / ${capacity}`,
    full: 'Орын жоқ',
    seatsUnknown: 'Орын саны жарияланбаған',
    timeUnknown: 'Уақыты жарияланбаған',
    noSections: 'Бұл курстың секциялары әзірге жарияланбаған.',
    count: (shown, total, filtered) =>
      filtered ? `Көрсетілгені: ${shown} / ${total}` : `${total} курс`,
    loading: 'Курстар жүктелуде',
    emptyTitle: 'Әзірге көрсететін курс жоқ',
    emptyBody: 'Тізім оқу жоспарыңыздан алынады: сіз жоспарлап жатқан семестрдің курстары.',
    noMatchTitle: 'Бұл сүзгілерге сәйкес курс жоқ',
    noMatchBody: 'Басқа күнді немесе кредит санын таңдаңыз, не сүзгілерді тазалаңыз.',
    errorTitle: 'Курстар каталогын жүктеу мүмкін болмады',
    retry: 'Қайталап көру',
  },
}
