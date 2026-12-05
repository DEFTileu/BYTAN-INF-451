"""The course catalog, loaded once from data/demo.json into dicts. Read-only at runtime."""

import json
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path

from bytan.domain.grades import grade_point
from bytan.schemas import Course, Section, TranscriptRow

DATA = Path(__file__).parent / "data" / "demo.json"


class Catalog:
    def __init__(self, courses: list[Course]):
        self.courses: dict[str, Course] = {c.code: c for c in courses}
        self.sections: dict[str, Section] = {s.id: s for c in courses for s in c.sections}

    def get(self, code: str) -> Course | None:
        return self.courses.get(code.upper())

    def section(self, section_id: str) -> Section | None:
        return self.sections.get(section_id.upper())

    def search(self, q: str = "") -> list[Course]:
        q = q.strip().lower()
        return [c for c in self.courses.values() if not q or q in c.code.lower() or q in c.title.lower()]


@lru_cache
def catalog() -> Catalog:
    raw = json.loads(DATA.read_text())
    courses = []
    for c in raw["courses"]:
        sections = [Section(**s, seats_left=max(0, s["capacity"] - s["enrolled"])) for s in c["sections"]]
        courses.append(Course(**{**c, "sections": sections}))
    return Catalog(courses)


@lru_cache
def demo_student() -> dict:
    """Seed for new email accounts: program, year, credit_limit, interests, study_plan, transcript."""
    return json.loads(DATA.read_text())["student"]


@dataclass
class Student:
    """What the rules need about one student. Built from an Account row (see Student.of)."""

    program: str
    year: int | None
    credit_limit: int
    interests: list[str] = field(default_factory=list)
    study_plan: list[str] = field(default_factory=list)
    transcript: list[dict] = field(default_factory=list)  # [{code, grade, passed}]
    in_progress: list[str] = field(default_factory=list)  # taking this semester

    @property
    def passed(self) -> dict[str, str]:
        return {r["code"]: r["grade"] for r in self.transcript if r.get("passed")}

    @property
    def credits_earned(self) -> int:
        return sum(r["credits"] for r in self.transcript if r.get("passed"))

    @property
    def failed(self) -> set[str]:
        passed = self.passed
        return {r["code"] for r in self.transcript if not r.get("passed") and r["code"] not in passed}

    @property
    def has_transcript(self) -> bool:
        return bool(self.transcript)

    @classmethod
    def of(cls, account) -> "Student":
        return cls(account.program, account.year, account.credit_limit, account.interests or [],
                   account.study_plan or [], account.transcript or [])

    @classmethod
    def demo(cls) -> "Student":
        seed = demo_student()
        return cls(
            seed["program"], seed["year"], seed["credit_limit"],
            list(seed.get("interests", [])), list(seed.get("study_plan", [])),
            [dict(r) for r in seed.get("transcript", [])],
        )

    def transcript_rows(self, cat: "Catalog") -> list[TranscriptRow]:
        rows = []
        for r in self.transcript:
            c = cat.get(r["code"])
            rows.append(TranscriptRow(code=r["code"], title=c.title if c else r["code"], grade=r["grade"],
                                      passed=bool(r.get("passed")), credits=c.credits if c else 0,
                                      kind=c.kind if c else None, grade_point=grade_point(r["grade"])))
        return rows
