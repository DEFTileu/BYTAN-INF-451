"""The fact check for streamed model text (spec §8.9).

`Facts` is what this turn's server data says: courses with credits and verdicts, sections with meeting times and
seats. It is filled from the plan view and from tool results, never from the prompt. `check` tests one sentence
against it; `SentenceSplitter` cuts the stream into sentences so each is checked before the student sees it.

What it catches: course and section codes that no server data knows, times and weekdays that are not the
section's, credits and seats that are not the course's or section's, and an "available" or "locked" verdict that
disagrees with the course's status. What it cannot catch: claims without codes or numbers ("an easy course").
`claims_change` finds a sentence that reports a plan change as done; the gate stops it when the turn changed nothing.

A code is known when the plan view, a tool result or the student's own message names it, whatever the surrounding
words say (`absorb`, `absorb_text`).
"""

from __future__ import annotations

import re
from collections import Counter
from dataclasses import dataclass, field

from bytan.schemas import Course, CourseSections, PlanPreferences, PlanView

Verdict = str  # open | locked | unknown | neutral
STATUS_VERDICT = {"available": "open", "provisional": "open", "retake": "open", "locked": "locked",
                  "prereq_unknown": "unknown", "no_sections": "neutral", "registered": "neutral"}
STATE = "state"  # the plan view the turn started from: no tool produced it, so it never earns a card


@dataclass
class CourseFact:
    code: str
    title: str = ""
    credits: int | None = None
    verdict: Verdict = "neutral"
    missing: list[tuple[str, str]] = field(default_factory=list)  # (code, title) of the prerequisites not passed
    sources: set[str] = field(default_factory=set)


@dataclass
class SectionFact:
    id: str
    course: str
    meetings: set[tuple[str, str, str]] = field(default_factory=set)  # (weekday, start, end)
    seats: int | None = None
    sources: set[str] = field(default_factory=set)


