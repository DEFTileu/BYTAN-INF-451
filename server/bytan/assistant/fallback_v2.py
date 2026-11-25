"""The keyword router of assistant v2, for turns with no model (spec §8.11).

It picks the same tools the model would and answers from the same ru/en/kk templates the clicks use. It never
decides anything itself: every sentence comes from a tool's result or a template.
"""

from __future__ import annotations

import re
from typing import Any

from bytan.assistant import clicks, questions
from bytan.assistant.runtime import ToolOut, TurnState
from bytan.assistant.templates import S, day_name, join, t
from bytan.assistant.tools_v2 import execute
from bytan.domain.electives import tags_for

CODE = re.compile(r"(?<![A-Za-z0-9])([A-Za-z]{3}\d{3})(?![A-Za-z0-9])")
DAYS = {"mon": r"понедельник|\bпн\b|monday|\bmon\b|дүйсенбі", "tue": r"вторник|\bвт\b|tuesday|\btue\b|сейсенбі",
        "wed": r"сред[ауы]|\bср\b|wednesday|\bwed\b|сәрсенбі", "thu": r"четверг|\bчт\b|thursday|\bthu\b|бейсенбі",
        "fri": r"пятниц|\bпт\b|friday|\bfri\b|жұма", "sat": r"суббот|\bсб\b|saturday|\bsat\b|(?<!\w)сенбі"}
SOFT = re.compile(r"желательно|лучше|по возможности|if possible|prefer|мүмкін болса|жақсы болар", re.I)
# A time wish about one day. The hour group is (h)(:mm)?; Kazakh puts the word after the time.
_T = r"(\d{1,2})(?:[:.](\d{2}))?"
LATEST = [re.compile(rf"(?<!\w)(?:не позже|до|by|(?<!not )before|until|not (?:later|after)(?: than)?)\s*{_T}"),
          re.compile(rf"{_T}(?:-?\w{{1,2}})?\s*дейін")]
EARLIEST = [re.compile(rf"(?<!\w)(?:не раньше|после|not (?:before|earlier than)|(?<!not )after)\s*{_T}"),
            re.compile(rf"{_T}\s*(?:-?дан|-?ден)\s*ерте емес")]
