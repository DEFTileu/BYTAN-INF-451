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
# A time wish about one day. The router is a fallback: it acts only on explicit patterns and leaves the rest to the
# older branches or asks. Kazakh puts the word after the time, with a case ending ("10-нан ерте емес", "14:00-ге дейін").
_T = r"(\d{1,2})(?:[:.](\d{2}))?"
LATEST = [re.compile(rf"(?<!\w)(?:не позже|до|by|(?<!not )before|until|not (?:later|after)(?: than)?)\s*{_T}"),
          re.compile(rf"{_T}(?:-?\w{{1,3}})?\s*дейін")]
EARLIEST_STRICT = [re.compile(rf"(?<!\w)(?:не раньше|not (?:before|earlier than))\s*{_T}"),
                   re.compile(rf"{_T}(?:-?\w{{1,3}})?\s*ерте емес")]
EARLIEST = [*EARLIEST_STRICT, re.compile(rf"(?<!\w)(?:после|(?<!not )after)\s*{_T}")]
EARLY = re.compile(r"по\s?раньше|(?<!\w)раньше(?!\w)|(?<!\w)earl(?:y|ier)(?!\w)|(?<!\w)ерте(?!\w)(?!\s+емес)")
LATE = re.compile(r"по\s?позже|(?<!\w)позже(?!\w)|(?<!\w)lat(?:e|er)(?!\w)|(?<!\w)кеш(?!\w)(?!\s+емес)")
# "не раньше", "not too early", "как раньше", "from earlier": a negated or backward-looking word is no wish for a bias.
NOT_A_BIAS = re.compile(r"(?<!\w)(?:не|ни|not|no|never|без|как|from|than|чем)\s+(?:(?:too|слишком|так)\s+)?$")
# A number is an hour only when nothing counts or measures with it: "до 3 пар", "до 2 окон", "в 2 часа" are not times.
_UNIT = (r"(?:пар\w*|окон|окн\w*|занят\w*|час\w*|ч\b|лекц\w*|штук\w*|шт\b|урок\w*|раз\w*|дн\w*|недел\w*|числ\w*|"
         r"кредит\w*|кр\b|мин\w*|lessons?|classes|class|gaps?|hours?|hrs?|h\b|times?|days?|windows?|breaks?|credits?|"
         r"min\w*|сабақ\w*|сағат\w*|рет\w*)")
UNIT_SOON = re.compile(rf"^[\s\-хx]*{_UNIT}")
DAYPART = re.compile(r"^\s*(?:час\w*\s+)?(дня|вечера|утра|ночи)")
MERIDIEM = re.compile(r"^\s*([ap])\.?m\b")
PREF_VERB = re.compile(r"хочу|хотел|сделай|поставь|пусть|можно|лучше|желательно|нужно|надо|давай|пожалуйста|"
                       r"\bwant|\bmake\b|\bset\b|\bprefer|would like|\bplease\b|қалаймын|керек")
BACKWARD = re.compile(r"покаж|показать|верни|вернуть|как было|как раньше|назад|\bshow\b|\bdisplay\b|\brevert\b|\brestore\b|"
                      r"\breset\b|\bundo\b|\bback\b|раньше (?:был|было|была|были)|(?:был|было|была|были) раньше|\bused to\b|"
                      r"\bpreviously\b")
WHY = re.compile(r"чтобы|что бы|на работу|для работы|потому|so (?:that )?i\b|to (?:go|get|make)|for work|because|\bwork\b|жұмысқа")
CLASSES = re.compile(r"\bпар[аыуе]?\b|занят|\bclasses\b|\blessons?\b|\blectures?\b|лекци|расписан|timetable|сабақ")
DELIM = re.compile(r"[;,]|(?<!\w)(?:а|но|и|and|but)(?!\w)")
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

    start = next(iter(_bounds(low, EARLIEST_STRICT)), None)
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
        args["earliest_start"] = {"time": start[2], "hard": hard}
    call("set_preferences", **args)  # with diagnostics, the tool itself offers the concessions
    return True


def _clock(low: str, m: re.Match) -> str | None:
    """The HH:MM a bound's number means, or None when it is not a time of day a student plans classes around: a bare
    number counts only as an hour 7-21 with nothing counted after it ("2 часа дня" is 14:00, "3 пар" is no time),
    and nothing before 07:00 or after 22:00 is ever stored."""
    hour, minutes, tail = int(m.group(1)), m.group(2), low[m.end():]
    if minutes is None:
        part, meridiem = DAYPART.match(tail), MERIDIEM.match(tail)
        if part:
            if part.group(1) == "ночи":
                return None
            hour += 12 if part.group(1) in ("дня", "вечера") and hour < 12 else 0
        elif meridiem:
            hour += 12 if meridiem.group(1) == "p" and hour < 12 else 0
        elif UNIT_SOON.match(tail):
            return None
    return f"{hour:02d}:{minutes or '00'}" if 7 * 60 <= hour * 60 + int(minutes or 0) <= 22 * 60 else None


def _bounds(low: str, patterns: list[re.Pattern]) -> list[tuple[int, str, str]]:
    """Every time bound the patterns read, as (position, key, HH:MM), left to right."""
    found = []
    for key, family in (("latest_end", LATEST), ("earliest_start", EARLIEST)):
        for pattern in family:
            if pattern in patterns:
                found += [(m.start(), key, time) for m in pattern.finditer(low) if (time := _clock(low, m))]
    return sorted(found)