class Facts:
    def __init__(self) -> None:
        self.courses: dict[str, CourseFact] = {}
        self.sections: dict[str, SectionFact] = {}
        self.known: set[str] = set()  # codes a tool named without giving facts (a refused 'INF999')
        self.times: dict[str, set[str]] = {}
        self.preferences = PlanPreferences()
        self.timetable_bounds: dict[str | None, dict[str, str]] = {}
        self.credit_numbers: dict[int, set[str]] = {}
        self.slot_credits: dict[str, int] = {}
        self.plan_credits: int | None = None
        self.seat_numbers: dict[int, set[str]] = {}

    # ---------- filling ----------

    def course(self, code: str, source: str, *, title: str | None = None, credits: int | None = None,
               verdict: Verdict | None = None, missing: list[tuple[str, str]] | None = None) -> CourseFact:
        fact = self.courses.setdefault(code, CourseFact(code))
        fact.sources.add(source)
        fact.title = title or fact.title
        if credits is not None:
            fact.credits = credits
            self.credit_numbers.setdefault(credits, set()).add(source)
        if verdict:
            fact.verdict = verdict
        if missing is not None:
            fact.missing = missing
        return fact

    def section(self, sid: str, course: str, source: str, meetings: list[tuple[str, str, str]] | None = None,
                seats: int | None = None) -> SectionFact:
        fact = self.sections.setdefault(sid, SectionFact(sid, course))
        fact.sources.add(source)
        for m in meetings or []:
            fact.meetings.add(m)
            self.times.setdefault(m[1], set()).add(source)
            self.times.setdefault(m[2], set()).add(source)
        if seats is not None:
            fact.seats = seats
            self.seat_numbers.setdefault(seats, set()).add(source)
        return fact

    def name(self, token: str, source: str) -> None:
        """A code (or slot) a tool result mentioned, e.g. the ref of a refused operation."""
        self.known.add(token.upper())

    def absorb(self, data: object) -> None:
        """Every course, slot and section code a structure holds, at any depth. Only a value (or key) that is
        nothing but code tokens counts, so a title or a message that merely mentions a code teaches nothing."""
        stack = [data]
        while stack:
            node = stack.pop()
            if isinstance(node, dict):
                for key, value in node.items():
                    self._token(key)
                    stack.append(value)
            elif isinstance(node, (list, tuple, set)):
                stack.extend(node)
            else:
                self._token(node)

    def _token(self, value: object) -> None:
        if isinstance(value, str) and len(value) < 120:
            parts = [p for p in re.split(r"[,;\s]+", value) if p]
            if parts and all(CODE_TOKEN.match(p) for p in parts):
                self.known.update(re.sub(r"[#@]\d+$", "", p).upper() for p in parts)

    def absorb_text(self, text: str) -> None:
        """The codes the student typed: the answer may repeat them (it still needs facts for anything it adds)."""
        self.known.update(m.code for m in mentions(text))

    def time(self, hhmm: str | None, source: str) -> None:
        if hhmm:
            self.times.setdefault(hhmm, set()).add(source)

    def credits(self, n: int | None, source: str) -> None:
        if n is not None:
            self.credit_numbers.setdefault(n, set()).add(source)

    def seats(self, n: int | None, source: str) -> None:
        if n is not None:
            self.seat_numbers.setdefault(n, set()).add(source)

    def course_data(self, course: Course, source: str, verdict: Verdict | None = None) -> None:
        """A course and all its sections, as the data source has them."""
        self.course(course.code, source, title=course.title, credits=course.credits, verdict=verdict)
        for s in course.sections:
            self.section(s.id, course.code, source, [(sl.weekday, sl.start, sl.end) for sl in s.slots], s.seats_left)

    def course_sections(self, found: CourseSections, source: str) -> None:
        """A course's title and every section of the combinations the portal accepts."""
        self.course(found.code, source, title=found.title)
        for b in found.bundles:
            for s in b.sections:
                self.section(s.id, s.course_code, source, [(sl.weekday, sl.start, sl.end) for sl in s.slots], s.seats_left)

    def view(self, view: PlanView, courses: dict[str, Course], source: str = STATE) -> None:
        """Everything a plan view shows, plus the sections of its courses straight from the data."""
        for c in view.courses:
            self.course(c.code, source, title=c.title, credits=c.credits, verdict=STATUS_VERDICT.get(c.status, "neutral"),
                        missing=[(m.code, m.title) for m in c.missing] or None)
            if c.code in courses:
                self.course_data(courses[c.code], source, STATUS_VERDICT.get(c.status, "neutral"))
        for c in view.candidates:
            self.course(c.code, source, title=c.title, credits=c.credits)
        for c in view.excluded:
            self.course(c.code, source, title=c.title, credits=c.credits)
        for slot in view.slots:
            self.known.add(slot.code.upper())
            self.slot_credits[slot.code.upper()] = slot.credits
            self.credits(slot.credits, source)
            if slot.choice:
                self.known.add(slot.choice)
        for tt in [view.timetable, *(a for a in view.alternatives)]:
            if tt is None:
                continue
            for m in tt.meetings:
                self.section(m.section_id, m.course_code, source, [(m.weekday, m.start, m.end)])
        if view.timetable:
            self.time(view.timetable.metrics.earliest_start, source)
            self.time(view.timetable.metrics.latest_end, source)
        self.preferences = view.preferences
        self.timetable_bounds = {}
        for m in view.timetable.meetings if view.timetable else []:
            for day in (None, m.weekday):
                bounds = self.timetable_bounds.setdefault(day, {"earliest_start": m.start, "latest_end": m.end})
                bounds["earliest_start"] = min(bounds["earliest_start"], m.start)
                bounds["latest_end"] = max(bounds["latest_end"], m.end)
        self.credits(view.credits, source)
        self.credits(view.credit_limit, source)
        self.plan_credits = view.credits
        self.absorb(view.model_dump(mode="json"))
        for r in (view.final.rows if view.final else []):
            self.section(r.section_id, r.course_code, source, [(sl.weekday, sl.start, sl.end) for sl in r.slots],
                         r.seats_left)
            for b in r.backups:
                self.seats(b.seats_left, source)
        for code, ids in view.registered.items():
            for sid in ids:
                self.section(sid, code, source)
        for i in view.issues:
            if i.ref:
                self.known.add(i.ref.upper())

    # ---------- lookups ----------

    def days_of(self, code: str) -> set[str]:
        return {m[0] for s in self._sections_of(code) for m in s.meetings}

    def times_of(self, code: str) -> set[str]:
        return {t for s in self._sections_of(code) for m in s.meetings for t in (m[1], m[2])}

    def seats_of(self, code: str) -> set[int]:
        """Seats a statement about `code` may name: a section's own, and for a course also the sum over its sections."""
        seats = [s.seats for s in self._sections_of(code) if s.seats is not None]
        return set(seats) | ({sum(seats)} if code not in self.sections and seats else set())

    def _sections_of(self, code: str) -> list[SectionFact]:
        if code in self.sections:
            return [self.sections[code]]
        return [s for s in self.sections.values() if s.course == code]

    def seat_totals(self) -> set[int]:
        totals: dict[str, int] = {}
        for s in self.sections.values():
            if s.seats is not None:
                totals[s.course] = totals.get(s.course, 0) + s.seats
        return set(totals.values())

    def course_of(self, code: str) -> str:
        return self.sections[code].course if code in self.sections else code

    def knows(self, code: str) -> bool:
        return code in self.courses or code in self.sections or code in self.known


