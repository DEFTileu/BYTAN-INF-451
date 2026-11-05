const ruPlural = new Intl.PluralRules('ru')
function ru(n: number, one: string, few: string, many: string) {
  const form = ruPlural.select(n)
  return `${n} ${form === 'one' ? one : form === 'few' ? few : many}`
}
function en(n: number, one: string, other: string) {
  return `${n} ${n === 1 ? one : other}`
}

const EN = {
  table: 'Table',
  list: 'List',
  view: 'Schedule view',
  time: 'Time',
  scroll: 'Scroll across the table to see all days.',
  room: 'Room not announced',
  instructor: 'Instructor',
  unknownInstructor: 'Not announced',
  noTimes: 'Meeting times have not been announced yet.',
  missingTimes: 'Sections without meeting times',
  saved: 'Saved schedule',

  heading: 'Semester schedule',
  subtitlePreview: 'Preview · Download or take a screenshot',
  subtitleSdu: 'Timetable preview · Register manually in SDU',
  subtitleSample: (count: number) =>
    `Sample draft · ${count} selected sections · Not checked against live SDU data`,
  collapse: 'Collapse schedule',
  restore: 'Restore split view',
  expand: 'Expand schedule',
  glance: 'Draft at a glance',
  glanceSummary: (sections: number, periods: number, days: number) =>
    `${en(sections, 'section', 'sections')} · ${en(periods, 'class period', 'class periods')} · ${en(days, 'day', 'days')}`,
  sduDisclaimer:
    'This is only a BYTAN draft preview. No saved SDU timetable or verified section selections are available here yet.',
  fixtureDisclaimer:
    'Times and teachers below are sample data. Conflicts, prerequisites, seats and registration availability have not been verified.',
  nextStep: 'Next step:',
  nextStepHint: 'Choose or change sections in the assistant.',
  complete: 'Draft selections are complete. Review them before making any registration decision.',
  selectedSections: 'Selected sections',
  changeInAssistant: 'Change in assistant',
  noteLabel: 'Your comment on this draft',
  noteHelp:
    'Note what you want to change or ask about. This stays in this chat while the page is open; it is not sent to SDU or the assistant.',
  notePlaceholder: 'For example: I would prefer a free Friday.',
  showGrid: 'Show weekly grid',
  hideGrid: 'Hide weekly grid',
  gridOpenHint:
    'The grid is available when this panel is wide enough; the day list above works at every size.',
  gridClosedHint:
    'Open the grid for a visual week overview; the day list above has the full details.',
  emptyTitle: 'No sections selected yet',
  emptySdu:
    'Live section selection is not connected yet. Chat can show course and section records, but cannot add them to this draft.',
  emptyFixture: 'Choose sections in the assistant to see their days, times and teachers here.',
  chooseSections: 'Choose sections',
  steps: {
    required: 'Required sections',
    elective: 'One elective',
    review: 'Review timetable',
  },

  loadingTimetable: 'Loading timetable',
  loadError: 'Could not load timetable context',
  retry: 'Retry',
  needsReview: 'Some timetable data needs review',
  needsReviewBody:
    'Some courses or sections are unavailable or were reported full. This is a preview, not confirmation of registration.',
  noteExisting:
    'Existing conversation selections; prerequisites, current seats and section pairing are not confirmed.',
  noteMissingSections: 'Some selected sections are unavailable.',
  noteFullSections: 'Some sections were reported full.',
  noteUnavailableCourses: 'Some courses are unavailable.',
  noTimetable: 'No timetable yet',
  noTimetableBody: 'Describe your courses and preferences in chat. The timetable will appear here.',
  askAssistant: 'Ask the assistant',

  alternatives: 'Timetable alternatives',
  pairingNotVerifiedNote: 'Section pairing and academic requirements have not been verified.',
  searchIncompleteNote: 'Search is incomplete; more alternatives may exist.',
  previewOnly: 'Preview only. Current seats are not confirmed. Register manually in SDU.',
  pairingNotVerified: 'Section pairing and requirements are not verified',
  pairingsSdu: 'SDU has not verified permitted lecture, practice and lab pairings.',
  searchLimit: 'Search limit reached; more alternatives may exist',
  searchIncomplete: 'Search incomplete; more alternatives may exist',
  noVariantAssumptions: 'No variant under construction assumptions',
  noVariantSearch: 'No variant found within this search',
  noVariant: 'No feasible variant returned',
  noCandidate: 'No candidate under these assumptions',
  unavailableCourses: 'Unavailable courses',
  variant: (n: number) => `Variant ${n}`,
  variantScore: (n: number, score: number) => `Variant ${n} · Score ${score}`,
  chooseVariant: 'Choose timetable variant',
  previewVariant: (n: number) => `Preview · Variant ${n}`,

  alternativeSections: 'Alternative sections',
  insteadOf: (id: string) => `Instead of ${id}:`,
  seatsFree: (n: number) => `${n} seats free`,
  noConfirmed: (code: string, kind: string) => `no confirmed ${code} ${kind} section`,
  noOther: (code: string, kind: string) => `no other ${code} ${kind} section fits this selection`,
  unknownTimes: 'Meeting times or seats unknown',
  kinds: { N: 'lecture', P: 'practice', L: 'lab' } as Record<string, string>,

  conflict: 'Timetable conflict — see draft checks',
  timeNotAnnounced: 'Time not announced',
  spokenSlot: (day: string, start: string, end: string, room?: string | null) =>
    room ? `${day} ${start} to ${end}, room ${room}.` : `${day} ${start} to ${end}.`,
  sectionSr: (group: string, label: string) => `${group} section ${label}.`,
  full: 'Full',
  reportedFull: 'Reported full',
  seatsVisible: (free: number, capacity: number, snapshot: boolean) =>
    `${free} of ${capacity} ${snapshot ? 'reported free' : 'free'}`,
  seatsSpoken: (free: number, capacity: number, snapshot: boolean) =>
    `${free} of ${capacity} seats ${snapshot ? 'reported free' : 'free'}.`,
  seatDataUnavailable: 'Seat data unavailable',
  seatsNotAnnounced: 'Seats not announced',
  seatsAsOf: ['Seats as of ', ''] as [string, string],
}