def _biases(low: str) -> list[tuple[int, str]]:
    return sorted((m.start(), key) for key, pattern in (("early", EARLY), ("late", LATE)) for m in pattern.finditer(low)
                  if not NOT_A_BIAS.search(low[:m.start()]))


def _days_in(text: str) -> list[str]:
    """The weekdays a text names, in the order they appear."""
    return list(dict.fromkeys(d for _, d in sorted((m.start(), d) for d, p in DAYS.items() for m in re.finditer(p, text))))


def _segments(low: str) -> list[tuple[int, int]]:
    """The clauses of the message, as spans. A comma, "и", "а", "но", "and" or "but" starts a new clause only when
    a day name follows before the next separator, so "пн и ср не позже 16 и не раньше 10" is two clauses."""
    marks = list(DELIM.finditer(low))
    cuts = [m for i, m in enumerate(marks)
            if _days_in(low[m.end():marks[i + 1].start() if i + 1 < len(marks) else len(low)])]
    edges = [0, *[x for m in cuts for x in m.span()], len(low)]
    return list(zip(edges[::2], edges[1::2]))


def _windows(ts: TurnState, call, low: str, free: bool) -> bool:
    """A time wish about ONE day is a day window, never a plan-wide time. Each time belongs to the day of its own
    clause. When a time cannot be bound to one day, or "earlier" may mean a deadline or "as early as possible", the
    router asks instead of guessing; anything it does not read plainly goes back to the older branches."""
    ends, starts, biases = _bounds(low, LATEST), _bounds(low, EARLIEST), _biases(low)
    all_days = _days_in(low)
    if not (ends or starts or biases) or (free and all_days) or BACKWARD.search(low):
        return False
    lang = ts.lang
    if not all_days:
        return _every_day(ts, call, low, ends, starts, biases)
    pending: list[str] = []
    plan: dict[str, dict[str, str]] = {}
    for lo, hi in _segments(low):
        days = _days_in(low[lo:hi])
        seg = {"latest_end": [b[2] for b in ends if lo <= b[0] < hi], "earliest_start": [b[2] for b in starts if lo <= b[0] < hi],
               "bias": [b[1] for b in biases if lo <= b[0] < hi]}
        if not any(seg.values()):
            pending += days  # a day named on its own shares the wish of the next clause: "в понедельник и среду до 16"
            continue
        if any(len(v) > 1 for v in seg.values()) or {"early", "late"} <= set(seg["bias"]):
            ts.say(t(lang, "help"))
            return True
        targets = list(dict.fromkeys([*pending, *days]))
        pending = []
        if len(days) != 1:  # no day in the clause, or several with no way to tell which one the time is for
            return _ask_day(ts, low, seg, targets or all_days)
        if seg["bias"] and not (seg["latest_end"] or seg["earliest_start"]) and WHY.search(low[lo:hi]):
            if len(targets) != 1:
                ts.say(t(lang, "help"))
                return True
            day = day_name(lang, targets[0]).capitalize()
            ts.ask(questions.build(ts, "clarify", None, t(lang, "q_win_until", day=day), [
                t(lang, "o_win_until", day=day, time="12:00"), t(lang, "o_win_until", day=day, time="14:00"),
                t(lang, "o_win_early" if seg["bias"] == ["early"] else "o_win_late", day=day)]))
            return True
        for day in targets:
            have = plan.setdefault(day, {})
            for key, values in (("latest_end", seg["latest_end"]), ("earliest_start", seg["earliest_start"]), ("bias", seg["bias"])):
                if values and have.setdefault(key, values[0]) != values[0]:  # the same day told two different things
                    ts.say(t(lang, "help"))
                    return True
    if not plan:
        return False
    hard = not SOFT.search(low)
    call("set_preferences", day_windows=[
        {"day": d, **{k: v for k, v in spec.items() if k != "bias"}, **({"hard": hard} if spec.keys() & {"latest_end", "earliest_start"} else {}),
         **({"bias": spec["bias"]} if "bias" in spec else {})} for d, spec in plan.items()])
    return True


def _ask_day(ts: TurnState, low: str, seg: dict[str, list[str]], days: list[str]) -> bool:
    """A time (or "earlier") that no single day owns: ask which of the days it is for, one option per day."""
    lang = ts.lang
    if len(days) < 2:
        ts.say(t(lang, "help"))
        return True
    if seg["latest_end"]:
        key, time = "o_win_until", seg["latest_end"][0]
    elif seg["earliest_start"]:
        key, time = "o_win_from", seg["earliest_start"][0]
    else:
        key, time = ("o_win_early" if seg["bias"] == ["early"] else "o_win_late"), None
    ts.ask(questions.build(ts, "clarify", None, t(lang, "q_win_day"),
                           [t(lang, key, day=day_name(lang, d).capitalize(), time=time) for d in days[:4]]))
    return True


def _every_day(ts: TurnState, call, low: str, ends: list, starts: list, biases: list) -> bool:
    """No day named. "хочу чтобы пары заканчивались до 14:00" is for every day: the plan-wide end. A start time is the
    older branch's; "пораньше" alone asks which day. All of it only with a verb of wanting and talk of classes."""
    if starts or not PREF_VERB.search(low) or not CLASSES.search(low):
        return False
    if ends and not biases:
        call("set_preferences", latest_end={"time": ends[0][2], "hard": not SOFT.search(low)})
        return True
    tt = (ts.view or ts.current_view()).timetable
    if biases and not ends:
        return _ask_day(ts, low, {"latest_end": [], "earliest_start": [], "bias": [biases[0][1]]}, list(tt.metrics.days) if tt else [])
    return False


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