# ---------- the sentence stream ----------

_END = re.compile(r"[.!?…]+(?=\s)|\n+")


class SentenceSplitter:
    """Cuts streamed text at '. ! ?' followed by whitespace, and at a newline. A dot with nothing after it yet may
    still be a decimal point ("10." then "30"), so it waits for the next character (or for `flush`)."""

    def __init__(self) -> None:
        self.buffer = ""

    def feed(self, text: str) -> list[str]:
        self.buffer += text
        out, start = [], 0
        for m in _END.finditer(self.buffer):
            # The whitespace after the mark stays with the sentence, so the deltas rejoin to the original text.
            end = m.end()
            while end < len(self.buffer) and self.buffer[end].isspace():
                end += 1
            out.append(self.buffer[start:end])
            start = end
        self.buffer = self.buffer[start:]
        return [s for s in out if s.strip()]

    def flush(self) -> list[str]:
        rest, self.buffer = self.buffer, ""
        return [rest] if rest.strip() else []


# ---------- tokens ----------

SECTION_RE = re.compile(r"(?<![A-Za-z0-9])([A-Za-z]{3}\d{3}-\d{2}[NPLnpl])(?![A-Za-z0-9])")
COURSE_RE = re.compile(r"(?<![A-Za-z0-9-])([A-Za-z]{3}(?:\d{3}|\dXX|\dxx))(?![A-Za-z0-9])")
CODE_TOKEN = re.compile(r"^[A-Za-z]{3}(?:\d{3}|\dXX|\dxx)(?:-\d{2}[NPLnpl])?(?:[#@]\d{1,2})?$")
TIME_RE = re.compile(r"(?<![\d:])([01]?\d|2[0-3]):([0-5]\d)(?![\d:])")
CREDIT_RE = re.compile(r"(\d+)\s*(?:кр(?![а-яё])|кредит\w*|credits?\b|cr\b)", re.I)
SEAT_RE = re.compile(r"(\d+)\s*(?:мест\w*|орын\w*|seats?\b)", re.I)
# "no seats" and "full" claim zero seats for the section they sit next to.
NO_SEATS_RE = re.compile(r"нет\s+мест|мест\s+нет|мест\s+не\s+осталось|no\s+seats|no\s+places|орын\s+жоқ|заполнен\w*|переполнен\w*|\bis\s+full\b|\bfull\b", re.I)

DAY_STEMS = {
    "mon": r"понедельник\w*|пн\b|monday|mon\b|дүйсенбі\w*",
    "tue": r"вторник\w*|вт\b|tuesday|tue\b|сейсенбі\w*",
    "wed": r"сред(?:а|у|ы|е|ой)\b|ср\b|wednesday|wed\b|сәрсенбі\w*",
    "thu": r"четверг\w*|чт\b|thursday|thu\b|бейсенбі\w*",
    "fri": r"пятниц\w*|пт\b|friday|fri\b|жұма\w*",
    "sat": r"суббот\w*|сб\b|saturday|sat\b|(?<!\w)сенбі\w*",
}
DAY_RES = [(day, re.compile(rf"(?<!\w)(?:{stems})", re.I)) for day, stems in DAY_STEMS.items()]
TIME_START_PREFIX = re.compile(r"(?:\b(?:not|no)\s+(?:before|earlier\s+than)|\bне\s+раньше|\b(?:start|начало)\s*>=|"
                               r"\bearliest\s+start(?:\s+is)?\s*[:=]?)\s*$", re.I)
TIME_END_PREFIX = re.compile(r"(?:\b(?:by|until|до)|\b(?:not|no)\s+(?:after|later\s+than)|\bне\s+(?:позже|позднее)|"
                             r"\bno\s+classes\s+after|\b(?:end|конец)\s*<=|"
                             r"\b(?:deadline|cutoff|latest\s+end)(?:\s+(?:is(?:\s+at)?|at|of))?\s*[:=]?)\s*$", re.I)
