"""The student's own live data, read from SDU Platform's read-only `data:read` API through the stored token.

Ported from backend/app/repositories/sdu_platform/{repository,http,cache}.py and
backend/app/repositories/sdu/{sections,transcript}.py. With sdu_platform this is the only code that knows
SDU's response shapes: everything else gets bytan.schemas Course/Section and bytan.catalog Student.
Only GET requests are made. A token never appears in a log line or an error message.
"""

from __future__ import annotations

import logging
import re
from collections import OrderedDict
from concurrent.futures import Future, ThreadPoolExecutor
from copy import deepcopy
from dataclasses import dataclass
from threading import Lock
from time import monotonic
from typing import Any, Callable
from urllib.parse import quote, unquote, urlencode

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from bytan import sdu_platform
from bytan.catalog import Catalog, Student
from bytan.config import settings
from bytan.curriculum_data import CurriculumData
from bytan.db import SduSession, now
from bytan.domain.plan import slot_keys
from bytan.domain.term import is_open_row
from bytan.schemas import Course, CurriculumRow, ElectiveOption, Section, Slot
from bytan.sdu_crypto import SessionCipher
from bytan.security import AuthContext, cleared_cookie_headers, fail, revoke_session

logger = logging.getLogger(__name__)
_TIMEOUT = httpx.Timeout(20.0, connect=10.0)
_CONCRETE_CODE = re.compile(r"^[A-Za-z]+[0-9]+$")  # "INF3XX" is an unchosen elective slot, not a course
_KINDS = {"N": "lecture", "P": "practice", "L": "lab"}
_DAYS = ["mon", "tue", "wed", "thu", "fri", "sat"]
_NAMED_DAYS = {**dict.fromkeys(("пн", "mon"), 0), **dict.fromkeys(("вт", "tue"), 1),
               **dict.fromkeys(("ср", "wed"), 2), **dict.fromkeys(("чт", "thu"), 3),
               **dict.fromkeys(("пт", "fri"), 4), **dict.fromkeys(("сб", "sat"), 5)}
# The portal's raw SCHEDULE: "1.19:30,1.20:30" — weekday number (1 = Monday) and the start of one lesson.
_PORTAL_SLOT = re.compile(r"^(\d)\.(\d{1,2}):(\d{2})$")
_NAMED_SLOT = re.compile(r"^(\S+)\s+(\d{1,2}):(\d{2})\s*[-–—]\s*(\d{1,2}):(\d{2})$")
_LESSON, _BREAK = 50, 10  # minutes
_NO_SCHEDULE = {"", "-", "–", "—"}


class _Rejected(Exception):
    """SDU answered 401/403: the stored token is dead."""


class _Unavailable(Exception):
    """SDU is unreachable or answered something unreadable."""


# ---------- cache ----------

_refresher = ThreadPoolExecutor(max_workers=4, thread_name_prefix="sdu-refresh")