type ScheduleCopy = typeof EN

const RU: ScheduleCopy = {
  table: 'Таблица',
  list: 'Список',
  view: 'Вид расписания',
  time: 'Время',
  scroll: 'Прокрути таблицу, чтобы увидеть все дни.',
  room: 'Аудитория не указана',
  instructor: 'Преподаватель',
  unknownInstructor: 'Не указан',
  noTimes: 'Время занятий пока не указано.',
  missingTimes: 'Секции без времени занятий',
  saved: 'Сохранённое расписание',

  heading: 'Расписание семестра',
  subtitlePreview: 'Предпросмотр · Скачай или сделай скриншот',
  subtitleSdu: 'Предпросмотр расписания · Регистрируйся в SDU вручную',
  subtitleSample: (count) => `Пример плана · выбрано секций: ${count} · Не сверено с данными SDU`,
  collapse: 'Свернуть расписание',
  restore: 'Вернуть разделённый вид',
  expand: 'Развернуть расписание',
  glance: 'План вкратце',
  glanceSummary: (sections, periods, days) =>
    `${ru(sections, 'секция', 'секции', 'секций')} · ${ru(periods, 'пара', 'пары', 'пар')} · ${ru(days, 'день', 'дня', 'дней')}`,
  sduDisclaimer:
    'Это только предпросмотр плана BYTAN. Сохранённого расписания SDU и проверенных секций здесь пока нет.',
  fixtureDisclaimer:
    'Время и преподаватели ниже — пример. Конфликты, пререквизиты, места и доступность регистрации не проверены.',
  nextStep: 'Следующий шаг:',
  nextStepHint: 'Выбери или поменяй секции в ассистенте.',
  complete: 'Все секции выбраны. Проверь их, прежде чем решать что-то с регистрацией.',
  selectedSections: 'Выбранные секции',
  changeInAssistant: 'Изменить в ассистенте',
  noteLabel: 'Твой комментарий к плану',
  noteHelp:
    'Запиши, что хочешь поменять или спросить. Заметка остаётся в этом чате, пока страница открыта; она не отправляется в SDU или ассистенту.',
  notePlaceholder: 'Например: хочу свободную пятницу.',
  showGrid: 'Показать недельную сетку',
  hideGrid: 'Скрыть недельную сетку',
  gridOpenHint:
    'Сетка доступна, когда панель достаточно широкая; список по дням выше работает при любом размере.',
  gridClosedHint: 'Открой сетку, чтобы увидеть неделю целиком; все детали — в списке по дням выше.',
  emptyTitle: 'Секции пока не выбраны',
  emptySdu:
    'Выбор живых секций пока не подключён. Чат может показать курсы и секции, но не может добавить их в этот план.',
  emptyFixture: 'Выбери секции в ассистенте, чтобы увидеть здесь дни, время и преподавателей.',
  chooseSections: 'Выбрать секции',
  steps: {
    required: 'Обязательные секции',
    elective: 'Один элективный курс',
    review: 'Проверка расписания',
  },

  loadingTimetable: 'Загружаем расписание',
  loadError: 'Не удалось загрузить данные расписания',
  retry: 'Повторить',
  needsReview: 'Часть данных расписания стоит проверить',
  needsReviewBody:
    'Некоторые курсы или секции недоступны или заполнены. Это предпросмотр, а не подтверждение регистрации.',
  noteExisting:
    'Выбор из текущего чата; пререквизиты, свободные места и сочетание секций не подтверждены.',
  noteMissingSections: 'Некоторые выбранные секции недоступны.',
  noteFullSections: 'Некоторые секции заполнены.',
  noteUnavailableCourses: 'Некоторые курсы недоступны.',
  noTimetable: 'Расписания пока нет',
  noTimetableBody: 'Опиши в чате свои курсы и пожелания — расписание появится здесь.',
  askAssistant: 'Спросить ассистента',

  alternatives: 'Варианты расписания',
  pairingNotVerifiedNote: 'Сочетание секций и академические требования не проверены.',
  searchIncompleteNote: 'Поиск не завершён; могут быть и другие варианты.',
  previewOnly: 'Только предпросмотр. Свободные места не подтверждены. Регистрируйся в SDU вручную.',
  pairingNotVerified: 'Сочетание секций и требования не проверены',
  pairingsSdu: 'SDU не подтвердил допустимые сочетания лекций, практик и лабораторных.',
  searchLimit: 'Достигнут предел поиска; могут быть и другие варианты',
  searchIncomplete: 'Поиск не завершён; могут быть и другие варианты',
  noVariantAssumptions: 'Нет варианта при этих допущениях',
  noVariantSearch: 'В этом поиске вариант не найден',
  noVariant: 'Подходящий вариант не найден',
  noCandidate: 'Нет кандидатов при этих допущениях',
  unavailableCourses: 'Недоступные курсы',
  variant: (n) => `Вариант ${n}`,
  variantScore: (n, score) => `Вариант ${n} · Оценка ${score}`,
  chooseVariant: 'Выбери вариант расписания',
  previewVariant: (n) => `Предпросмотр · Вариант ${n}`,

  alternativeSections: 'Альтернативные секции',
  insteadOf: (id) => `Вместо ${id}:`,
  seatsFree: (n) => `свободно мест: ${n}`,
  noConfirmed: (code, kind) => `нет подтверждённой секции ${code} (${kind})`,
  noOther: (code, kind) => `другая секция ${code} (${kind}) в этот выбор не помещается`,
  unknownTimes: 'Время или места неизвестны',
  kinds: { N: 'лекция', P: 'практика', L: 'лабораторная' },

  conflict: 'Конфликт в расписании — смотри проверки плана',
  timeNotAnnounced: 'Время не указано',
  spokenSlot: (day, start, end, room) =>
    room ? `${day} с ${start} до ${end}, аудитория ${room}.` : `${day} с ${start} до ${end}.`,
  sectionSr: (group, label) => `${group}, секция ${label}.`,
  full: 'Мест нет',
  reportedFull: 'Мест нет по последним данным',
  seatsVisible: (free, capacity, snapshot) =>
    `${free} из ${capacity} свободно${snapshot ? ' по последним данным' : ''}`,
  seatsSpoken: (free, capacity, snapshot) =>
    `${free} из ${capacity} мест свободно${snapshot ? ' по последним данным' : ''}.`,
  seatDataUnavailable: 'Данных о местах нет',
  seatsNotAnnounced: 'Места не указаны',
  seatsAsOf: ['Места на ', ''],
}