TIME_START_SUFFIX = re.compile(r"^(?:-(?:дан|ден|нан|нен|тан|тен))?\s+ерте емес\b", re.I)
TIME_END_SUFFIX = r"-(?:ға|ге|қа|ке)\s+дейін\b"
TIME_END_SUFFIX_RE = re.compile(rf"^(?:{TIME_END_SUFFIX}|-(?:дан|ден|нан|нен|тан|тен)\s+кеш емес\b)", re.I)
WINDOW_ALL_DAYS = re.compile(r"\b(?:each|every|all)\s+(?:week)?days?\b|\bdaily\b|кажд\w+\s+день|"
                             r"(?:все|по всем)\s+дн\w+|күн\s+сайын|әр\s+күн\w*|барлық\s+күн\w*", re.I)
WINDOW_HARD = re.compile(r"\b(?:hard|firm|strict|required|mandatory|must|guaranteed)\b|"
                         r"обязательн\w*|строг\w*|ж[её]стк\w*|қатаң|міндетті|керек|тиіс", re.I)
WINDOW_SOFT = re.compile(r"\b(?:soft|preferably|prefer|preferred|preference|if possible|flexible|wish only)\b|"
                         r"желательн\w*|по возможности|пожелани\w*|мягк\w*|мүмкін болса|қалау\w*|жақсы", re.I)
WINDOW_RULE = re.compile(r"\b(?:deadline|cutoff|constraint|limit)\b|ограничени\w*|шектеу", re.I)
WINDOW_JOIN = {"and", "и", "және"}
WINDOW_SEPARATOR = re.compile(r"[,;.!?](?!\d)|\s+(?:and|и|және)\s+(?=[^,;]*\d:\d{2})", re.I)
WEEKDAY_ITEM = rf"\s*(?:(?:on|в|во)\s+)?(?:{'|'.join(DAY_STEMS.values())})\s*"
WEEKDAY_LIST = re.compile(rf"{WEEKDAY_ITEM}(?:,{WEEKDAY_ITEM})*", re.I)
# A day named as free ("пятница свободна", "no classes on Friday") is about the free day, not a section's day.
DAY_FREE_BEFORE = re.compile(r"(?<!\w)(?:без|не|кроме|no|not|free|except|бос|жоқ)\W+(?:\w+\W+){0,1}$", re.I)
DAY_FREE_AFTER = re.compile(r"^\W*(?:свободн|free|бос|нет\s+пар|no\s+classes|без\s+пар)", re.I)
DAY_ASSERTED_FREE = re.compile(
    r"^\s*(?:[:—]\s*)?(?:is\s+(?:now\s+)?|(?:теперь|больше|уже|енді)\s+)?"
    r"(?:свобод(?:на|ен|но)\b|free\b|бос\b|нет\s+(?:пар|занятий)\b|has\s+no\s+classes?\b|сабақ\s+жоқ\b)"
    r"(?!\s+(?:не|not|емес))", re.I)
NO_CLASSES_BEFORE_DAY = re.compile(r"\b(?:no\s+classes?\s+on|нет\s+(?:пар|занятий)\s+в)\s*$", re.I)
FREE_DAY_HYPOTHETICAL = re.compile(
    r"\b(?:if|wish|prefer|want|requested|could|should|если|пожелани\w*|хоч\w*|можно|желательно|егер|қалау\w*)\b",
    re.I)
FREE_DAY_CONDITIONAL_TAIL = re.compile(r"^\s*(?:if|если|егер)\b", re.I)
SECTION_ALL_PREFS = re.compile(
    r"^\s*[*_`]*\s*(?:(?:has\s+no\s+(?:clashes|conflicts)|does\s+not\s+overlap)\s+and\s+)?"
    r"(?:(?:satisfies|meets|respects)\s+all\s+(?:(?:your|the|saved)\s+)*preferences\b"
    r"|соответствует\s+всем\s+(?:(?:вашим|твоим|сохранённым)\s+)*пожеланиям\b)", re.I)

HEDGE_BEFORE = re.compile(r"(?<!\w)(?:почти|almost|nearly|not|не|жартылай)\W*$", re.I)

