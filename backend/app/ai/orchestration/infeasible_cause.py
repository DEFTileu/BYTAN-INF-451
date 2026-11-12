"""Names why a build found no timetable, straight from the backend's structured fields."""

from typing import Literal

from app.schemas.timetable import BuildTimetableResponse

Language = Literal["en", "ru", "kk"]
MAX_SETS = 3

_TEXT = {
    "en": {
        "unavailable": "No open sections this semester for: {courses}.",
        "alone": "{courses} cannot be scheduled: its own sections overlap.",
        "alone_many": "These courses cannot be scheduled, their own sections overlap: {courses}.",
        "one": "These courses cannot fit together: {sets}.",
        "many": "Each of these course groups cannot fit together: {sets}.",
        "more": " and {n} more",
    },
    "ru": {
        "unavailable": "Нет открытых секций в этом семестре по курсам: {courses}.",
        "alone": "{courses} нельзя поставить в расписание: его занятия пересекаются между собой.",
        "alone_many": (
            "Эти курсы нельзя поставить в расписание, их занятия пересекаются между собой: "
            "{courses}."
        ),
        "one": "Эти курсы не помещаются в одно расписание: {sets}.",
        "many": "Каждая из этих групп курсов не помещается в одно расписание: {sets}.",
        "more": " и ещё групп: {n}",
    },
    "kk": {
        "unavailable": "Бұл семестрде ашық секциясы жоқ пәндер: {courses}.",
        "alone": "{courses} кестеге қойылмайды: оның сабақтары өзара қабаттасады.",
        "alone_many": "Бұл пәндер кестеге қойылмайды, сабақтары өзара қабаттасады: {courses}.",
        "one": "Бұл пәндер бір кестеге сыймайды: {sets}.",
        "many": "Мына топтардың әрқайсысындағы пәндер бір кестеге сыймайды: {sets}.",
        "more": " және тағы {n} топ",
    },
}


def infeasible_cause(result: BuildTimetableResponse, language: str) -> str:
    """Sentences naming unavailable courses and course sets that cannot be scheduled together.

    A plain blocking pair adds nothing here and an early-stopped search is reported by the
    caller's own search-limit sentence.
    """
    if result.found:
        return ""
    words = _TEXT.get(language, _TEXT["en"])
    parts = []
    if result.unavailable_courses:
        parts.append(words["unavailable"].format(courses=", ".join(result.unavailable_courses)))
    alone = [row.courses[0] for row in result.blocking_course_sets if len(row.courses) == 1]
    if alone:
        parts.append(
            words["alone" if len(alone) == 1 else "alone_many"].format(courses=", ".join(alone))
        )
    sets = [row for row in result.blocking_course_sets if len(row.courses) > 1]
    if sets:
        shown = "; ".join(", ".join(row.courses) for row in sets[:MAX_SETS])
        if len(sets) > MAX_SETS:
            shown += words["more"].format(n=len(sets) - MAX_SETS)
        parts.append(words["one" if len(sets) == 1 else "many"].format(sets=shown))
    return " ".join(parts)