EARLY = re.compile(r"по\s?раньше|(?<!\w)раньше(?!\w)|(?<!\w)earl(?:y|ier)(?!\w)|(?<!\w)ерте(?!\w)")
LATE = re.compile(r"по\s?позже|(?<!\w)позже(?!\w)|(?<!\w)lat(?:e|er)(?!\w)|(?<!\w)кеш(?!\w)")
WHY = re.compile(r"чтобы|что бы|на работу|для работы|потому|so (?:that )?i\b|to (?:go|get|make)|for work|because|\bwork\b|жұмысқа")
CLASSES = re.compile(r"\bпар[аыуе]?\b|занят|\bclasses\b|\blessons?\b|\blectures?\b|лекци|расписан|timetable|сабақ")
INTENTS = [
    ("register", r"зарегистрир|запиши меня|register me|enrol+ me|sign me up|тіркеп бер|тіркей сал"),
    ("undo", r"отмени\s+(?:последнее изменение|последнее действие|последний шаг)|"
             r"верни как|верни назад|\bundo\b|revert|қайтар"),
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

    # The offline router must not turn a negated request into its positive action.
    if _negated_action(low):
        ts.say(t(lang, "help"))
        return

    # The fallback cannot safely execute two different mutation clauses atomically.
    course_edit = re.search(r"\b(?:add|remove|drop|delete)\s+[a-z]{3}\d{3}\b|"
                            r"\b(?:добав\w*|удал\w*|убер\w*)\s+[a-z]{3}\d{3}\b", low)
    preference_edit = _is_preference_request(low)
    if course_edit and preference_edit:
        ts.say(t(lang, "help"))
        return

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
    elif _is_preference_request(low) and _prefs(ts, call, low):
        pass
    elif codes and re.search(r"убери|удали|remove|drop|алып таста", low):
        call("edit_plan", remove=codes[:3])
    elif codes and re.search(r"добав|\badd\b|взять|take|қос\b|қосу", low):
        _add(ts, call, codes[:3])
    elif _prefs(ts, call, low):
        pass
    elif re.search(r"recommend|suggest|посоветуй|рекоменд|ұсын", low):
        _elective(ts, call, text, view, grounded=True)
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


def _prefs(ts: TurnState, call, low: str) -> bool:
    view = ts.view or ts.current_view()
    days = [d for d, p in DAYS.items() if re.search(p, low)]
    free = re.search(r"без пар|без\b|свободн|free|no classes|бос|болмасын", low)
    clear_all = re.search(r"clear all (?:wishes|preferences)|убери все пожелан|очисти все пожелан|барлық қалауды өшір", low)
    if clear_all:
        call("set_preferences", clear=["free_days", "earliest_start", "latest_end", "avoid_instructors",
                                        "prefer_instructors", "interests"], minimize_gaps=False)
        return True

    # Clear one preference field; this is distinct from undoing the previous plan change.
    if re.search(r"(?:убери|сними|отмени) ограничение до\s*\d", low):
        call("set_preferences", clear=["latest_end"])
        return True
    if re.search(r"(?:clear|don't clear|do not clear) earliest start|"
                 r"(?:убери|сними|отмени) (?:ограничение начала|ограничение не раньше|начало не раньше)", low):
        call("set_preferences", clear=["earliest_start"])
        return True
    if re.search(r"отмени ограничение до\s*\d", low):
        call("set_preferences", clear=["latest_end"])
        return True
    if re.search(r"не хочу свободн|не нужен свободн|отмени свободн|отмени пожелание о свободн|"
                 r"don't want (?:a )?free|do not want (?:a )?free|cancel (?:the )?free day", low) and days:
        remaining = [f for f in view.preferences.free_days if f.day not in days]
        if remaining:
            call("set_preferences", free_days=[{"day": f.day, "hard": f.hard} for f in remaining])
        else:
            call("set_preferences", clear=["free_days"])
        return True
    if re.search(r"clear (?:the )?latest end|clear end time", low):
        call("set_preferences", clear=["latest_end"])
        return True

    # An "instead of" phrase replaces the old day; a conjunction adds to saved days.
    replacement = re.search(r"(.+?)\s+(?:вместо|instead of|rather than)\s+(.+)", low)
    if replacement:
        target_days = [d for d, pattern in DAYS.items() if re.search(pattern, replacement.group(1))]
        source_days = [d for d, pattern in DAYS.items() if re.search(pattern, replacement.group(2))]
        bare_day_pair = bool(re.fullmatch(
            r"\s*(?:a |the )?(?:monday|tuesday|wednesday|thursday|friday|saturday|mon|tue|wed|thu|fri|sat)\s+"
            r"(?:instead of|rather than)\s+(?:the )?"
            r"(?:monday|tuesday|wednesday|thursday|friday|saturday|mon|tue|wed|thu|fri|sat)\s*", low))
        class_movement = re.search(r"\bmove classes?\b|перенеси занятия", low)
        if class_movement or len(target_days) != 1 or len(source_days) != 1 or not (free or bare_day_pair):
            ts.say(t(ts.lang, "help"))
            return True

        old_day, new_day = source_days[0], target_days[0]
        preserved = [f for f in view.preferences.free_days if f.day != old_day]
        by_day = {f.day: f.hard for f in preserved}
        source = next((f for f in view.preferences.free_days if f.day == old_day), None)
        explicit_hard = re.search(r"\bmust\b|обязательн|нужно строго", low)
        explicit_soft = SOFT.search(low) or re.search(r"\bprefer(?:ably)?\b|желательно", low)
        by_day[new_day] = True if explicit_hard else False if explicit_soft else (source.hard if source else True)
        call("set_preferences", free_days=[{"day": d, "hard": hard} for d, hard in by_day.items()])
        return True

    if _windows(ts, call, low, bool(free)):
        return True

    start = re.search(r"не раньше\s*(\d{1,2})(?:[:.](\d{2}))?|not (?:before|earlier than)\s*(\d{1,2})(?:[:.](\d{2}))?"
                      r"|(\d{1,2})(?:[:.](\d{2}))?\s*(?:-?дан|-?ден)\s*ерте емес", low)
    add_day = bool(re.search(r"too|also|and\b|тоже|ещё|также|тағы|\badd\b|добав", low))
    if not (days and free) and not start:
        return False
    hard = not SOFT.search(low)
    args: dict[str, Any] = {}
    if days and free:
        by_day = {f.day: f.hard for f in view.preferences.free_days} if add_day else {}
        by_day.update({d: hard for d in days})
        args["free_days"] = [{"day": d, "hard": value} for d, value in by_day.items()]
    if start:
        hour = next(g for g in start.groups()[::2] if g)
        minutes = next((g for g in start.groups()[1::2] if g), "00")
        args["earliest_start"] = {"time": f"{int(hour):02d}:{minutes}", "hard": hard}
    call("set_preferences", **args)  # with diagnostics, the tool itself offers the concessions
    return True


def _bound(patterns: list[re.Pattern], low: str) -> tuple[str | None, str]:
    """The first 'до 14:00' style time among the patterns as HH:MM, with the words it was read from."""
    for pattern in patterns:
        m = pattern.search(low)
        if m and int(m.group(1)) <= 23:
            return f"{int(m.group(1)):02d}:{m.group(2) or '00'}", m.group(0)
    return None, ""


def _windows(ts: TurnState, call, low: str, free: bool) -> bool:
    """A time wish about ONE day is a day window, never a plan-wide time. When the day is missing, or "earlier" may
    mean a deadline or "as early as possible", the router asks instead of guessing."""
    end, end_words = _bound(LATEST, low)
    start, start_words = _bound(EARLIEST, low)
    rest = low
    for words in (end_words, start_words):
        rest = rest.replace(words, " ") if words else rest
    early, late = bool(EARLY.search(rest)), bool(LATE.search(rest))
    days = [d for d, p in DAYS.items() if re.search(p, low)]
    if not (end or start or early or late) or (free and days):  # a free day with a time: the plan-wide path below
        return False
    lang, clarify = ts.lang, lambda title, labels: ts.ask(questions.build(ts, "clarify", None, title, labels))
    if not days:
        tt = (ts.view or ts.current_view()).timetable
        known = tt.metrics.days if tt else []
        if start or not CLASSES.search(low) or len(known) < 2:  # "не раньше 10" alone is the plan-wide start
            return False
        key, time = ("o_win_until", end) if end else ("o_win_early", None) if early else ("o_win_late", None)
        clarify(t(lang, "q_win_day"), [t(lang, key, day=day_name(lang, d).capitalize(), time=time) for d in known[:4]])
        return True
    if (early and late) or (len(days) > 1 and not (end or start) and WHY.search(low)):
        ts.say(t(lang, "help"))
        return True
    if (early or late) and not (end or start) and WHY.search(low):
        day = day_name(lang, days[0]).capitalize()
        clarify(t(lang, "q_win_until", day=day), [t(lang, "o_win_until", day=day, time="12:00"),
                                                  t(lang, "o_win_until", day=day, time="14:00"),
                                                  t(lang, "o_win_early" if early else "o_win_late", day=day)])
        return True
    bounds: dict[str, Any] = {k: v for k, v in (("earliest_start", start), ("latest_end", end)) if v}
    if bounds:
        bounds["hard"] = not SOFT.search(low)
    call("set_preferences", day_windows=[{"day": d, **bounds, **({"bias": "early" if early else "late"} if early or late else {})}
                                         for d in days])
    return True


def _negated_action(low: str) -> bool:
    return bool(re.search(r"\b(?:do not|don't|i do not|i don't)\b.{0,35}\b(?:remove|drop|delete|clear|build|make|create)\b|"
                          r"\b(?:remove|drop|delete|clear|build|make|create)\b.{0,30}\b(?:do not|don't)\b|"
                          r"\bне\s+хочу\s+(?:удалять|удалить|убирать|убрать|очищать|очистить|строить|собирать)\b|"
                          r"\bне\s+(?:удаляй|удали|убирай|убери|очищай|очисти|строй|собирай)\b", low))


def _is_preference_request(low: str) -> bool:
    return bool(re.search(r"free|свободн|без пар|болмасын|не раньше|not (?:before|earlier)|"
                          r"ограничение начала|ограничение не раньше|убери ограничение|отмени ограничение|"
                          r"clear (?:all |earliest|latest|end)|don't clear|do not clear|"
                          r"не хочу свободн|отмени свободн|no classes", low))


# Short forms students write that the title keywords (domain/electives.py) do not know.
ALIASES = {"ai_ml": re.compile(r"\b(?:ml|ai)\b|\bии\b", re.I)}


def _elective(ts: TurnState, call, text: str, view, grounded: bool = False) -> None:
    tags = tags_for(text) or [tag for tag, pattern in ALIASES.items() if pattern.search(text)]
    if tags:
        call("set_preferences", interests=tags)
    slot = next((s.code for s in (ts.view or view).slots if not s.choice and not s.skipped), None)
    if slot is None:
        ts.say(t(ts.lang, "help"))
        return
    try:
        if grounded:
            call("get_elective_options", slot=slot)
        ts.ask(questions.build(ts, "choose_elective", slot))
        ts.say(t(ts.lang, "electives_pick", slot=slot))
    except questions.QuestionError:
        ts.say(t(ts.lang, "no_electives", slot=slot))