class SwrCache:
    """Bounded process-local stale-while-revalidate cache with single-flight loads. Hits are copies.

    An entry is fresh for `fresh` seconds, then served stale for `stale` more seconds while one background
    refresh runs; older than that it is loaded synchronously. Misses on one key share one load; other keys
    never wait for it. Least recently used entries go first once `max_entries` is exceeded.
    """

    def __init__(self, kind: str, max_entries: int, clock: Callable[[], float] = monotonic,
                 executor: Any = None, log_keys: bool = False, drop_on_reject: bool = False):
        self._kind = kind
        self._max_entries = max_entries
        self._clock = clock
        self._executor = executor or _refresher
        self._log_keys = log_keys  # a personal key is a session id: never logged
        self._drop_on_reject = drop_on_reject
        self._entries: OrderedDict[str, tuple[float, Any]] = OrderedDict()
        self._flights: dict[str, Future] = {}
        self._refreshing: set[str] = set()
        self._generation = 0  # bumped by drop/clear so a load that began before it cannot resurrect the entry
        self._lock = Lock()

    def get(self, key: str, fresh: float, stale: float, load: Callable[[], Any]) -> Any:
        if fresh <= 0:
            return load()
        while True:
            refresh = False
            with self._lock:
                now_ = self._clock()
                hit = self._entries.get(key)
                if hit is not None and now_ - hit[0] >= fresh + stale:
                    del self._entries[key]
                    hit = None
                gen = self._generation
                if hit is not None:
                    self._entries.move_to_end(key)
                    refresh = now_ - hit[0] >= fresh and key not in self._refreshing
                    if refresh:
                        self._refreshing.add(key)
                else:
                    flight = self._flights.get(key)
                    leader = flight is None
                    if leader:
                        flight = self._flights[key] = Future()
            if hit is not None:
                if refresh:
                    self._executor.submit(self._refresh, key, load, gen)
                return deepcopy(hit[1])
            if leader:
                try:
                    value = load()
                    self._store(key, value, gen)
                except BaseException as exc:
                    self._end_flight(key)  # before waking waiters, so a retrying waiter becomes the next leader
                    flight.set_exception(exc)
                    raise
                self._end_flight(key)
                flight.set_result(value)
                return deepcopy(value)
            try:
                return deepcopy(flight.result())
            except _Rejected:
                continue  # the leader's token was dead; this caller's own token may not be

    def _end_flight(self, key: str) -> None:
        with self._lock:
            self._flights.pop(key, None)

    def _store(self, key: str, value: Any, gen: int) -> None:
        with self._lock:
            if gen != self._generation:
                return
            self._entries[key] = (self._clock(), value)
            self._entries.move_to_end(key)
            while len(self._entries) > self._max_entries:
                self._entries.popitem(last=False)

    def _refresh(self, key: str, load: Callable[[], Any], gen: int) -> None:
        try:
            self._store(key, load(), gen)
        except _Rejected:
            # Not ours to end the session: the next synchronous request meets the 401 itself.
            if self._drop_on_reject:
                with self._lock:
                    self._entries.pop(key, None)
        except Exception as exc:  # the stale value stays; only the kind, the course code and the error class are logged
            logger.warning("SDU %s refresh failed (%s): %s", self._kind, key if self._log_keys else "-",
                           type(exc).__name__)
        finally:
            with self._lock:
                self._refreshing.discard(key)

    def drop(self, key: str) -> None:
        with self._lock:
            self._entries.pop(key, None)
            self._generation += 1

    def drop_prefix(self, prefix: str) -> None:
        with self._lock:
            for key in [k for k in self._entries if k.startswith(prefix)]:
                del self._entries[key]
            self._generation += 1

    def clear(self) -> None:
        with self._lock:
            self._entries.clear()
            self._generation += 1


# Personal data (course list, transcript, profile) per SDU session; sections per course code for everyone.
personal_cache = SwrCache("personal", settings().sdu_personal_cache_max, drop_on_reject=True)
sections_cache = SwrCache("sections", settings().sdu_sections_cache_max, log_keys=True)


def _mono() -> float:
    return monotonic()


class _ForcedLog:
    """The last result force-refreshed past every cache, per SDU session and request. It is what the rate limits
    answer from: inside the window the same result is handed out again instead of asking SDU once more."""

    def __init__(self, max_entries: int):
        self._max_entries = max_entries
        self._entries: OrderedDict[tuple, tuple[float, Any]] = OrderedDict()
        self._lock = Lock()

    def recent(self, key: tuple, window: float) -> Any | None:
        with self._lock:
            hit = self._entries.get(key)
            if hit is None or _mono() - hit[0] >= window:
                return None
            self._entries.move_to_end(key)
            return deepcopy(hit[1])

    def put(self, key: tuple, value: Any) -> None:
        with self._lock:
            self._entries[key] = (_mono(), deepcopy(value))
            self._entries.move_to_end(key)
            while len(self._entries) > self._max_entries:
                self._entries.popitem(last=False)

    def forget(self, session_id: str) -> None:
        with self._lock:
            for key in [k for k in self._entries if k[1] == session_id]:
                del self._entries[key]

    def clear(self) -> None:
        with self._lock:
            self._entries.clear()


_forced = _ForcedLog(2048)
_SECTIONS_FORCE_WINDOW = 60  # seconds, per course, per session (spec 5.1)
_LIST_FORCE_WINDOW = 15 * 60  # seconds, per session


def clear_caches() -> None:
    personal_cache.clear()
    sections_cache.clear()
    _forced.clear()


# ---------- HTTP ----------

class _Forbidden(_Unavailable):
    """A request outside the read-only allowlist was refused before it was sent."""


# BYTAN only ever reads (invariant 6). Every request, whatever built its path, is checked against this.
_ALLOWED_PREFIXES = ("/api/student-courses", "/api/sdu/profile", "/api/courses/sections/", "/api/courses/electives/")


def _check_allowed(method: str, path: str) -> None:
    decoded = unquote(path)
    under_prefix = any(decoded == p or decoded.startswith(p if p.endswith("/") else p + "/")
                       for p in _ALLOWED_PREFIXES)
    # An encoded slash or dot, a query or a fragment in the path could climb out of the prefix server-side.
    smuggled = re.search(r"[?#\\]|%(?:2e|2f|5c)", path, re.I) or any(
        part in ("", ".", "..") for part in decoded.split("/")[1:])
    if method != "GET" or not under_prefix or smuggled:
        raise _Forbidden("Blocked a request outside the read-only SDU allowlist.")


