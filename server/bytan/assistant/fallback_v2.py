"""The keyword router of assistant v2, for turns with no model (spec §8.11).

It picks the same tools the model would and answers from the same ru/en/kk templates the clicks use. It never
decides anything itself: every sentence comes from a tool's result or a template.
"""

from __future__ import annotations

import re
from typing import Any

from bytan.assistant import clicks, questions
from bytan.assistant.runtime import ToolOut, TurnState
from bytan.assistant.templates import DAYS_FULL, S, day_name, join, t
from bytan.assistant.tools_v2 import execute
from bytan.domain.electives import tags_for

CODE = re.compile(r"(?<![A-Za-z0-9])([A-Za-z]{3}\d{3})(?![A-Za-z0-9])")
ADD = re.compile(r"добав|\badd\b|взять|take|қос\b|қосу")
REMOVE = re.compile(r"убери|удали|remove|drop|алып таста")
REPLACE = re.compile(r"замени|replace|вместо|ауыстыр")
DAYS = {"mon": r"понедельник|\bпн\b|monday|\bmon\b|дүйсенбі", "tue": r"вторник|\bвт\b|tuesday|\btue\b|сейсенбі",
        "wed": r"сред[ауы]|\bср\b|wednesday|\bwed\b|сәрсенбі", "thu": r"четверг|\bчт\b|thursday|\bthu\b|бейсенбі",
        "fri": r"пятниц|\bпт\b|friday|\bfri\b|жұма", "sat": r"суббот|\bсб\b|saturday|\bsat\b|(?<!\w)сенбі"}
SOFT = re.compile(r"желательно|лучше|по возможности|if possible|if you can|prefer|мүмкін болса|жақсы болар", re.I)
# A time wish about one day. The router is a fallback and works from an allow-list: a clause is acted on only when
# every word of it is one of the phrases below or a plain filler word; anything else (a negation, a question, "после
# обеда", a bare "до 14") leaves the message to the older branches. A missed phrase is fine, a wrong limit is not.
_T = r"(\d{1,2})(?:[:.](\d{2}))?(?:\s*((?:час\w*\s+)?(?:дня|вечера|утра|ночи)|[ap]\.?m\b))?"
END_PHRASES = [re.compile(rf"(?<!\w)(?:не позже|не позднее|не дольше|no later than|not later than|by)\s*{_T}"),
               re.compile(rf"(?<!\w)к\s*{_T}\s+(?:закончить|освободиться)")]
START_PHRASES = [re.compile(rf"(?<!\w)(?:не раньше|not earlier than|no earlier than)\s*{_T}"),
                 re.compile(rf"(?<!\w){_T}-?(?:дан|ден|нан|нен|тан|тен)\s+ерте емес")]
BIAS_EARLY = re.compile(r"(?<!\w)(?:по\s?раньше|как можно раньше|as early as possible|earl(?:y|ier)|мүмкін болғанша ерте)(?!\w)")
BIAS_LATE = re.compile(r"(?<!\w)(?:по\s?позже|как можно позже|as late as possible|lat(?:e|er)|мүмкін болғанша кеш)(?!\w)")
# What may stand in a clause besides the wish itself.
FILLER = frozenset("""в во на и а но же on in at and but the a i i'd i'm like want please my make мне хочу хочется хотел
    хотела бы можно пожалуйста сделай поставь пусть давай let's""".split())
# A softener is a whole phrase, taken out of the clause before its words are checked: "if" or "can" alone is no filler.
SOFTENER = re.compile(r"(?<!\w)(?:желательно|лучше|по возможности|if possible|if you can|prefer(?:ably)?|would like|"
                      r"мүмкін болса|жақсы болар)(?!\w)")
PREPOSITIONS = frozenset("в во на и а но on in at and but the a".split())
EVERY_DAY = frozenset("""пары пар пара занятия занятий заканчивались заканчивались закончились заканчивать чтобы classes
    lessons end finish to all every day days каждый день все дни""".split())
