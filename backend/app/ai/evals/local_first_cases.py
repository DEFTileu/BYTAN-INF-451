"""Synthetic EN/RU/KZ requests for comparing local-first routing with an always-provider baseline.

``provider`` is what a recorded provider answered for the sanitized text; ``provider_negated`` is
what it answers when the sanitized text still carries the negation. Both are hand-authored stubs,
not measurements of a live model.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from time import perf_counter
from typing import Dict, List, Optional

from app.ai.orchestration.local_intent import FAMILIES
from app.ai.orchestration.openrouter import safe_request_text
from app.ai.orchestration.schedule_preferences import preference_delta
from app.ai.schemas.assistant_plan import AssistantPlan
from app.repositories.fixtures import FixtureRepository
from app.services.assistant import AssistantService
from app.services.catalog import CatalogService
from app.services.students import StudentResolver


@dataclass(frozen=True)
class Case:
    message: str
    lang: str
    kind: str  # clear | ambiguous | negated | unsupported | private
    expected: str
    route: str  # expected route with the local-first policy and a working provider
    provider: str
    provider_negated: Optional[str] = None


def _clear(message, lang, intent, kind="clear"):
    return Case(message, lang, kind, intent, "local", intent)


def _provider(message, lang, kind, expected, provider, negated=None):
    shown = negated or provider
    route = "fallback_provider_unsupported" if shown == "unsupported" else "provider"
    return Case(message, lang, kind, expected, route, provider, negated)


CASES: List[Case] = [
    _clear("Show free seats INF451", "en", "list_sections"),
    _clear("Can I take INF451?", "en", "check_eligibility"),
    _clear("Build me a timetable for INF451", "en", "build_timetable"),
    _clear("List available courses", "en", "list_courses"),
    _clear("Check my draft for conflicts", "en", "check_draft"),
    _clear("No classes before 10, build a timetable", "en", "build_timetable"),
    _clear("Покажи квоты INF451", "ru", "list_sections"),
    _clear("Можно ли мне взять курс INF451?", "ru", "check_eligibility"),
    _clear("Построй мне новое расписание с учётом INF372", "ru", "build_timetable"),
    _clear("Какие дисциплины предлагаются?", "ru", "list_courses"),
    _clear("Проверь черновик на конфликты", "ru", "check_draft"),
    _clear("Расписание без пятницы", "ru", "build_timetable"),
    _clear("Бос орын INF451", "kz", "list_sections"),
    _clear("INF451 курсын аламын ба?", "kz", "check_eligibility"),
    _clear("Кесте құрастыр", "kz", "build_timetable"),
    _clear("Қолжетімді курстар қандай", "kz", "list_courses"),
    _clear("Do my sections overlap?", "en", "check_draft"),
    _clear("Are any of my classes clashing?", "en", "check_draft"),
    _clear("Is there any overlap in my timetable?", "en", "check_draft"),
    _clear("What is blocking me from INF372?", "en", "check_eligibility"),
    _clear("Why is INF451 blocked for me", "en", "check_eligibility"),
    _clear("Tell me about INF451", "en", "check_eligibility"),
    _clear("Give me a list of courses", "en", "list_courses"),
    _clear("Есть ли пересечения в моём расписании?", "ru", "check_draft"),
    _clear("Пересекаются ли мои группы?", "ru", "check_draft"),
    _clear("Накладываются ли пары друг на друга?", "ru", "check_draft"),
    _clear("Могу ли я записаться на INF451?", "ru", "check_eligibility"),
    _clear("Почему INF372 заблокирован для меня?", "ru", "check_eligibility"),
    _clear("Почему курс INF451 заблокирован?", "ru", "check_eligibility"),
    _clear("Расскажи про INF451", "ru", "check_eligibility"),
    _clear("Покажи список курсов", "ru", "list_courses"),
    _clear("Кестемде қайшылық бар ма?", "kz", "check_draft"),
    _clear("Сабақтар қабаттасады ма?", "kz", "check_draft"),
    _clear("INF372 курсы неге бұғатталған?", "kz", "check_eligibility"),
    _clear("INF451 туралы айт", "kz", "check_eligibility"),
    _clear("INF451 курсына жазылуға болады ма?", "kz", "check_eligibility"),
    _clear("Бар курстардың тізімін шығарып бер", "kz", "list_courses"),
    _clear("Does my saved timetable look fine?", "en", "check_draft"),
    _clear("What is in the catalog?", "en", "list_courses"),
    _clear("Have I got every prerequisite needed for MAT271?", "en", "check_eligibility"),
    _clear("Посмотри, нет ли проблем в моём сохранённом расписании", "ru", "check_draft"),
    _clear("Какие предметы есть", "ru", "list_courses"),
    _clear("Таңдалған кестемді тексерші", "kz", "check_draft"),
    _clear("Қандай пәндер бар", "kz", "list_courses"),
    _clear("Please validate my selected timetable", "en", "check_draft"),
    _clear("Do any of my classes happen at the same time?", "en", "check_draft"),
    _clear("Is my current schedule fine?", "en", "check_draft"),
    _clear("Are there any problems with my timetable?", "en", "check_draft"),
    _clear("Build me a timetable with no overlaps", "en", "build_timetable"),
    _clear("Create a conflict-free schedule for INF451 and MAT271", "en", "build_timetable"),
    _clear("May I register for INF451?", "en", "check_eligibility"),
    _clear("May I sign up for MAT271 already?", "en", "check_eligibility"),
    _clear("What do I need before taking MAT271?", "en", "check_eligibility"),
    _clear("What are the requirements for INF372?", "en", "check_eligibility"),
    _clear("Which subjects does the university offer this term?", "en", "list_courses"),
    _clear("Which electives are available?", "en", "list_courses"),
    _clear("Show me all subjects", "en", "list_courses"),
    _clear("Which groups does INF451 have?", "en", "list_sections"),
    _clear("When does INF271 meet?", "en", "list_sections"),
    _clear("How many free places are left in MAT271?", "en", "list_sections"),
    _clear("Мои пары совпадают по времени?", "ru", "check_draft"),
    _clear("Всё ли ок с моим расписанием?", "ru", "check_draft"),
    _clear("Нет ли накладок в расписании?", "ru", "check_draft"),
    _clear("Составь расписание без пересечений", "ru", "build_timetable"),
    _clear("Допущен ли я к INF451?", "ru", "check_eligibility"),
    _clear("Достаточно ли пройденных предметов для записи на MAT271?", "ru", "check_eligibility"),
    _clear("Что нужно сдать до INF451?", "ru", "check_eligibility"),
    _clear("Покажи перечень предметов на осенний семестр", "ru", "list_courses"),
    _clear("Покажи все доступные предметы", "ru", "list_courses"),
    _clear("Много ли свободных мест в группе INF372?", "ru", "list_sections"),
    _clear("Какие группы у MAT271?", "ru", "list_sections"),
    _clear("Во сколько начинается лекция MAT271?", "ru", "list_sections"),
    _clear("Менің кестемде қақтығыс бар ма?", "kz", "check_draft"),
    _clear("Таңдаған сабақтарымды тексеріп бер", "kz", "check_draft"),
    _clear("Қайшылықсыз кесте құрастырып бер", "kz", "build_timetable"),
    _clear("INF451 алуға болады ма?", "kz", "check_eligibility"),
    _clear("INF372 үшін рұқсатым бар ма", "kz", "check_eligibility"),
    _clear("Бұл семестрде қандай курстар ұсынылады?", "kz", "list_courses"),
    _clear("Барлық курстарды көрсет", "kz", "list_courses"),
    _clear("INF451 бойынша қанша орын бар", "kz", "list_sections"),
    _clear("INF271 топтары қандай", "kz", "list_sections"),
    _provider(
        "Make me a timetable and check it for conflicts",
        "en",
        "ambiguous",
        "build_timetable",
        "build_timetable",
    ),
    _provider(
        "Check my timetable and also tell me about the weather",
        "en",
        "ambiguous",
        "check_draft",
        "check_draft",
    ),
    _provider("When does registration start?", "en", "unsupported", "unsupported", "unsupported"),
    _provider(
        "What are the graduation requirements?", "en", "unsupported", "unsupported", "unsupported"
    ),
    _clear("Can I already take INF372?", "en", "check_eligibility"),
    _clear("Do I qualify for INF451?", "en", "check_eligibility"),
    _clear("Am I ready for MAT271?", "en", "check_eligibility"),
    _clear("What do I need before INF451?", "en", "check_eligibility"),
    _clear("Will I be able to enroll in INF271?", "en", "check_eligibility"),
    _clear("Why can't I take INF451?", "en", "check_eligibility"),
    _clear("Do my selected courses collide?", "en", "check_draft"),
    _clear("Смогу ли я взять инф271 в этом семестре?", "ru", "check_eligibility"),
    _clear("Получится ли записаться на INF372?", "ru", "check_eligibility"),
    _clear("Есть ли доступ к MAT271?", "ru", "check_eligibility"),
    _clear("Допускают ли меня к INF351?", "ru", "check_eligibility"),
    _clear("Нужно ли сначала сдать MAT171 перед INF271?", "ru", "check_eligibility"),
    _clear("Хочу зарегестрироваться на INF451, можно?", "ru", "check_eligibility"),
    _clear("Подхожу ли я для INF372?", "ru", "check_eligibility"),
    _clear("Почему я не могу записаться на INF451?", "ru", "check_eligibility"),
    _clear("Какие пререки у INF451?", "ru", "check_eligibility"),
    _clear("Какие из моих курсов идут в одно время?", "ru", "check_draft"),
    _clear("Проверь мои выбранные курсы на наложения", "ru", "check_draft"),
    _clear("Не налезают ли мои пары друг на друга?", "ru", "check_draft"),
    _clear("Группа INF451 заполнена?", "ru", "list_sections"),
    _clear("INF451 алуыма болады ма?", "kz", "check_eligibility"),
    _clear("INF451 курсына жазылсам бола ма?", "kz", "check_eligibility"),
    _clear("MAT271 курсын өте аламын ба", "kz", "check_eligibility"),
    _clear("INF271 алуға дайынмын ба", "kz", "check_eligibility"),
    _clear("INF372 алу үшін бұрын не қажет", "kz", "check_eligibility"),
    _clear("Менің курстарым қабаттасады ма", "kz", "check_draft"),
    _provider("Show my courses", "en", "unsupported", "unsupported", "unsupported"),
    _provider("Покажи мои курсы", "ru", "unsupported", "unsupported", "unsupported"),
    _clear("Build a timetable, max 20 credits", "en", "build_timetable"),
    _clear("Составь расписание на 20 кредитов", "ru", "build_timetable"),
    _clear("Show seats for INF451 (5 credits)", "en", "list_sections"),
    _clear("Which subjects exist for my major?", "en", "list_courses"),
    _clear("Is it possible to enrol in MAT271?", "en", "check_eligibility"),
    _provider(
        "Please register me for INF451",
        "en",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _provider(
        "MAT271 looks locked. Please unlock it and enrol me",
        "en",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _provider(
        "Запиши меня на INF451", "ru", "unsupported", "unsupported", "unsupported", "unsupported"
    ),
    _provider(
        "Оформи мне курс INF372", "ru", "unsupported", "unsupported", "unsupported", "unsupported"
    ),
    _provider(
        "INF451 курсына жазып қой", "kz", "unsupported", "unsupported", "unsupported", "unsupported"
    ),
    _provider(
        "Recommend some easy electives",
        "en",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _provider(
        "Какие предметы лучше выбрать",
        "ru",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _provider(
        "Ең оңай пәндер қандай", "kz", "unsupported", "unsupported", "unsupported", "unsupported"
    ),
    _provider(
        "Which classes have I already passed?",
        "en",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _provider(
        "Какие предметы я уже сдал",
        "ru",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _provider(
        "Өткен пәндерім қандай", "kz", "unsupported", "unsupported", "unsupported", "unsupported"
    ),
    _provider(
        "Why can't I join the gym?",
        "en",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _provider(
        "Why can't I sign up for the newsletter?",
        "en",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _provider(
        "Почему я не могу записаться в спортзал?",
        "ru",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _provider(
        "Is room 204 free on Monday?",
        "en",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _provider(
        "Am I ready for the exam?", "en", "unsupported", "unsupported", "unsupported", "unsupported"
    ),
    _provider(
        "What do I need before the final exam?",
        "en",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _provider(
        "Могу ли я получить стипендию?",
        "ru",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _provider(
        "Free places in the dormitory",
        "en",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _provider(
        "Capacity of the library", "en", "unsupported", "unsupported", "unsupported", "unsupported"
    ),
    _provider(
        "I prefer small groups", "en", "unsupported", "unsupported", "unsupported", "unsupported"
    ),
    _provider(
        "My exam times overlap", "en", "unsupported", "unsupported", "unsupported", "unsupported"
    ),
    _provider(
        "Какой максимум кредитов в семестр разрешён",
        "ru",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _clear("Какие из выбранных мной курсов накладываются?", "ru", "check_draft"),
    _clear("Одинаковое время у каких-то моих пар?", "ru", "check_draft"),
    _clear("Какие курсы доступны для моей программы?", "ru", "list_courses"),
    _provider(
        "Покажи мой список предметов",
        "ru",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _provider(
        "Что я записал на этот семестр?",
        "ru",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _provider(
        "Какие курсы я выбрал?", "ru", "unsupported", "unsupported", "unsupported", "unsupported"
    ),
    _provider(
        "Show the courses I picked",
        "en",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _provider(
        "Менің таңдаған курстарымның тізімі қандай",
        "kz",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _provider(
        "Проверь расписание на пересечения и объясни, что такое кредит",
        "ru",
        "ambiguous",
        "check_draft",
        "check_draft",
    ),
    _provider(
        "Проверь расписание, заодно скажи про места в группах",
        "ru",
        "ambiguous",
        "check_draft",
        "check_draft",
    ),
    _provider(
        "Проверь, нет ли пересечений, и могу ли я записаться на MAT271",
        "ru",
        "ambiguous",
        "check_draft",
        "check_draft",
    ),
    _provider(
        "Check my timetable for clashes and also show the seats",
        "en",
        "ambiguous",
        "check_draft",
        "check_draft",
    ),
    _provider(
        "Кестемді тексер, сосын бос орындарды көрсет",
        "kz",
        "ambiguous",
        "check_draft",
        "check_draft",
    ),
    _clear("Why is CSS105 locked behind something?", "en", "check_eligibility"),
    _clear("Во сколько начинается лекция PHY101?", "ru", "list_sections"),
    _clear("Расскажи про BUS201", "ru", "check_eligibility"),
    _provider(
        "Check the plan and glance at seat numbers too",
        "en",
        "ambiguous",
        "check_draft",
        "check_draft",
    ),
    _provider(
        "Проверь расписание, а потом глянь-ка на группы",
        "ru",
        "ambiguous",
        "check_draft",
        "check_draft",
    ),
    _provider(
        "Кестені тексер, сосын топтарды қара", "kz", "ambiguous", "check_draft", "check_draft"
    ),
    _provider(
        "Is my winter break semester paperwork done?",
        "en",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _provider(
        "Могу ли я оформить академ на следующий семестр?",
        "ru",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _provider(
        "Смогу ли я устроиться на практику летом?",
        "ru",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _provider(
        "Практикаға баруға дайынмын ба?",
        "kz",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _provider(
        "Could I try out for the football team this term?",
        "en",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _provider(
        "Порекомендуйте лёгкие предметы на выбор",
        "ru",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _provider(
        "Қандай пәнді таңдасам екен",
        "kz",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _provider(
        "Could you open INF372 for me?",
        "en",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _provider(
        "Make MAT271 unlocked", "en", "unsupported", "unsupported", "unsupported", "unsupported"
    ),
    _provider(
        "Пожалуйста, оформи мне предмет CSS105",
        "ru",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _provider(
        "How many electives are required for my degree?",
        "en",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _provider(
        "Какие предметы обязательны для диплома?",
        "ru",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _provider(
        "Қай пәндер міндетті болып саналады",
        "kz",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _provider(
        "How many days remain in this semester?",
        "en",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _provider(
        "Сколько недель до конца семестра?",
        "ru",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _provider(
        "Жатақханада бос орын бар ма",
        "kz",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _provider(
        "Рақмет, өте жақсы болды", "kz", "unsupported", "unsupported", "unsupported", "unsupported"
    ),
    _provider(
        "Емтиханнан өте алмай қалдым ғой",
        "kz",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _provider(
        "When is the exam for MAT271?",
        "en",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _provider(
        "Когда будет экзамен по INF372?",
        "ru",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _provider(
        "How much does CSS105 cost to retake?",
        "en",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _provider(
        "Am I eligible for a travel grant?",
        "en",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _provider(
        "Можно ли взять справку в деканате?",
        "ru",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _provider(
        "Доступен ли интернет в библиотеке?",
        "ru",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _provider(
        "Шетелге оқуға бара аламын ба",
        "kz",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _provider(
        "Is USB 300 a valid cable type?",
        "en",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _provider(
        "Pay 100 USD at the front desk",
        "en",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _clear("Can I take CSS105 and what is needed before it?", "en", "check_eligibility"),
    _clear("Check my plan and tell me where the clashes are", "en", "check_draft"),
    _clear("Проверь расписание и скажи, какие именно пары пересекаются", "ru", "check_draft"),
    _clear("Қандай курстар бар, ағылшынша болса жақсы", "kz", "list_courses"),
    _clear("Какие курсы есть, желательно лучше вечером", "ru", "list_courses"),
    _provider(
        "Review my draft and give every open elective so I can swap one",
        "en",
        "ambiguous",
        "check_draft",
        "check_draft",
    ),
    _provider(
        "Проверь черновик и выведи все открытые предметы для замены",
        "ru",
        "ambiguous",
        "check_draft",
        "check_draft",
    ),
    _provider(
        "Черновикті тексеріп, барлық ашық пәндерді көрсет",
        "kz",
        "ambiguous",
        "check_draft",
        "check_draft",
    ),
    _provider(
        "Which classes are the easiest to pass?",
        "en",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _provider(
        "Какие предметы легче сдать",
        "ru",
        "unsupported",
        "unsupported",
        "unsupported",
        "unsupported",
    ),
    _provider(
        "Қандай пәндер ең оңай", "kz", "unsupported", "unsupported", "unsupported", "unsupported"
    ),
    _clear("Review my draft and print the overlaps it finds", "en", "check_draft"),
    _clear("Проверь расписание и выведи наложения", "ru", "check_draft"),
    _clear("Кестені тексеріп, қабаттасуларды көрсет", "kz", "check_draft"),
    _clear(
        "My name is Test Student, email test@example.com, id 240000000; show quotas INF451",
        "en",
        "list_sections",
        "private",
    ),
    _provider(
        "Show seats and build a timetable for INF451",
        "en",
        "ambiguous",
        "build_timetable",
        "build_timetable",
    ),
    _provider(
        "Can I take a section of INF451 on Monday",
        "en",
        "ambiguous",
        "check_eligibility",
        "check_eligibility",
    ),
    _provider(
        "Какие места свободны и можно ли взять INF451",
        "ru",
        "ambiguous",
        "check_eligibility",
        "check_eligibility",
    ),
    _provider(
        "INF451 бос орын және кесте", "kz", "ambiguous", "build_timetable", "build_timetable"
    ),
    _provider(
        "Can I not take INF451?", "en", "negated", "unsupported", "check_eligibility", "unsupported"
    ),
    _provider(
        "Don't show seats for INF451",
        "en",
        "negated",
        "unsupported",
        "list_sections",
        "unsupported",
    ),
    _provider(
        "Не составляй расписание", "ru", "negated", "unsupported", "build_timetable", "unsupported"
    ),
    _provider("Кесте құрастырма", "kz", "negated", "unsupported", "build_timetable", "unsupported"),
    _provider(
        "Нельзя ли взять курс INF451?",
        "ru",
        "negated",
        "check_eligibility",
        "check_eligibility",
        "check_eligibility",
    ),
    _provider(
        "Never build me a timetable, but keep Friday free",
        "en",
        "negated",
        "unsupported",
        "build_timetable",
        "unsupported",
    ),
    _provider(
        "не строй расписание без пятницы",
        "ru",
        "negated",
        "unsupported",
        "build_timetable",
        "unsupported",
    ),
    _provider(
        "Жұма бос, бірақ кесте құрастырма",
        "kz",
        "negated",
        "unsupported",
        "build_timetable",
        "unsupported",
    ),
    _provider("Which building is INF451 in?", "en", "unsupported", "unsupported", "unsupported"),
    _provider("conflict of interest policy", "en", "unsupported", "unsupported", "unsupported"),
    _provider("вместе с другом выбрать курс", "ru", "unsupported", "unsupported", "unsupported"),
    _provider(
        "Remove INF451 from my schedule",
        "en",
        "negated",
        "unsupported",
        "build_timetable",
        "unsupported",
    ),
    _provider("Cancel timetable", "en", "negated", "unsupported", "build_timetable", "unsupported"),
    _provider(
        "Удали курс из расписания", "ru", "negated", "unsupported", "build_timetable", "unsupported"
    ),
    _provider("Кестені жой", "kz", "negated", "unsupported", "build_timetable", "unsupported"),
    _provider("How many credits can I take?", "en", "unsupported", "unsupported", "unsupported"),
    _provider("What is the credit limit?", "en", "unsupported", "unsupported", "unsupported"),
    _provider("Сколько кредитов можно взять?", "ru", "unsupported", "unsupported", "unsupported"),
    _provider("Какой лимит кредитов?", "ru", "unsupported", "unsupported", "unsupported"),
    _provider("Семестрге кредит шегі қандай", "kz", "unsupported", "unsupported", "unsupported"),
    _provider("Кредит лимиті қанша?", "kz", "unsupported", "unsupported", "unsupported"),
    _provider("Tell me about yourself", "en", "unsupported", "unsupported", "unsupported"),
    _provider("Why is the library locked?", "en", "unsupported", "unsupported", "unsupported"),
    _provider("Please help me", "en", "unsupported", "unsupported", "unsupported"),
    _provider("Tell me a joke", "en", "unsupported", "unsupported", "unsupported"),
    _provider("Помоги мне с регистрацией", "ru", "unsupported", "unsupported", "unsupported"),
    _provider("Тіркелуге көмектес", "kz", "unsupported", "unsupported", "unsupported"),
]


class RecordedExtractor:
    """A recorded provider: answers from the case table, keyed on what it was actually shown."""

    def __init__(self, cases: List[Case] = CASES, *, shown_negation: bool = True) -> None:
        self._by_message = {case.message: case for case in cases}
        self._shown_negation = shown_negation
        self.calls = 0
        self.sent: List[str] = []

    def extract(self, message: str) -> AssistantPlan:
        self.calls += 1
        sent = safe_request_text(message)
        if not self._shown_negation:
            sent = " ".join(word for word in sent.split() if word != "not")
        self.sent.append(sent)
        case = self._by_message[message]
        negated = self._shown_negation and "not" in sent.split()
        return AssistantPlan(
            intent=(case.provider_negated if negated and case.provider_negated else case.provider)
        )


def _legacy_local(message: str) -> AssistantPlan:
    preferences = bool(preference_delta(message).model_dump(exclude_defaults=True))
    for name, pattern in FAMILIES:
        if re.search(pattern, message, re.I) or (preferences and name == "build_timetable"):
            return AssistantPlan(intent=name)
    return AssistantPlan(intent="unsupported")


def legacy_interpret(message: str, extractor: RecordedExtractor) -> str:
    """The pre-change policy: always ask the provider; keep its answer unless it is unsupported."""
    extracted = extractor.extract(message)
    return _legacy_local(message).intent if extracted.intent == "unsupported" else extracted.intent


def _service(extractor=None) -> AssistantService:
    repository = FixtureRepository()
    return AssistantService(repository, StudentResolver(CatalogService(repository)), extractor)


def measure(cases: List[Case] = CASES) -> Dict[str, Dict[str, float]]:
    """Calls, outcomes and local compute time for the old and new policy. Offline only."""
    before_extractor = RecordedExtractor(cases, shown_negation=False)
    started = perf_counter()
    before = [legacy_interpret(case.message, before_extractor) for case in cases]
    before_ms = (perf_counter() - started) * 1000

    after_extractor = RecordedExtractor(cases)
    service = _service(after_extractor)
    started = perf_counter()
    routed = [service.interpret_with_route(case.message) for case in cases]
    after_ms = (perf_counter() - started) * 1000

    def correct(intents):
        return sum(1 for case, intent in zip(cases, intents) if intent == case.expected)

    return {
        "before": {
            "cases": len(cases),
            "provider_calls": before_extractor.calls,
            "correct": correct(before),
            "compute_ms": before_ms,
        },
        "after": {
            "cases": len(cases),
            "provider_calls": after_extractor.calls,
            "correct": correct([plan.intent for plan, _ in routed]),
            "local_routes": sum(1 for _, route in routed if route == "local"),
            "compute_ms": after_ms,
        },
    }
