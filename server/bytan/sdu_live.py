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
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from dataclasses import dataclass
from threading import RLock
from time import monotonic
from typing import Any, Callable
from urllib.parse import quote

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from bytan import sdu_platform
from bytan.catalog import Catalog, Student
from bytan.config import settings
from bytan.db import SduSession, now
from bytan.schemas import Course, Section, Slot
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


# ---------- cache (ported from cache.py) ----------

class SessionDataCache:
    """Bounded process-local cache, scoped to one SDU session row. Hits are copies."""

    def __init__(self, max_entries: int = 128, clock: Callable[[], float] = monotonic):
        self._entries: OrderedDict[tuple[str, str], tuple[float, Any]] = OrderedDict()
        self._lock = RLock()
        self._loads = [RLock() for _ in range(16)]  # one load per key at a time, not one global lock
        self._max_entries = max_entries
        self._clock = clock

    def read(self, scope: str, resource: str, ttl: int, load: Callable[[], Any]) -> Any:
        if ttl <= 0:
            return load()
        key = (scope, resource)
        with self._loads[hash(key) % len(self._loads)]:
            with self._lock:
                for expired in [k for k, (end, _) in self._entries.items() if end <= self._clock()]:
                    del self._entries[expired]
                hit = self._entries.get(key)
                if hit is not None:
                    self._entries.move_to_end(key)
            if hit is not None:
                return deepcopy(hit[1])
            value = load()
            with self._lock:
                self._entries[key] = (self._clock() + ttl, deepcopy(value))
                while len(self._entries) > self._max_entries:
                    self._entries.popitem(last=False)
            return value

    def drop(self, scope: str) -> None:
        with self._lock:
            for key in [k for k in self._entries if k[0] == scope]:
                del self._entries[key]

    def clear(self) -> None:
        with self._lock:
            self._entries.clear()


session_data_cache = SessionDataCache()


# ---------- HTTP ----------

def _get(path: str, token: str, missing_ok: bool = False) -> Any:
    """A bearer-authenticated GET. `missing_ok` turns a 404/422 ("no such course this term") into None."""
    try:
        with httpx.Client(base_url=sdu_platform.base_url(), timeout=_TIMEOUT, follow_redirects=False,
                          transport=sdu_platform.transport) as client:
            response = client.get(path, headers={"Authorization": f"Bearer {token}"})
    except httpx.HTTPError:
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


def map_sections(response: Any) -> list[Section]:
    """Every section of one /api/courses/sections/{code} response, nested labs and practices included."""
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
        for item, default_code in [(node, ""), *((c, str(node.get("code") or "")) for c in children)]:
            try:
                section = map_section(item, default_code)
            except ValueError:  # one unreadable section must not take the whole catalog down
                logger.warning("skipping unreadable SDU section %s", item.get("id"))
                continue
            if found.setdefault(section.id, section) != section:
                raise ValueError(f"conflicting rows for section {section.id}")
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

    def student(self, account) -> Student:
        """Facts SDU owns come from SDU; the rest (credit limit, interests) are the student's own settings."""
        return Student(program=self.program or account.program, year=self.year,
                       credit_limit=account.credit_limit, interests=account.interests or [],
                       study_plan=list(self.study_plan), transcript=list(self.transcript),
                       in_progress=list(self.in_progress))


def _year(rows: list[dict]) -> int:
    graded = [r["semester"] for r in rows if r.get("grade") is not None and isinstance(r.get("semester"), int)]
    return (max(graded) + 1) // 2 if graded else 1


def _fetch(token: str) -> Loaded:
    payload = _get("/api/student-courses", token)  # read first: a dead token fails here, before anything else
    rows = payload.get("courses") if isinstance(payload, dict) else None
    if not isinstance(rows, list) or not all(isinstance(r, dict) for r in rows):
        raise _Unavailable("SDU Platform returned no course list")
    try:
        profile = _get("/api/sdu/profile", token)
        program = " ".join(str(profile.get("program") or "").split())[:120] if isinstance(profile, dict) else ""
    except (_Unavailable, _Rejected):
        program = ""  # the portal profile is a separate scrape; the transcript must still load

    courses: dict[str, Course] = {}
    raw_codes: dict[str, str] = {}
    transcript: list[dict] = []
    plan: list[str] = []
    in_progress: list[str] = []
    for row in rows:
        raw = row.get("course_code")
        if not isinstance(raw, str):
            continue
        code = normalize_code(raw)
        if not _CONCRETE_CODE.match(code):
            continue
        if code not in courses and isinstance(row.get("credits"), int):
            kind = "mandatory" if row.get("course_type") == "mandatory" else "elective"
            courses[code] = Course(prerequisites_known=False, code=code, title=str(row.get("course_name") or code), credits=row["credits"],
                                   kind=kind, department="")
            raw_codes[code] = raw
        grade = row.get("grade")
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

    def sections_of(code: str) -> list[Section]:
        response = _get(f"/api/courses/sections/{quote(raw_codes[code], safe='')}", token, missing_ok=True)
        if response is None:
            return []
        try:
            return map_sections(response)
        except (ValueError, TypeError):
            raise _Unavailable("SDU Platform returned unreadable sections") from None

    with ThreadPoolExecutor(max_workers=6) as pool:
        batches = list(pool.map(sections_of, plan))
    for code, sections in zip(plan, batches):
        courses[code].sections = [s for s in sections if s.course_code == code]
    return Loaded(Catalog(list(courses.values())), program, _year(rows), plan, transcript, in_progress)


# ---------- the per-request entry point ----------

def _ended(db: Session, auth: AuthContext, row: SduSession | None) -> None:
    """The SDU token is dead, so the BYTAN session that only exists through it ends too, cookies included."""
    if row is not None:
        session_data_cache.drop(row.id)
    revoke_session(db, auth.session.id)  # also deletes the sdu_sessions row
    fail(401, "sdu_session_expired", "Your SDU session ended. Sign in with SDU again",
         headers=cleared_cookie_headers())


def load(db: Session, auth: AuthContext) -> Loaded:
    """The signed-in SDU student's live data, cached per SDU session for `sdu_cache_seconds`.

    A missing, expired or rejected token deletes the SDU session row, revokes the BYTAN session and answers 401 sdu_session_expired.
    """
    row = db.scalar(select(SduSession).where(SduSession.auth_session_id == auth.session.id))
    token = SessionCipher.from_settings().decrypt(row.encrypted_token) if row is not None else None
    if row is None or token is None or row.expires_at <= now():
        _ended(db, auth, row)
    try:
        return session_data_cache.read(row.id, "live", settings().sdu_cache_seconds, lambda: _fetch(token))
    except _Rejected:
        _ended(db, auth, row)
    except _Unavailable as exc:
        fail(502, "sdu_unavailable", f"{exc} Try again in a moment.")
