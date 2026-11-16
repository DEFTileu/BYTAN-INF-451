"""Small synthetic builders for the planner domain tests. No database, no SDU, no model."""

from dataclasses import dataclass, field
from datetime import UTC, date, datetime

from bytan.catalog import Student
from bytan.domain.plan import PlanContext
from bytan.domain.state import PlanState
from bytan.domain.term import make_term, normalize_slot_rows, requirements
from bytan.schemas import (
    Course,
    CurriculumRow,
    ElectiveOption,
    Section,
    Slot,
)

NOW = datetime(2027, 8, 12, 10, 0, tzinfo=UTC)
AUGUST = date(2027, 8, 12)


def row(code, semester, kind="mandatory", grade=None, passed=None, ip=False, choosable=False, slot=False,
        group=None, selected=None, credits=5, title=None):
    return CurriculumRow(code=code, title=title or code, semester=semester, kind=kind, is_slot=slot,
                         slot_group=group, credits=credits, grade="IP" if ip else grade,
                         passed=bool(grade and grade not in ("F", "FX")) if passed is None else passed,
                         in_progress=ip, choosable=choosable, selected_code=selected)


def sec(sid, kind, seats, *slots, instructor="", children=()):
    return Section(id=sid, course_code=sid.split("-")[0], kind=kind, number=sid.split("-")[1], instructor=instructor,
                   capacity=30, enrolled=30 - seats, seats_left=seats, children=list(children),
                   slots=[Slot(weekday=d, start=s, end=e, room="R1") for d, s, e in slots])


def course(code, *sections, links=True, requires=(), title=None, kind="mandatory", known=True, credits=5):
    return Course(code=code, title=title or code, credits=credits, kind=kind, department="X",
                  requires=list(requires), prerequisites_known=known, sections=list(sections), links_known=links)


def graded_history():
    """Four closed semesters, INF271 failed."""
    return [
        row("MAT101", 1, grade="A"), row("INF101", 1, grade="B"),
        row("INF201", 2, grade="B+"), row("MAT201", 2, grade="A-"),
        row("INF271", 3, grade="F"), row("INF250", 3, grade="B"),
        row("INF202", 4, grade="B"), row("HUM401", 4, grade="A"),
    ]


def sem5_rows(**overrides):
    rows = graded_history() + [
        row("INF351", 5, choosable=True), row("MAT351", 5, choosable=True),
        row("INF3XX", 5, kind="elective", slot=True, group="Technical elective", choosable=True,
            selected=overrides.get("selected")),
        row("INF451", 6), row("INF452", 6),
        row("INF471", 7),
    ]
    return rows


def sem5_courses():
    return {
        "INF351": course("INF351",
                         sec("INF351-01N", "lecture", 20, ("mon", "10:30", "12:20"), children=["INF351-01P", "INF351-02P"],
                             instructor="Prof. Adams"),
                         sec("INF351-02N", "lecture", 20, ("tue", "10:30", "12:20"), children=["INF351-03P"],
                             instructor="Prof. Baker"),
                         sec("INF351-01P", "practice", 10, ("wed", "10:30", "11:20"), instructor="T. Clark"),
                         sec("INF351-02P", "practice", 10, ("fri", "10:30", "11:20"), instructor="T. Davis"),
                         sec("INF351-03P", "practice", 10, ("thu", "13:30", "14:20"), instructor="T. Evans")),
        "MAT351": course("MAT351",
                         sec("MAT351-01N", "lecture", 30, ("mon", "13:30", "14:20"), children=["MAT351-01P"]),
                         sec("MAT351-01P", "practice", 30, ("wed", "13:30", "14:20"))),
        "INF361": course("INF361",
                         sec("INF361-01N", "lecture", 15, ("tue", "13:30", "15:20"), children=["INF361-01P", "INF361-02P"]),
                         sec("INF361-01P", "practice", 2, ("thu", "10:30", "11:20")),
                         sec("INF361-02P", "practice", 10, ("thu", "16:30", "17:20")),
                         requires=["INF201"], title="Machine Learning", kind="elective"),
        "INF372": course("INF372",
                         sec("INF372-01N", "lecture", 15, ("wed", "15:30", "17:20"), children=["INF372-01P"]),
                         sec("INF372-01P", "practice", 15, ("fri", "15:30", "16:20")),
                         title="Web Development", kind="elective"),
        "INF380": course("INF380", sec("INF380-01N", "lecture", 5, ("sat", "10:30", "11:20")),
                         requires=["INF999"], title="Network Security", kind="elective"),
        "INF390": course("INF390", sec("INF390-01N", "lecture", 5, ("sat", "13:30", "14:20")),
                         known=False, title="Special Topics", kind="elective"),
        "INF271": course("INF271",
                         sec("INF271-01N", "lecture", 10, ("thu", "08:30", "10:20"), children=["INF271-01P"]),
                         sec("INF271-01P", "practice", 10, ("fri", "08:30", "09:20"))),
        "INF451": course("INF451", sec("INF451-01N", "lecture", 10, ("mon", "08:30", "09:20")), requires=["INF351"]),
        "INF452": course("INF452", sec("INF452-01N", "lecture", 10, ("mon", "15:30", "16:20")), requires=["INF351"]),
    }


OPTIONS = {(5, "INF3XX"): [
    ElectiveOption(code="INF361", title="Machine Learning", credits=5, language="en"),
    ElectiveOption(code="INF372", title="Web Development", credits=5),
    ElectiveOption(code="INF380", title="Network Security", credits=5),
    ElectiveOption(code="INF390", title="Special Topics", credits=5),
]}


def student_of(rows, credit_limit=21):
    transcript = [{"code": r.code, "grade": r.grade, "passed": r.passed} for r in rows
                  if r.grade and not r.in_progress]
    return Student(program="IS", year=3, credit_limit=credit_limit, transcript=transcript,
                   in_progress=[r.code for r in rows if r.in_progress])


def context(rows=None, semester=5, courses=None, options=None, today=AUGUST, credit_limit=21, checked_at=NOW):
    rows = rows if rows is not None else sem5_rows()
    rows = normalize_slot_rows(rows, courses if courses is not None else sem5_courses())
    return PlanContext(
        term=make_term(semester, rows, today, "demo"), req=requirements(rows, semester), rows=rows,
        courses=courses if courses is not None else sem5_courses(), student=student_of(rows, credit_limit),
        credit_limit=credit_limit, elective_options=OPTIONS if options is None else options,
        seats_checked_at=checked_at, today=today,
    )


def fresh_state(term_id="s5"):
    return PlanState(term_id=term_id)


@dataclass
class FixtureData:
    """A small curriculum data source: the shape the plan service reads (bytan.plan_service.CurriculumData)."""

    rows: list = field(default_factory=sem5_rows)
    courses: dict = field(default_factory=sem5_courses)
    elective_options: dict = field(default_factory=lambda: dict(OPTIONS))
    program: str = "Information Systems"
    seats_checked_at: datetime | None = NOW
    today: date | None = AUGUST
