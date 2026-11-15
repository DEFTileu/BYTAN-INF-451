"""The keyword router of assistant v2, for turns with no model (spec §8.11).

It picks the same tools the model would and answers from the same ru/en/kk templates the clicks use. It never
decides anything itself: every sentence comes from a tool's result or a template.
"""

from __future__ import annotations

import re
from typing import Any

from bytan.assistant import clicks, questions
from bytan.assistant.runtime import ToolOut, TurnState
from bytan.assistant.templates import S, join, t
from bytan.assistant.tools_v2 import execute
from bytan.domain.electives import tags_for

CODE = re.compile(r"(?<![A-Za-z0-9])([A-Za-z]{3}\d{3})(?![A-Za-z0-9])")
DAYS = {"mon": r"понедельник|\bпн\b|monday|\bmon\b|дүйсенбі", "tue": r"вторник|\bвт\b|tuesday|\btue\b|сейсенбі",
        "wed": r"сред[ауы]|\bср\b|wednesday|\bwed\b|сәрсенбі", "thu": r"четверг|\bчт\b|thursday|\bthu\b|бейсенбі",
        "fri": r"пятниц|\bпт\b|friday|\bfri\b|жұма", "sat": r"суббот|\bсб\b|saturday|\bsat\b|(?<!\w)сенбі"}
SOFT = re.compile(r"желательно|лучше|по возможности|if possible|prefer|мүмкін болса|жақсы болар", re.I)
INTENTS = [
    ("register", r"зарегистрир|запиши меня|register me|enrol+ me|sign me up|тіркеп бер|тіркей сал"),
    ("undo", r"отмен|верни как|верни назад|\bundo\b|revert|қайтар"),
    ("seats", r"обнови места|refresh seats|мест нет|no seats|нет мест|орындарды жаңарт|орын жоқ"),
    ("finalize", r"готово|\bdone\b|finalize|чеклист|checklist|дайын"),
    ("who", r"кто я\b|who am i|мен кіммін|успеваемост|\bgpa\b|академическ|academic record"),
    ("hello", r"^\W*(привет|здравствуй|здорово|hello|hi|hey|сәлем|салем)\b"),
]

# The «Готово» button typed: the whole message, give or take a filler word. Anything longer is a question for the model.
_FILLER = r"(?:ну|всё|все|да|ок|окей|пожалуйста|уже|ok|okay|yes|please|so|now|that[’']?s|i[’']?m|it[’']?s|иә|жарайды)"
_DONE = (r"(?:готово|done|finish(?:ed)?|дайын|(?:собери|составь|сделай|build|make|create)\s+(?:мне\s+|the\s+|my\s+)?"
         r"(?:чек-?лист|checklist)|чек-?лист|checklist)")
DONE = re.compile(rf"^\W*(?:{_FILLER}\W+)*{_DONE}(?:\W+{_FILLER})*\W*$", re.I)


def is_done(text: str | None) -> bool:
    return bool(text and DONE.match(text.strip()))


def run(ts: TurnState, text: str) -> None:
    """Route `text`, call the tools, and leave the reply in `ts.sentences` (and a question in `ts.question`)."""
    low = text.casefold()
    view = ts.view or ts.current_view()
    codes = list(dict.fromkeys(m.upper() for m in CODE.findall(text)))
    lang, n = ts.lang, [0]

    def call(name: str, **args: Any) -> ToolOut:
        n[0] += 1
        return execute(ts, f"f{n[0]}", name, args)

    intent = "finalize" if is_done(text) else next((name for name, pattern in INTENTS if re.search(pattern, low)), None)

    if intent == "register":
        ts.say(t(lang, "register_refused"))
        _next_step(ts, view)
    elif intent == "undo":
        call("undo_last_change")
    elif intent == "seats":
        call("refresh_seats")
    elif intent == "finalize":
        call("finalize_plan")
    elif intent == "who":
        out = call("get_academic_record")
        if out.status == "ok":
            d = out.data
            ts.say(t(lang, "record", program=d["program"], year=d["year"], closed=d["semesters_closed"],
                     credits=d["credits_earned"]))
            if d["failed"]:
                ts.say(t(lang, "record_failed", codes=join(d["failed"])))
            ts.say(t(lang, "record_card"))
    elif intent == "hello":
        clicks.brief(ts, view)
    elif codes and re.search(r"почему|why|locked|заблок|неге|недоступ|можно ли|can i take|eligible|мөмкін|алуға болады", low):
        _course(ts, call("get_course", code=codes[0]), codes[0])
    elif codes and re.search(r"замени|replace|вместо|ауыстыр", low) and len(codes) >= 2:
        slot = next((s.code for s in view.slots if s.choice == codes[0]), None)
        if slot:
            call("edit_plan", electives=[{"slot": slot, "code": codes[1]}])
        else:
            ts.say(t(lang, "r_not_in_plan", ref=codes[0]))
    elif codes and re.search(r"убери|удали|remove|drop|алып таста", low):
        call("edit_plan", remove=codes[:3])
    elif codes and re.search(r"добав|\badd\b|взять|take|қос\b|қосу", low):
        _add(ts, call, codes[:3])
    elif _prefs(call, low):
        pass
    elif re.search(r"электив|elective|курс по выбору|таңдау курс", low) or tags_for(text) or ALIASES["ai_ml"].search(text):
        _elective(ts, call, text, view)
    elif re.search(r"расписан|timetable|schedule|кесте|собери|build|вариант|alternatives", low):
        out = call("get_alternatives") if re.search(r"вариант|alternatives|други|other", low) else None
        view = ts.view or view
        if out and view.alternatives:
            ts.say(t(lang, "alt_some", labels=join([a.id for a in view.alternatives])))
            ts.ask(questions.build(ts, "choose_alternative"))
        else:
            ts.ui = "show_timetable"
            ts.say(t(lang, "ui_timetable"))
            ts.say(t(lang, "tail_credits", credits=view.credits))
    elif re.search(r"кредит|credits|сколько кр|how many", low):
        ts.say(t(lang, "credits_answer", credits=view.credits, limit=view.credit_limit))
    elif codes:
        _course(ts, call("get_course", code=codes[0]), codes[0])
    else:
        ts.say(t(lang, "help"))
        _next_step(ts, view)


