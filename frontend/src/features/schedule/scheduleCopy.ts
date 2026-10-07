const EN = {
  table: 'Table',
  list: 'List',
  view: 'Schedule view',
  time: 'Time',
  scroll: 'Scroll across the table to see all days, or switch to the list.',
  room: 'Room not announced',
  instructor: 'Instructor',
  unknownInstructor: 'Not announced',
  noTimes: 'Meeting times have not been announced yet.',
  missingTimes: 'Sections without meeting times',
  saved: 'Saved schedule',
}
export function scheduleCopy(language = 'en') {
  return language === 'ru'
    ? {
        table: 'Таблица',
        list: 'Список',
        view: 'Вид расписания',
        time: 'Время',
        scroll: 'Прокрутите таблицу, чтобы увидеть все дни, или переключитесь на список.',
        room: 'Аудитория не указана',
        instructor: 'Преподаватель',
        unknownInstructor: 'Не указан',
        noTimes: 'Время занятий пока не указано.',
        missingTimes: 'Секции без времени занятий',
        saved: 'Сохранённое расписание',
      }
    : language === 'kk'
      ? {
          table: 'Кесте',
          list: 'Тізім',
          view: 'Кесте көрінісі',
          time: 'Уақыт',
          scroll: 'Барлық күнді көру үшін кестені жылжытыңыз немесе тізімді таңдаңыз.',
          room: 'Аудитория көрсетілмеген',
          instructor: 'Оқытушы',
          unknownInstructor: 'Көрсетілмеген',
          noTimes: 'Сабақ уақыты әлі көрсетілмеген.',
          missingTimes: 'Уақыты көрсетілмеген секциялар',
          saved: 'Сақталған кесте',
        }
      : EN
}
