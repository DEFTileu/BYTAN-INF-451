"""Localized factual summaries selected from authoritative response metadata."""

from app.ai.orchestration.infeasible_cause import infeasible_cause
from app.schemas.assistant import AssistantChatResponse


def localized_reply(response: AssistantChatResponse, language: str) -> str:
    if language == "en" or response.question is not None or response.intent == "unsupported":
        return response.reply
    ru = language == "ru"
    if response.status != "ok":
        return (
            "Недостаточно проверенных данных для этого действия. Выберите другой запрос "
            "или повторите проверку позже. Подробности сервиса: "
            if ru
            else "Бұл әрекет үшін тексерілген деректер жеткіліксіз. Басқа сұрауды таңдаңыз "
            "немесе кейін қайталаңыз. Қызмет мәліметтері: "
        ) + response.reply
    if response.timetables is not None:
        result = response.timetables
        text = (
            (
                "Варианты расписания показаны ниже. Выберите вариант и скачайте изображение."
                if result.found
                else "При этих условиях варианты не найдены."
            )
            if ru
            else (
                "Кесте нұсқалары төменде көрсетілген. Таңдалған нұсқаның суретін жүктеп алыңыз."
                if result.found
                else "Осы шарттарда нұсқалар табылмады."
            )
        )
        cause = infeasible_cause(result, language)
        if cause:
            text += " " + cause
        if not result.search_complete:
            text += (
                " Поиск ограничен и не завершён; результат не доказывает "
                "отсутствие других вариантов."
                if ru
                else " Іздеу шектеулі және аяқталмады; басқа нұсқалар болуы мүмкін."
            )
        if not result.section_combinations_verified:
            text += (
                " Совместимость компонентов SDU не проверена; "
                "это предложение, не подтверждение регистрации."
                if ru
                else " SDU компоненттерінің үйлесімі тексерілмеген; бұл тіркеуді растамайды."
            )
        return text
    return {
        "list_courses": (
            "Курсы и учебные данные показаны ниже. Доступность регистрации не подтверждена."
            if ru
            else "Курстар мен оқу деректері төменде. Тіркеу қолжетімділігі расталмаған."
        ),
        "list_sections": (
            "Секции и снимок мест показаны ниже. Количество мест может измениться."
            if ru
            else "Секциялар мен орын деректері төменде. Орын саны өзгеруі мүмкін."
        ),
        "check_eligibility": (
            "Проверка пререквизитов выполнена по доступным данным. Результат и причины ниже."
            if ru
            else "Пререквизиттер қолда бар деректермен тексерілді. Нәтиже мен себептері төменде."
        ),
        "check_draft": (
            "Проверка пересечений завершена. Она не подтверждает eligibility или доступность мест."
            if ru
            else "Қабаттасу тексерілді. Бұл eligibility немесе орын қолжетімділігін растамайды."
        ),
    }.get(response.intent, response.reply)