# Verdict words are the predicate of a course ("INF451 доступен", "можно взять INF361"), not any word of the
# family: "доступность", "доступные секции", "нельзя собрать", "open slots" and "seats available" say nothing about it.
NEGATIVE_RE = re.compile(
    r"недоступ(?:ен|на|но|ны)(?![а-яё])|не\s+доступ(?:ен|на|но|ны)(?![а-яё])|заблокирова\w*|"
    r"(?:нельзя|не\s+(?:могу|можно|получится))\s+(?:взять|добавить|брать|записаться|выбрать)|"
    r"(?:взять|добавить|брать|выбрать)\s+нельзя|не\s+открыт\w*|"
    r"unavailable|(?:is|are)(?:\s+not|n(?:'|’)?t)\s+(?:yet\s+)?(?:available|eligible|open)\b|"
    r"not\s+(?:yet\s+)?(?:available|eligible)|ineligible|\blocked\b|\bblocked\b|"
    r"cannot\s+(?:be\s+)?(?:taken|added|take|add)|can(?:'|’)?t\s+(?:take|add)|"
    r"қолжетімсіз\w*|қолжетімді\s+емес|жабық|алуға\s+болмайды", re.I)
POSITIVE_RE = re.compile(
    r"доступ(?:ен|на|но|ны)(?![а-яё])(?!\s+\d)|можно\s+(?:взять|добавить|брать|записаться)|"
    r"(?:взять|добавить|брать)\s+можно|открыт(?:а|о|ы)?(?![а-яё])|"
    r"\bavailable\b(?!\s+(?:sections?|seats?|slots?|options?|times?))|\beligible\b|"
    r"(?:you\s+)?can\s+(?:be\s+)?(?:taken|added|take|add)\b|(?:is|are|now|currently)\s+open\b|"
    r"қолжетімді(?!\s+емес)(?!лік)|алуға\s+болады|ашық", re.I)
CONDITIONAL_RE = re.compile(r"станет|будет|будут|если|когда|после|пока\b|как\s+только|\bif\b|\bonce\b|\bwill\b|\bwould\b|"
                            r"\bopens\b|\bafter\b|\buntil\b|\bunless\b|егер|болса|кейін", re.I)
# A question or an honest "I cannot confirm" is not a claim. A course whose prerequisites BYTAN cannot read has no
# verdict to state, so it may only be talked about in these terms.
QUESTION_RE = re.compile(r"(?<!\w)ли(?!\w)|\bwhether\b|(?<!\w)(?:ма|ме|ба|бе|па|пе)(?!\w)\s*\?", re.I)
HEDGE_RE = re.compile(r"подтверд|провер|не\s+знаю|неизвестн|не\s+уверен|не\s+ясно|не\s+могу\s+(?:сказать|определить|узнать)|"
                      r"точно\s+сказать|\bconfirm|\bverif|not\s+sure|\bunsure|\bunknown|(?:can(?:'|’)?t|cannot)\s+tell|"
                      r"растай|анықтай|білмеймін|белгісіз|тексер|\?", re.I)
# A comma, "and", a plus or an equals sign closes the clause; so does a word that makes a number a total.
BIND_STOP = re.compile(r"[,;=+]|[.!?](?:\s|$)|\s(?:и|а|но|and|but|мен|бен|және|ал)\s|всего|итого|вместе|total|together|altogether|барлығы|жалпы", re.I)
TIME_STOP = re.compile(BIND_STOP.pattern + r"|не\s+раньше|не\s+позже|раньше|позже|до\b|после|not\s+(?:before|earlier|later|after)|"
                       r"before|after|earlier|later|until|ерте|кеш", re.I)
# A contrast starts a new clause for a verdict: "INF451 opens later, but INF361 is available".
CONTRAST_RE = re.compile(r";|\s(?:а|но|but|however|while|whereas|ал|бірақ)\s", re.I)
BIND_REACH = 40


@dataclass(frozen=True)
class Mention:
    code: str  # uppercased section id or course code
    start: int
    end: int
    section: bool


@dataclass
class Violation:
    kind: str  # code | time | weekday | credits | seats | verdict
    token: str  # the code or number, never the sentence


@dataclass
class Checked:
    violations: list[Violation] = field(default_factory=list)
    sources: Counter = field(default_factory=Counter)  # tool-call tokens of the facts the sentence leans on
    locked: list[str] = field(default_factory=list)  # locked course codes the sentence mentions

    @property
    def ok(self) -> bool:
        return not self.violations


def mentions(text: str) -> list[Mention]:
    found = [Mention(m.group(1).upper(), m.start(1), m.end(1), True) for m in SECTION_RE.finditer(text)]
    spans = [(m.start, m.end) for m in found]
    for m in COURSE_RE.finditer(text):
        if not any(a < m.end(1) and m.start(1) < b for a, b in spans):
            found.append(Mention(m.group(1).upper(), m.start(1), m.end(1), False))
    return sorted(found, key=lambda m: m.start)


