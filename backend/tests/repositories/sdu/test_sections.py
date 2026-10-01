"""SearchCourse parsing, entirely from invented data (fake codes and teachers)."""

from __future__ import annotations

import json
from datetime import time
from pathlib import Path

import pytest

from app.domain.models import SectionKind, Weekday
from app.repositories.fixtures import FixtureRepository
from app.repositories.sdu.export import write_courses, write_sections
from app.repositories.sdu.sections import merge_sections, parse_schedule, parse_sections
from app.scripts.export_sdu_sections import run


def _node(sid: str, kind: str, number: str, **extra):
    node = {
        "DERS_SOBE_ID": sid,
        "DERS_KOD": "ZZZ 101",
        "SECTION": number,
        "TYPE": kind,
        "TEACHER": "T. Teacher",
        "QUOTA": "30",
        "STUD_COUNT": "12",
        "SCHEDULE": "Пн 09:30–10:20",
    }
    node.update(extra)
    return node


def _response(*nodes) -> dict:
    return {
        "CODE": "1",
        "DATA": "<div class='desc'>ZZZ 101 - Fake Course</div>",
        "DATA2": [{n["DERS_SOBE_ID"]: n for n in nodes}],
    }


def _linked_response() -> dict:
    return _response(
        _node("1", "N", "01", PRACTICE="2", LAB="3"),
        _node("2", "P", "11", SCHEDULE="Вт 10:30–11:20"),
        _node("3", "L", "21", SCHEDULE="Ср 13:30–14:20"),
    )


def test_lecture_practice_and_lab_all_become_sections():
    sections = {s.id: s for s in parse_sections(_linked_response())}
    assert set(sections) == {"ZZZ101-01N", "ZZZ101-11P", "ZZZ101-21L"}
    assert sections["ZZZ101-01N"].kind is SectionKind.LECTURE
    assert sections["ZZZ101-11P"].kind is SectionKind.PRACTICE
    assert sections["ZZZ101-21L"].kind is SectionKind.LAB
    assert sections["ZZZ101-01N"].course_code == "ZZZ101"
    assert sections["ZZZ101-01N"].instructor == "T. Teacher"


def test_bom_and_raw_newlines_are_stripped():
    text = json.dumps(_linked_response(), indent=2).replace('"CODE"', '\r\n"CODE"')
    assert len(parse_sections("﻿" + text)) == 3


def test_dash_schedule_means_no_slots():
    (section,) = parse_sections(_response(_node("1", "N", "01", SCHEDULE="-")))
    assert section.slots == ()


def test_multi_slot_schedule_is_kept_as_given():
    slots = parse_schedule("Чт 14:30–15:20; Чт 15:30–16:20")
    assert [(s.weekday, s.start, s.end) for s in slots] == [
        (Weekday.THURSDAY, time(14, 30), time(15, 20)),
        (Weekday.THURSDAY, time(15, 30), time(16, 20)),
    ]
    assert slots[0].overlaps(slots[1]) is False


def test_back_to_back_slots_do_not_overlap():
    first, second = parse_schedule("Пн 09:00-10:00, Пн 10:00-11:00")
    assert not first.overlaps(second)


@pytest.mark.parametrize(
    "text,day",
    [
        ("Пн 09:00–09:50", Weekday.MONDAY),
        ("Mon 09:00–09:50", Weekday.MONDAY),
        ("Вт 09:00–09:50", Weekday.TUESDAY),
        ("Ср 09:00–09:50", Weekday.WEDNESDAY),
        ("Thu 09:00–09:50", Weekday.THURSDAY),
        ("Пт 09:00–09:50", Weekday.FRIDAY),
        ("Fri 09:00–09:50", Weekday.FRIDAY),
        ("Сб 09:00–09:50", Weekday.SATURDAY),
    ],
)
def test_weekday_abbreviations(text, day):
    assert parse_schedule(text)[0].weekday is day


def test_unrecognised_weekday_names_the_token():
    with pytest.raises(ValueError, match="Xx"):
        parse_schedule("Пн 09:00–09:50; Xx 10:00–10:50")


def test_sunday_is_unsupported_and_named():
    with pytest.raises(ValueError, match="Вс"):
        parse_schedule("Вс 09:00–09:50")


def test_malformed_token_is_not_dropped():
    with pytest.raises(ValueError, match="garbage"):
        parse_schedule("garbage")


def test_slot_that_ends_before_it_starts_is_rejected():
    with pytest.raises(ValueError, match="10:00"):
        parse_schedule("Пн 11:00–10:00")


def test_quota_and_enrolled_parsing_including_empty_strings():
    (full,) = parse_sections(_response(_node("1", "N", "01", QUOTA="69", STUD_COUNT="69")))
    assert (full.capacity, full.enrolled, full.is_full) == (69, 69, True)
    (blank,) = parse_sections(_response(_node("1", "N", "01", QUOTA="", STUD_COUNT="")))
    assert (blank.capacity, blank.enrolled) == (0, 0)
    with pytest.raises(ValueError, match="QUOTA"):
        parse_sections(_response(_node("1", "N", "01", QUOTA="many")))


