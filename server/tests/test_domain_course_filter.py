"""The catalog page's rules: which courses the planned semester offers and which match the filters. No database, no SDU."""

from bytan.domain.course_filter import CourseQuery, catalog_notices, filter_courses, filter_options, offered_courses
from bytan.schemas import Course, ElectiveOption
from tests.planner_data import course, row, sec


def option(code, available=True):
    return ElectiveOption(code=code, title=code, credits=4, available=available)


def codes(found):
    return [c.code for c in found]


def lecture(code, day="mon", start="08:30", end="10:20"):
    return sec(f"{code}-01N", "lecture", 10, (day, start, end))


# ---------- offered now ----------

def test_a_course_with_sections_is_offered_even_when_its_row_is_a_failed_attempt():
    rows = [row("INF271", 3, grade="F")]
    courses = {"INF271": course("INF271", lecture("INF271"))}
    assert codes(offered_courses(rows, courses, {})) == ["INF271"]


def test_a_choosable_open_row_is_offered_while_its_sections_are_unavailable():
    rows = [row("CSS410", 5, choosable=True)]
    found = offered_courses(rows, {"CSS410": course("CSS410")}, {})
    assert codes(found) == ["CSS410"] and found[0].sections == []


def closed_year():
    """Semesters 1 and 2 graded, semester 3 running: the planner plans semester 4."""
    return [row("MAT101", 1, grade="A"), row("INF201", 2, grade="B"), row("INF301", 3, ip=True)]


def test_outside_a_registration_window_the_planned_semester_is_listed_without_sections():
    rows = closed_year() + [row("INF351", 4), row("INF352", 4), row("INF3XX", 4, kind="elective", slot=True),
                            row("INF451", 5)]
    courses = {r.code: course(r.code) for r in rows if not r.is_slot}
    options = {(4, "INF3XX"): None}
    found = offered_courses(rows, courses, options)
    assert codes(found) == ["INF351", "INF352"] and all(c.sections == [] for c in found)
    assert catalog_notices(rows, courses, options, found) == ["electives_not_listed"]


def test_a_passed_course_and_one_taken_in_another_semester_are_not_offered_even_with_sections():
    rows = closed_year() + [row("INF351", 4), row("OLD100", 2, grade="B", choosable=True)]
    courses = {r.code: course(r.code, lecture(r.code)) for r in rows}
    assert codes(offered_courses(rows, courses, {})) == ["INF351"]


def test_a_course_already_registered_for_the_planned_semester_stays_listed():
    rows = [row("MAT101", 1, grade="A"), row("INF201", 2, grade="B"),
            row("INF301", 3, ip=True), row("INF302", 3, choosable=True)]
    courses = {r.code: course(r.code) for r in rows}
    assert codes(offered_courses(rows, courses, {})) == ["INF301", "INF302"]


def test_a_later_semester_is_offered_only_where_the_source_offers_choose():
    rows = closed_year() + [row("INF351", 4, choosable=True), row("INF451", 5), row("INF452", 5, choosable=True)]
    courses = {r.code: course(r.code) for r in rows}
    assert codes(offered_courses(rows, courses, {})) == ["INF351", "INF452"]


def test_available_options_of_a_choosable_open_slot_are_offered_and_the_slot_itself_is_not():
    rows = [row("INF3XX", 5, kind="elective", slot=True, choosable=True)]
    courses = {"INF361": course("INF361", kind="elective"), "INF372": course("INF372", kind="elective")}
    options = {(5, "INF3XX"): [option("INF361"), option("INF372", available=False)]}
    assert codes(offered_courses(rows, courses, options)) == ["INF361"]


