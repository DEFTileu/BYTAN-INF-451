"""Resumable, tool-backed input gathering over the deterministic assistant service."""

from __future__ import annotations

import re
from typing import TYPE_CHECKING, Optional

from app.ai.orchestration.agent_reply import localized_reply
from app.ai.orchestration.infeasible_cause import infeasible_cause
from app.ai.orchestration.local_intent import is_recommendation_request
from app.ai.orchestration.recommendation_redirect import recommendation_redirect
from app.ai.orchestration.schedule_preferences import preference_delta
from app.ai.schemas.assistant_plan import AssistantPlan
from app.ai.schemas.conversation import ConversationState, PreferencesDelta, StoredPreferences
from app.ai.tools.guided import GuidedTools
from app.core.errors import DataUnavailableError
from app.models.account import AccountModel
from app.schemas.assistant import AssistantChatRequest, AssistantChatResponse, AssistantToolName
from app.schemas.assistant_questions import (
    AssistantFlowState,
    AssistantQuestion,
    AssistantQuestionAnswer,
    AssistantQuestionOption,
    AssistantStudentContext,
)
from app.schemas.catalog import CourseRead
from app.schemas.timetable import PreferencesRequest

if TYPE_CHECKING:
    from app.services.assistant import AssistantService


TEXT = {
    "en": {
        "greeting": "Hi! I'm BYTAN. Let's plan your semester together.",
        "sdu": "I've loaded your SDU study data.",
        "stored": "I've loaded your saved studies. Course choices use the demo catalog.",
        "fixture": "We're using demo study data.",
        "about": (
            "I'm BYTAN, an assistant for SDU course registration. I can build a timetable "
            "without conflicts, show courses, sections and seats, check a course's "
            "prerequisites and check your saved timetable. I don't submit registration to "
            "the SDU portal — the final decision is yours."
        ),
        "goal": "What would you like to do?",
        "ambiguous": "That is more than one request. Which one should I start with?",
        "build_timetable": "Build a timetable",
        "list_courses": "Explore courses",
        "list_sections": "See sections and seats",
        "check_draft": "Check my saved timetable",
        "check_eligibility": "Check a course's prerequisites",
        "courses": (
            "Which courses do you want to include? Choose from your study data or enter "
            "course codes."
        ),
        "one_course": "Which course should we look at? Choose a course or enter its code.",
        "unknown_course": (
            "I couldn't match that to your course data. Choose a listed course or enter its code."
        ),
        "too_many": "Choose up to 20 courses for one timetable.",
        "preferences": "Any timetable preferences? You can combine choices or describe your own.",
        "any": "No preferences",
        "after_10": "Prefer classes after 10:00",
        "before_18": "Prefer finishing before 18:00",
        "friday_free": "Prefer a free Friday",
        "unknown_preferences": (
            "Tell me a start or finish time, or a free day; you can also choose no preferences."
        ),
        "no_draft": "Your saved plan has no sections yet. Let's choose courses and build one.",
        "preview": (
            "I've prepared timetable options. Open the canvas to look through them and "
            "download the one you like. Registering in SDU is something you do yourself."
        ),
        "no_result": (
            "No timetable was found for this selection. Try different courses or preferences."
        ),
        "missing_schedule": (
            "Some selected courses have missing meeting times or seat data. Choose "
            "different courses or retry after the data is refreshed."
        ),
        "checked": "I've checked your saved timetable. The canvas shows the reported overlaps.",
        "new_goal": "What would you like to do next?",
        "search_limit": (
            "The search stopped before finding an option. Feasibility is still unknown; "
            "try fewer courses or different preferences."
        ),
        "empty_courses": (
            "Your study data has no current registration courses. Refresh your SDU "
            "connection or explore your course data."
        ),
        "sections_result": "Here are the sections and reported seat counts from your course data.",
        "sections_missing": (
            "No section data was returned for this course. Try another course or refresh "
            "your SDU connection."
        ),
        "eligibility_result": (
            "I've checked the course prerequisites against the available academic rules. "
            "The reasons are shown below."
        ),
        "eligibility_missing": (
            "The required academic rules are missing, so I cannot verify this course's eligibility."
        ),
        "no_conflicts": (
            "No overlaps were found in the reported meeting times of your saved timetable."
        ),
    },
    "ru": {
        "greeting": "Привет! Я BYTAN. Помогу собрать расписание на семестр.",
        "sdu": "Загрузил твои учебные данные из SDU.",
        "stored": "Загрузил твой сохранённый учебный план. Курсы пока из демо-каталога.",
        "fixture": "Сейчас используем учебные демо-данные.",
        "about": (
            "Я BYTAN — помощник по регистрации на курсы SDU. Я могу: подобрать расписание "
            "без конфликтов, показать курсы, группы и места, проверить пререквизиты и твоё "
            "сохранённое расписание. Регистрацию в портале SDU я не отправляю — финальное "
            "решение за тобой."
        ),
        "goal": "Что хочешь сделать?",
        "ambiguous": "Это сразу несколько просьб. С какой начать?",
        "build_timetable": "Собрать расписание",
        "list_courses": "Посмотреть курсы",
        "list_sections": "Посмотреть группы и места",
        "check_draft": "Проверить сохранённое расписание",
        "check_eligibility": "Проверить пререквизиты курса",
        "courses": (
            "Какие предметы включить в расписание? Выбери из своих учебных данных или "
            "введи коды курсов."
        ),
        "one_course": "Какой предмет посмотрим? Выбери курс или введи его код.",
        "unknown_course": (
            "Не нашёл такой предмет в твоих данных. Выбери курс из списка или введи его код."
        ),
        "too_many": "Для одного расписания выбери до 20 курсов.",
        "preferences": (
            "Какое расписание тебе удобно? Можно выбрать несколько вариантов или описать "
            "свои пожелания."
        ),
        "any": "Без пожеланий",
        "after_10": "Желательно после 10:00",
        "before_18": "Желательно закончить до 18:00",
        "friday_free": "Желательно свободная пятница",
        "unknown_preferences": (
            "Укажи время начала или окончания занятий, либо свободный день. Можно выбрать "
            "«Без пожеланий»."
        ),
        "no_draft": (
            "В сохранённом плане пока нет групп. Давай выберем предметы и соберём расписание."
        ),
        "preview": (
            "Подготовил варианты расписания. Открой канву, посмотри их и скачай подходящий "
            "вариант. Регистрацию в SDU ты выполняешь сам."
        ),
        "no_result": (
            "Для этого выбора расписание не найдено. Попробуй другие предметы или пожелания."
        ),
        "missing_schedule": (
            "У некоторых выбранных предметов нет времени занятий или данных о местах. "
            "Выбери другие курсы или повтори после обновления данных."
        ),
        "checked": "Проверил сохранённое расписание. Пересечения показаны на канве.",
        "new_goal": "Что сделаем дальше?",
        "search_limit": (
            "Поиск остановился, не найдя вариант. Пока нельзя подтвердить, возможно ли "
            "такое расписание. Попробуй меньше предметов или другие пожелания."
        ),
        "empty_courses": (
            "В твоих учебных данных нет курсов для текущей регистрации. Обнови "
            "подключение SDU или посмотри данные о своих курсах."
        ),
        "sections_result": "Вот группы и указанное число мест из твоих данных о курсах.",
        "sections_missing": (
            "Для этого курса нет данных о группах. Попробуй другой предмет или обнови "
            "подключение SDU."
        ),
        "eligibility_result": (
            "Проверил пререквизиты курса по доступным академическим правилам. Причины "
            "показаны ниже."
        ),
        "eligibility_missing": "Для проверки допуска к курсу не хватает академических правил.",
        "no_conflicts": (
            "В сохранённом расписании не найдено пересечений по указанному времени занятий."
        ),
    },
    "kk": {
        "greeting": "Сәлем! Мен BYTAN. Семестр кестесін бірге құрастырайық.",
        "sdu": "SDU оқу деректеріңді жүктедім.",
        "stored": "Сақталған оқу жоспарыңды жүктедім. Курстар демо-каталогтан алынады.",
        "fixture": "Қазір демо оқу деректерін қолданамыз.",
        "about": (
            "Мен BYTAN — SDU курстарына тіркелу көмекшісімін. Қайшылықсыз кесте құрастыра "
            "аламын, курстарды, топтар мен орындарды көрсетемін, курс пререквизиттерін және "
            "сақталған кестеңді тексеремін. Тіркеуді SDU порталына жібермеймін — соңғы "
            "шешім сенікі."
        ),
        "goal": "Не істегің келеді?",
        "ambiguous": "Бұл бірнеше өтініш. Қайсысынан бастайын?",
        "build_timetable": "Кесте құрастыру",
        "list_courses": "Курстарды қарау",
        "list_sections": "Топтар мен орындарды қарау",
        "check_draft": "Сақталған кестені тексеру",
        "check_eligibility": "Курс пререквизиттерін тексеру",
        "courses": (
            "Кестеге қандай пәндер қосамыз? Оқу деректеріңнен таңда немесе курс кодтарын енгіз."
        ),
        "one_course": "Қай пәнді қараймыз? Курсты таңда немесе кодын енгіз.",
        "unknown_course": (
            "Бұл пән оқу деректеріңнен табылмады. Тізімнен таңда немесе курс кодын енгіз."
        ),
        "too_many": "Бір кестеге 20 курсқа дейін таңда.",
        "preferences": "Қандай кесте ыңғайлы? Бірнеше нұсқаны таңда немесе қалауыңды жаз.",
        "any": "Қалау жоқ",
        "after_10": "10:00-ден кейін болғаны жақсы",
        "before_18": "18:00-ге дейін аяқталғаны жақсы",
        "friday_free": "Жұма бос болғаны жақсы",
        "unknown_preferences": (
            "Сабақтың басталу не аяқталу уақытын немесе бос күнді жаз. «Қалау жоқ» деп те "
            "таңдауға болады."
        ),
        "no_draft": "Сақталған жоспарда топтар әлі жоқ. Пәндерді таңдап, кесте құрастырайық.",
        "preview": (
            "Кесте нұсқаларын дайындадым. Канвада қарап шығып, ыңғайлысын жүктеп ал. "
            "SDU-да тіркелуді өзің жасайсың."
        ),
        "no_result": (
            "Бұл таңдау үшін кесте табылмады. Басқа пәндерді немесе қалауларды қолданып көр."
        ),
        "missing_schedule": (
            "Кейбір пәндердің сабақ уақыты немесе орын деректері жоқ. Басқа курстарды "
            "таңда немесе деректер жаңарған соң қайтала."
        ),
        "checked": "Сақталған кестені тексердім. Қайшылықтар канвада көрсетілген.",
        "new_goal": "Әрі қарай не істейміз?",
        "search_limit": (
            "Іздеу нұсқа таппай тоқтады. Кестенің мүмкіндігін әзірше растау мүмкін емес. "
            "Азырақ пәнді немесе басқа қалауларды қолданып көр."
        ),
        "empty_courses": (
            "Оқу деректеріңде қазіргі тіркеуге арналған курстар жоқ. SDU байланысын "
            "жаңарт немесе курс деректеріңді қара."
        ),
        "sections_result": "Міне, курс деректеріңдегі топтар мен көрсетілген орын саны.",
        "sections_missing": (
            "Бұл курс үшін топ деректері жоқ. Басқа пәнді таңда немесе SDU байланысын жаңарт."
        ),
        "eligibility_result": (
            "Қолжетімді академиялық ережелер бойынша курс пререквизиттерін тексердім. "
            "Себептер төменде көрсетілген."
        ),
        "eligibility_missing": "Курсқа рұқсатты тексеру үшін академиялық ережелер жеткіліксіз.",
        "no_conflicts": "Сақталған кестеде көрсетілген сабақ уақыты бойынша қайшылықтар табылмады.",
    },
}