const KK: ScheduleCopy = {
  table: 'Кесте',
  list: 'Тізім',
  view: 'Кесте көрінісі',
  time: 'Уақыт',
  scroll: 'Барлық күнді көру үшін кестені жылжыт.',
  room: 'Аудитория көрсетілмеген',
  instructor: 'Оқытушы',
  unknownInstructor: 'Көрсетілмеген',
  noTimes: 'Сабақ уақыты әлі көрсетілмеген.',
  missingTimes: 'Уақыты көрсетілмеген секциялар',
  saved: 'Сақталған кесте',

  heading: 'Семестр кестесі',
  subtitlePreview: 'Алдын ала көрініс · Жүктеп ал немесе скриншот жаса',
  subtitleSdu: 'Кестенің алдын ала көрінісі · SDU-да өзің тіркел',
  subtitleSample: (count) =>
    `Үлгі жоспар · ${count} секция таңдалды · SDU деректерімен тексерілмеген`,
  collapse: 'Кестені жию',
  restore: 'Бөлінген көрініске қайту',
  expand: 'Кестені кеңейту',
  glance: 'Жоспар қысқаша',
  glanceSummary: (sections, periods, days) => `${sections} секция · ${periods} сабақ · ${days} күн`,
  sduDisclaimer:
    'Бұл тек BYTAN жоспарының алдын ала көрінісі. Мұнда сақталған SDU кестесі мен тексерілген секциялар әлі жоқ.',
  fixtureDisclaimer:
    'Төмендегі уақыт пен оқытушылар — үлгі деректер. Қақтығыстар, пререквизиттер, орындар және тіркелу мүмкіндігі тексерілмеген.',
  nextStep: 'Келесі қадам:',
  nextStepHint: 'Секцияларды ассистентте таңда немесе өзгерт.',
  complete: 'Барлық секция таңдалды. Тіркелу туралы шешім қабылдамас бұрын оларды тексер.',
  selectedSections: 'Таңдалған секциялар',
  changeInAssistant: 'Ассистентте өзгерту',
  noteLabel: 'Жоспарға пікірің',
  noteHelp:
    'Не өзгерткің немесе не сұрағың келетінін жаз. Бет ашық тұрғанда ол осы чатта қалады; SDU-ға да, ассистентке де жіберілмейді.',
  notePlaceholder: 'Мысалы: жұма күні бос болғанын қалаймын.',
  showGrid: 'Апталық торды көрсету',
  hideGrid: 'Апталық торды жасыру',
  gridOpenHint:
    'Тор панель жеткілікті кең болғанда көрінеді; жоғарыдағы күндер тізімі кез келген өлшемде жұмыс істейді.',
  gridClosedHint: 'Аптаны тұтас көру үшін торды аш; барлық мәлімет жоғарыдағы күндер тізімінде.',
  emptyTitle: 'Әзірге секция таңдалмаған',
  emptySdu:
    'Нақты секцияларды таңдау әлі қосылмаған. Чат курстар мен секцияларды көрсете алады, бірақ оларды бұл жоспарға қоса алмайды.',
  emptyFixture: 'Күндерін, уақытын және оқытушыларын осында көру үшін ассистентте секция таңда.',
  chooseSections: 'Секция таңдау',
  steps: {
    required: 'Міндетті секциялар',
    elective: 'Бір элективті курс',
    review: 'Кестені тексеру',
  },

  loadingTimetable: 'Кесте жүктелуде',
  loadError: 'Кесте деректерін жүктеу мүмкін болмады',
  retry: 'Қайталау',
  needsReview: 'Кестенің кейбір деректерін тексеру керек',
  needsReviewBody:
    'Кейбір курстар не секциялар қолжетімсіз немесе толы. Бұл тіркелуді растау емес, алдын ала көрініс.',
  noteExisting:
    'Ағымдағы чаттағы таңдау; пререквизиттер, бос орындар және секциялар үйлесімі расталмаған.',
  noteMissingSections: 'Таңдалған кейбір секциялар қолжетімсіз.',
  noteFullSections: 'Кейбір секциялар толы.',
  noteUnavailableCourses: 'Кейбір курстар қолжетімсіз.',
  noTimetable: 'Әзірге кесте жоқ',
  noTimetableBody: 'Курстарың мен қалауларыңды чатта жаз — кесте осында пайда болады.',
  askAssistant: 'Ассистенттен сұрау',

  alternatives: 'Кесте нұсқалары',
  pairingNotVerifiedNote: 'Секциялар үйлесімі мен академиялық талаптар тексерілмеген.',
  searchIncompleteNote: 'Іздеу аяқталмады; басқа нұсқалар болуы мүмкін.',
  previewOnly: 'Тек алдын ала көрініс. Бос орындар расталмаған. SDU-да өзің тіркел.',
  pairingNotVerified: 'Секциялар үйлесімі мен талаптар тексерілмеген',
  pairingsSdu: 'SDU дәріс, практика және зертхана үйлесімдерін растамаған.',
  searchLimit: 'Іздеу шегіне жетті; басқа нұсқалар болуы мүмкін',
  searchIncomplete: 'Іздеу аяқталмады; басқа нұсқалар болуы мүмкін',
  noVariantAssumptions: 'Бұл болжамдармен нұсқа жоқ',
  noVariantSearch: 'Бұл іздеуде нұсқа табылмады',
  noVariant: 'Сәйкес нұсқа табылмады',
  noCandidate: 'Бұл болжамдармен үміткер жоқ',
  unavailableCourses: 'Қолжетімсіз курстар',
  variant: (n) => `${n}-нұсқа`,
  variantScore: (n, score) => `${n}-нұсқа · Ұпай ${score}`,
  chooseVariant: 'Кесте нұсқасын таңда',
  previewVariant: (n) => `Алдын ала көрініс · ${n}-нұсқа`,

  alternativeSections: 'Балама секциялар',
  insteadOf: (id) => `${id} орнына:`,
  seatsFree: (n) => `${n} бос орын`,
  noConfirmed: (code, kind) => `${code} (${kind}) расталған секциясы жоқ`,
  noOther: (code, kind) => `${code} (${kind}) басқа секциясы бұл таңдауға сыймайды`,
  unknownTimes: 'Уақыты немесе орындары белгісіз',
  kinds: { N: 'дәріс', P: 'практика', L: 'зертхана' },

  conflict: 'Кестеде қақтығыс бар — жоспар тексерулерін қара',
  timeNotAnnounced: 'Уақыты көрсетілмеген',
  spokenSlot: (day, start, end, room) =>
    room ? `${day} ${start}–${end}, аудитория ${room}.` : `${day} ${start}–${end}.`,
  sectionSr: (group, label) => `${group}, ${label} секциясы.`,
  full: 'Орын жоқ',
  reportedFull: 'Соңғы дерек бойынша орын жоқ',
  seatsVisible: (free, capacity, snapshot) =>
    `${snapshot ? 'Соңғы дерек бойынша ' : ''}${capacity} орынның ${free} бос`,
  seatsSpoken: (free, capacity, snapshot) =>
    `${snapshot ? 'Соңғы дерек бойынша ' : ''}${capacity} орынның ${free} бос.`,
  seatDataUnavailable: 'Орын туралы дерек жоқ',
  seatsNotAnnounced: 'Орындар көрсетілмеген',
  seatsAsOf: ['Орын саны ', ' жағдайы бойынша'],
}

export function scheduleCopy(language: string = 'en'): ScheduleCopy {
  return language === 'ru' ? RU : language === 'kk' ? KK : EN
}
