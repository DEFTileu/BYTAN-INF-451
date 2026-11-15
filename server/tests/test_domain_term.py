from datetime import date

from bytan.domain.term import (
    default_semester,
    last_final_semester,
    list_terms,
    make_term,
    requirements,
    term_id,
)
from tests.planner_data import AUGUST, graded_history, row, sem5_rows


def ids(rows):
    return [r.code for r in rows]


def test_august_window_on_semester_5_defaults_to_fall_semester_5():
    terms = list_terms(sem5_rows(), AUGUST, "demo")
    assert terms.default_term_id == "s5"
    default = next(t for t in terms.terms if t.is_default)
    assert (default.season, default.year, default.year_of_study, default.mode) == ("fall", 2027, 3, "live")
    assert default.label == "Fall 2027 · Semester 5"
    # The next semester is offered as a preview.
    assert [(t.term_id, t.mode) for t in terms.terms] == [("s5", "live"), ("s6", "preview")]


def test_add_drop_with_some_rows_in_progress_stays_on_5_and_ip_rows_are_registered():
    rows = graded_history() + [
        row("INF351", 5, ip=True), row("MAT351", 5, choosable=True),
        row("INF3XX", 5, kind="elective", slot=True, choosable=True), row("INF451", 6),
    ]
    assert default_semester(rows) == 5
    req = requirements(rows, 5)
    assert ids(req.registered) == ["INF351"]
    assert ids(req.mandatory) == ["MAT351"]


def test_november_no_window_semester_5_in_progress_defaults_to_spring_6_preview():
    rows = graded_history() + [row("INF351", 5, ip=True), row("MAT351", 5, ip=True), row("INF451", 6)]
    terms = list_terms(rows, date(2027, 11, 15), "sdu")
    default = next(t for t in terms.terms if t.is_default)
    assert (default.term_id, default.season, default.year, default.mode) == ("s6", "spring", 2028, "preview")
    assert default.source == "sdu"


def test_ip_does_not_count_as_a_final_grade():
    rows = graded_history() + [row("INF351", 5, ip=True)]
    assert last_final_semester(rows) == 4


def test_december_window_on_6_defaults_to_6_even_when_an_untaken_semester_5_slot_is_offered_again():
    rows = graded_history() + [
        row("INF351", 5, ip=True),
        row("HUM3XX", 5, kind="elective", slot=True, choosable=True),
        row("INF451", 6, choosable=True), row("INF452", 6, choosable=True),
    ]
    terms = list_terms(rows, date(2027, 12, 10), "sdu")
    assert terms.default_term_id == "s6"
    by_id = {t.term_id: t for t in terms.terms}
    # 5 is listed (its slot is open), 6 is the default; the curriculum here ends at 6, so no 7.
    assert set(by_id) == {"s5", "s6"}
    assert by_id["s5"].mode == "live" and by_id["s5"].year == 2027 and by_id["s6"].year == 2028


def test_add_drop_with_a_semester_7_row_open_defaults_to_5_and_lists_7_separately():
    rows = graded_history() + [
        row("INF351", 5, ip=True), row("MAT351", 5, choosable=True),
        row("INF451", 6), row("INF471", 7, choosable=True), row("INF472", 8),
    ]
    terms = list_terms(rows, date(2027, 9, 5), "sdu")
    assert terms.default_term_id == "s5"
    assert [t.term_id for t in terms.terms] == ["s5", "s6", "s7"]
    s7 = next(t for t in terms.terms if t.term_id == "s7")
    assert s7.mode == "live" and s7.in_window and (s7.season, s7.year) == ("fall", 2028)


def test_window_with_only_electives_falls_back_to_its_earliest_semester():
    rows = graded_history() + [row("INF3XX", 5, kind="elective", slot=True, choosable=True),
                               row("INF471", 7, kind="elective", choosable=True)]
    assert default_semester(rows) == 5