KAZAKH_WORDS = frozenset(
    {
        "ма", "ме", "ба", "бе", "па", "пе",
        "бер", "кесте", "кестені", "жасап", "керек", "бола", "болады", "болмайды",
        "бос", "орын", "аламын", "жазыла", "курсына",
    }
)  # fmt: skip


def message_language(text: str) -> Optional[str]:
    if re.search(r"[әғқңөұүһі]", text, re.I):
        return "kk"
    if re.search(r"[а-яё]", text, re.I):
        # Plain Cyrillic is Russian unless a Kazakh function word gives it away.
        words = re.findall(r"\w+", text.lower())
        return "kk" if KAZAKH_WORDS.intersection(words) else "ru"
    without_codes = re.sub(r"\b[A-Z]{2,4}\s*-?\s*\d{2,4}\b", "", text, flags=re.I)
    return "en" if re.search(r"[a-z]", without_codes, re.I) else None


GOALS = ("build_timetable", "list_courses", "list_sections", "check_draft", "check_eligibility")


def completed_reply(result: AssistantChatResponse, words: dict) -> Optional[str]:
    if result.intent == "list_sections":
        return words["sections_result" if result.status == "ok" else "sections_missing"]
    if result.intent == "check_eligibility":
        return words["eligibility_result" if result.status == "ok" else "eligibility_missing"]
    if result.intent == "check_draft" and result.status == "ok":
        return words["checked" if result.conflicts.has_conflict else "no_conflicts"]
    return None


