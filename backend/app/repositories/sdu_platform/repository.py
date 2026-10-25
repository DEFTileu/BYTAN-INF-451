"""The student's own data, read from SDU Platform's ``data:read`` API behind ``DataRepository``.

``/api/student-courses`` has exactly the shape BYTAN-16's transcript parser reads, so the courses
and the student come through it unchanged. Sections arrive serialized by SDU Platform (lower-case
keys, teacher as an object, labs nested) and are mapped here.
"""

from __future__ import annotations

from dataclasses import dataclass, replace
from datetime import datetime, timezone
from typing import Any, Callable, Dict, List, Optional

from app.core.errors import DataUnavailableError, NotFoundError, SduSessionExpiredError
from app.domain.models import Catalog, Section, SectionKind, Student
from app.repositories.sdu.sections import merge_sections, parse_schedule
from app.repositories.sdu.transcript import (
    build_student,
    normalize_course_code,
    parse_courses,
)
from app.repositories.sdu_platform.cache import SessionDataCache, session_data_cache
from app.repositories.sdu_platform.http import SduPlatformHttp, sections_path
from app.repositories.sdu_platform.profile import map_profile

LIVE_STUDENT_ID = "student-sdu-live"


@dataclass(frozen=True)
class _Loaded:
    catalog: Catalog
    student: Student
    raw_codes: Dict[str, str]


def _count(node: Dict[str, Any], *keys: str) -> int:
    for key in keys:
        value = node.get(key)
        if value is None or str(value).strip() == "":
            continue
        try:
            return int(str(value).strip())
        except ValueError as error:
            raise ValueError(f"{key} is not a number: {value!r}") from error
    return 0


def _teacher(node: Dict[str, Any]) -> Optional[str]:
    teacher = node.get("teacher")
    name = teacher.get("full_name") if isinstance(teacher, dict) else None
    name = name or node.get("teacher_name")
    return str(name).strip() or None if name else None


def map_section(node: Dict[str, Any], default_code: str = "") -> Section:
    """One SDU Platform serialized section (or lab) -> ``Section``. Raises ``ValueError``."""

    try:
        kind = SectionKind(str(node.get("type") or "").strip())
    except ValueError as error:
        raise ValueError(f"unknown section type {node.get('type')!r}") from error
    code = normalize_course_code(str(node.get("code") or default_code).strip())
    number = str(node.get("section") or "").strip()
    if not code or not number:
        raise ValueError("section without a code or a section number")
    return Section(
        id=f"{code}-{number}{kind.value}",
        course_code=code,
        kind=kind,
        number=number,
        slots=parse_schedule(node.get("schedule")),
        instructor=_teacher(node),
        capacity=_count(node, "quota"),
        enrolled=_count(node, "stud_count", "studCount"),
    )


def map_sections(response: Any) -> List[Section]:
    """Every section of one ``/api/courses/sections/{code}`` response, labs included."""

    courses = response.get("courses") if isinstance(response, dict) else None
    if not isinstance(courses, list):
        raise ValueError("no courses list in the sections response")
    sections: List[Section] = []
    for node in courses:
        if not isinstance(node, dict):
            raise ValueError("a section is not an object")
        sections.append(map_section(node))
        for lab in node.get("labs") or []:
            if not isinstance(lab, dict):
                raise ValueError("a lab is not an object")
            sections.append(map_section(lab, default_code=str(node.get("code") or "")))
    return sections


def _year(rows: List[Dict[str, Any]]) -> int:
    graded = [
        row["semester"]
        for row in rows
        if row.get("grade") is not None and isinstance(row.get("semester"), int)
    ]
    return (max(graded) + 1) // 2 if graded else 1