def _get(path: str, token: str, missing_ok: bool = False, params: dict[str, str] | None = None) -> Any:
    """A bearer-authenticated GET. `missing_ok` turns a 404/422 ("no such course this term") into None."""
    _check_allowed("GET", path)
    try:
        with httpx.Client(base_url=sdu_platform.base_url(), timeout=_TIMEOUT, follow_redirects=False,
                          transport=sdu_platform.transport) as client:
            response = client.get(path, params=params, headers={"Authorization": f"Bearer {token}"})
    except (httpx.HTTPError, httpx.InvalidURL):
        raise _Unavailable("SDU Platform is unreachable right now.") from None
    if response.status_code in (401, 403):
        raise _Rejected
    if missing_ok and response.status_code in (404, 422):
        return None
    if response.status_code != 200:
        raise _Unavailable(f"SDU Platform answered {response.status_code} for {path}.")
    try:
        return response.json()
    except ValueError:
        raise _Unavailable("SDU Platform answered with an unreadable body.") from None


# ---------- mapping ----------

def normalize_code(raw: str) -> str:
    """"css 105" -> "CSS105": the portal's codes carry a space, ours never do and the catalog looks up upper-case."""
    return raw.replace(" ", "").upper()


def _clock(minutes: int) -> str:
    return f"{minutes // 60:02d}:{minutes % 60:02d}"


def _minutes(hours: str, mins: str, token: str) -> int:
    h, m = int(hours), int(mins)
    if h > 23 or m > 59:
        raise ValueError(f"invalid time in schedule token {token!r}")
    return h * 60 + m


def parse_schedule(schedule: Any) -> list[Slot]:
    """"1.19:30,1.20:30" or "Чт 14:30–15:20; Чт 15:30–16:20" -> slots; back-to-back lessons become one slot
    (the demo catalog's convention). "-" or empty -> []. A token that cannot be read raises ValueError."""
    text = (schedule if isinstance(schedule, str) else "").strip()
    if text in _NO_SCHEDULE:
        return []
    spans: list[tuple[int, int, int]] = []  # (day, start, end) in minutes
    for token in re.split(r"[;,]", text):
        token = token.strip()
        if not token:
            continue
        if m := _PORTAL_SLOT.match(token):
            day = int(m[1]) - 1
            start = _minutes(m[2], m[3], token)
            end = start + _LESSON
        elif m := _NAMED_SLOT.match(token):
            day = _NAMED_DAYS.get(m[1].lower(), -1)
            start, end = _minutes(m[2], m[3], token), _minutes(m[4], m[5], token)
        else:
            raise ValueError(f"unrecognised schedule token {token!r}")
        if not 0 <= day < len(_DAYS) or end <= start:
            raise ValueError(f"unusable schedule token {token!r}")
        spans.append((day, start, end))
    merged: list[tuple[int, int, int]] = []
    for day, start, end in sorted(spans):
        if merged and merged[-1][0] == day and start <= merged[-1][2] + _BREAK:
            merged[-1] = (day, merged[-1][1], max(end, merged[-1][2]))
        else:
            merged.append((day, start, end))
    return [Slot(weekday=_DAYS[d], start=_clock(s), end=_clock(e), room="") for d, s, e in merged]


def _count(node: dict, *keys: str) -> int:
    for key in keys:
        value = node.get(key)
        if value is None or str(value).strip() == "":
            continue
        return int(str(value).strip())  # ValueError on a non-number, caught by the caller
    return 0


def _teacher(node: dict) -> str:
    teacher = node.get("teacher")
    name = teacher.get("full_name") if isinstance(teacher, dict) else None
    return str(name or node.get("teacher_name") or "").strip()


def map_section(node: dict, default_code: str = "") -> Section:
    """One serialized SDU section (or a lab/practice nested in it) -> Section. Raises ValueError."""
    kind = _KINDS.get(str(node.get("type") or "").strip())
    code = normalize_code(str(node.get("code") or default_code).strip())
    number = str(node.get("section") or "").strip()
    if kind is None or not code or not number:
        raise ValueError("section without a known type, code or number")
    capacity, enrolled = _count(node, "quota"), _count(node, "stud_count", "studCount")
    return Section(id=f"{code}-{number}{str(node['type']).strip()}", course_code=code, kind=kind, number=number,
                   instructor=_teacher(node), capacity=capacity, enrolled=enrolled,
                   seats_left=max(0, capacity - enrolled), slots=parse_schedule(node.get("schedule")))


