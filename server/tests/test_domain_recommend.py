from bytan.catalog import Catalog, Student, catalog
from bytan.domain.recommend import recommend
from bytan.schemas import Course, Section, Slot


def student(passed=(), plan=(), interests=("Computer Science",)):
    rows = [{"code": c, "grade": "B", "passed": True} for c in passed]
    return Student(program="", year=None, credit_limit=21, interests=list(interests),
                   study_plan=list(plan), transcript=rows)


def open_section(code):
    return Section(id=f"{code}-01N", course_code=code, kind="lecture", number="01", instructor="",
                   capacity=10, enrolled=0, seats_left=10, slots=[Slot(weekday="mon", start="08:30", end="09:20", room="R")])


def elective(code, department="Computer Science", requires=(), open_seats=True):
    sections = [open_section(code)] if open_seats else []
    return Course(code=code, title=f"{code} title", credits=5, kind="elective", department=department,
                  requires=list(requires), sections=sections)


def demo_codes(result):
    return [r.code for r in result]


def test_demo_student_gets_electives_only_and_plan_electives_last():
    result = recommend(student(passed=["INF251", "INF264", "INF151", "MAT161"], plan=["INF271", "INF351", "MAT271", "INF372"]),
                       catalog())
    assert demo_codes(result) == ["INF361", "INF372"]
    assert result[-1].reasons == ["Already in your plan"]
    assert "Matches your interest in Computer Science" in result[0].reasons


def test_passed_electives_are_not_recommended():
    result = recommend(student(passed=["INF372"], plan=[]), catalog())
    assert "INF372" not in demo_codes(result)


def test_elective_with_missing_prerequisite_is_skipped():
    result = recommend(student(passed=["MAT161"], plan=[]), catalog())
    assert "INF361" not in demo_codes(result)  # needs INF251


def test_corequisite_in_the_study_plan_does_not_block():
    result = recommend(student(passed=["INF251", "MAT161"], plan=["MAT271"]), catalog())
    assert "INF361" in demo_codes(result)


def test_unlocks_and_interest_and_open_seats_add_to_score_and_reasons():
    base = elective("BASE")                       # interest +2, unlocks TOP +1, open seats +1
    feeder = elective("TOP", requires=["BASE"], department="Other")
    cat = Catalog([base, feeder, elective("FULL", department="Other", open_seats=False)])
    result = recommend(student(), cat)
    assert [r.code for r in result] == ["BASE", "FULL"]  # TOP needs BASE, so it is skipped
    assert result[0].score == 4
    assert (result[1].score, result[1].reasons) == (0, ["Open to you"])
    assert result[0].reasons == ["Matches your interest in Computer Science", "Unlocks TOP", "Seats are open"]


def test_candidates_are_sorted_by_score_then_code():
    cat = Catalog([elective("ZZZ", department="Other"), elective("AAA", department="Other")])
    result = recommend(student(), cat)
    assert demo_codes(result) == ["AAA", "ZZZ"]


def test_limit_is_respected():
    cat = Catalog([elective(f"E{i}") for i in range(7)])
    assert len(recommend(student(), cat)) == 5
    assert len(recommend(student(), cat, limit=2)) == 2


def test_mandatory_courses_are_never_recommended():
    result = recommend(student(), catalog())
    assert not {"INF451", "INF271", "MAT271"} & set(demo_codes(result))