def _next_step(ts: TurnState, view) -> None:
    q = questions.next_step_question(ts, view)
    if q:
        ts.ask(q)


def _course(ts: TurnState, out: ToolOut, code: str) -> None:
    if out.status != "ok":
        ts.say(t(ts.lang, "course_unknown", query=code))
        return
    d = out.data
    key = f"course_{d['reason_code']}"
    p = d["params"]  # missing: prerequisites, missing_co: corequisites, codes: prerequisites in progress
    codes = (p.get("missing") or p.get("missing_co") or p.get("codes") or "").replace(",", ", ")
    ts.say(t(ts.lang, key if key in S["en"] else "course_other", code=code, codes=codes))


def _add(ts: TurnState, call, codes: list[str]) -> None:
    """An elective goes into its slot; anything else is added."""
    found = {m["code"]: m for c in codes for m in (call("find_courses", query=c, scope="all").data.get("matches") or [])
             if m["code"] == c}
    electives = [{"slot": found[c]["slot"], "code": c} for c in codes if c in found and found[c].get("slot")]
    plain = [c for c in codes if c not in {e["code"] for e in electives}]
    args: dict[str, Any] = {}
    if electives:
        args["electives"] = electives
    if plain:
        args["add"] = plain
    call("edit_plan", **args)


def _prefs(call, low: str) -> bool:
    days = [d for d, p in DAYS.items() if re.search(p, low)]
    free = re.search(r"без пар|без\b|свободн|free|no classes|бос|болмасын", low)
    start = re.search(r"не раньше\s*(\d{1,2})(?:[:.](\d{2}))?|not (?:before|earlier than)\s*(\d{1,2})(?:[:.](\d{2}))?"
                      r"|(\d{1,2})(?:[:.](\d{2}))?\s*(?:-?дан|-?ден)\s*ерте емес", low)
    if not (days and free) and not start:
        return False
    hard = not SOFT.search(low)
    args: dict[str, Any] = {}
    if days and free:
        args["free_days"] = [{"day": d, "hard": hard} for d in days]
    if start:
        hour = next(g for g in start.groups()[::2] if g)
        minutes = next((g for g in start.groups()[1::2] if g), "00")
        args["earliest_start"] = {"time": f"{int(hour):02d}:{minutes}", "hard": hard}
    call("set_preferences", **args)  # with diagnostics, the tool itself offers the concessions
    return True


# Short forms students write that the title keywords (domain/electives.py) do not know.
ALIASES = {"ai_ml": re.compile(r"\b(?:ml|ai)\b|\bии\b", re.I)}


def _elective(ts: TurnState, call, text: str, view) -> None:
    tags = tags_for(text) or [tag for tag, pattern in ALIASES.items() if pattern.search(text)]
    if tags:
        call("set_preferences", interests=tags)
    slot = next((s.code for s in (ts.view or view).slots if not s.choice and not s.skipped), None)
    if slot is None:
        ts.say(t(ts.lang, "help"))
        return
    try:
        ts.ask(questions.build(ts, "choose_elective", slot))
        ts.say(t(ts.lang, "electives_pick", slot=slot))
    except questions.QuestionError:
        ts.say(t(ts.lang, "no_electives", slot=slot))