def map_sections(response: Any, *, link: bool = False) -> list[Section]:
    """Every section of one /api/courses/sections/{code} response, nested labs and practices included.

    link=True also sets each lecture's `children` to its nested practices and labs, in the order SDU lists them.
    A practice nested under several lectures is still one Section."""
    nodes = response.get("courses") if isinstance(response, dict) else None
    if not isinstance(nodes, list):
        raise ValueError("no courses list in the sections response")
    found: dict[str, Section] = {}
    for node in nodes:
        if not isinstance(node, dict):
            raise ValueError("a section is not an object")
        children = node.get("labs") or []
        if not isinstance(children, list) or not all(isinstance(c, dict) for c in children):
            raise ValueError("labs are not a list of objects")
        parent: Section | None = None
        child_ids: list[str] = []
        for item, default_code in [(node, ""), *((c, str(node.get("code") or "")) for c in children)]:
            try:
                section = map_section(item, default_code)
            except ValueError:  # one unreadable section must not take the whole catalog down
                logger.warning("skipping unreadable SDU section %s", item.get("id"))
                continue
            if found.setdefault(section.id, section).model_copy(update={"children": []}) != section:
                raise ValueError(f"conflicting rows for section {section.id}")
            if item is node:
                parent = found[section.id]
            else:
                child_ids.append(section.id)
        if link and parent is not None:
            parent.children = list(dict.fromkeys([*parent.children, *child_ids]))
    return list(found.values())


@dataclass
class Loaded:
    """One student's live study data. The catalog holds sections for the courses in the study plan only."""

    catalog: Catalog
    program: str
    year: int
    study_plan: list[str]
    transcript: list[dict]
    in_progress: list[str]
    history: list[dict]

    def student(self, account) -> Student:
        """Facts SDU owns come from SDU; the rest (credit limit, interests) are the student's own settings."""
        return Student(program=self.program or account.program, year=self.year,
                       credit_limit=account.credit_limit, interests=account.interests or [],
                       study_plan=list(self.study_plan), transcript=list(self.transcript),
                       in_progress=list(self.in_progress))


def _year(rows: list[dict]) -> int:
    graded = [r["semester"] for r in rows if r.get("grade") is not None and isinstance(r.get("semester"), int)]
    return (max(graded) + 1) // 2 if graded else 1


@dataclass
class _Personal:
    """What SDU knows about one student, minus the sections (those are shared, see sections_cache)."""

    courses: dict[str, Course]
    raw_codes: dict[str, str]
    program: str
    year: int
    study_plan: list[str]
    transcript: list[dict]
    in_progress: list[str]
    history: list[dict]  # graded and in-progress rows with semester, credits, ECTS: what the profile shows


def _int(value: object) -> int | None:
    return value if isinstance(value, int) and not isinstance(value, bool) else None


def _text(value: object, limit: int) -> str | None:
    text = " ".join(str(value).split())[:limit] if isinstance(value, str) else ""
    return text or None


_CODE_LABEL = re.compile(r"^([A-Za-z]{2,4})\s*([0-9]{3}[A-Za-z]?)$")


def _read_prerequisites(courses: dict[str, Course]) -> None:
    """Turn SDU's requisites labels into course codes. A label is a code ("INF 202") or a course title
    from this curriculum. Any label BYTAN cannot read leaves the course's prerequisites unknown, so the
    rules never call it open on a guess. When no course in the curriculum lists any requisites, SDU
    did not send the column at all and every course stays unknown."""
    if not any(c.requisites_text for c in courses.values()):
        return
    by_title = {c.title.casefold(): code for code, c in courses.items()}
    for course in courses.values():
        if not course.requisites_text:
            course.prerequisites_known = True  # an empty cell in SDU's curriculum table: none listed
            continue
        found, unread = [], False
        for label in (part.strip() for part in course.requisites_text.split(",")):
            match = _CODE_LABEL.match(label)
            code = normalize_code(match.group(1) + match.group(2)) if match else by_title.get(label.casefold())
            if code and code != course.code:
                found.append(code)
            elif not code:
                unread = True
        course.requires = list(dict.fromkeys(found))
        course.prerequisites_known = not unread


