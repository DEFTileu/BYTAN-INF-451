from datetime import date

from bytan.domain.term import (
    default_semester,
    last_final_semester,
    list_terms,
    make_term,
    next_semester,
    requirements,
    term_id,
)
from tests.planner_data import AUGUST, graded_history, row, sem5_rows


def ids(rows):
    return [r.code for r in rows]


def retaken(rows, *codes):
    """These courses' own rows turned from a result to 'IP', as a retake shows."""
    return [r.model_copy(update={"grade": "IP", "in_progress": True, "passed": False}) if r.code in codes else r
            for r in rows]


def passed_rows(semester, n):
    return [row(f"S{semester}{i}", semester, grade="B") for i in range(n)]


def test_august_window_on_semester_5_defaults_to_fall_semester_5():
    terms = list_terms(sem5_rows(), AUGUST, "demo")
    assert terms.default_term_id == "s5"
    default = next(t for t in terms.terms if t.is_default)
    assert (default.season, default.year, default.year_of_study, default.mode) == ("fall", 2027, 3, "live")
    assert default.label == "Fall 2027 · Semester 5"
    # The next semester is offered as a preview.
    assert [(t.term_id, t.mode) for t in terms.terms] == [("s5", "live"), ("s6", "preview")]


def test_window_on_5_with_some_rows_in_progress_keeps_ip_rows_registered():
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


def test_earliest_window_on_5_defaults_to_5_and_lists_7_separately():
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
    # 2: next (6) is not choosable; the earliest window semester (5) wins
    assert default_semester(base + [row("A", 5, ip=True), row("B", 5, choosable=True), row("C", 6)]) == 5
    # 2 also applies when only later window semesters are choosable
    assert default_semester(base + [row("A", 5, ip=True), row("C", 6), row("D", 8, choosable=True),
                                    row("E", 7, choosable=True)]) == 7
    # 3: no window at all: next, as a preview
    assert default_semester(base + [row("A", 5, ip=True), row("C", 6)]) == 6
    assert default_semester(base + [row("C", 5)]) == 5


def test_courses_passed_ahead_of_their_semester_do_not_move_the_student_forward():
    # Semester 5 is in progress; three semester-6 courses are already passed and the rest of 6 is open.
    rows = graded_history() + [
        row("CSS280", 5, ip=True), row("INF381", 5, ip=True), row("MDE153", 5, grade="A"),
        row("INF395", 6, grade="B+"), row("MDE151", 6, grade="B+"), row("MDE152", 6, grade="B+"),
        row("MDE172", 6, choosable=True), row("INF3XX", 6, kind="elective", slot=True, choosable=True),
        row("XXX3XX", 6, kind="elective", slot=True, choosable=True),
        row("CSS410", 7, choosable=True), row("INF420", 8), row("CSSXXX", 8, kind="elective", slot=True, choosable=True),
    ]
    assert (last_final_semester(rows), default_semester(rows)) == (4, 6)
    terms = list_terms(rows, date(2026, 9, 22), "sdu")
    assert terms.default_term_id == "s6" and [t.term_id for t in terms.terms] == ["s6", "s7", "s8"]
    s6 = terms.terms[0]
    assert (s6.label, s6.mode, s6.in_window) == ("Spring 2027 · Semester 6", "live", True)
    req = requirements(rows, 6)
    assert ids(req.mandatory) == ["MDE172"] and ids(req.slots) == ["INF3XX", "XXX3XX"] and req.debts == []
    later = requirements(rows, 7)
    assert later.debts == [] and ids(later.earlier) == ["MDE172", "INF3XX", "XXX3XX"]


def test_a_summer_retake_does_not_mark_the_semester_in_progress_even_with_debts_left():
    # Semesters 1-5 are behind the student with debts in 4 and 5; the only 'IP' row is a retake of INF271.
    closed = graded_history() + [row("INF351", 5, grade="B"), row("MAT351", 5, grade="A"),
                                 row("O4", 4), row("D5", 5), row("C6", 6)]
    beside_its_f = closed + [row("INF271", 3, ip=True)]
    for rows in (beside_its_f, retaken(closed, "INF271")):
        assert (last_final_semester(rows), next_semester(rows), default_semester(rows)) == (5, 6, 6)
        assert [t.term_id for t in list_terms(rows, AUGUST, "sdu").terms] == ["s6"]
        assert ids(requirements(rows, 6).debts) == ["O4", "D5"]