def test_options_of_another_semesters_slot_the_source_does_not_offer_yet_are_not_offered():
    rows = closed_year() + [row("INF351", 4), row("INF4XX", 6, kind="elective", slot=True)]
    courses = {"INF351": course("INF351"), "INF456": course("INF456", kind="elective")}
    options = {(6, "INF4XX"): [option("INF456")]}
    found = offered_courses(rows, courses, options)
    assert codes(found) == ["INF351"]
    assert catalog_notices(rows, courses, {(6, "INF4XX"): None}, found) == []


def test_options_of_a_filled_slot_are_not_offered():
    rows = [row("INF3XX", 5, kind="elective", slot=True, choosable=True, grade="A", selected="INF361")]
    courses = {"INF372": course("INF372", kind="elective")}
    assert offered_courses(rows, courses, {(5, "INF3XX"): [option("INF372")]}) == []


def test_a_semester_that_repeats_a_slot_code_reads_each_slot_with_its_own_options():
    rows = [row("INF3XX", 5, kind="elective", slot=True, choosable=True),
            row("INF3XX", 5, kind="elective", slot=True, choosable=True)]
    courses = {"INF361": course("INF361"), "INF372": course("INF372")}
    options = {(5, "INF3XX"): [option("INF361")], (5, "INF3XX#2"): [option("INF372", available=False)]}
    assert codes(offered_courses(rows, courses, options)) == ["INF361"]


def test_options_that_failed_to_load_and_codes_without_a_course_record_are_skipped_and_reported():
    rows = [row("INF3XX", 5, kind="elective", slot=True, choosable=True), row("GHOST1", 5, choosable=True)]
    options = {(5, "INF3XX"): None}
    assert offered_courses(rows, {}, options) == []
    assert catalog_notices(rows, {}, options, []) == ["electives_unavailable"]


def test_sections_that_failed_to_load_are_reported_for_offered_courses_only():
    rows = closed_year() + [row("INF351", 4, choosable=True)]
    courses = {r.code: course(r.code) for r in rows}
    found = offered_courses(rows, courses, {})
    assert catalog_notices(rows, courses, {}, found, frozenset({"INF351"})) == ["sections_unavailable"]
    assert catalog_notices(rows, courses, {}, found, frozenset({"MAT101"})) == []


def test_notices_come_in_a_fixed_order_and_once_each():
    rows = closed_year() + [row("INF351", 4, choosable=True), row("INF3XX", 4, kind="elective", slot=True),
                            row("HUM3XX", 4, kind="elective", slot=True), row("INF4XX", 5, kind="elective", slot=True, choosable=True)]
    courses = {"INF351": course("INF351")}
    options = {(4, "INF3XX"): None, (4, "HUM3XX"): None, (5, "INF4XX"): None}
    found = offered_courses(rows, courses, options)
    assert catalog_notices(rows, courses, options, found, frozenset({"INF351"})) == [
        "electives_not_listed", "electives_unavailable", "sections_unavailable"]


def test_offered_courses_come_by_code_with_sections_and_slots_in_reading_order():
    late = sec("INF351-02P", "practice", 5, ("fri", "10:30", "11:20"), ("mon", "13:30", "14:20"), ("mon", "08:30", "09:20"))
    messy = course("INF351", sec("INF351-01L", "lab", 5), late, sec("INF351-01P", "practice", 5),
                   sec("INF351-02N", "lecture", 5), sec("INF351-01N", "lecture", 5))
    courses = {"MAT351": course("MAT351", lecture("MAT351")), "INF351": messy}
    found = offered_courses([], courses, {})
    assert codes(found) == ["INF351", "MAT351"]
    assert [s.id for s in found[0].sections] == ["INF351-01N", "INF351-02N", "INF351-01P", "INF351-02P", "INF351-01L"]
    assert [(s.weekday, s.start) for s in found[0].sections[3].slots] == [("mon", "08:30"), ("mon", "13:30"), ("fri", "10:30")]
    assert [s.id for s in messy.sections][0] == "INF351-01L" and late.slots[0].weekday == "fri"


# ---------- filters ----------