def _course_rows(token: str, refresh: bool = False) -> tuple[list[dict], str]:
    """The raw /api/student-courses rows and the program name. refresh=true skips sdu-platform's own cache."""
    payload = _get("/api/student-courses", token,  # read first: a dead token fails here, before anything else
                   params={"refresh": "true"} if refresh else None)
    rows = payload.get("courses") if isinstance(payload, dict) else None
    if not isinstance(rows, list) or not all(isinstance(r, dict) for r in rows):
        raise _Unavailable("SDU Platform returned no course list")
    try:
        profile = _get("/api/sdu/profile", token)
        program = " ".join(str(profile.get("program") or "").split())[:120] if isinstance(profile, dict) else ""
    except (_Unavailable, _Rejected):
        program = ""  # the portal profile is a separate scrape; the transcript must still load
    return rows, program


def _course_from_row(row: dict, code: str) -> Course:
    kind = "mandatory" if row.get("course_type") == "mandatory" else "elective"
    semester = _int(row.get("semester"))
    return Course(
        prerequisites_known=False, code=code, title=str(row.get("course_name") or code),
        credits=_int(row.get("credits")) or 0, kind=kind, department="", semester=semester,
        year=(semester + 1) // 2 if semester else None, ects=_int(row.get("ects")),
        theory_hours=_int(row.get("theory_hours")), practice_hours=_text(row.get("practice_hours"), 20),
        elective_group=_text(row.get("elective_group"), 60), requisites_text=_text(row.get("requisites"), 300))


def _fetch_personal(token: str) -> _Personal:
    rows, program = _course_rows(token)
    courses: dict[str, Course] = {}
    raw_codes: dict[str, str] = {}
    transcript: list[dict] = []
    plan: list[str] = []
    in_progress: list[str] = []
    history: list[dict] = []
    for row in rows:
        raw = row.get("course_code")
        if not isinstance(raw, str):
            continue
        code = normalize_code(raw)
        grade = row.get("grade")
        if not _CONCRETE_CODE.match(code):
            # A taken elective slot ("INF 3XX") names the course actually taken in selected_course_code.
            chosen = row.get("selected_course_code")
            if grade is None or not isinstance(chosen, str) or not _CONCRETE_CODE.match(normalize_code(chosen)):
                continue
            code = normalize_code(chosen)
        if code not in courses and isinstance(row.get("credits"), int):
            courses[code] = _course_from_row(row, code)
            raw_codes[code] = raw
        if grade is not None:
            history.append({"code": code, "title": " ".join(str(row.get("course_name") or code).split())[:200],
                            "semester": _int(row.get("semester")), "credits": _int(row.get("credits")),
                            "ects": _int(row.get("ects")),
                            "kind": "mandatory" if row.get("course_type") == "mandatory" else "elective",
                            "grade": str(grade), "passed": bool(row.get("passed")), "in_progress": grade == "IP"})
        if grade is None:
            if (row.get("sections_action") is not None or row.get("elective_action") is not None) \
                    and code not in plan:
                plan.append(code)
        elif grade == "IP":  # not a result, so it stays out of the transcript (it must not read as failed)
            if code not in in_progress:
                in_progress.append(code)
        else:
            transcript.append({"code": code, "grade": str(grade), "passed": bool(row.get("passed"))})

    plan = [c for c in plan if c in courses]
    _read_prerequisites(courses)

    return _Personal(courses, raw_codes, program, _year(rows), plan, transcript, in_progress, history)


def _fetch_sections(raw_code: str, code: str, token: str) -> list[Section]:
    """One course's sections. map_section copies only the whitelisted shared fields, so nothing student-specific is cached."""
    response = _get(f"/api/courses/sections/{quote(raw_code, safe='')}", token, missing_ok=True)
    if response is None:
        return []
    try:
        return [s for s in map_sections(response) if s.course_code == code]
    except (ValueError, TypeError):
        raise _Unavailable("SDU Platform returned unreadable sections") from None


# ---------- the per-request entry point ----------

def _ended(db: Session, auth: AuthContext, row: SduSession | None) -> None:
    """The SDU token is dead, so the BYTAN session that only exists through it ends too, cookies included."""
    if row is not None:
        personal_cache.drop_prefix(row.id)  # the course list and slot options are keyed under the session id too
        _forced.forget(row.id)
    revoke_session(db, auth.session.id)  # also deletes the sdu_sessions row
    fail(401, "sdu_session_expired", "Your SDU session ended. Sign in with SDU again",
         headers=cleared_cookie_headers())


def _open_session(db: Session, auth: AuthContext) -> tuple[SduSession, str]:
    row = db.scalar(select(SduSession).where(SduSession.auth_session_id == auth.session.id))
    token = SessionCipher.from_settings().decrypt(row.encrypted_token) if row is not None else None
    if row is None or token is None or row.expires_at <= now():
        _ended(db, auth, row)
    return row, token


