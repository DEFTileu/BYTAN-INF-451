import type { Language } from '@/api/types'
import type { Lang } from '@/features/plan/types'

/** Kazakh strings are not written yet: a kk account reads the Russian ones (spec 9.4). */
export const chatLang = (language: Language | undefined): Lang => (language === 'en' ? 'en' : 'ru')

function ruPlural(n: number, one: string, few: string, many: string): string {
  const mod100 = n % 100
  const mod10 = n % 10
  if (mod100 >= 11 && mod100 <= 14) return many
  if (mod10 === 1) return one
  return mod10 >= 2 && mod10 <= 4 ? few : many
}

interface ToolWords {
  /** Past tense, once the tool answered. */
  done: string
  running: string
}

/** One line per rule the assistant can call, in the words a student reads. The raw name shows only when the trace is open. */
export type ToolName =
  | 'get_academic_record'
  | 'find_courses'
  | 'get_course'
  | 'get_elective_options'
  | 'get_sections'
  | 'edit_plan'
  | 'set_preferences'
  | 'get_alternatives'
  | 'select_alternative'
  | 'refresh_seats'
  | 'finalize_plan'
  | 'undo_last_change'
  | 'ask_question'
  | 'show'

const ru = {
  tools: {
    summary: (n: number) => `Проверено правилами · ${n} ${ruPlural(n, 'шаг', 'шага', 'шагов')}`,
    working: (n: number) => `Проверяю правилами · ${n} ${ruPlural(n, 'шаг', 'шага', 'шагов')}`,
    open: 'Показать шаги',
    close: 'Скрыть шаги',
    rule: 'правило',
    status: {
      running: 'Выполняется',
      ok: 'Готово',
      validation_error: 'Отказ правил',
      insufficient_data: 'Нет данных',
      system_error: 'Ошибка',
    },
    names: {
      get_academic_record: { done: 'Посмотрел успеваемость', running: 'Смотрю успеваемость' },
      find_courses: { done: 'Нашёл курсы', running: 'Ищу курсы' },
      get_course: { done: 'Проверил курс', running: 'Проверяю курс' },
      get_elective_options: { done: 'Сравнил варианты электива', running: 'Сравниваю элективы' },
      get_sections: { done: 'Посмотрел секции', running: 'Смотрю секции' },
      edit_plan: { done: 'Изменил план', running: 'Меняю план' },
      set_preferences: { done: 'Обновил пожелания', running: 'Обновляю пожелания' },
      get_alternatives: { done: 'Собрал варианты расписания', running: 'Собираю варианты' },
      select_alternative: { done: 'Выбрал вариант расписания', running: 'Выбираю вариант' },
      refresh_seats: { done: 'Обновил места', running: 'Обновляю места' },
      finalize_plan: { done: 'Собрал чеклист', running: 'Собираю чеклист' },
      undo_last_change: { done: 'Откатил последний шаг', running: 'Откатываю шаг' },
      ask_question: { done: 'Подготовил вопрос', running: 'Готовлю вопрос' },
      show: { done: 'Подготовил карточку', running: 'Готовлю карточку' },
    } as Record<ToolName, ToolWords>,
  },
  composer: {
    label: 'Сообщение BYTAN',
    placeholder: 'Спросите про курсы',
    answering: 'BYTAN отвечает…',
    waiting: 'Загружаю семестр…',
    send: 'Отправить',
    stop: 'Остановить ответ',
    note: 'BYTAN сам ничего не регистрирует. Правила решают, ассистент объясняет',
  },
  creation: {
    pending: 'Создаю чат…',
    failed: 'Не удалось создать чат.',
    retry: 'Повторить',
    loading: 'Загружаю чат…',
    loadError: 'Не удалось загрузить чат.',
  },
  question: {
    label: 'Вопрос',
    skip: 'Пропустить',
    confirm: 'Продолжить',
  },
  turn: {
    failed: 'Ассистент не ответил. Сообщение сохранено',
    retry: 'Повторить',
    stale: 'План изменился, пока шёл ответ. Повторите, и ассистент возьмёт свежий',
  },
  chips: {
    group: 'Что изменилось в плане',
    show: (label: string) => `Показать в плане: ${label}`,
    more: (n: number) => `и ещё ${n}`,
  },
  header: {
    newChat: 'Новый чат',
    answering: 'Отвечаю…',
    noTerm: 'Выберите семестр в плане',
  },
  sidebar: {
    chats: 'Чаты',
    newChat: 'Новый чат',
    search: 'Поиск',
    searchChats: 'Поиск по чатам',
    recent: 'Недавние',
    recentChats: 'Недавние чаты',
    empty: 'Чатов пока нет',
    noMatch: 'Ничего не найдено',
    expand: 'Развернуть панель',
    collapse: 'Свернуть панель',
    resizeChats: 'Ширина списка чатов',
    resizePlan: 'Ширина плана',
    openChats: 'Открыть чаты',
    closeChats: 'Закрыть чаты',
    catalog: 'Каталог курсов',
    tour: 'Как пользоваться',
  },
  tabs: {
    label: 'Раздел',
    chat: 'Чат',
    plan: 'План',
    open: (n: number) => `открытых вопросов: ${n}`,
  },
  empty: {
    title: 'С чего начнём?',
    loading: 'Загружаю сводку семестра',
    plan: (courses: number, credits: number, limit: number) =>
      `В плане ${courses} ${ruPlural(courses, 'курс', 'курса', 'курсов')}, ${credits} кр (ориентир ${limit}).`,
    slots: (groups: string) => `Осталось выбрать электив: ${groups}.`,
    blocked: 'Есть проблемы, из-за которых план нельзя завершить.',
    hint: 'Нажмите шаг или напишите, что нужно',
    unavailable: 'Спросите про курсы и расписание.',
    next: {
      choose_elective: (group: string) => `Выбрать электив: ${group}`,
      decide_retake: (code: string) => `Добавить пересдачу ${code}`,
      resolve_issue: (issue: string) => `Разобрать: ${issue}`,
      show_timetable: 'Показать расписание',
      show_alternatives: 'Другие варианты расписания',
      finalize: 'Готово: собрать чеклист',
      refresh_seats: 'Обновить места',
    },
  },
  cards: {
    open: 'Открыть в плане',
    credits: (n: number) => `${n} кр`,
    status: {
      passed: 'сдан',
      in_progress: 'вы проходите его',
      no_data: 'данных о курсе нет',
    } as Record<string, string>,
    missing: 'Не хватает',
    needs: 'Нужны сначала',
    passed: 'сдан',
    notPassed: 'не сдан',
    opens: 'Открывает',
    sections: (c: { lectures: number; practices: number; labs: number; with_seats: number }) => {
      const parts = [
        c.lectures && `лекций: ${c.lectures}`,
        c.practices && `практик: ${c.practices}`,
        c.labs && `лаб.: ${c.labs}`,
      ].filter(Boolean)
      return `${parts.join(' · ') || 'секций нет'}${parts.length ? ` · с местами: ${c.with_seats}` : ''}`
    },
    record: {
      title: 'Успеваемость',
      year: (n: number) => `${n}-й курс`,
      closed: (n: number) => `Закрыто семестров: ${n}`,
      earned: (n: number) => `Набрано кредитов: ${n}`,
      gpa: (n: number) => `GPA (оценка): ${n.toFixed(2)}`,
      failed: 'Не сдан',
      current: 'Идёт сейчас',
      none: 'нет',
    },
    electives: {
      title: (group: string) => `Варианты электива · ${group}`,
      current: 'выбран сейчас',
      unavailable: 'Недоступны',
      unlocks: (list: string) => `открывает ${list}`,
      more: (n: number) => `и ещё ${n}`,
    },
    sections_: {
      title: (code: string) => `Секции ${code}`,
      inTimetable: 'в расписании',
      pinned: 'закреплена',
      none: 'секций нет',
      more: (n: number) => `и ещё ${n}`,
      bundles: (n: number) => `Комбинаций, которые принимает портал: ${n}`,
    },
    alternatives: { title: 'Другие варианты расписания' },
    checklist: {
      title: 'Чеклист регистрации',
      sections: (n: number) => `${n} ${ruPlural(n, 'секция', 'секции', 'секций')}`,
      warnings: 'Предупреждения',
      backups: (n: number) => (n === 0 ? 'запасных нет' : `запасных: ${n}`),
      registered: 'уже записан',
      risky: 'Регистрируйте первыми',
    },
    issues: {
      title: 'Проблемы плана',
      none: 'Проблем нет',
      blocking: 'блокирует',
      warning: 'предупреждение',
      info: 'к сведению',
    },
  },
}