def catalog() -> list[Course]:
    return [
        course("INF351", lecture("INF351", "mon"), sec("INF351-01P", "practice", 3, ("wed", "10:30", "11:20")),
               title="Databases", credits=5),
        course("MAT351", lecture("MAT351", "tue"), title="Numerical Methods", credits=4).model_copy(
            update={"department": "Mathematics"}),
        course("HUM351", lecture("HUM351", "mon"), title="Ethics of Data", kind="elective", credits=3).model_copy(
            update={"department": "Humanities"}),
        course("CSS410", title="Compilers", kind="elective", credits=5),
    ]


def test_no_filter_returns_every_course():
    assert codes(filter_courses(catalog(), CourseQuery())) == ["INF351", "MAT351", "HUM351", "CSS410"]


def test_text_matches_code_or_title_whatever_the_case_and_ignores_outer_spaces():
    assert codes(filter_courses(catalog(), CourseQuery(text="  mat3 "))) == ["MAT351"]
    assert codes(filter_courses(catalog(), CourseQuery(text="DATA"))) == ["INF351", "HUM351"]


def test_credits_match_exactly():
    assert codes(filter_courses(catalog(), CourseQuery(credits=5))) == ["INF351", "CSS410"]
    assert filter_courses(catalog(), CourseQuery(credits=6)) == []


def test_weekday_matches_a_course_when_any_of_its_sections_meets_that_day():
    assert codes(filter_courses(catalog(), CourseQuery(weekday="mon"))) == ["INF351", "HUM351"]
    assert codes(filter_courses(catalog(), CourseQuery(weekday="wed"))) == ["INF351"]


def test_a_course_without_sections_matches_no_weekday():
    assert "CSS410" not in codes(filter_courses(catalog(), CourseQuery(weekday="mon")))
    assert filter_courses(catalog(), CourseQuery(weekday="sat")) == []


def test_kind_and_department_filter_on_the_course_fields():
    assert codes(filter_courses(catalog(), CourseQuery(kind="elective"))) == ["HUM351", "CSS410"]
    assert codes(filter_courses(catalog(), CourseQuery(department=" mathematics "))) == ["MAT351"]
    assert filter_courses(catalog(), CourseQuery(department="Math")) == []


def test_elective_group_filters_on_the_slot_group_a_course_belongs_to():
    groups = [None, None, "Humanities electives", "Technical electives"]
    grouped = [c.model_copy(update={"elective_group": g}) for c, g in zip(catalog(), groups)]
    assert codes(filter_courses(grouped, CourseQuery(elective_group=" technical ELECTIVES "))) == ["CSS410"]
    assert filter_options(grouped).elective_groups == ["Humanities electives", "Technical electives"]
    assert filter_options(catalog()).elective_groups == []


def test_filters_combine_with_and():
    assert codes(filter_courses(catalog(), CourseQuery(text="data", credits=5, weekday="mon"))) == ["INF351"]
    assert filter_courses(catalog(), CourseQuery(text="data", credits=5, weekday="tue")) == []
    assert codes(filter_courses(catalog(), CourseQuery(credits=3, weekday="mon", kind="elective",
                                                       department="Humanities"))) == ["HUM351"]


def test_filter_options_list_what_the_courses_have_in_reading_order():
    options = filter_options(catalog())
    assert options.credits == [3, 4, 5]
    assert options.weekdays == ["mon", "tue", "wed"]
    assert options.kinds == ["mandatory", "elective"]
    assert options.departments == ["Humanities", "Mathematics", "X"]


def test_filter_options_leave_out_what_the_data_does_not_carry():
    bare = [course("INF351").model_copy(update={"department": ""})]
    options = filter_options(bare)
    assert (options.credits, options.weekdays, options.kinds, options.departments) == ([5], [], ["mandatory"], [])
    empty = filter_options([])
    assert (empty.credits, empty.weekdays, empty.kinds, empty.departments) == ([], [], [], [])
