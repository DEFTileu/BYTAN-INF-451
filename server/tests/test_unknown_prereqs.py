"""Courses whose prerequisites SDU does not publish: unknown stays unknown, never plainly open."""

from types import SimpleNamespace

from bytan.assistant import fallback
from bytan.assistant.tools import TOOLS, Ctx
from bytan.catalog import Catalog, Student
from bytan.domain.eligibility import check_course, check_selection
from bytan.domain.recommend import recommend
from bytan.schemas import Course, Section, Slot

UNKNOWN = "ABC100"  # prerequisites_known=False, no requires
OPEN = "ABC200"     # known, no requires


def section(code, day="mon", start="08:30"):
    return Section(id=f"{code}-01N", course_code=code, kind="lecture", number="01", instructor="",
                   capacity=10, enrolled=0, seats_left=10, slots=[Slot(weekday=day, start=start, end="09:20", room="R")])


def course(code, *, known=True, kind="elective", department="Computer Science", requires=(), corequires=()):
    return Course(code=code, title=f"{code} title", credits=5, kind=kind, department=department,
                  requires=list(requires), corequires=list(corequires), prerequisites_known=known,
                  sections=[section(code)])


def student(passed=(), in_progress=(), plan=(), failed=(), interests=("Computer Science",)):
    rows = [{"code": c, "grade": "B", "passed": True} for c in passed]
    rows += [{"code": c, "grade": "F", "passed": False} for c in failed]
    return Student(program="", year=None, credit_limit=21, interests=list(interests), study_plan=list(plan),
                   transcript=rows, in_progress=list(in_progress))


def ctx_for(cat, st):
    return Ctx(account=SimpleNamespace(preferences=None, source="sdu"), student=st, cat=cat, db=None)


def run(name, ctx, **args):
    return TOOLS[name].run(ctx, **args)


# ---------- domain ----------

def test_unknown_prerequisites_give_eligible_none_with_sdu_reason():
    check = check_course(course(UNKNOWN, known=False), student(), set())
    assert check.eligible is None
    assert check.reason == "BYTAN can't confirm the prerequisites for this course. Check them in the SDU portal"


def test_plan_check_reports_unknown_as_none():
    cat = Catalog([course(UNKNOWN, known=False)])
    result = check_selection([section(UNKNOWN).id], cat, student())
    assert [c.eligible for c in result.courses] == [None]


def test_known_missing_prerequisite_stays_ineligible_even_if_others_unknown():
    cat_course = course("ABC300", requires=["ABC100"], known=False)
    check = check_course(cat_course, student(), set())
    assert check.eligible is False and check.missing == ["ABC100"]


def test_in_progress_course_is_not_eligible_even_when_prerequisites_are_unknown():
    check = check_course(course(UNKNOWN, known=False), student(in_progress=[UNKNOWN]), set())
    assert (check.eligible, check.reason) == (False, "You're taking it this semester")


def test_known_open_course_is_unchanged():
    check = check_course(course(OPEN), student(), set())
    assert (check.eligible, check.reason) == (True, "Open to you")


# ---------- assistant tools ----------

def test_check_eligibility_says_prerequisites_unknown():
    cat = Catalog([course(UNKNOWN, known=False)])
    result = run("check_eligibility", ctx_for(cat, student(passed=["X1"])), code=UNKNOWN)
    assert result.status == "ok" and result.note == "prerequisites unknown"
    assert result.data["check"]["eligible"] is None


def test_explain_locked_course_never_says_not_locked_when_unknown():
    cat = Catalog([course(UNKNOWN, known=False)])
    result = run("explain_locked_course", ctx_for(cat, student(passed=["X1"])), code=UNKNOWN)
    assert (result.status, result.note) == ("ok", "prerequisites unknown")
    assert result.card is None or result.card.kind != "locked"
    assert result.note != "not locked"


def test_get_prerequisites_says_not_published_when_unknown():
    cat = Catalog([course(UNKNOWN, known=False)])
    result = run("get_prerequisites", ctx_for(cat, student(passed=["X1"])), code=UNKNOWN)
    assert result.note == "not published by SDU"


def test_available_courses_list_unknown_separately_and_skip_in_progress():
    cat = Catalog([course(OPEN), course(UNKNOWN, known=False), course("ABC400", known=False)])
    ctx = ctx_for(cat, student(passed=["X1"], in_progress=["ABC400"]))
    result = run("get_available_courses", ctx)
    assert result.data == {"codes": [OPEN], "unknown": [UNKNOWN]}
    assert "prerequisites unknown" in result.note


def test_fallback_explain_for_unknown_course_is_not_locked_or_open():
    cat = Catalog([course(UNKNOWN, known=False)])
    ctx = ctx_for(cat, student(passed=["X1"]))
    plan = fallback.route(f"Why is {UNKNOWN} locked?")
    results = {name: run(name, ctx, **args) for name, args in plan.steps}
    text = fallback.answer(plan, results)
    assert "can't tell" in text and "SDU portal" in text
    assert "locked for you" not in text and "open for you" not in text


def test_fallback_eligibility_for_in_progress_course_says_taking_it():
    cat = Catalog([course(UNKNOWN, known=False)])
    ctx = ctx_for(cat, student(passed=["X1"], in_progress=[UNKNOWN]))
    plan = fallback.route(f"Am I eligible for {UNKNOWN}?")
    results = {name: run(name, ctx, **args) for name, args in plan.steps}
    assert fallback.answer(plan, results) == f"{UNKNOWN}: You're taking it this semester"


# ---------- recommendations ----------

def test_recommend_puts_unknown_after_known_with_reason_and_lower_score():
    cat = Catalog([course(OPEN, department="Other"), course(UNKNOWN, known=False)])
    result = recommend(student(passed=["X1"]), cat)
    assert [r.code for r in result] == [OPEN, UNKNOWN]
    unknown = result[1]
    assert unknown.reasons == ["Check prerequisites in the SDU portal"]
    assert unknown.score == 0.0 and result[0].score > unknown.score


def test_recommend_excludes_in_progress_course():
    cat = Catalog([course(OPEN), course(UNKNOWN, known=False)])
    result = recommend(student(passed=["X1"], in_progress=[UNKNOWN, OPEN]), cat)
    assert result == []


def test_recommend_tool_lists_unknown_with_check_reason():
    cat = Catalog([course(UNKNOWN, known=False)])
    result = run("recommend_courses", ctx_for(cat, student(passed=["X1"])), limit=5)
    assert result.data["codes"] == [UNKNOWN]
    assert result.card.data["items"][0]["reasons"] == ["Check prerequisites in the SDU portal"]


def test_demo_available_includes_draft_but_sdu_excludes_planned():
    cat = Catalog([course(OPEN), course(UNKNOWN, known=False)])
    st = student(passed=["X1"], plan=[OPEN])
    live = ctx_for(cat, st)
    demo = Ctx(account=SimpleNamespace(preferences=None, source="email"), student=st, cat=cat, db=None)
    assert OPEN not in run("get_available_courses", live).data["codes"]
    assert OPEN in run("get_available_courses", demo).data["codes"]