def localize_result(result: AssistantChatResponse, language: str) -> AssistantChatResponse:
    """Put a deterministic result's reply in the student's language; the facts do not change."""
    if language == "en":
        return result.model_copy(update={"language": "en"})
    words = TEXT[language]
    needs_course = {"unsupported", "list_sections", "check_eligibility"}
    if result.status != "ok" and not result.course_codes and result.intent in needs_course:
        reply = words["one_course"]
    else:
        reply = completed_reply(result, words) or localized_reply(result, language)
    return result.model_copy(update={"reply": reply, "language": language})


class GuidedAssistant:
    def __init__(self, assistant: AssistantService, account: Optional[AccountModel]):
        self.assistant = assistant
        self.account = account
        self.tools = GuidedTools(assistant, account)

    def run(
        self,
        request: AssistantChatRequest,
        *,
        previous: Optional[AssistantChatResponse] = None,
        answer: Optional[AssistantQuestionAnswer] = None,
        start: bool = False,
        navigation: Optional[str] = None,
        language: Optional[str] = None,
        target_codes: Optional[list[str]] = None,
        plan: Optional[AssistantPlan] = None,
        tool: Optional[AssistantToolName] = None,
        goals: Optional[tuple[str, ...]] = None,
    ) -> AssistantChatResponse:
        prior = previous.flow if previous is not None else None
        text = (answer.other or "") if answer is not None else request.message
        lang = message_language(text) or (prior.language if prior else language or "en")
        self.lang = lang
        self.words = TEXT[lang]
        self.request = request
        self.state = (
            prior.model_copy(deep=True)
            if prior
            else AssistantFlowState(stage="goal", language=lang)
        )
        self.state.language = lang
        draft_changed = prior is not None and prior.draft_course_codes != request.course_codes
        if draft_changed:
            self.state.selected_course_codes = list(request.course_codes)
        self.state.draft_course_codes = list(request.course_codes)
        reference_codes = (
            request.course_codes
            if draft_changed
            else self.state.selected_course_codes or target_codes or request.course_codes
        )
        self.context = AssistantStudentContext.model_validate(self.tools.get_student_context().data)
        self.called = ["get_student_context"]
        if navigation == "change_courses":
            self.state.goal = "build_timetable"
            return self._question("courses")
        if navigation == "change_preferences":
            self.state.goal = "build_timetable"
            self.state.selected_course_codes = self.state.selected_course_codes or list(
                request.course_codes
            )
            return self._question("preferences" if self.state.selected_course_codes else "courses")
        if start:
            if prior:
                return previous.model_copy(update={"is_greeting": True})
            greeting = f"{self.words['greeting']} {self.words[self.context.source]}"
            return self._question("goal", reply=greeting, greeting=True)
        if goals:
            return self._question("goal", reply=self.words["ambiguous"], goals=goals)

        if tool is not None:
            self.state.goal = tool
            if tool == "list_courses":
                result = self.assistant.chat(
                    request, account=self.account, plan=AssistantPlan(intent=tool)
                )
                return self._question("goal", result=result)
            if tool == "check_draft":
                if not request.section_ids:
                    self.state.goal = "build_timetable"
                    return self._question("courses", reply=self.words["no_draft"])
                return self._complete(
                    self.assistant.chat(
                        request, account=self.account, plan=AssistantPlan(intent=tool)
                    )
                )
            codes = (
                self.state.selected_course_codes or request.course_codes
                if tool == "build_timetable"
                else reference_codes
            )
            self.state.selected_course_codes = list(codes)
            if not codes:
                return self._question("courses")
            if tool == "build_timetable":
                return self._build()
            return self._complete(
                self.assistant.chat(
                    request,
                    account=self.account,
                    plan=AssistantPlan(intent=tool),
                    target_codes=codes,
                )
            )

        pending = previous.question if previous else None
        if answer is not None and pending is not None:
            stage = pending.stage
        else:
            if plan is None:
                plan, asked = self._classify(request.message, pending)
                if asked is not None:
                    return asked
            if plan.intent != "unsupported":
                self.state.goal = plan.intent
                if plan.intent == "list_courses":
                    result = self.assistant.chat(
                        request, account=self.account, plan=plan, target_codes=target_codes
                    )
                    self.state.stage = "goal"
                    return self._question("goal", result=result)
                if plan.intent == "check_draft":
                    if not request.section_ids:
                        self.state.goal = "build_timetable"
                        return self._question("courses", reply=self.words["no_draft"])
                    return self._complete(
                        self.assistant.chat(request, account=self.account, plan=plan)
                    )
                explicit = self.assistant._course_codes(request.message)
                if (
                    plan.intent in {"list_sections", "check_eligibility"}
                    and not explicit
                    and prior is not None
                    and prior.stage == "complete"
                    and reference_codes
                ):
                    codes = reference_codes
                    return self._complete(
                        self.assistant.chat(
                            request.model_copy(update={"message": " ".join(codes)}),
                            account=self.account,
                            plan=plan,
                            target_codes=codes,
                        )
                    )
                if plan.intent == "build_timetable" and not explicit:
                    codes = self.state.selected_course_codes or request.course_codes
                    if codes:
                        self.state.selected_course_codes = list(codes)
                        if (prior is not None and prior.stage == "complete") or preference_delta(
                            request.message
                        ).model_dump(exclude_defaults=True):
                            return self._build()
                        return self._question("preferences")
                    return self._question("courses")
                stage = "courses"
            else:
                stage = pending.stage if pending else "goal"

        if stage == "goal":
            if answer and answer.selected:
                goal = answer.selected[0]
            else:
                if plan is None:
                    plan, asked = self._classify(text, pending)
                    if asked is not None:
                        return asked
                goal = plan.intent
            if goal == "unsupported":
                if is_recommendation_request(text):
                    return self._question("goal", reply=recommendation_redirect(lang))
                return self._question("goal", reply=self.words["about"] if text.strip() else None)
            self.state.goal = goal
            if goal == "list_courses":
                result = self.assistant.chat(
                    request, account=self.account, plan=AssistantPlan(intent="list_courses")
                )
                return self._question("goal", result=result)
            if goal == "check_draft":
                if request.section_ids:
                    return self._complete(
                        self.assistant.chat(
                            request, account=self.account, plan=AssistantPlan(intent=goal)
                        )
                    )
                self.state.goal = "build_timetable"
                return self._question("courses", reply=self.words["no_draft"])
            if goal == "build_timetable" and request.course_codes:
                self.state.selected_course_codes = list(request.course_codes)
                return self._question("preferences")
            return self._question("courses")

        if stage == "courses":
            courses = self.assistant.study_courses(
                account=self.account, scheduling=self.state.goal in {None, "build_timetable"}
            )
            normalized = {row.code.upper().replace(" ", ""): row.code for row in courses}
            selected = (answer.selected if answer else []) + self.assistant._course_codes(text)
            if not selected and text.strip():
                titles = [
                    row.code for row in courses if row.title.casefold() == text.strip().casefold()
                ]
                if len(titles) == 1:
                    selected = titles
            if not selected or any(
                code.upper().replace(" ", "") not in normalized for code in selected
            ):
                return self._question(
                    "courses",
                    reply=self._hint("unknown_course", answer, None if selected else plan),
                )
            codes = list(
                dict.fromkeys(normalized[code.upper().replace(" ", "")] for code in selected)
            )
            if len(codes) > 20:
                return self._question("courses", reply=self.words["too_many"])
            self.state.selected_course_codes = codes
            self.state.goal = self.state.goal or "build_timetable"
            if self.state.goal == "build_timetable":
                if preference_delta(text).model_dump(exclude_defaults=True):
                    return self._build()
                return self._question("preferences")
            goal = self.state.goal
            result = self.assistant.chat(
                request.model_copy(update={"message": " ".join(codes), "course_codes": codes}),
                account=self.account,
                plan=AssistantPlan(intent=goal),
                target_codes=codes,
            )
            return self._complete(result)

        preferences = request.preferences or PreferencesRequest()
        delta = preference_delta(text)
        selected = answer.selected if answer else []
        if "any" in selected:
            preferences = PreferencesRequest()
        else:
            quick = {
                "after_10": {"earliest_start": "10:00"},
                "before_18": {"latest_end": "18:00"},
                "friday_free": {"preferred_free_days": ["friday"]},
            }
            state = ConversationState(
                conversation_id="guided",
                preferences=StoredPreferences.from_domain(preferences.to_domain()),
            )
            for choice in selected:
                state = state.apply(PreferencesDelta.model_validate(quick[choice]))
            state = state.apply(delta)
            preferences = PreferencesRequest.model_validate(state.preferences.model_dump())
        accepted_empty = answer is not None and not selected and not text.strip()
        if not selected and not delta.model_dump(exclude_defaults=True) and not accepted_empty:
            if not re.search(
                r"no preferences|any|без пожеланий|без ограничений|қалау жоқ", text, re.I
            ):
                return self._question(
                    "preferences", reply=self._hint("unknown_preferences", answer, plan)
                )
            preferences = PreferencesRequest()
        self.request = request.model_copy(update={"preferences": preferences, "message": ""})
        return self._build()

    def _classify(self, text, pending):
        """The plan for free text; or the goal question when it asks for several things."""
        plan, _, goals = self.assistant._interpret(text)
        if goals and (pending is None or pending.stage == "goal"):
            self.state.goal = None
            return plan, self._question("goal", reply=self.words["ambiguous"], goals=goals)
        return plan, None

    def _hint(self, key, answer, plan):
        if answer is None and plan is not None and plan.intent == "unsupported":
            return f"{self.words['about']} {self.words[key]}"
        return self.words[key]

    def _question(self, stage, *, reply=None, result=None, greeting=False, goals=None):
        self.state.stage = stage
        if result is not None:
            self.called.extend(result.tools_called)
        if stage == "goal":
            options = [
                AssistantQuestionOption(
                    id=goal,
                    title=self.words[goal],
                    disabled_reason=(
                        self.words["empty_courses"]
                        if goal == "build_timetable" and getattr(self, "empty_courses", False)
                        else None
                    ),
                )
                for goal in goals or GOALS
            ]
            prompt, mode, optional = self.words["goal"], "single", False
        elif stage == "courses":
            self.called.append("get_study_courses")
            course_result = self.tools.get_study_courses(
                scheduling=self.state.goal in {None, "build_timetable"}
            )
            if not course_result.data["courses"]:
                self.empty_courses = self.state.goal in {None, "build_timetable"}
                self.state.goal = None
                return self._question("goal", reply=self.words["empty_courses"])
            options = [
                AssistantQuestionOption(id=row.code, title=f"{row.code} · {row.title}"[:160])
                for row in [CourseRead.model_validate(row) for row in course_result.data["courses"]]
            ]
            multiple = self.state.goal in {None, "build_timetable"}
            prompt, mode, optional = (
                self.words["courses" if multiple else "one_course"],
                "multi" if multiple else "single",
                False,
            )
        else:
            options = [
                AssistantQuestionOption(id=value, title=self.words[value])
                for value in ("any", "after_10", "before_18", "friday_free")
            ]
            prompt, mode, optional = self.words["preferences"], "multi", True
        tool = self.tools.ask_question(
            stage=stage,
            prompt=prompt,
            options=[row.model_dump() for row in options],
            mode=mode,
            optional=optional,
            allow_other=True,
        )
        if not tool.ok:
            raise DataUnavailableError("The assistant could not prepare its next question.")
        self.called.append("ask_question")
        question = AssistantQuestion.model_validate(tool.data["question"])
        result = result or AssistantChatResponse(
            intent=self.state.goal or "unsupported",
            status="ok",
            reply=reply or prompt,
            course_codes=self.state.selected_course_codes,
        )
        return result.model_copy(
            update={
                "reply": reply or result.reply,
                "question": question,
                "flow": self.state,
                "student_context": self.context,
                "tools_called": list(dict.fromkeys(self.called)),
                "is_greeting": greeting,
                "language": self.state.language,
                "preferences": result.preferences or self.request.preferences,
            }
        )

    def _build(self):
        current_codes = {
            row.code for row in self.assistant.study_courses(account=self.account, scheduling=True)
        }
        if not self.state.selected_course_codes or any(
            code not in current_codes for code in self.state.selected_course_codes
        ):
            self.state.selected_course_codes = [
                code for code in self.state.selected_course_codes if code in current_codes
            ]
            return self._question("courses", reply=self.words["unknown_course"])
        result = self.assistant._schedule_response(
            self.request.model_copy(update={"course_codes": self.state.selected_course_codes}),
            "build_timetable",
            self.state.selected_course_codes,
        )
        self.called.append("build_timetable")
        if result.timetables is not None and result.timetables.found:
            result.reply = self.words["preview"]
            return self._complete(result)
        reply = self.words[
            "missing_schedule"
            if result.status == "insufficient_data"
            else "search_limit"
            if result.timetables is not None and not result.timetables.search_complete
            else "no_result"
        ]
        cause = infeasible_cause(result.timetables, self.lang) if result.timetables else ""
        return self._question("courses", result=result, reply=f"{reply} {cause}".strip())

    def _complete(self, result):
        result.reply = completed_reply(result, self.words) or result.reply
        self.state.stage = "complete"
        return result.model_copy(
            update={
                "flow": self.state,
                "student_context": self.context,
                "language": self.state.language,
                "tools_called": list(dict.fromkeys([*self.called, *result.tools_called])),
            }
        )