START_WORDS = frozenset("set earliest first start starts begin begins начало начинаются начинались начинать сабақ сабақтар".split())
# A question or a request to look something up is no wish: nothing is stored.
READ_ONLY = re.compile(r"\?|какие|какой|какая|какое|\b(?:which|what|see|find|check|show)\b|можно ли|посмотр|"
                       r"узна|найт|найд|покаж|тексер|қандай")
CLEAR_LATEST_END = re.compile(r"clear (?:the )?latest end|clear end time")
BARE_BOUND = re.compile(r"\b(?:до|после|before|after|until|by)\s*\d|\d(?:-\w+)?\s+дейін")
PREF_VERB = re.compile(r"хочу|хотел|сделай|поставь|пусть|можно|лучше|желательно|нужно|надо|давай|пожалуйста|"
                       r"\bwant|\bmake\b|\bset\b|\bprefer|would like|\bplease\b|қалаймын|керек")
BACKWARD = re.compile(r"покаж|показать|верни|вернуть|как было|как раньше|назад|\bshow\b|\bdisplay\b|\brevert\b|\brestore\b|"
                      r"\breset\b|\bundo\b|\bback\b|раньше (?:был|было|была|были)|(?:был|было|была|были) раньше|\bused to\b|"
                      r"\bpreviously\b")