def test_two_retakes_do_not_outvote_one_course_in_progress():
    rows = retaken(graded_history(), "INF202", "HUM401")
    rows += [row("INF203", 4, grade="B"), row("INF204", 4, grade="A"), row("A5", 5, ip=True),
             row("B5", 5, choosable=True)]
    assert (last_final_semester(rows), next_semester(rows), default_semester(rows)) == (4, 6, 5)


def test_a_late_course_does_not_pull_the_student_back_when_the_next_semester_is_mostly_graded():
    # Each 'IP' row sits in a semester under half graded, but the semester after it is mostly graded and not 'IP'.
    first_three = passed_rows(1, 7) + passed_rows(2, 7) + passed_rows(3, 7)
    four_retakes = retaken(first_three + passed_rows(4, 6), "S30", "S31", "S32", "S33") + [row("A5", 5, choosable=True)]
    late_debt = first_three + passed_rows(4, 2) + [row("D4a", 4, ip=True), row("D4b", 4), row("D4c", 4),
                                                   row("D4d", 4)] + passed_rows(5, 7)
    small = retaken(graded_history(), "INF271") + [row("D3", 3), row("A5", 5)]
    for rows, expected, debts in ((four_retakes, (4, 5, 5), []), (late_debt, (5, 6, 6), ["D4b", "D4c", "D4d"]),
                                  (small, (4, 5, 5), ["D3"])):
        assert (last_final_semester(rows), next_semester(rows), default_semester(rows)) == expected
        assert ids(requirements(rows, expected[2]).debts) == debts


def test_a_retake_in_a_semester_under_half_graded_before_an_unstarted_one_still_marks_it():
    # Documented limit (spec §4.1): these rows are the same as being in semester 4 with two courses passed ahead.
    rows = retaken(passed_rows(1, 7) + passed_rows(2, 7) + passed_rows(3, 7) + passed_rows(4, 3), "S40")
    rows += [row("D4", 4), row("D4b", 4), row("D4c", 4), row("A5", 5, choosable=True)]
    assert (last_final_semester(rows), next_semester(rows), default_semester(rows)) == (3, 5, 5)
    assert requirements(rows, 5).debts == []


def test_a_course_taken_ahead_does_not_move_the_semester_in_progress():
    rows = graded_history() + [row("A5", 5, ip=True), row("B5", 5, ip=True), row("X6", 6, ip=True),
                               row("C6", 6, choosable=True), row("S7", 7, choosable=True)]
    assert (last_final_semester(rows), next_semester(rows), default_semester(rows)) == (4, 6, 6)
    assert [t.term_id for t in list_terms(rows, AUGUST, "sdu").terms] == ["s6", "s7"]
    req = requirements(rows, 6)
    assert ids(req.registered) == ["X6"] and ids(req.mandatory) == ["C6"]
    assert next_semester(graded_history() + [row("A5", 5, ip=True), row("X6", 6, ip=True)]) == 6  # a tie: the earlier
    slots = graded_history() + [row("INF3XX", 5, kind="elective", slot=True, ip=True),
                                row("HUM3XX", 5, kind="elective", slot=True, ip=True), row("X6", 6, ip=True)]
    assert next_semester(slots) == 6  # 'IP' slots with no course picked count for their semester


def test_a_later_semester_passed_ahead_does_not_hide_the_semester_in_progress():
    rows = graded_history() + [row("A5", 5, ip=True), row("B5", 5, ip=True), row("F6", 6), row("F7", 7),
                               row("T8", 8, grade="A")]
    assert (last_final_semester(rows), next_semester(rows), default_semester(rows)) == (4, 6, 6)
    assert requirements(rows, 6).debts == []


def test_with_nothing_in_progress_a_course_passed_ahead_still_counts_as_reaching_its_semester():
    # Documented Q13(b) trade-off: a semester mostly passed ahead still counts (3 of 5 rows).
    rows = graded_history() + [
        row("INF351", 5, grade="B"), row("MAT351", 5, grade="A"),
        row("INF395", 6, grade="B+"), row("MDE151", 6, grade="B+"), row("MDE152", 6, grade="B+"),
        row("C6", 6, choosable=True), row("D6", 6, choosable=True),
    ]
    assert default_semester(rows) == 7
    assert [t.term_id for t in list_terms(rows, AUGUST, "sdu").terms] == ["s7"]
    assert ids(requirements(rows, 7).debts) == ["C6", "D6"]