def load(db: Session, auth: AuthContext, *, sections: bool = True) -> Loaded:
    """The signed-in SDU student's live data: personal data cached per SDU session, sections per course for all students.
    sections=False skips the per-course section calls (the profile shows none). A course whose sections SDU
    cannot return right now is listed without sections; the failure is not cached, so the next call retries.

    A missing, expired or rejected token deletes the SDU session row, revokes the BYTAN session and answers 401 sdu_session_expired.
    """
    row, token = _open_session(db, auth)
    cfg = settings()
    try:
        personal = personal_cache.get(row.id, cfg.sdu_cache_seconds, cfg.sdu_stale_seconds,
                                      lambda: _fetch_personal(token))

        def sections_of(code: str) -> list[Section]:
            try:
                return sections_cache.get(code, cfg.sdu_sections_fresh_seconds, cfg.sdu_stale_seconds,
                                          lambda: _fetch_sections(personal.raw_codes[code], code, token))
            except _Unavailable as exc:
                logger.warning("sections unavailable for %s: %s", code, exc)
                return []

        codes = personal.study_plan if sections else []
        with ThreadPoolExecutor(max_workers=6) as pool:
            batches = list(pool.map(sections_of, codes))
    except _Rejected:
        _ended(db, auth, row)
    except _Unavailable as exc:
        fail(502, "sdu_unavailable", f"{exc} Try again in a moment.")
    for code, found in zip(codes, batches):
        personal.courses[code].sections = found
    return Loaded(Catalog(list(personal.courses.values())), personal.program, personal.year,
                  personal.study_plan, personal.transcript, personal.in_progress, personal.history)


# ---------- curriculum (spec 4.1, 5.1): rows, slot options and sections for the planner ----------

_PATH_PARAMS = {"course_code", "elective_code", "refresh"}  # the first two live in the path; refresh is ours to set


@dataclass
class Action:
    """A read SDU Platform handed out: GET `endpoint` with `params`. The endpoint is called exactly as given."""

    endpoint: str
    params: dict[str, str]

    @property
    def key(self) -> str:
        return f"{self.endpoint}?{urlencode(sorted(self.params.items()))}"


@dataclass
class Entry:
    row: CurriculumRow
    sections: Action | None = None
    electives: Action | None = None


@dataclass
class _Curriculum:
    program: str
    entries: list[Entry]
    courses: dict[str, Course]  # no sections yet


def _action(raw: Any) -> Action | None:
    if not isinstance(raw, dict) or not isinstance(raw.get("endpoint"), str):
        return None
    params = raw.get("params") if isinstance(raw.get("params"), dict) else {}
    return Action(raw["endpoint"], {k: str(v) for k, v in params.items()
                                    if k not in _PATH_PARAMS and isinstance(v, (str, int)) and not isinstance(v, bool)
                                    and str(v) != ""})


def map_curriculum_row(raw: dict) -> Entry | None:
    """One /api/student-courses row -> Entry; None when the row has no code or no usable semester."""
    code_raw, semester = raw.get("course_code"), _int(raw.get("semester"))
    if not isinstance(code_raw, str) or not normalize_code(code_raw) or semester is None or not 1 <= semester <= 12:
        return None
    code = normalize_code(code_raw)
    is_slot = not _CONCRETE_CODE.match(code)
    sections, electives = _action(raw.get("sections_action")), _action(raw.get("elective_action"))
    grade = str(raw["grade"]).strip() or None if raw.get("grade") is not None else None
    chosen = normalize_code(raw["selected_course_code"]) if isinstance(raw.get("selected_course_code"), str) else ""
    # The group name is not on the row: it comes with the elective action (spec 5.1).
    group = (electives.params.get("group_title") if electives else None) or raw.get("elective_group")
    row = CurriculumRow(
        code=code, title=_text(raw.get("course_name"), 200) or code, semester=semester,
        kind="mandatory" if raw.get("course_type") == "mandatory" else "elective", is_slot=is_slot,
        slot_group=_text(group, 120) if is_slot else None, credits=_int(raw.get("credits")) or 0,
        ects=_int(raw.get("ects")), grade=grade, passed=bool(raw.get("passed")), in_progress=grade == "IP",
        choosable=raw.get("sections_action") is not None or raw.get("elective_action") is not None,
        selected_code=chosen if is_slot and _CONCRETE_CODE.match(chosen) else None,
        requisites_text=_text(raw.get("requisites"), 300))
    return Entry(row, sections, electives)


