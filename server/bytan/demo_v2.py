"""Demo v2: a synthetic Information Systems student in August 2027, as `CurriculumData` (spec §5.2).

`data/demo_v2.json` holds one list, `curriculum`, of study-plan rows. A row is compact:
  code, title, sem, credits, ects, kind (default mandatory), grade, choosable, selected, req, sections
  slot rows add `slot` (the group name) and `options`: courses that can fill it, with the same fields
  plus `language` and `available`.
`req` is SDU's requisites text. Prerequisites are read from it the way the SDU adapter reads them, so the
rules see the demo exactly as they see real data.
A section is {id, instructor, cap, seats, slots, children}. Its course, kind and number come from the id
('INF351-02P'); `slots` are "mon P3-4 A-301": weekday, SDU periods (P1 starts 08:30, one period is 50
minutes, P3-4 is 10:30-12:20), room.

BYTAN_DEMO_DATA picks another file in data/ (demo_owner.json: the owner's real study plan and grades, replayed at the start of Fall 2026 with his real sections; MDE153, graded A later, stays in progress so semester 5 reads as the current one).

An overlay is a small patch for the eval scenarios (`tests/evals/overlays/<name>.json`):
  description    what the scenario needs
  courses        {code: fields}      merged into a curriculum row or a slot option
  sections       {section id: fields} merged into that section
  replace_sections {code: [section, ...]}  the whole section list of a course
An unknown code or id raises, so a typo in an overlay fails loudly instead of changing nothing.
"""

from __future__ import annotations

import json
import re
from datetime import date
from pathlib import Path

from bytan.config import settings
from bytan.curriculum_data import CurriculumData
from bytan.domain.plan import slot_keys
from bytan.schemas import Course, CurriculumRow, ElectiveOption, Section, Slot

DATA = Path(__file__).parent / "data" / Path(settings().demo_data).name
OVERLAYS = Path(__file__).resolve().parents[1] / "tests" / "evals" / "overlays"

_FIRST_PERIOD = 8 * 60 + 30
_KINDS = {"N": "lecture", "P": "practice", "L": "lab"}
_SLOT = re.compile(r"^(mon|tue|wed|thu|fri|sat) P(\d+)(?:-(\d+))? (.+)$")
_CODE_LABEL = re.compile(r"^([A-Za-z]{2,4})\s*([0-9]{3}[A-Za-z]?)$")


def load_demo(overlay: str | None = None) -> CurriculumData:
    """Build the demo from its JSON, patched by the named overlay. Every call returns fresh objects."""
    raw = json.loads(DATA.read_text())
    if overlay:
        _patch(raw, json.loads((OVERLAYS / f"{overlay}.json").read_text()))

    rows: list[CurriculumRow] = []
    courses: dict[str, Course] = {}
    options_of: dict[int, list[ElectiveOption]] = {}
    for entry in raw["curriculum"]:
        row = _row(entry)
        rows.append(row)
        if not row.is_slot:
            courses[row.code] = _course(entry, row.kind, row.semester, None, raw["departments"])
            continue
        options_of[id(row)] = []
        for opt in entry["options"]:
            courses[opt["code"]] = _course(opt, "elective", row.semester, row.slot_group, raw["departments"])
            options_of[id(row)].append(ElectiveOption(
                code=opt["code"], title=opt["title"], credits=opt["credits"], ects=opt.get("ects"),
                language=opt.get("language"), available=opt.get("available", True)))
    _read_requisites(courses)

    # The plan looks options up by (curriculum semester, slot key within that semester), the key of the
    # semester's slot rows as the plan builds it; only open slots (no grade yet) are offered.
    elective_options: dict[tuple[int, str], list[ElectiveOption] | None] = {}
    for semester in sorted({r.semester for r in rows if r.is_slot}):
        open_slots = [r for r in rows if r.semester == semester and r.is_slot and r.grade is None]
        for key, row in slot_keys(open_slots).items():
            elective_options[semester, key] = options_of[id(row)]
    return CurriculumData(program=raw["program"], rows=rows, courses=courses, elective_options=elective_options,
                          seats_checked_at=None, today=date.fromisoformat(raw["today"]))


def _row(e: dict) -> CurriculumRow:
    grade = e.get("grade")
    return CurriculumRow(
        code=e["code"], title=e["title"], semester=e["sem"], kind=e.get("kind", "mandatory"),
        is_slot="slot" in e, slot_group=e.get("slot"), credits=e["credits"], ects=e.get("ects"), grade=grade,
        passed=bool(grade) and grade not in ("F", "FX", "IP"), in_progress=grade == "IP",
        choosable=e.get("choosable", False), selected_code=e.get("selected"), requisites_text=e.get("req"))


def _course(e: dict, kind: str, semester: int, group: str | None, departments: dict[str, str]) -> Course:
    sections = [_section(s) for s in e.get("sections", [])]
    children = {c for s in sections if s.kind == "lecture" for c in s.children}
    # Same rule as sdu_live._linked: a practice with no lecture must not be hidden behind a lecture-first pick.
    linked = any(s.kind == "lecture" for s in sections) and all(s.id in children for s in sections if s.kind != "lecture")
    return Course(
        code=e["code"], title=e["title"], credits=e["credits"], kind=kind,
        department=departments[re.match(r"[A-Z]+", e["code"]).group()], requisites_text=e.get("req"),
        semester=semester, year=(semester + 1) // 2, ects=e.get("ects"), elective_group=group,
        sections=sections, links_known=linked)


def _section(s: dict) -> Section:
    code, rest = s["id"].split("-")
    return Section(
        id=s["id"], course_code=code, kind=_KINDS[rest[-1]], number=rest[:-1], instructor=s["instructor"],
        capacity=s["cap"], enrolled=s["cap"] - s["seats"], seats_left=s["seats"],
        slots=[_slot(text) for text in s["slots"]], children=s.get("children", []))


def _slot(text: str) -> Slot:
    day, first, last, room = _SLOT.match(text).groups()
    start = _FIRST_PERIOD + 60 * (int(first) - 1)
    end = _FIRST_PERIOD + 60 * (int(last or first) - 1) + 50
    return Slot(weekday=day, start=f"{start // 60:02d}:{start % 60:02d}", end=f"{end // 60:02d}:{end % 60:02d}", room=room)


def _read_requisites(courses: dict[str, Course]) -> None:
    """Same reading as the SDU adapter: a label is a course code or a title in this curriculum, and one
    label BYTAN cannot read leaves the course's prerequisites unknown."""
    by_title = {c.title.casefold(): code for code, c in courses.items()}
    for course in courses.values():
        if not course.requisites_text:
            continue
        found, unread = [], False
        for label in (part.strip() for part in course.requisites_text.split(",")):
            match = _CODE_LABEL.match(label)
            code = (match.group(1) + match.group(2)).upper() if match else by_title.get(label.casefold())
            if code and code != course.code:
                found.append(code)
            elif not code:
                unread = True
        course.requires = list(dict.fromkeys(found))
        course.prerequisites_known = not unread


def _patch(raw: dict, patch: dict) -> None:
    entries = {}
    for e in raw["curriculum"]:
        entries[e["code"]] = e
        entries.update({o["code"]: o for o in e.get("options", [])})
    for code, fields in patch.get("courses", {}).items():
        entries[code].update(fields)
    for code, replacement in patch.get("replace_sections", {}).items():
        entries[code]["sections"] = replacement
    sections = {s["id"]: s for e in entries.values() for s in e.get("sections", [])}
    for sid, fields in patch.get("sections", {}).items():
        sections[sid].update(fields)
