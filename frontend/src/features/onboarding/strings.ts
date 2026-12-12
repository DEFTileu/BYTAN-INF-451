import type { Lang } from '@/features/plan/types'

export interface TourStep {
  /** The `data-tour` value of the element to point at; none, or not on screen, centres the card. */
  target?: string
  title: string
  body: string
  /** Term and meaning pairs, shown as a short glossary under the body. */
  terms?: [string, string][]
}

interface TourStrings {
  next: string
  back: string
  done: string
  close: string
  count: (step: number, total: number) => string
  steps: TourStep[]
}

const ru: TourStrings = {
  next: 'Далее',
  back: 'Назад',
  done: 'Начать',
  close: 'Закрыть знакомство',
  count: (step, total) => `${step} / ${total}`,
  steps: [
    {
      title: 'Добро пожаловать в BYTAN',
      body: 'Покажу за минуту, как собрать расписание на семестр. BYTAN только подсказывает: записываетесь вы сами в портале SDU.',
    },
    {
      target: 'new-chat',
      title: 'Новый чат',
      body: 'Каждый чат — отдельный план семестра. Начните здесь.',
    },
    {
      target: 'composer',
      title: 'Спросите своими словами',
      body: 'Например: «Собери расписание без пар в пятницу» или «Почему INF451 закрыт?». Ассистент объясняет, а решают проверяемые правила.',
    },
    {
      target: 'plan',
      title: 'План семестра',
      body: 'Справа появятся ваши курсы: обязательные, элективы и то, что можно добавить. Нажмите на курс, чтобы увидеть, почему он открыт или закрыт.',
    },
    {
      target: 'plan-timetable',
      title: 'Расписание',
      body: 'BYTAN сам собирает неделю без конфликтов. Если две пары стоят в одно время, они подсвечиваются красным.',
    },
    {
      target: 'finalize',
      title: 'Чеклист регистрации',
      body: 'Когда план готов, соберите чеклист: какие секции выбрать в портале SDU и в каком порядке.',
    },
    {
      title: 'Пара слов, которые встретятся',
      body: 'Чтобы ничего не путало:',
      terms: [
        ['Секция', 'конкретная группа лекции или практики со своим временем'],
        ['Электив', 'курс по выбору; слот — место в плане под один электив'],
        ['Закрепить', 'оставить эту секцию, расписание соберётся вокруг неё'],
        ['Конфликт', 'две пары в одно время'],
      ],
    },
    {
      target: 'catalog',
      title: 'Каталог курсов',
      body: 'Все курсы с пререквизитами, без чата.',
    },
    {
      target: 'tour',
      title: 'Вернуться к подсказкам',
      body: 'Это знакомство всегда можно открыть снова здесь.',
    },
  ],
}

const en: TourStrings = {
  next: 'Next',
  back: 'Back',
  done: 'Get started',
  close: 'Close the tour',
  count: (step, total) => `${step} / ${total}`,
  steps: [
    {
      title: 'Welcome to BYTAN',
      body: 'A one-minute tour of planning your semester. BYTAN only advises: you register in the SDU portal yourself.',
    },
    {
      target: 'new-chat',
      title: 'New chat',
      body: 'Each chat is a separate semester plan. Start here.',
    },
    {
      target: 'composer',
      title: 'Ask in your own words',
      body: 'For example: "Build my timetable with Friday free" or "Why is INF451 locked?". The assistant explains; fixed rules decide.',
    },
    {
      target: 'plan',
      title: 'Semester plan',
      body: 'Your courses appear on the right: required, electives and what you can add. Click a course to see why it is open or locked.',
    },
    {
      target: 'plan-timetable',
      title: 'Timetable',
      body: 'BYTAN builds a week with no conflicts. If two classes land at the same time, they turn red.',
    },
    {
      target: 'finalize',
      title: 'Registration checklist',
      body: 'When the plan is ready, build the checklist: which sections to pick in the SDU portal and in what order.',
    },
    {
      title: 'Words you will see',
      body: 'So nothing is confusing:',
      terms: [
        ['Section', 'one lecture or practice group with its own time'],
        ['Elective', 'a course you choose; a slot is the place in the plan for one elective'],
        ['Pin', 'keep this section; the timetable is built around it'],
        ['Conflict', 'two classes at the same time'],
      ],
    },
    {
      target: 'catalog',
      title: 'Course catalog',
      body: 'Every course with its prerequisites, no chat needed.',
    },
    {
      target: 'tour',
      title: 'Come back any time',
      body: 'Open this tour again from here.',
    },
  ],
}

export const TOUR: Record<Lang, TourStrings> = { ru, en }