def _bind(text: str, ms: list[Mention], start: int, end: int, stop: re.Pattern = BIND_STOP) -> Mention | None:
    """The mention a number, time or day belongs to: the nearest before it, else the nearest after it, when
    nothing that closes a clause stands between them."""
    before = [m for m in ms if m.end <= start]
    if before:
        m = before[-1]
        gap = text[m.end:start]
        if len(gap) <= BIND_REACH and not stop.search(gap):
            return m
    after = [m for m in ms if m.start >= end]
    if after:
        m = after[0]
        gap = text[end:m.start]
        if len(gap) <= BIND_REACH and not stop.search(gap):
            return m
    return None


# What may stand between a code and "4 кр" for the two to belong together: its title and punctuation, nothing else.
JOIN_GAP = re.compile(r"^[\s,:;—–\-()·«»\"“”]*$")


def _adjacent(text: str, ms: list[Mention], start: int, facts: Facts) -> Mention | None:
    before = [m for m in ms if m.end <= start]
    if not before:
        return None
    m = before[-1]
    gap = text[m.end:start]
    title = facts.courses[facts.course_of(m.code)].title if facts.course_of(m.code) in facts.courses else ""
    if title and gap.strip().casefold().startswith(title.casefold()):
        gap = gap.strip()[len(title):]
    return m if JOIN_GAP.match(gap) else None


def _sum_of(facts: Facts, ms: list[Mention]) -> int | None:
    """"INF361 and INF351: 9 cr in total": a total over the courses a sentence names is the model's sum, not a guess."""
    courses = {facts.course_of(m.code) for m in ms}
    credits = [facts.courses[c].credits for c in courses if c in facts.courses]
    return sum(credits) if len(courses) > 1 and None not in credits and len(credits) == len(courses) else None


def _bound_of(before: str, after: str) -> str | None:
    if TIME_START_PREFIX.search(before) or TIME_START_SUFFIX.search(after):
        return "earliest_start"
    if TIME_END_PREFIX.search(before) or TIME_END_SUFFIX_RE.search(after):
        return "latest_end"
    return None


def _window_supported(facts: Facts, clause: str, weekdays: set[str], bound: str, hhmm: str) -> bool:
    prefs = facts.preferences
    hard, soft = bool(WINDOW_HARD.search(clause)), bool(WINDOW_SOFT.search(clause))
    universal = bool(WINDOW_ALL_DAYS.search(clause))
    days = set(DAY_STEMS) if universal else weekdays or {None}
    plan_wide = getattr(prefs, bound)
    windows = {w.day: w for w in prefs.day_windows}
    actual_time = not (hard or soft or universal or WINDOW_RULE.search(clause))
    if actual_time and not (weekdays or windows or prefs.earliest_start or prefs.latest_end):
        return hhmm in facts.times  # ordinary unscoped timetable text keeps the generic time check
    for day in days:
        window = windows.get(day)
        if window and (value := getattr(window, bound)):
            saved = (value, window.hard)
        else:
            saved = (plan_wide.time, plan_wide.hard) if plan_wide else (None, None)
        if saved[0] == hhmm and (not hard or saved[1]) and (not soft or not saved[1]):
            continue
        if actual_time and facts.timetable_bounds.get(day, {}).get(bound) == hhmm:
            continue
        return False
    return True


def _time_clauses(sentence: str) -> list[tuple[int, int, set[str]]]:
    """Keep grouped weekdays together but bind separate timed clauses to their own days."""
    start, scoped, clauses = 0, set(), []
    for mark in [*WINDOW_SEPARATOR.finditer(sentence), None]:
        end = mark.start() if mark else len(sentence)
        clause = sentence[start:end]
        timed = TIME_RE.search(clause)
        if mark and not timed:
            if mark.group().strip().casefold() in WINDOW_JOIN or (mark.group() == "," and WEEKDAY_LIST.fullmatch(clause)):
                continue
        if timed:
            days = {day for day, pattern in DAY_RES if pattern.search(clause)}
            gap = sentence[clauses[-1][1]:start] if clauses else ""
            if days or gap.strip().casefold() not in WINDOW_JOIN:
                scoped = days
            clauses.append((start, end, scoped))
        start = mark.end() if mark else end
    return clauses