def test_a_course_being_retaken_now_is_not_a_retake_candidate_or_a_debt():
    rows = graded_history() + [row("INF271", 5, ip=True), row("INF351", 5, choosable=True)]
    req = requirements(rows, 5)
    assert req.retakes == [] and ids(req.debts) == [] and ids(req.registered) == ["INF271"]
    assert ids(requirements(graded_history() + [row("INF351", 5, choosable=True)], 5).retakes) == ["INF271"]


def test_january_with_three_of_seven_rows_passed_ahead_plans_semester_6_without_debts():
    rows = [r for semester in range(1, 6) for r in passed_rows(semester, 7)] + [
        row("INF395", 6, grade="B+"), row("MDE151", 6, grade="B+"), row("MDE152", 6, grade="B+"),
        row("MDE172", 6, choosable=True),
        row("INF3XX", 6, kind="elective", slot=True, choosable=True),
        row("XXX3XX", 6, kind="elective", slot=True, choosable=True),
        row("CSS3XX", 6, kind="elective", slot=True, choosable=True),
        row("CSS410", 7), row("INF420", 8),
    ]
    assert (last_final_semester(rows), next_semester(rows), default_semester(rows)) == (5, 6, 6)
    terms = list_terms(rows, date(2027, 1, 5), "sdu")
    assert terms.default_term_id == "s6"
    assert [t.term_id for t in terms.terms] == ["s6", "s7"]
    req = requirements(rows, 6)
    assert ids(req.mandatory) == ["MDE172"]
    assert ids(req.slots) == ["INF3XX", "XXX3XX", "CSS3XX"]
    assert req.debts == []
    assert requirements(rows, 7).debts == []


def test_between_semesters_with_four_graded_and_fifth_open_defaults_to_5():
    rows = graded_history() + [row("INF351", 5, choosable=True), row("INF451", 6)]
    assert (last_final_semester(rows), next_semester(rows), default_semester(rows)) == (4, 5, 5)
    terms = list_terms(rows, AUGUST, "sdu")
    assert terms.default_term_id == "s5"
    assert [t.term_id for t in terms.terms] == ["s5", "s6"]


def test_choosable_ip_semester_does_not_override_an_earlier_window_semester():
    rows = [r for semester in range(1, 4) for r in passed_rows(semester, 7)] + [
        row("D4", 4, choosable=True), row("A5", 5, ip=True),
        row("B5", 5, choosable=True), row("C6", 6),
    ]
    assert (last_final_semester(rows), next_semester(rows), default_semester(rows)) == (3, 6, 4)
    terms = list_terms(rows, AUGUST, "sdu")
    assert terms.default_term_id == "s4"
    assert [t.term_id for t in terms.terms] == ["s4", "s5"]


def test_exactly_half_graded_does_not_close_a_semester_and_f_counts_as_graded():
    history = passed_rows(1, 7)
    half = history + [row("A2", 2, grade="B"), row("B2", 2, grade="F"), row("C2", 2), row("D2", 2)]
    assert last_final_semester(half) == 1
    mostly = history + [row("A2", 2, grade="B"), row("B2", 2, grade="F"), row("C2", 2)]
    assert last_final_semester(mostly) == 2


def test_summer_retake_with_only_half_of_semester_5_graded_leaves_it_open():
    rows = graded_history() + [row("INF351", 5, grade="B"), row("O4", 4), row("D5", 5), row("C6", 6),
                               row("INF271", 3, ip=True)]
    assert (last_final_semester(rows), next_semester(rows), default_semester(rows)) == (4, 5, 5)
    req = requirements(rows, 5)
    assert ids(req.debts) == ["O4"] and ids(req.mandatory) == ["D5"]


def test_a_half_graded_semester_with_the_rest_in_progress_still_closes():
    # Semester 5: three courses passed ahead and three 'IP'. _semester_in_progress sets those 'IP' rows aside as late
    # courses, so the student is finishing semester 5 and plans semester 6, as on main.
    rows = graded_history() + [
        row("A5", 5, grade="A"), row("B5", 5, grade="B"), row("C5", 5, grade="B+"),
        row("D5", 5, ip=True), row("E5", 5, ip=True), row("F5", 5, ip=True), row("G6", 6),
    ]
    assert (last_final_semester(rows), next_semester(rows), default_semester(rows)) == (5, 6, 6)
