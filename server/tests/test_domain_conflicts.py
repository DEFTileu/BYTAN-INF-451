from bytan.domain.conflicts import find_conflicts
from bytan.schemas import Section, Slot


def sec(sid, *slots):
    return Section(id=sid, course_code=sid.split("-")[0], kind="lecture", number="01", instructor="",
                   capacity=10, enrolled=0, seats_left=10,
                   slots=[Slot(weekday=d, start=s, end=e, room="R") for d, s, e in slots])


def test_no_sections_no_conflicts():
    assert find_conflicts([]) == []


def test_overlap_on_same_day_is_a_conflict_with_the_overlap_window():
    found = find_conflicts([sec("AAA-01N", ("mon", "08:30", "10:20")), sec("BBB-01N", ("mon", "10:00", "11:50"))])
    assert len(found) == 1
    c = found[0]
    assert (c.a, c.b, c.weekday, c.start, c.end) == ("AAA-01N", "BBB-01N", "mon", "10:00", "10:20")


def test_touching_end_to_start_is_not_a_conflict():
    assert find_conflicts([sec("AAA-01N", ("mon", "08:30", "10:20")), sec("BBB-01N", ("mon", "10:20", "11:10"))]) == []


def test_different_weekdays_never_conflict():
    assert find_conflicts([sec("AAA-01N", ("mon", "08:30", "10:20")), sec("BBB-01N", ("tue", "08:30", "10:20"))]) == []


def test_containment_is_a_conflict():
    found = find_conflicts([sec("AAA-01N", ("wed", "08:00", "12:00")), sec("BBB-01N", ("wed", "09:00", "10:00"))])
    assert [(c.start, c.end) for c in found] == [("09:00", "10:00")]


def test_conflict_pair_is_ordered_by_id_regardless_of_input_order():
    found = find_conflicts([sec("ZZZ-01N", ("fri", "08:30", "10:20")), sec("AAA-01N", ("fri", "09:00", "10:00"))])
    assert (found[0].a, found[0].b) == ("AAA-01N", "ZZZ-01N")


def test_one_conflict_per_overlapping_slot_pair():
    x = sec("AAA-01N", ("mon", "08:30", "10:20"), ("wed", "08:30", "10:20"))
    y = sec("BBB-01N", ("mon", "09:00", "09:50"), ("wed", "09:00", "09:50"))
    assert len(find_conflicts([x, y])) == 2


def test_duplicate_section_in_list_does_not_duplicate_conflicts():
    x = sec("AAA-01N", ("mon", "08:30", "10:20"))
    y = sec("BBB-01N", ("mon", "09:00", "10:00"))
    assert len(find_conflicts([x, y, x, y])) == 1


def test_a_section_does_not_conflict_with_itself():
    x = sec("AAA-01N", ("mon", "08:30", "10:20"))
    assert find_conflicts([x, x]) == []