def check(sentence: str, facts: Facts) -> Checked:
    result = Checked()
    ms = mentions(sentence)
    bad = result.violations

    def bind(start: int, end: int, stop: re.Pattern = BIND_STOP) -> Mention | None:
        owner = _bind(sentence, ms, start, end, stop)
        return owner if owner and facts.knows(owner.code) else None  # an unknown code is reported once, as a code

    def lean(code: str) -> None:
        owner = facts.course_of(code)
        for token in (facts.sections[code].sources if code in facts.sections else set()) | (
                facts.courses[owner].sources if owner in facts.courses else set()):
            if token != STATE:
                result.sources[token] += 1

    for m in ms:
        if not facts.knows(m.code):
            bad.append(Violation("code", m.code))
        else:
            lean(m.code)
            if m.section and SECTION_ALL_PREFS.match(sentence[m.end:]):
                bad.append(Violation("preference_fit", m.code))
        if facts.course_of(m.code) in facts.courses and facts.courses[facts.course_of(m.code)].verdict == "locked" \
                and facts.course_of(m.code) not in result.locked:
            result.locked.append(facts.course_of(m.code))

    for start, end, days in _time_clauses(sentence):
        clause = sentence[start:end]
        for t in TIME_RE.finditer(clause):
            hhmm = f"{int(t.group(1)):02d}:{t.group(2)}"
            owner = bind(start + t.start(), start + t.end(), TIME_STOP)
            bound = _bound_of(clause[:t.start()], clause[t.end():])
            if owner:
                supported = hhmm in facts.times_of(owner.code)
            elif bound:
                supported = _window_supported(facts, clause, days, bound, hhmm)
            else:
                supported = hhmm in facts.times
            if not supported:
                bad.append(Violation("time", hhmm))

    for day, pattern in DAY_RES:
        for d in pattern.finditer(sentence):
            if day in facts.timetable_bounds:
                before = re.split(r"[,;.!?]", sentence[:d.start()])[-1]
                after = re.split(r"[,;.!?]", sentence[d.end():], maxsplit=1)[0]
                direct = DAY_ASSERTED_FREE.match(after)
                conditional = direct and FREE_DAY_CONDITIONAL_TAIL.match(after[direct.end():])
                if (direct or NO_CLASSES_BEFORE_DAY.search(before)) and "?" not in sentence \
                        and not conditional and not FREE_DAY_HYPOTHETICAL.search(before):
                    bad.append(Violation("free_day", day))
                    continue
            if DAY_FREE_BEFORE.search(sentence[:d.start()]) or DAY_FREE_AFTER.search(sentence[d.end():]):
                continue
            owner = bind(d.start(), d.end())
            if owner and day not in facts.days_of(owner.code):
                bad.append(Violation("weekday", day))

    for n in CREDIT_RE.finditer(sentence):
        value = int(n.group(1))
        owner = _adjacent(sentence, ms, n.start(), facts)
        if owner and owner.code in facts.slot_credits and facts.course_of(owner.code) not in facts.courses:
            expected = facts.slot_credits[owner.code]
        elif owner:
            fact = facts.courses.get(facts.course_of(owner.code))
            expected = fact.credits if fact else None
        if owner and expected == value:
            continue
        # A number that is not next to a code, or is next to the wrong one in a list ("INF351, INF352: 14 кр"),
        # may still be the plan total, the sum of the courses named, or any credit number the data holds.
        totals = {facts.plan_credits, _sum_of(facts, ms)} if len(ms) > 1 else set()
        if owner and value not in totals:
            bad.append(Violation("credits", str(value)))
        elif not owner and value not in facts.credit_numbers and value != _sum_of(facts, ms):
            bad.append(Violation("credits", str(value)))
        elif not owner:
            for token in facts.credit_numbers.get(value, ()):
                if token != STATE:
                    result.sources[token] += 1

    for n in SEAT_RE.finditer(sentence):
        value = int(n.group(1))
        owner = bind(n.start(), n.end())
        if owner:
            if value not in facts.seats_of(owner.code):
                bad.append(Violation("seats", str(value)))
        elif value not in facts.seat_numbers and value not in facts.seat_totals():
            bad.append(Violation("seats", str(value)))
    for n in NO_SEATS_RE.finditer(sentence):
        if HEDGE_BEFORE.search(sentence[:n.start()]):
            continue  # "almost full" is not "no seats"
        owner = bind(n.start(), n.end())
        if owner and owner.section and 0 not in facts.seats_of(owner.code):
            bad.append(Violation("seats", "0"))

    bad.extend(_verdicts(sentence, ms, facts))
    return result


VERDICT_REACH = 80


