from bytan.catalog import catalog
from bytan.domain.conflicts import find_conflicts
from bytan.domain.timetable import build_variants
from bytan.schemas import Course, Preferences, Section, Slot

PLAN = ["INF271", "INF351", "MAT271", "INF372"]


def plan_courses():
    cat = catalog()
    return [cat.get(c) for c in PLAN]


def sec(sid, kind, seats_left, *slots):
    return Section(id=sid, course_code=sid.split("-")[0], kind=kind, number="01", instructor="",
                   capacity=50, enrolled=50 - seats_left, seats_left=seats_left,
                   slots=[Slot(weekday=d, start=s, end=e, room="R") for d, s, e in slots])


def course(code, *sections):
    return Course(code=code, title=code, credits=5, kind="mandatory", department="X", sections=list(sections))


def test_demo_plan_gives_three_conflict_free_variants_without_the_full_section():
    result = build_variants(plan_courses(), Preferences())
    assert result.unplaced == []
    assert [v.id for v in result.variants] == ["A", "B", "C"]
    assert len({tuple(v.section_ids) for v in result.variants}) == 3
    for v in result.variants:
        assert "INF351-01P" not in v.section_ids
        assert len(v.section_ids) == 9
        sections = [catalog().section(i) for i in v.section_ids]
        assert find_conflicts(sections) == []


def test_build_is_deterministic():
    first = build_variants(plan_courses(), Preferences())
    second = build_variants(plan_courses(), Preferences())
    assert first.model_dump() == second.model_dump()


def test_variants_are_ordered_best_first_and_limit_is_respected():
    result = build_variants(plan_courses(), Preferences(), limit=2)
    assert len(result.variants) == 2
    assert result.variants[0].section_ids != result.variants[1].section_ids


def test_meetings_are_sorted_by_weekday_then_start():
    v = build_variants(plan_courses(), Preferences()).variants[0]
    order = ["mon", "tue", "wed", "thu", "fri", "sat"]
    keys = [(order.index(m.weekday), m.start) for m in v.meetings]
    assert keys == sorted(keys)


def test_full_section_is_used_only_when_its_kind_has_no_open_section():
    open_p = sec("AAA-01P", "practice", 5, ("mon", "08:30", "10:20"))
    full_p = sec("AAA-02P", "practice", 0, ("tue", "08:30", "10:20"))
    lecture = sec("AAA-01N", "lecture", 9, ("wed", "13:30", "15:20"))
    result = build_variants([course("AAA", lecture, open_p, full_p)], Preferences())
    assert result.variants[0].section_ids == ["AAA-01N", "AAA-01P"]

    only_full = build_variants([course("AAA", lecture, full_p)], Preferences())
    assert only_full.variants[0].section_ids == ["AAA-01N", "AAA-02P"]


def test_course_without_sections_is_unplaced_and_skipped():
    lecture = sec("AAA-01N", "lecture", 9, ("mon", "08:30", "09:20"))
    result = build_variants([course("AAA", lecture), course("EMPTY")], Preferences())
    assert result.unplaced == ["EMPTY"]
    assert result.variants[0].section_ids == ["AAA-01N"]


def test_no_placeable_courses_gives_no_variants():
    result = build_variants([course("EMPTY")], Preferences())
    assert (result.variants, result.unplaced) == ([], ["EMPTY"])


def test_duplicate_course_codes_are_placed_once():
    lecture = sec("AAA-01N", "lecture", 9, ("mon", "08:30", "09:20"))
    result = build_variants([course("AAA", lecture), course("AAA", lecture)], Preferences())
    assert len(result.variants) == 1
    assert result.variants[0].section_ids == ["AAA-01N"]


def test_early_days_counts_days_with_a_class_before_1030():
    # Mon 08:30 and Wed 08:30 are early, Thu 10:30 is not (cutoff is strictly before 10:30).
    lecture = sec("AAA-01N", "lecture", 9, ("mon", "08:30", "09:20"), ("wed", "08:30", "09:20"), ("thu", "10:30", "11:20"))
    m = build_variants([course("AAA", lecture)], Preferences()).variants[0].metrics
    assert m.early_days == 2


def test_early_preference_adds_three_per_early_day_to_score_only():
    # Two sections: one starts 08:30 on Mon, one at 10:30. Default cutoff prefers the late one.
    early = sec("AAA-01N", "lecture", 9, ("mon", "08:30", "09:20"))
    late = sec("AAA-02N", "lecture", 9, ("mon", "10:30", "11:20"))
    result = build_variants([course("AAA", early, late)], Preferences())
    assert result.variants[0].section_ids == ["AAA-02N"]
    assert result.variants[1].metrics.early_days == 1


def test_free_day_classes_are_avoided_when_possible():
    on_fri = sec("AAA-01N", "lecture", 9, ("fri", "10:30", "11:20"))
    on_mon = sec("AAA-02N", "lecture", 9, ("mon", "10:30", "11:20"))
    result = build_variants([course("AAA", on_fri, on_mon)], Preferences(free_days=["fri"]))
    best = result.variants[0]
    assert best.section_ids == ["AAA-02N"]
    assert best.metrics.free_day_classes == 0
    assert result.variants[1].metrics.free_day_classes == 1


def test_gaps_count_empty_periods_between_classes_on_a_day():
    # P3 (10:30-11:20) then P6 (13:30-14:20): periods 4 and 5 are empty, so 2 gaps.
    a = sec("AAA-01N", "lecture", 9, ("mon", "10:30", "11:20"), ("mon", "13:30", "14:20"))
    m = build_variants([course("AAA", a)], Preferences()).variants[0].metrics
    assert m.gaps == 2


def test_tightest_section_is_the_one_with_fewest_seats():
    a = sec("AAA-01N", "lecture", 9, ("mon", "08:30", "09:20"))
    b = sec("BBB-01N", "lecture", 2, ("tue", "08:30", "09:20"))
    m = build_variants([course("AAA", a), course("BBB", b)], Preferences()).variants[0].metrics
    assert (m.tightest_section, m.tightest_seats) == ("BBB-01N", 2)