def test_unknown_type_is_an_error():
    with pytest.raises(ValueError, match="TYPE"):
        parse_sections(_response(_node("1", "X", "01")))


def test_empty_response_has_no_sections():
    assert parse_sections({"CODE": "1", "DATA": "", "DATA2": []}) == []


def test_colliding_section_ids_from_different_portal_rows_raise():
    with pytest.raises(ValueError, match=r"portal rows 1 and 9 both map to ZZZ101-01N"):
        parse_sections(_response(_node("1", "N", "01"), _node("9", "N", "01")))


def test_merge_dedupes_identical_and_rejects_conflicting():
    once = parse_sections(_linked_response())
    assert len(merge_sections([once, parse_sections(_linked_response())])) == 3
    changed = parse_sections(_response(_node("1", "N", "01", QUOTA="99")))
    with pytest.raises(ValueError, match="ZZZ101-01N"):
        merge_sections([once, changed])


def test_written_sections_round_trip_through_the_fixture_repository(tmp_path: Path):
    sections = parse_sections(_linked_response())
    path = write_sections(sections, tmp_path)
    assert path.name == "sections.json"
    (tmp_path / "prerequisites.json").write_text("[]\n", encoding="utf-8")
    (tmp_path / "students.json").write_text("[]\n", encoding="utf-8")
    write_courses([], tmp_path)

    catalog = FixtureRepository(directory=tmp_path).catalog()
    assert {s.id: s for s in sections} == catalog.sections


def test_cli_writes_sections_json_next_to_its_input(tmp_path: Path):
    raw = tmp_path / "sections-raw-zzz101.json"
    raw.write_text("﻿" + json.dumps(_linked_response()), encoding="utf-8")
    assert run(input_dir=tmp_path, output_dir=tmp_path) == 3
    written = json.loads((tmp_path / "sections.json").read_text(encoding="utf-8"))
    assert {row["id"] for row in written} == {"ZZZ101-01N", "ZZZ101-11P", "ZZZ101-21L"}


def test_cli_pseudonymizes_instructors_in_the_written_file(tmp_path: Path):
    response = _response(
        _node("1", "N", "01", TEACHER="Real Person"),
        _node("2", "P", "11", TEACHER="Other Person"),
        _node("3", "L", "21", TEACHER="Real Person"),
    )
    (tmp_path / "sections-raw-a.json").write_text(json.dumps(response), encoding="utf-8")
    run(input_dir=tmp_path, output_dir=tmp_path)
    text = (tmp_path / "sections.json").read_text(encoding="utf-8")
    assert "Real Person" not in text and "Other Person" not in text
    rows = {r["id"]: r["instructor"] for r in json.loads(text)}
    assert rows["ZZZ101-01N"] == rows["ZZZ101-21L"] == "Instructor 01"
    assert rows["ZZZ101-11P"] == "Instructor 02"


def test_portal_day_dot_time_schedule_is_one_fifty_minute_lesson_per_entry():
    first, second = parse_schedule("1.19:30,1.20:30")

    assert (first.weekday, first.start, first.end) == (Weekday.MONDAY, time(19, 30), time(20, 20))
    assert (second.weekday, second.start, second.end) == (
        Weekday.MONDAY,
        time(20, 30),
        time(21, 20),
    )


@pytest.mark.parametrize(
    "number, day",
    [
        ("1", Weekday.MONDAY),
        ("2", Weekday.TUESDAY),
        ("3", Weekday.WEDNESDAY),
        ("4", Weekday.THURSDAY),
        ("5", Weekday.FRIDAY),
        ("6", Weekday.SATURDAY),
    ],
)
def test_portal_day_numbers(number, day):
    (slot,) = parse_schedule(f"{number}.08:30")

    assert (slot.weekday, slot.start, slot.end) == (day, time(8, 30), time(9, 20))


def test_portal_sunday_and_unknown_day_numbers_are_named():
    with pytest.raises(ValueError, match=r"7\.10:00"):
        parse_schedule("1.09:30,7.10:00")
    with pytest.raises(ValueError, match=r"0\.10:00"):
        parse_schedule("0.10:00")


def test_portal_invalid_time_is_named():
    with pytest.raises(ValueError, match=r"2\.25:00"):
        parse_schedule("2.25:00")


def test_a_real_shaped_portal_section_parses():
    raw = {
        "CODE": "1",
        "DATA2": [{"1": _node("1", "N", "01", SCHEDULE="2.08:30")}],
    }

    (section,) = parse_sections(raw)

    assert [(s.weekday, s.start, s.end) for s in section.slots] == [
        (Weekday.TUESDAY, time(8, 30), time(9, 20))
    ]
