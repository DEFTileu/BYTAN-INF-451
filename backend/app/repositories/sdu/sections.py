"""Parses raw SDU ``SearchCourse`` responses into ``Section`` rows.

File-based and read-only: input is a response saved under ``fixtures/local/``.
"""

from __future__ import annotations

import json
import re
from datetime import datetime, time, timedelta
from typing import Any, Dict, Iterable, List, Optional, Tuple, Union

from app.domain.models import Section, SectionKind, TimeSlot, Weekday
from app.repositories.sdu.transcript import normalize_course_code

_UTF8_BOM = "﻿"
_NO_SCHEDULE = {"", "-", "–", "—"}
_SLOT = re.compile(r"^(\S+)\s+(\d{1,2}):(\d{2})\s*[-–—]\s*(\d{1,2}):(\d{2})$")
# The portal's raw SCHEDULE: "1.19:30,1.20:30" — weekday number (1 = Monday) and the start of one
# lesson; the end is never sent, every lesson is one 50-minute period.
_PORTAL_SLOT = re.compile(r"^(\d)\.(\d{1,2}):(\d{2})$")
_LESSON = timedelta(minutes=50)
_DAY_NUMBERS = {
    1: Weekday.MONDAY,
    2: Weekday.TUESDAY,
    3: Weekday.WEDNESDAY,
    4: Weekday.THURSDAY,
    5: Weekday.FRIDAY,
    6: Weekday.SATURDAY,
}

_WEEKDAYS: Dict[str, Weekday] = {
    **dict.fromkeys(("пн", "mon"), Weekday.MONDAY),
    **dict.fromkeys(("вт", "tue"), Weekday.TUESDAY),
    **dict.fromkeys(("ср", "wed"), Weekday.WEDNESDAY),
    **dict.fromkeys(("чт", "thu"), Weekday.THURSDAY),
    **dict.fromkeys(("пт", "fri"), Weekday.FRIDAY),
    **dict.fromkeys(("сб", "sat"), Weekday.SATURDAY),
}


def parse_schedule(schedule: Optional[str]) -> Tuple[TimeSlot, ...]:
    """``"1.19:30,1.20:30"`` or ``"Чт 14:30–15:20; Чт 15:30–16:20"`` -> slots. ``"-"``/empty -> ().

    Raises ``ValueError`` naming the offending token; a token is never silently dropped.
    """
    text = (schedule or "").strip()
    if text in _NO_SCHEDULE:
        return ()
    slots: List[TimeSlot] = []
    for token in re.split(r"[;,]", text):
        token = token.strip()
        if not token:
            continue
        portal = _PORTAL_SLOT.match(token)
        if portal is not None:
            slots.append(_portal_slot(token, *portal.groups()))
            continue
        match = _SLOT.match(token)
        if match is None:
            raise ValueError(f"unrecognised schedule token {token!r} in {schedule!r}")
        day, h1, m1, h2, m2 = match.groups()
        weekday = _WEEKDAYS.get(day.lower())
        if weekday is None:
            raise ValueError(f"unrecognised weekday {day!r} in schedule token {token!r}")
        try:
            slots.append(
                TimeSlot(weekday=weekday, start=time(int(h1), int(m1)), end=time(int(h2), int(m2)))
            )
        except ValueError as error:
            raise ValueError(f"invalid time in schedule token {token!r}: {error}") from error
    return tuple(slots)


def _portal_slot(token: str, day: str, hours: str, minutes: str) -> TimeSlot:
    weekday = _DAY_NUMBERS.get(int(day))
    if weekday is None:
        raise ValueError(f"unrecognised weekday {day!r} in schedule token {token!r}")
    try:
        start = time(int(hours), int(minutes))
    except ValueError as error:
        raise ValueError(f"invalid time in schedule token {token!r}: {error}") from error
    end = (datetime.combine(datetime.min, start) + _LESSON).time()
    if end <= start:
        raise ValueError(f"lesson in schedule token {token!r} runs past midnight")
    return TimeSlot(weekday=weekday, start=start, end=end)


def _count(node: Dict[str, Any], key: str) -> int:
    value = str(node.get(key) if node.get(key) is not None else "").strip()
    if not value:
        return 0
    try:
        return int(value)
    except ValueError as error:
        raise ValueError(f"{key} is not a number: {value!r}") from error


def _decode(raw: Union[str, Dict[str, Any]]) -> Dict[str, Any]:
    if isinstance(raw, dict):
        return raw
    text = raw.lstrip(_UTF8_BOM).replace("\r", "").replace("\n", "").strip()
    return json.loads(text)


def _section(node: Dict[str, Any]) -> Section:
    try:
        kind = SectionKind(str(node.get("TYPE", "")).strip())
    except ValueError as error:
        raise ValueError(f"unknown section TYPE {node.get('TYPE')!r}") from error
    code = normalize_course_code(str(node.get("DERS_KOD") or "").strip())
    number = str(node.get("SECTION") or "").strip()
    if not code or not number:
        raise ValueError(f"section without DERS_KOD or SECTION: {node!r}")
    teacher = str(node.get("TEACHER") or "").strip()
    return Section(
        id=f"{code}-{number}{kind.value}",
        course_code=code,
        kind=kind,
        number=number,
        slots=parse_schedule(node.get("SCHEDULE")),
        instructor=teacher or None,
        capacity=_count(node, "QUOTA"),
        enrolled=_count(node, "STUD_COUNT"),
    )


def parse_sections(raw: Union[str, Dict[str, Any]]) -> List[Section]:
    """All sections in one response. Two different rows mapping to one id is an error."""
    groups = _decode(raw).get("DATA2") or []
    sections: Dict[str, Section] = {}
    portal_ids: Dict[str, str] = {}
    for group in groups if isinstance(groups, list) else []:
        for key, node in group.items():
            if not isinstance(node, dict):
                continue
            portal_id = str(node.get("DERS_SOBE_ID") or key)
            section = _section(node)
            if section.id in sections:
                if portal_ids[section.id] == portal_id:
                    continue
                raise ValueError(
                    f"portal rows {portal_ids[section.id]} and {portal_id} both map to {section.id}"
                )
            sections[section.id] = section
            portal_ids[section.id] = portal_id
    return list(sections.values())


def merge_sections(batches: Iterable[List[Section]]) -> List[Section]:
    """Combine responses; the same id with different content is an error."""
    merged: Dict[str, Section] = {}
    for batch in batches:
        for section in batch:
            existing = merged.setdefault(section.id, section)
            if existing != section:
                raise ValueError(f"conflicting rows for section {section.id}")
    return list(merged.values())