def map_curriculum(rows: list[dict]) -> tuple[list[Entry], dict[str, Course]]:
    """Every readable row, slots and rows without a grade included, plus a Course (no sections) per concrete code.
    A taken slot ("HUM 1XX" graded, selected HUM 105) gives its Course under the course actually taken."""
    entries: list[Entry] = []
    courses: dict[str, Course] = {}
    for raw in rows:
        entry = map_curriculum_row(raw)
        if entry is None:
            continue
        entries.append(entry)
        row = entry.row
        code = row.code if not row.is_slot else row.selected_code if row.grade is not None else None
        if code and code not in courses:
            courses[code] = _course_from_row(raw, code)
    return entries, courses


_LEADING_INT = re.compile(r"^\s*(\d+)")


def _number(value: object) -> int | None:
    if isinstance(value, str):
        match = _LEADING_INT.match(value)
        return int(match[1]) if match else None
    return _int(value)


def map_elective_options(response: Any) -> list[tuple[ElectiveOption, Action | None]]:
    """The elective endpoint's list -> options, each with the sections action SDU gave it (only an available one has it).
    Raises ValueError when the answer is not a list; an option without a readable code is skipped."""
    if not isinstance(response, list):
        raise ValueError("the elective options are not a list")
    found: dict[str, tuple[ElectiveOption, Action | None]] = {}
    for item in response:
        if not isinstance(item, dict):
            raise ValueError("an elective option is not an object")
        code = normalize_code(str(item.get("code") or ""))
        if not _CONCRETE_CODE.match(code):
            logger.warning("skipping an elective option with an unreadable code")
            continue
        available = bool(item.get("available", True))
        option = ElectiveOption(code=code, title=_text(item.get("name"), 200) or code,
                                credits=_number(item.get("credits")) or 0, ects=_number(item.get("ects")),
                                language=_text(item.get("language"), 40), available=available)
        found.setdefault(code, (option, _action(item.get("action")) if available else None))
    return list(found.values())


def slot_entries(entries: list[Entry]) -> dict[tuple[int, str], Entry]:
    """Open slot rows by (curriculum semester, slot key), the key of SlotRef.options_key in bytan.domain.plan.
    The key inside a semester comes from slot_keys, so a code a semester repeats gets #2, #3 and two semesters
    with the same slot code stay apart."""
    by_semester: dict[int, list[Entry]] = {}
    for e in entries:
        if e.row.is_slot and is_open_row(e.row):  # the rows the domain turns into slots
            by_semester.setdefault(e.row.semester, []).append(e)
    return {(semester, key): e for semester, group in sorted(by_semester.items())
            for key, e in zip(slot_keys([g.row for g in group]), group)}


def _linked(sections: list[Section]) -> bool:
    """True when every practice and lab belongs to some lecture, so the lecture-practice-lab links can be trusted."""
    children = {c for s in sections if s.kind == "lecture" for c in s.children}
    return any(s.kind == "lecture" for s in sections) and all(s.id in children for s in sections if s.kind != "lecture")


def _fetch_curriculum(token: str, refresh: bool) -> _Curriculum:
    rows, program = _course_rows(token, refresh)
    entries, courses = map_curriculum(rows)
    _read_prerequisites(courses)
    return _Curriculum(program, entries, courses)


def _curriculum(session_id: str, token: str, refresh: bool) -> tuple[_Curriculum, bool]:
    """The parsed course list and whether this call fetched it with refresh=true (at most once per 15 minutes)."""
    cfg, key = settings(), f"{session_id}:curriculum"
    if not refresh:
        return personal_cache.get(key, cfg.sdu_cache_seconds, cfg.sdu_stale_seconds,
                                  lambda: _fetch_curriculum(token, False)), False
    recent = _forced.recent(("list", session_id), _LIST_FORCE_WINDOW)
    if recent is not None:
        return recent, False
    personal_cache.drop(key)  # the forced list also becomes the cached one
    cur = personal_cache.get(key, cfg.sdu_cache_seconds, cfg.sdu_stale_seconds, lambda: _fetch_curriculum(token, True))
    _forced.put(("list", session_id), cur)
    return cur, True


def _fetch_options(action: Action, token: str) -> list[tuple[ElectiveOption, Action | None]]:
    try:
        options = map_elective_options(_get(action.endpoint, token, params=action.params))
    except (ValueError, TypeError):
        raise _Unavailable("SDU Platform returned unreadable elective options") from None
    if not options:
        # sdu-platform answers [] when its own parsing of the portal page failed, so an empty list is no answer.
        raise _Unavailable("SDU Platform returned no elective options")
    return options


def _options(session_id: str, token: str, action: Action, drop: bool) -> list[tuple[ElectiveOption, Action | None]] | None:
    """One slot's options, cached per session (availability depends on the student); None when they cannot be loaded."""
    cfg, key = settings(), f"{session_id}|{action.key}"
    if drop:
        personal_cache.drop(key)
    try:
        return personal_cache.get(key, cfg.sdu_cache_seconds, cfg.sdu_stale_seconds,
                                  lambda: _fetch_options(action, token))
    except _Unavailable as exc:
        logger.warning("elective options unavailable: %s", exc)
        return None


