import type { Course, Language, SectionKind, Weekday } from '@/api/types'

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
    'Every course your study plan offers this semester, with section times, instructors and free seats.',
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
  emptyTitle: 'No courses are open for registration right now',
  emptyBody:
    'The list comes from your study plan. When registration opens, the courses appear here.',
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
      'Все курсы, которые ваш учебный план предлагает в этом семестре: время секций, преподаватели и свободные места.',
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
    emptyTitle: 'Сейчас нет курсов, открытых для регистрации',
    emptyBody:
      'Список берётся из вашего учебного плана. Когда регистрация откроется, курсы появятся здесь.',
    noMatchTitle: 'Нет курсов под эти фильтры',
    noMatchBody: 'Выберите другой день или число кредитов либо сбросьте фильтры.',
    errorTitle: 'Не удалось загрузить каталог курсов',
    retry: 'Повторить',
  },
  kk: {
    back: 'Жоспарлағышқа оралу',
    title: 'Курстар каталогы',
    subtitle:
      'Оқу жоспарыңыз осы семестрде ұсынатын барлық курстар: секция уақыты, оқытушылар және бос орындар.',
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
    emptyTitle: 'Қазір тіркеуге ашық курс жоқ',
    emptyBody: 'Тізім оқу жоспарыңыздан алынады. Тіркеу ашылғанда курстар осында пайда болады.',
    noMatchTitle: 'Бұл сүзгілерге сәйкес курс жоқ',
    noMatchBody: 'Басқа күнді немесе кредит санын таңдаңыз, не сүзгілерді тазалаңыз.',
    errorTitle: 'Курстар каталогын жүктеу мүмкін болмады',
    retry: 'Қайталап көру',
  },
}
