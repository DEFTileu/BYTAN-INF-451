import type { Lang } from '@/features/plan/types'

export interface TourStep {
  /** `data-tour` values (or ids) to point at, first on screen wins; none on screen centres the card. */
  target?: string
  title: string
  body: string
  /** Left out when its target is not on screen, instead of being centred. */
  optional?: boolean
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
      target: 'chats menu',
      title: 'Ваши чаты',
      body: 'Все чаты сохраняются в меню слева, их можно искать. К любому плану можно вернуться в один клик.',
    },
    {
      target: 'composer',
      title: 'Спросите своими словами',
      body: 'Например: «Собери расписание без пар в пятницу» или «Почему INF451 закрыт?». Ассистент объясняет, а решают проверяемые правила.',
    },
    {
      target: 'plan',
      title: 'План семестра',
      body: 'В плане — ваши курсы: обязательные, элективы и то, что можно добавить. Он открывается вместе с чатом. Нажмите на курс, чтобы увидеть, почему он открыт или закрыт.',
    },
    {
      target: 'plan-timetable',
      optional: true,
      title: 'Расписание',
      body: 'BYTAN сам собирает неделю без конфликтов. Если две пары стоят в одно время, они подсвечиваются красным.',
    },
    {
      target: 'finalize',
      optional: true,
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
      target: 'catalog menu',
      title: 'Каталог курсов',
      body: 'Все курсы с пререквизитами, без чата. Он в меню.',
    },
    {
      target: 'profile menu',
      title: 'Профиль',
      body: 'Ваши данные, транскрипт с оценками, язык, тема и выход из аккаунта.',
    },
    {
      target: 'tour menu',
      title: 'Вернуться к подсказкам',
      body: 'Знакомство всегда можно открыть снова: «Как пользоваться» в меню.',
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
      target: 'chats menu',
      title: 'Your chats',
      body: 'Every chat is saved in the menu on the left, with search. Go back to any plan in one click.',
    },
    {
      target: 'composer',
      title: 'Ask in your own words',
      body: 'For example: "Build my timetable with Friday free" or "Why is INF451 locked?". The assistant explains; fixed rules decide.',
    },
    {
      target: 'plan',
      title: 'Semester plan',
      body: 'The plan holds your courses: required, electives and what you can add. It opens with a chat. Click a course to see why it is open or locked.',
    },
    {
      target: 'plan-timetable',
      optional: true,
      title: 'Timetable',
      body: 'BYTAN builds a week with no conflicts. If two classes land at the same time, they turn red.',
    },
    {
      target: 'finalize',
      optional: true,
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
      target: 'catalog menu',
      title: 'Course catalog',
      body: 'Every course with its prerequisites, no chat needed. It is in the menu.',
    },
    {
      target: 'profile menu',
      title: 'Profile',
      body: 'Your details, transcript with grades, language, theme and sign out.',
    },
    {
      target: 'tour menu',
      title: 'Come back any time',
      body: 'Open this tour again with "How to use" in the menu.',
    },
  ],
}

export const TOUR: Record<Lang, TourStrings> = { ru, en }