def _fetch_action_sections(code: str, action: Action, token: str, forced: bool) -> list[Section]:
    """One course's sections through its own action. Only shared fields are kept (map_section whitelists them)."""
    response = _get(action.endpoint, token, missing_ok=True,
                    params={**action.params, **({"refresh": "true"} if forced else {})})
    if response is None:
        return []
    try:
        sections = [s for s in map_sections(response, link=True) if s.course_code == code]
    except (ValueError, TypeError):
        raise _Unavailable("SDU Platform returned unreadable sections") from None
    stamp = now()
    for section in sections:
        section.fetched_at, section.forced = stamp, forced
    return sections


def _action_sections(session_id: str, token: str, code: str, action: Action, refresh: bool) -> list[Section]:
    # The shared key holds the course and the program's parameters: two programs never share an entry.
    cfg, key = settings(), f"{code}?{urlencode(sorted(action.params.items()))}"
    mine = ("sections", session_id, key)
    if refresh:
        hit = _forced.recent(mine, _SECTIONS_FORCE_WINDOW)
        if hit is None:
            hit = _fetch_action_sections(code, action, token, True)
            _forced.put(mine, hit)
        return hit
    hit = _forced.recent(mine, cfg.sdu_sections_fresh_seconds)  # this student's own forced result is still fresh
    if hit is not None:
        return hit
    return sections_cache.get(key, cfg.sdu_sections_fresh_seconds, cfg.sdu_stale_seconds,
                              lambda: _fetch_action_sections(code, action, token, False))


def load_curriculum(db: Session, auth: AuthContext, *, refresh: bool = False, sections: bool = True) -> CurriculumData:
    """The signed-in SDU student's study plan for the semester planner: every row, the options of every open slot,
    and the sections of every choosable course and available option (at most 6 requests at a time).

    refresh=True sends refresh=true to sdu-platform for the course list (once per 15 minutes per student) and for
    each course's sections (once per minute per course); inside those windows the last forced result is reused.
    Error handling is load()'s: a dead token ends the session (401), an unreachable SDU is a 502, and a course whose
    sections or a slot whose options fail alone is left without them, uncached; such courses are named in
    `sections_unavailable`.
    """
    row, token = _open_session(db, auth)
    failed: set[str] = set()
    try:
        cur, relisted = _curriculum(row.id, token, refresh)
        courses = cur.courses
        slots = slot_entries(cur.entries)
        with ThreadPoolExecutor(max_workers=6) as pool:
            with_action = [(key, e) for key, e in slots.items() if e.electives is not None]
            loaded = pool.map(lambda ke: _options(row.id, token, ke[1].electives, relisted), with_action)
            options: dict[tuple[int, str], list[ElectiveOption] | None] = {key: None for key in slots}
            section_actions: dict[str, Action] = {}
            for e in cur.entries:
                if not e.row.is_slot and e.sections is not None:
                    section_actions.setdefault(e.row.code, e.sections)
            for (key, entry), found in zip(with_action, loaded):
                if found is None:
                    continue
                options[key] = [o for o, _ in found]
                for option, action in found:
                    if option.code not in courses:
                        courses[option.code] = Course(
                            prerequisites_known=False, code=option.code, title=option.title, credits=option.credits,
                            kind="elective", department="", ects=option.ects, elective_group=entry.row.slot_group)
                    if action is not None:
                        section_actions.setdefault(option.code, action)

            def sections_of(code: str) -> list[Section]:
                try:
                    return _action_sections(row.id, token, code, section_actions[code], refresh)
                except _Unavailable as exc:
                    logger.warning("sections unavailable for %s: %s", code, exc)
                    failed.add(code)
                    return []

            codes = [c for c in section_actions if c in courses] if sections else []
            batches = list(pool.map(sections_of, codes))
    except _Rejected:
        _ended(db, auth, row)
    except _Unavailable as exc:
        fail(502, "sdu_unavailable", f"{exc} Try again in a moment.")
    for code, found in zip(codes, batches):
        courses[code].sections = found
        courses[code].links_known = _linked(found)
    return CurriculumData(
        program=cur.program, rows=[e.row for e in cur.entries], courses=courses, elective_options=options,
        seats_checked_at=max((s.fetched_at for c in courses.values() for s in c.sections if s.forced), default=None),
        sections_unavailable=frozenset(failed))