WHY = re.compile(r"чтобы|что бы|на работу|для работы|потому|so (?:that )?i\b|to (?:go|get|make)|for work|because|жұмысқа")
CLASSES = re.compile(r"\bпар[аыуе]?\b|занят|\bclasses\b|\blessons?\b|\blectures?\b|лекци|расписан|timetable|сабақ")
CONTRAST = re.compile(r"(?<!\w)(?:а|но|but)(?!\w)")
DELIM = re.compile(r"[;,]|(?<!\w)(?:а|но|и|and|but)(?!\w)")
# The old plan-wide start ("не раньше 10", no day named).
OLD_START = [*START_PHRASES, re.compile(rf"(?<!\w)not before\s*{_T}")]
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
    preference_edit = _is_preference_request(low)
    course_edit = codes and (any(p.search(low) for p in (ADD, REMOVE, REPLACE)) or re.search(r"\bdelete\b|убер|убра", low))
    if course_edit and READ_ONLY.search(low):
        _course(ts, call("get_course", code=codes[0]), codes[0])
        return
    if course_edit and (preference_edit or _has_time_wish(low)):
        restate_wishes(ts)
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
    elif codes and REPLACE.search(low) and len(codes) >= 2:
        slot = next((s.code for s in view.slots if s.choice == codes[0]), None)
        if slot:
            call("edit_plan", electives=[{"slot": slot, "code": codes[1]}])
        else:
            ts.say(t(lang, "r_not_in_plan", ref=codes[0]))
    elif preference_edit and _prefs(ts, call, low):
        pass
    elif codes and REMOVE.search(low):
        call("edit_plan", remove=codes[:3])
    elif codes and ADD.search(low):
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
    if READ_ONLY.search(low):
        return False
    view = ts.view or ts.current_view()
    days = [d for d, p in DAYS.items() if re.search(p, low)]
    free = re.search(r"без пар|без\b|свободн|free|no classes|бос|болмасын", low)
    clear_all = re.search(r"clear all (?:wishes|preferences)|убери все пожелан|очисти все пожелан|барлық қалауды өшір", low)
    if clear_all:
        call("set_preferences", clear=["free_days", "earliest_start", "latest_end", "day_windows", "avoid_instructors",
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
    if CLEAR_LATEST_END.search(low):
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

    start = None
    if days and free:
        # Keep the legacy "Friday free, not before 10" combination only when its start clause has no weekday.
        clauses = re.split(r"[,;]", low)
        if _has_time_wish(low):
            timed = [c for c in clauses if _has_time_wish(c)]
            if len(timed) != 1 or _days_in(timed[0]) or not (start := _old_start(timed[0])):
                return False
    elif not days:
        start = _old_start(low)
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
        args["earliest_start"] = {"time": start, "hard": hard}
    call("set_preferences", **args)  # with diagnostics, the tool itself offers the concessions
    return True


def _clock(low: str, m: re.Match) -> str | None:
    """The HH:MM a number means, or None when it is not a time of day a student plans classes around: a bare number
    counts only with nothing counted after it ("3 пар", "2 окон", "3 часов" are no times), "2 часов дня" is 14:00,
    "12 am" and "12 ночи" are midnight, and nothing before 07:00 or after 22:00 is ever stored."""
    hour, digits, suffix = int(m.group(1)), m.group(2), m.group(3)
    minutes = int(digits or 0)
    if minutes >= 60 or re.match(r"\d|:|\.\d", low[m.end():]):
        return None
    if suffix:
        if not 1 <= hour <= 12 or suffix.endswith("ночи") or (
                hour == 12 and (suffix.endswith(("вечера", "утра")) or suffix.startswith("a"))):
            return None
        if hour < 12 and (suffix.endswith(("дня", "вечера")) or suffix.startswith("p")):
            hour += 12
    elif digits is None and UNIT_SOON.match(low[m.end():]):
        return None
    return f"{hour:02d}:{minutes:02d}" if 7 * 60 <= hour * 60 + minutes <= 22 * 60 else None


_UNIT = (r"(?:пар\w*|окон|окн\w*|занят\w*|час\w*|ч\b|лекц\w*|штук\w*|шт\b|урок\w*|раз\w*|дн\w*|недел\w*|числ\w*|"
         r"кредит\w*|кр\b|мин\w*|lessons?|classes|class|gaps?|hours?|hrs?|h\b|times?|days?|windows?|breaks?|credits?|"
         r"min\w*|сабақ\w*|сағат\w*|рет\w*)")
UNIT_SOON = re.compile(rf"^[\s\-хx]*{_UNIT}")


def _old_start(low: str) -> str | None:
    rest, starts = _consume(SOFTENER.sub(" ", low), OLD_START, "earliest_start")
    words = re.findall(r"[\w']+", rest)
    return starts[0] if len(starts) == 1 and all(w in FILLER | EVERY_DAY | START_WORDS for w in words) else None


def _has_time_wish(low: str) -> bool:
    return any(p.search(low) for p in (*END_PHRASES, *OLD_START, BIAS_EARLY, BIAS_LATE, BARE_BOUND))


def restate_wishes(ts: TurnState) -> bool:
    ts.say(t(ts.lang, "q_win_restate"))
    return True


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


def _consume(text: str, patterns: list[re.Pattern], key: str) -> tuple[str, list[str]]:
    """Take the phrases out of the text. A time that is no time, or an end earlier than 12:00, stays in the text, so its
    words stop the clause."""
    found: list[str] = []
    for pattern in patterns:
        def take(m: re.Match, seen: str = text) -> str:
            if key in ("early", "late"):
                found.append(key)
                return " "
            time = _clock(seen, m)
            if time is None or (key == "latest_end" and time < "12:00"):
                return m.group(0)
            found.append(time)
            return " "

        text = pattern.sub(take, text)
    return text, found


def _clause(text: str, extra: frozenset[str] = frozenset()) -> dict[str, Any]:
    """What one clause wishes, if every word of it is the wish or a filler word (`clean`); `bare` when it is only day
    names with prepositions and conjunctions."""
    spec_end = min((m.end() for p in (*END_PHRASES, *START_PHRASES, BIAS_EARLY, BIAS_LATE) if (m := p.search(text))), default=0)
    reason = WHY.search(text, spec_end) if spec_end else None
    ambiguous_reason = bool(reason and (_days_in(text[reason.end():]) or _has_time_wish(text[reason.end():])))
    if reason and not ambiguous_reason:
        text = text[:reason.start()]
    days = _days_in(text)
    text = SOFTENER.sub(" ", text)
    text, ends = _consume(text, END_PHRASES, "latest_end")
    text, starts = _consume(text, START_PHRASES, "earliest_start")
    text, early = _consume(text, [BIAS_EARLY], "early")
    text, late = _consume(text, [BIAS_LATE], "late")
    for pattern in DAYS.values():
        text = re.sub(rf"(?:{pattern})\w*", " ", text)  # the stem and its ending: "пятницу", "среду"
    words = re.findall(r"[\w']+", text)
    return {"days": days, "latest_end": ends, "earliest_start": starts, "bias": early + late, "why": bool(reason),
            "ambiguous_reason": ambiguous_reason,
            "clean": all(w in FILLER | extra for w in words), "bare": all(w in PREPOSITIONS for w in words)}


def _label(call, low: str) -> bool:
    """The router's own card labels ("Понедельник: до 14:00") come back as a click, whole and exactly as offered."""
    rest = re.sub(r"^the student chose:\s*", "", low).strip()
    for lang in S:
        for day, name in DAYS_FULL[lang].items():
            for key, spec in (("o_win_until", "latest_end"), ("o_win_from", "earliest_start"),
                              ("o_win_early", "early"), ("o_win_late", "late")):
                pattern = re.escape(S[lang][key].format(day=name.capitalize(), time="timeslot").casefold())
                m = re.fullmatch(pattern.replace("timeslot", r"([0-2]\d:[0-5]\d)"), rest)
                if m:
                    if spec in ("early", "late"):
                        call("set_preferences", day_windows=[{"day": day, "bias": spec}])
                    elif ("12:00" if spec == "latest_end" else "07:00") <= m.group(1) <= "22:00":
                        call("set_preferences", day_windows=[{"day": day, spec: m.group(1), "hard": True}])
                    return True
    return False


def _windows(ts: TurnState, call, low: str, free: bool) -> bool:
    """A time wish about ONE day is a day window, never a plan-wide time. Each time belongs to the day of its own
    clause. When a time cannot be bound to one day, or "earlier" may mean a deadline or "as early as possible", the
    router asks instead of guessing; anything the allow-list does not name goes back to the older branches."""
    low = low.replace("’", "'")
    if _label(call, low):
        return True
    all_days = _days_in(low)
    if (free and all_days) or BACKWARD.search(low) or CODE.search(low):
        return False
    clauses = [(lo, hi, _clause(low[lo:hi], frozenset() if all_days else EVERY_DAY)) for lo, hi in _segments(low)]
    clauses = [c for c in clauses if low[c[0]:c[1]].strip()]
    if any(c["ambiguous_reason"] for _, _, c in clauses):
        return restate_wishes(ts)
    specs = [c for c in clauses if c[2]["latest_end"] or c[2]["earliest_start"] or c[2]["bias"]]
    if not specs or not all(c[2]["clean"] or c[2]["bare"] for c in clauses):
        return False
    if any(len(v) > 1 for _, _, c in clauses for k, v in c.items() if k in ("latest_end", "earliest_start", "bias")) \
            or any({"early", "late"} <= set(c["bias"]) for _, _, c in clauses):
        return False
    bounded = any(c["latest_end"] or c["earliest_start"] for _, _, c in specs)
    # "лучше" softens a bound only when it is plain which bound it softens: one clause, no bias beside it.
    if SOFT.search(low) and bounded and (len(specs) > 1 or any(c["bias"] for _, _, c in specs)):
        return restate_wishes(ts)
    if not all_days:
        return _every_day(ts, call, low, specs[0][2])
    lang = ts.lang
    pending: list[str] = []
    plan: dict[str, dict[str, str]] = {}
    for i, (lo, hi, c) in enumerate(clauses):
        if not (c["latest_end"] or c["earliest_start"] or c["bias"]):
            if not c["bare"]:  # a day with a wish word of its own that this router does not read
                return False
            if i + 1 < len(clauses) and CONTRAST.search(low[hi:clauses[i + 1][0]]):  # "в пятницу, а в понедельник…"
                return False
            pending += c["days"]
            continue
        if pending and bounded and SOFT.search(low):
            return restate_wishes(ts)
        targets = list(dict.fromkeys([*pending, *c["days"]]))
        pending = []
        if len(c["days"]) != 1:  # a button can carry only one wish, with its default hardness
            if len(specs) > 1 or (bounded and SOFT.search(low)):
                return restate_wishes(ts)
            return _ask_day(ts, c, targets or all_days)
        if c["bias"] and not (c["latest_end"] or c["earliest_start"]) and c["why"]:
            if len(specs) > 1 or len(all_days) != 1 or len(targets) != 1 or SOFT.search(low):
                return restate_wishes(ts)
            day = day_name(lang, targets[0]).capitalize()
            ts.ask(questions.build(ts, "clarify", None, t(lang, "q_win_until", day=day), [
                t(lang, "o_win_until", day=day, time="12:00"), t(lang, "o_win_until", day=day, time="14:00"),
                t(lang, "o_win_early" if c["bias"] == ["early"] else "o_win_late", day=day)]))
            return True
        for day in targets:
            have = plan.setdefault(day, {})
            for key in ("latest_end", "earliest_start", "bias"):
                if c[key] and have.setdefault(key, c[key][0]) != c[key][0]:  # the same day told two different things
                    return False
    if pending or not plan:  # a day named with no wish of its own and nothing after it to share one
        return False
    hard = not SOFT.search(low)
    call("set_preferences", day_windows=[
        {"day": d, **{k: v for k, v in spec.items() if k != "bias"},
         **({"hard": hard} if spec.keys() & {"latest_end", "earliest_start"} else {}),
         **({"bias": spec["bias"]} if "bias" in spec else {})} for d, spec in plan.items()])
    return True


def _ask_day(ts: TurnState, c: dict[str, Any], days: list[str]) -> bool:
    """A time (or "earlier") that no single day owns: ask which of the days it is for, one option per day."""
    lang = ts.lang
    if len(days) < 2 or sum(bool(c[k]) for k in ("latest_end", "earliest_start", "bias")) > 1:
        return False
    if len(days) > 4:
        return restate_wishes(ts)
    if c["latest_end"]:
        key, time = "o_win_until", c["latest_end"][0]
    elif c["earliest_start"]:
        key, time = "o_win_from", c["earliest_start"][0]
    else:
        key, time = ("o_win_early" if c["bias"] == ["early"] else "o_win_late"), None
    ts.ask(questions.build(ts, "clarify", None, t(lang, "q_win_day"),
                           [t(lang, key, day=day_name(lang, d).capitalize(), time=time) for d in days]))
    return True


def _every_day(ts: TurnState, call, low: str, c: dict[str, Any]) -> bool:
    """No day named. "хочу чтобы пары заканчивались не позже 14:00" is for every day: the plan-wide end. A start time is
    the older branch's; "пораньше" alone asks which day. All of it only with a verb of wanting and talk of classes."""
    if c["earliest_start"] or not PREF_VERB.search(low) or not CLASSES.search(low):
        return False
    if c["latest_end"] and not c["bias"]:
        call("set_preferences", latest_end={"time": c["latest_end"][0], "hard": not SOFT.search(low)})
        return True
    tt = (ts.view or ts.current_view()).timetable
    if c["bias"] and not c["latest_end"]:
        return _ask_day(ts, c, list(tt.metrics.days) if tt else [])
    return False


def _negated_action(low: str) -> bool:
    return bool(re.search(r"\b(?:do not|don't|i do not|i don't)\b.{0,35}\b(?:remove|drop|delete|clear|build|make|create)\b|"
                          r"\b(?:remove|drop|delete|clear|build|make|create)\b.{0,30}\b(?:do not|don't)\b|"
                          r"\bне\s+хочу\s+(?:удалять|удалить|убирать|убрать|очищать|очистить|строить|собирать)\b|"
                          r"\bне\s+(?:удаляй|удали|убирай|убери|очищай|очисти|строй|собирай)\b", low))


def _is_preference_request(low: str) -> bool:
    return bool(CLEAR_LATEST_END.search(low) or re.search(r"free|свободн|без пар|болмасын|не раньше|not (?:before|earlier)|"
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