def test_term_id_is_the_semester_number_and_does_not_depend_on_the_date():
    rows = sem5_rows()
    assert make_term(5, rows, AUGUST, "demo").term_id == make_term(5, rows, date(2028, 3, 1), "demo").term_id == "s5"
    assert term_id(5) != term_id(6)


def test_mode_is_per_term():
    rows = sem5_rows()
    assert make_term(5, rows, AUGUST, "demo").mode == "live"
    assert make_term(6, rows, AUGUST, "demo").mode == "preview"


def test_no_rows_at_all_defaults_to_semester_1():
    assert default_semester([]) == 1


def test_debts_from_closed_semesters_include_slots():
    rows = graded_history() + [
        row("INF260", 3), row("HUM2XX", 2, kind="elective", slot=True),
        row("INF351", 5, choosable=True),
    ]
    req = requirements(rows, 5)
    assert ids(req.debts) == ["INF260", "HUM2XX"]


def test_retake_is_a_failed_course_without_a_later_pass():
    rows = graded_history() + [row("INF351", 5, choosable=True)]
    assert ids(requirements(rows, 5).retakes) == ["INF271"]
    passed_later = rows + [row("INF271", 5, grade="B")]
    assert requirements(passed_later, 5).retakes == []


def test_spring_chosen_ahead_lists_untaken_semester_5_rows_as_earlier_not_debts():
    rows = sem5_rows()
    req = requirements(rows, 6)
    assert set(ids(req.earlier)) == {"INF351", "MAT351", "INF3XX"}
    assert req.debts == []
    assert ids(req.mandatory) == ["INF451", "INF452"]


def test_ahead_rows_are_later_semesters_that_are_choosable():
    rows = sem5_rows() + [row("INF481", 8, choosable=True)]
    assert ids(requirements(rows, 5).ahead) == ["INF481"]


def test_slot_keeps_the_course_already_picked_in_the_portal_cart():
    req = requirements(sem5_rows(selected="INF372"), 5)
    assert [(r.code, r.selected_code) for r in req.slots] == [("INF3XX", "INF372")]


def test_elective_with_a_concrete_code_is_a_candidate_not_a_default():
    rows = sem5_rows() + [row("CSC201", 5, kind="elective", choosable=True)]
    req = requirements(rows, 5)
    assert ids(req.electives) == ["CSC201"] and "CSC201" not in ids(req.mandatory)


def test_slot_in_5_and_a_mandatory_row_in_7_both_open_defaults_to_the_next_semester_5():
    rows = graded_history() + [row("INF3XX", 5, kind="elective", slot=True, choosable=True),
                               row("INF471", 7, choosable=True)]
    assert default_semester(rows) == 5


def test_default_rules_in_order():
    base = graded_history()
    # 1: next has a choosable row, even when an earlier window row also exists
    assert default_semester(base + [row("A", 5, choosable=True), row("B", 7, choosable=True)]) == 5
    # 2: nothing choosable in next (6), but the semester with IP rows (5) has a choosable row: add/drop
    assert default_semester(base + [row("A", 5, ip=True), row("B", 5, choosable=True), row("C", 6)]) == 5
    # 3: no choosable row in next or in the IP semester; the earliest window semester wins
    assert default_semester(base + [row("A", 5, ip=True), row("C", 6), row("D", 8, choosable=True),
                                    row("E", 7, choosable=True)]) == 7
    # 4: no window at all: next, as a preview
    assert default_semester(base + [row("A", 5, ip=True), row("C", 6)]) == 6
    assert default_semester(base + [row("C", 5)]) == 5


def test_a_course_being_retaken_now_is_not_a_retake_candidate_or_a_debt():
    rows = graded_history() + [row("INF271", 5, ip=True), row("INF351", 5, choosable=True)]
    req = requirements(rows, 5)
    assert req.retakes == [] and ids(req.debts) == [] and ids(req.registered) == ["INF271"]
    assert ids(requirements(graded_history() + [row("INF351", 5, choosable=True)], 5).retakes) == ["INF271"]