class SduPlatformRepository:
    """Load transcript once; fetch sections only for callers needing a full catalog."""

    def __init__(
        self,
        http: SduPlatformHttp,
        token: str,
        *,
        cache_ttl: int = 0,
        seat_cache_ttl: Optional[int] = None,
        seat_refresh_min_interval: int = 0,
        now: Callable[[], datetime] = lambda: datetime.now(timezone.utc),
        cache: Optional[SessionDataCache] = None,
    ) -> None:
        self._http = http
        self._token = token
        self._loaded: Optional[_Loaded] = None
        self._catalog: Optional[Catalog] = None
        # Per instance: the repository is built per request, so this never outlives one.
        self._snapshots: Dict[str, tuple[List[Section], datetime]] = {}
        self._cache = cache or session_data_cache
        self._cache_ttl = cache_ttl
        self._seat_cache_ttl = cache_ttl if seat_cache_ttl is None else seat_cache_ttl
        self._refresh_min_interval = seat_refresh_min_interval
        self._now = now
        self._fetched_at: Dict[str, datetime] = {}
        self._scope = f"{http.base_url}\0{token}"

    def sections_for_course(self, code: str) -> List[Section]:
        return self.section_snapshot(code)[0]

    def section_fetched_at(self) -> Dict[str, datetime]:
        """Snapshot times of every course's sections this request has read so far."""

        return dict(self._fetched_at)

    def section_snapshot(
        self, code: str, *, refresh: bool = False
    ) -> tuple[List[Section], datetime]:
        """``refresh`` skips the cached sections and stores the new ones, unless the cached
        snapshot is younger than the minimum refresh interval. The transcript is still loaded
        first, so a revoked token or a course outside the student's data fails as usual."""

        if refresh or code not in self._snapshots:
            self._snapshots[code] = self._read_snapshot(code, refresh=refresh)
        return self._snapshots[code]

    def _read_snapshot(self, code: str, *, refresh: bool) -> tuple[List[Section], datetime]:
        loaded = self._load()
        if code not in loaded.raw_codes:
            raise NotFoundError("That course is not in the SDU study data.")

        def read() -> tuple[List[Section], datetime]:
            response = self._http.get_json(
                sections_path(loaded.raw_codes[code]), self._token, missing_ok=True
            )
            if response is None:
                return [], self._now()
            try:
                return merge_sections([map_sections(response)]), self._now()
            except ValueError:
                raise DataUnavailableError("SDU Platform returned unreadable sections") from None

        resource = f"sections:{code}"
        if refresh and self._refresh_min_interval > 0:
            cached = self._cache.peek(self._scope, resource)
            if cached is not None and (
                (self._now() - cached[1]).total_seconds() < self._refresh_min_interval
            ):
                refresh = False
        snapshot = self._cache.read(
            self._scope, resource, self._seat_cache_ttl, read, refresh=refresh
        )
        self._fetched_at[code] = snapshot[1]
        return snapshot

    def catalog(self) -> Catalog:
        if self._catalog is None:
            loaded = self._load()
            self._catalog = Catalog(
                courses=loaded.catalog.courses,
                sections=self._read_sections(loaded),
                prerequisites_known=loaded.catalog.prerequisites_known,
            )
        return self._catalog

    def profile_catalog(self) -> Catalog:
        return self._load().catalog

    def student(self, student_id: str) -> Student:
        student = self._load().student
        if student_id != student.id:
            raise NotFoundError(f"no student {student_id} in the SDU Platform data")
        return student

    def default_student(self) -> Student:
        return self._load().student

    def _load(self) -> _Loaded:
        if self._loaded is None:
            self._loaded = self._cache.read(
                self._scope,
                "study-data",
                self._cache_ttl,
                self._read,
                validate_hit=lambda: self._http.get_json("/auth/me", self._token),
            )
        return self._loaded

    def _program(self) -> Optional[str]:
        """The portal profile is a separate upstream scrape; its failure must not take the
        transcript down with it, so the program is left unknown. A dead token already failed on
        ``/api/student-courses``, which is read first."""

        try:
            profile = map_profile(self._http.get_json("/api/sdu/profile", self._token))
        except (DataUnavailableError, SduSessionExpiredError, ValueError):
            return None
        return profile.program

    def _read(self) -> _Loaded:
        payload = self._http.get_json("/api/student-courses", self._token)
        rows = payload.get("courses") if isinstance(payload, dict) else None
        if not isinstance(rows, list) or not all(isinstance(row, dict) for row in rows):
            raise DataUnavailableError("SDU Platform returned no course list")
        usable = [
            {**row, "course_name": row.get("course_name") or row.get("course_code")}
            for row in rows
            if row.get("credits") is not None and row.get("course_code")
        ]
        if not usable:
            raise DataUnavailableError("no SDU Platform course carried a credit value")
        try:
            courses = parse_courses(usable)
            student = build_student(
                [row for row in rows if isinstance(row.get("course_code"), str)],
                student_id=LIVE_STUDENT_ID,
                program=self._program(),
                year=_year(usable),
                credit_limit=None,
            )
            student = replace(student, credit_limit_known=False)
        except (KeyError, ValueError, TypeError) as error:
            raise DataUnavailableError("SDU Platform returned an unreadable course list") from error
        by_code = {course.code: course for course in courses}
        raw_codes = {
            normalize_course_code(row["course_code"]): row["course_code"] for row in usable
        }

        # student-courses carries no requisites. Profile and account/studies need its course
        # titles and credits, but must not wait for one section request per plan course.
        catalog = Catalog(courses=by_code, prerequisites_known=False)
        return _Loaded(catalog=catalog, student=student, raw_codes=raw_codes)

    def _read_sections(self, loaded: _Loaded) -> Dict[str, Section]:
        batches: List[List[Section]] = []
        for code in loaded.student.study_plan:
            if code not in loaded.catalog.courses:
                continue
            batches.append(self.sections_for_course(code))
        try:
            sections = {
                section.id: section
                for section in merge_sections(batches)
                if section.course_code in loaded.catalog.courses
            }
        except ValueError as error:
            raise DataUnavailableError("SDU Platform returned conflicting sections") from error
        return sections
