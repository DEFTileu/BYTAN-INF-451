from bytan.catalog import Student, catalog
from bytan.domain.eligibility import check_course, check_selection
from bytan.schemas import Course


def student(passed=(), failed=(), limit=21):
    rows = [{"code": c, "grade": "B", "passed": True} for c in passed]
    rows += [{"code": c, "grade": "F", "passed": False} for c in failed]
    return Student(program="", year=None, credit_limit=limit, transcript=rows)


def course(code, requires=(), corequires=(), credits=5):
    return Course(code=code, title=code, credits=credits, kind="elective", department="X",
                  requires=list(requires), corequires=list(corequires))


def test_open_course_when_prerequisites_are_passed():
    check = check_course(course("INF361", requires=["INF251"]), student(passed=["INF251"]), set())
    assert (check.eligible, check.reason, check.missing, check.retake) == (True, "Open to you", [], False)


def test_missing_prerequisite_is_listed_and_blocks():
    check = check_course(course("INF451", requires=["INF351"]), student(), set())
    assert check.eligible is False
    assert check.missing == ["INF351"]
    assert check.reason == "Needs INF351, which you haven't passed yet"


def test_several_missing_prerequisites_are_joined_in_words():
    check = check_course(course("X", requires=["INF251", "INF264"]), student(), set())
    assert check.reason == "Needs INF251 and INF264, which you haven't passed yet"


def test_already_passed_is_not_eligible_and_names_the_grade():
    check = check_course(course("INF151"), student(passed=["INF151"]), set())
    assert (check.eligible, check.reason) == (False, "Already passed with B")


def test_corequisite_in_the_plan_counts_as_satisfied():
    check = check_course(course("INF361", corequires=["MAT271"]), student(), {"INF361", "MAT271"})
    assert check.eligible is True


def test_corequisite_passed_counts_as_satisfied():
    check = check_course(course("INF361", corequires=["MAT271"]), student(passed=["MAT271"]), set())
    assert check.eligible is True


def test_corequisite_neither_passed_nor_planned_blocks():
    check = check_course(course("INF361", corequires=["MAT271"]), student(), {"INF361"})
    assert check.eligible is False
    assert check.reason == "Needs MAT271 alongside it, which isn't in your plan"


def test_retake_is_eligible_and_flagged():
    check = check_course(course("INF271", requires=["INF251"]), student(passed=["INF251"], failed=["INF271"]), set())
    assert (check.eligible, check.retake) == (True, True)
    assert check.reason == "Retake: you can register again"


def test_retake_with_missing_prerequisite_reports_the_prerequisite():
    check = check_course(course("INF271", requires=["INF251"]), student(failed=["INF271"]), set())
    assert (check.eligible, check.retake) == (False, True)
    assert check.reason == "Needs INF251, which you haven't passed yet"


def test_demo_student_retake_of_inf271_is_flagged():
    demo = Student(program="Information Systems", year=3, credit_limit=21,
                   transcript=[{"code": "INF251", "grade": "B", "passed": True},
                               {"code": "INF271", "grade": "F", "passed": False}])
    check = check_course(catalog().get("INF271"), demo, set())
    assert (check.eligible, check.retake) == (True, True)


def test_selection_ignores_unknown_ids_and_groups_by_course():
    cat = catalog()
    result = check_selection(["INF351-01N", "NOPE-99X", "INF351-02P"], cat, student(passed=["INF251", "INF264"]))
    assert [c.code for c in result.courses] == ["INF351"]
    assert result.credits == 6
    assert result.conflicts == []


def test_selection_sums_credits_and_flags_over_limit():
    cat = catalog()
    result = check_selection(["INF271-01N", "INF271-01P", "INF351-01N", "INF351-02P", "MAT271-01N", "MAT271-02P"],
                             cat, student(passed=["INF251", "INF264", "MAT161"], limit=10))
    assert [c.code for c in result.courses] == ["INF271", "INF351", "MAT271"]
    assert (result.credits, result.credit_limit, result.over_limit) == (16, 10, True)


def test_selection_reports_conflicts_and_coreq_in_same_selection():
    cat = catalog()
    result = check_selection(["INF271-01N", "INF451-01N", "MAT271-01N", "INF361-01N"], cat,
                             student(passed=["INF251", "MAT161", "INF351"]))
    assert [(c.a, c.b) for c in result.conflicts] == [("INF271-01N", "INF451-01N")]
    elective = next(c for c in result.courses if c.code == "INF361")
    assert elective.eligible is True