def _verdicts(sentence: str, ms: list[Mention], facts: Facts) -> list[Violation]:
    """An eligibility claim is a verdict word in the predicate of a course (not a section) of the same clause."""
    negatives = [(m.start(), m.end(), False) for m in NEGATIVE_RE.finditer(sentence)]
    positives = [(m.start(), m.end(), True) for m in POSITIVE_RE.finditer(sentence)
                 if not any(a <= m.start() < b for a, b, _ in negatives)]
    words = sorted(negatives + positives)
    courses = [m for m in ms if not m.section]
    found, previous = [], 0
    for index, (start, end, positive) in enumerate(words):
        clause = previous
        for contrast in CONTRAST_RE.finditer(sentence, previous, start):
            clause = contrast.end()
        if CONDITIONAL_RE.search(sentence[clause:start]) or CONDITIONAL_RE.search(sentence[start:end]):
            previous = end
            continue
        owners = [m for m in courses if clause <= m.start < start and start - m.end <= VERDICT_REACH]
        if not owners:
            upto = words[index + 1][0] if index + 1 < len(words) else len(sentence)
            owners = [m for m in courses if end <= m.start < upto and m.start - end <= VERDICT_REACH]
        for m in owners:
            fact = facts.courses.get(facts.course_of(m.code))
            if fact is None or fact.verdict == "neutral" or QUESTION_RE.search(sentence):
                continue
            if fact.verdict == "unknown":
                if not HEDGE_RE.search(sentence):
                    found.append(Violation("verdict", fact.code))
            elif (fact.verdict == "open") != positive:
                found.append(Violation("verdict", fact.code))
        previous = end
    return found


# ---------- a change reported as done ----------

# Past tense of a plan edit, first person or impersonal: "откатил", "убрала", "I removed", "Undid", "қостым".
# shortcut: verbs only, no participles ("INF271 убран" also describes the plan as it stands); widen it if evals show misses.
_DONE_RU = (r"(?:добави|убра|удали|откати|верну|отмени|замени|поменя|измени|постави|сня|сдвину|исключи|очисти|"
            r"освободи|пересобра|закрепи|открепи)л(?:а|и)?|перен[её]с(?:ла|ли)?")
_DONE_EN = r"added|removed|dropped|deleted|undid|undone|reverted|restored|replaced|swapped|changed|moved|cleared|freed|pinned|unpinned"
_DONE_KK = r"қостым|алып\s+тастадым|өшірдім|қайтардым|болдырмадым|ауыстырдым|өзгерттім|қойдым|тазаладым|босаттым|бекіттім"
CLAIM_RE = re.compile(rf"(?<!\w)(?:{_DONE_RU}|{_DONE_KK})(?!\w)|\bI(?:\s+have|['’]ve)?(?:\s+just)?\s+(?:{_DONE_EN}|put|set)\b|"
                      rf"^\W*(?:done\W+)?(?:{_DONE_EN})\b|\b(?:has|have)\s+been\s+(?:{_DONE_EN})\b", re.I)
# A question, or a word that puts the change in an earlier turn.
NOT_NOW_RE = re.compile(r"\?|(?<!\w)(?:уже|ранее|раньше|прежде|до\s+этого|в\s+прошл\w*|already|earlier|before|previously|"
                        r"last\s+time|бұрын|әлдеқашан|алдыңғы)(?!\w)", re.I)
# Right before the verb: "не добавил", "я бы добавил", "чтобы я добавил", "if I added"; right after: "добавил бы".
CLAIM_NOT_BEFORE = re.compile(r"(?<!\w)(?:не|ни|бы|чтобы|чтоб|если|if|once|when|unless|егер)\s+(?:\w+\s+)?$", re.I)
CLAIM_NOT_AFTER = re.compile(r"^\s+(?:бы|nothing)(?!\w)", re.I)
YOU_RE = re.compile(r"(?<!\w)(?:ты|вы|you|сен|сіз)(?!\w)", re.I)  # anywhere in the clause: "Ты добавил X и убрал Y"


def claims_change(sentence: str) -> bool:
    """The sentence reports a change to the plan as done. The gate lets it through only when this turn changed the plan."""
    if NOT_NOW_RE.search(sentence):
        return False
    for m in CLAIM_RE.finditer(sentence):
        before = sentence[:m.start()]
        clause = re.split(r"[,;:—–]", before)[-1]
        if not (CLAIM_NOT_BEFORE.search(before) or CLAIM_NOT_AFTER.match(sentence[m.end():]) or YOU_RE.search(clause)):
            return True
    return False
