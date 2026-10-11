import type { AssistantTurnRequest } from '@/api/generated'

export type AssistantTool = NonNullable<AssistantTurnRequest['tool']>

type ToolCopy = {
  toggle: string
  heading: string
  used: string
  unknown: string
  busy: string
  unavailable: string
  failure: string
  actions: Record<AssistantTool, { label: string; hint: string }>
  activity: Record<string, string>
}

const EN: ToolCopy = {
  toggle: 'Tools',
  heading: 'Registration tools',
  used: 'Tools used',
  unknown: 'Registration tool',
  busy: 'Wait for the current operation before running another tool.',
  unavailable: 'Choose or start a chat to use registration tools.',
  failure: 'The tool could not finish. Retry your saved request.',
  actions: {
    list_courses: { label: 'Browse courses', hint: 'See courses in your study data.' },
    list_sections: { label: 'Find sections', hint: 'Compare sections, times and reported seats.' },
    check_eligibility: { label: 'Check prerequisites', hint: 'Check academic rules for a course.' },
    build_timetable: { label: 'Build timetable', hint: 'Preview options using your preferences.' },
    check_draft: {
      label: 'Check schedule context',
      hint: 'Check existing selections in this conversation.',
    },
  },
  activity: {
    get_student_context: 'Study data',
    get_study_courses: 'Course catalog',
    get_available_courses: 'Available courses',
    list_courses: 'Course catalog',
    get_course_details: 'Course details',
    ask_question: 'Course or preference question',
    get_prerequisites: 'Prerequisites',
    list_sections: 'Sections and seats',
    check_eligibility: 'Prerequisite check',
    check_selection: 'Course selection check',
    explain_locked_course: 'Locked-course explanation',
    get_recommendation_candidates: 'Recommendation candidates',
    recommend_courses: 'Course recommendations',
    detect_conflicts: 'Schedule conflict check',
    build_timetable: 'Timetable builder',
    check_draft: 'Schedule context check',
    update_preferences: 'Schedule preferences',
  },
}

const RU: ToolCopy = {
  toggle: 'Инструменты',
  heading: 'Инструменты регистрации',
  used: 'Использованные инструменты',
  unknown: 'Инструмент регистрации',
  busy: 'Дождитесь завершения текущей операции, чтобы запустить инструмент.',
  unavailable: 'Выберите или создайте чат, чтобы использовать инструменты.',
  failure: 'Не удалось завершить проверку. Повторите сохранённый запрос.',
  actions: {
    list_courses: { label: 'Каталог курсов', hint: 'Курсы из ваших учебных данных.' },
    list_sections: { label: 'Найти секции', hint: 'Время занятий, преподаватели и места.' },
    check_eligibility: {
      label: 'Проверить пререквизиты',
      hint: 'Проверка учебных требований к курсу.',
    },
    build_timetable: { label: 'Собрать расписание', hint: 'Варианты с учётом ваших предпочтений.' },
    check_draft: {
      label: 'Проверить контекст расписания',
      hint: 'Проверка существующих секций в этом диалоге.',
    },
  },
  activity: {
    get_student_context: 'Учебные данные',
    get_study_courses: 'Каталог курсов',
    get_available_courses: 'Доступные курсы',
    list_courses: 'Каталог курсов',
    get_course_details: 'Информация о курсе',
    ask_question: 'Уточнение курсов или предпочтений',
    get_prerequisites: 'Пререквизиты',
    list_sections: 'Секции и места',
    check_eligibility: 'Проверка пререквизитов',
    check_selection: 'Проверка выбранных курсов',
    explain_locked_course: 'Причина блокировки курса',
    get_recommendation_candidates: 'Курсы для рекомендаций',
    recommend_courses: 'Рекомендации курсов',
    detect_conflicts: 'Проверка конфликтов расписания',
    build_timetable: 'Построение расписания',
    check_draft: 'Проверка контекста расписания',
    update_preferences: 'Предпочтения расписания',
  },
}

const KK: ToolCopy = {
  toggle: 'Құралдар',
  heading: 'Тіркелу құралдары',
  used: 'Қолданылған құралдар',
  unknown: 'Тіркелу құралы',
  busy: 'Басқа құралды іске қосу үшін ағымдағы әрекеттің аяқталуын күтіңіз.',
  unavailable: 'Құралдарды пайдалану үшін чатты таңдаңыз немесе жаңасын бастаңыз.',
  failure: 'Тексеруді аяқтау мүмкін болмады. Сақталған сұрауды қайталаңыз.',
  actions: {
    list_courses: { label: 'Пәндер каталогы', hint: 'Оқу деректеріңіздегі пәндер.' },
    list_sections: { label: 'Секцияларды табу', hint: 'Сабақ уақыты, оқытушылар және орындар.' },
    check_eligibility: {
      label: 'Пререквизиттерді тексеру',
      hint: 'Пәннің оқу талаптарын тексеру.',
    },
    build_timetable: { label: 'Кесте құру', hint: 'Қалауларыңызға сай кесте нұсқалары.' },
    check_draft: { label: 'Кесте контекстін тексеру', hint: 'Осы диалогтағы секцияларды тексеру.' },
  },
  activity: {
    get_student_context: 'Оқу деректері',
    get_study_courses: 'Пәндер каталогы',
    get_available_courses: 'Қолжетімді пәндер',
    list_courses: 'Пәндер каталогы',
    get_course_details: 'Пән туралы ақпарат',
    ask_question: 'Пәндерді немесе қалауларды нақтылау',
    get_prerequisites: 'Пререквизиттер',
    list_sections: 'Секциялар мен орындар',
    check_eligibility: 'Пререквизиттерді тексеру',
    check_selection: 'Таңдалған пәндерді тексеру',
    explain_locked_course: 'Пәннің жабылу себебі',
    get_recommendation_candidates: 'Ұсынысқа арналған пәндер',
    recommend_courses: 'Пәндер бойынша ұсыныстар',
    detect_conflicts: 'Кесте қақтығыстарын тексеру',
    build_timetable: 'Кесте құрастыру',
    check_draft: 'Кесте контекстін тексеру',
    update_preferences: 'Кесте қалаулары',
  },
}

export function assistantToolsCopy(language = 'en'): ToolCopy {
  return language === 'ru' ? RU : language === 'kk' ? KK : EN
}