export type ChatStrings = typeof ru

const enPlural = (n: number, one: string, many: string) => (n === 1 ? one : many)

const en: ChatStrings = {
  tools: {
    summary: (n) => `Checked by rules · ${n} ${enPlural(n, 'step', 'steps')}`,
    working: (n) => `Checking by rules · ${n} ${enPlural(n, 'step', 'steps')}`,
    open: 'Show steps',
    close: 'Hide steps',
    rule: 'rule',
    status: {
      running: 'Running',
      ok: 'Done',
      validation_error: 'Refused by the rules',
      insufficient_data: 'No data',
      system_error: 'Failed',
    },
    names: {
      get_academic_record: { done: 'Looked at your record', running: 'Looking at your record' },
      find_courses: { done: 'Found courses', running: 'Searching courses' },
      get_course: { done: 'Checked a course', running: 'Checking a course' },
      get_elective_options: { done: 'Compared elective options', running: 'Comparing electives' },
      get_sections: { done: 'Looked at sections', running: 'Looking at sections' },
      edit_plan: { done: 'Changed the plan', running: 'Changing the plan' },
      set_preferences: { done: 'Updated preferences', running: 'Updating preferences' },
      get_alternatives: { done: 'Built timetable options', running: 'Building options' },
      select_alternative: { done: 'Chose a timetable option', running: 'Choosing an option' },
      refresh_seats: { done: 'Refreshed seats', running: 'Refreshing seats' },
      finalize_plan: { done: 'Built the checklist', running: 'Building the checklist' },
      undo_last_change: { done: 'Undid the last step', running: 'Undoing the step' },
      ask_question: { done: 'Prepared a question', running: 'Preparing a question' },
      show: { done: 'Prepared a card', running: 'Preparing a card' },
    },
  },
  composer: {
    label: 'Message BYTAN',
    placeholder: 'Ask about your courses',
    answering: 'BYTAN is answering…',
    waiting: 'Loading the semester…',
    send: 'Send message',
    stop: 'Stop answer',
    note: 'BYTAN never registers for you. Rules decide eligibility, the assistant explains',
  },
  creation: {
    pending: 'Creating chat…',
    failed: 'Could not create the chat.',
    retry: 'Retry',
    loading: 'Loading chat…',
    loadError: 'Could not load the chat.',
  },
  question: {
    label: 'Question',
    skip: 'Skip',
    confirm: 'Continue',
  },
  turn: {
    failed: "The assistant didn't answer. Your message is kept",
    retry: 'Retry',
    stale:
      'The plan changed while the answer was coming. Retry and the assistant will use the fresh one',
  },
  chips: {
    group: 'What changed in the plan',
    show: (label) => `Show in the plan: ${label}`,
    more: (n) => `and ${n} more`,
  },
  header: {
    newChat: 'New chat',
    answering: 'Answering…',
    noTerm: 'Pick a semester in the plan',
  },
  sidebar: {
    chats: 'Chats',
    newChat: 'New chat',
    search: 'Search',
    searchChats: 'Search chats',
    recent: 'Recent',
    recentChats: 'Recent chats',
    empty: 'No chats yet',
    noMatch: 'No chats match',
    expand: 'Expand sidebar',
    collapse: 'Collapse sidebar',
    resizeChats: 'Chat list width',
    resizePlan: 'Plan width',
    openChats: 'Open chats',
    closeChats: 'Close chats',
    catalog: 'Course catalog',
    tour: 'How to use',
  },
  tabs: { label: 'View', chat: 'Chat', plan: 'Plan', open: (n) => `${n} open` },
  empty: {
    title: 'Where do we start?',
    loading: 'Loading the semester brief',
    plan: (courses, credits, limit) =>
      `The plan has ${courses} ${enPlural(courses, 'course', 'courses')}, ${credits} cr (guide ${limit}).`,
    slots: (groups) => `Still to choose: ${groups}.`,
    blocked: 'Some problems stop the plan from being finished.',
    hint: 'Pick a step or write what you need',
    unavailable: 'Ask about your courses and timetable.',
    next: {
      choose_elective: (group) => `Choose an elective: ${group}`,
      decide_retake: (code) => `Add the retake ${code}`,
      resolve_issue: (issue) => `Sort out: ${issue}`,
      show_timetable: 'Show the timetable',
      show_alternatives: 'Other timetable options',
      finalize: 'Done: build the checklist',
      refresh_seats: 'Refresh seats',
    },
  },
  cards: {
    open: 'Open in the plan',
    credits: (n) => `${n} cr`,
    status: {
      passed: 'passed',
      in_progress: 'you are taking it',
      no_data: 'no course data',
    },
    missing: 'Missing',
    needs: 'Needed first',
    passed: 'passed',
    notPassed: 'not passed',
    opens: 'Opens',
    sections: (c) => {
      const parts = [
        c.lectures && `lectures: ${c.lectures}`,
        c.practices && `practices: ${c.practices}`,
        c.labs && `labs: ${c.labs}`,
      ].filter(Boolean)
      return `${parts.join(' · ') || 'no sections'}${parts.length ? ` · with seats: ${c.with_seats}` : ''}`
    },
    record: {
      title: 'Academic record',
      year: (n) => `year ${n}`,
      closed: (n) => `Semesters closed: ${n}`,
      earned: (n) => `Credits earned: ${n}`,
      gpa: (n) => `GPA (estimate): ${n.toFixed(2)}`,
      failed: 'Failed',
      current: 'In progress',
      none: 'none',
    },
    electives: {
      title: (group) => `Elective options · ${group}`,
      current: 'chosen now',
      unavailable: 'Unavailable',
      unlocks: (list) => `opens ${list}`,
      more: (n) => `and ${n} more`,
    },
    sections_: {
      title: (code) => `Sections of ${code}`,
      inTimetable: 'in the timetable',
      pinned: 'pinned',
      none: 'no sections',
      more: (n) => `and ${n} more`,
      bundles: (n) => `Combinations the portal accepts: ${n}`,
    },
    alternatives: { title: 'Other timetable options' },
    checklist: {
      title: 'Registration checklist',
      sections: (n) => `${n} ${enPlural(n, 'section', 'sections')}`,
      warnings: 'Warnings',
      backups: (n) => (n === 0 ? 'no backups' : `backups: ${n}`),
      registered: 'already registered',
      risky: 'Register these first',
    },
    issues: {
      title: 'Plan problems',
      none: 'No problems',
      blocking: 'blocking',
      warning: 'warning',
      info: 'for your information',
    },
  },
}

export const CHAT: Record<Lang, ChatStrings> = { ru, en }
