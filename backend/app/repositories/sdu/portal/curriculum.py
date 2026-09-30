"""Parses the ``ShowSearchTypesChanged`` curriculum page into transcript-shaped rows."""

from __future__ import annotations

import codecs
import html
import json
import logging
import re
from dataclasses import dataclass
from typing import Any, Dict, List, Optional, Tuple

from bs4 import BeautifulSoup

from app.core.errors import DataUnavailableError

logger = logging.getLogger(__name__)

_UTF8_BOM = "﻿"
_PASSED_COLOR = "#009900"
_IN_PROGRESS = "IP"
_MIN_CELLS = 10
_CODE, _NAME, _CREDITS, _GRADE, _REQUISITES = 1, 2, 6, 8, 9


@dataclass(frozen=True)
class CurriculumRow:
    semester: int
    portal_code: str
    name: str
    credits: Optional[int]
    grade: Optional[str]
    passed: bool
    course_type: str
    requisites: Optional[str]
    sections_action: bool
    elective_action: bool

    def as_transcript_row(self) -> Dict[str, Any]:
        """The row shape ``app.repositories.sdu.transcript`` reads."""
        return {
            "course_code": self.portal_code,
            "course_name": self.name,
            "credits": self.credits,
            "grade": self.grade,
            "passed": self.passed,
            "course_type": self.course_type,
            "sections_action": "ShowAvailableAllSections" if self.sections_action else None,
            "elective_action": "ShowElectiveCoursesByElCode" if self.elective_action else None,
        }


def extract_html(raw: str) -> str:
    """The HTML in a response that is either plain markup or ``{"DATA": "<html>"}``."""
    text = raw.lstrip(_UTF8_BOM).strip()
    if not text or text.startswith("<"):
        return text
    try:
        payload = json.loads(text.replace("\r", "").replace("\n", ""))
    except json.JSONDecodeError:
        match = re.search(r'"DATA":"(.*)"\}\s*$', text, re.S)
        if match is None:
            return text
        escaped = match.group(1).replace("\\/", "/")
        try:
            return codecs.decode(escaped, "unicode_escape").strip()
        except UnicodeDecodeError:
            return escaped.strip()
    data = payload.get("DATA") if isinstance(payload, dict) else None
    return data.strip() if isinstance(data, str) else ""


def _clean(text: str) -> str:
    # html.parser leaves a semicolon-less "&nbsp" undecoded; unescape resolves it.
    return " ".join(html.unescape(text).replace("\xa0", " ").split())


def _text(cell: Any) -> Optional[str]:
    if cell is None:
        return None
    return _clean(cell.get_text(" ", strip=True)) or None


def _int(cell: Any) -> Optional[int]:
    try:
        return int(_clean(cell.get_text()))
    except (ValueError, AttributeError):
        return None


def _code(cell: Any, passed: bool) -> str:
    """The code shown in the cell; a passed placeholder row names the course actually taken."""
    lines = [_clean(line) for line in cell.get_text("\n", strip=True).split("\n")]
    lines = [line for line in lines if line]
    primary = lines[0] if lines else ""
    if passed and primary.startswith("XXX "):
        taken = cell.find("font", title="Last taken course in transcript")
        real = _clean(taken.get_text(" ", strip=True)) if taken else ""
        if re.match(r"[A-Z]{3}\s+\d{3}", real):
            return real
    return primary


def _name_and_type(cell: Any) -> Tuple[str, str]:
    elective = cell.find("span", title="Elective course") is not None
    name = _clean(cell.get_text(" ", strip=True))
    name = re.sub(r"\*\s*", "", name)
    name = re.sub(r"\[\s*[A-Z]+\s*\]", "", name)
    name = re.sub(r"\([A-Z]+\s+\d+[^)]*\)", "", name)
    return " ".join(name.split()), "elective" if elective else "mandatory"


def _requisites(cell: Any) -> Optional[str]:
    spans = cell.find_all("span")
    if not spans:
        return _text(cell)
    parts = [_clean(span.get("title") or span.get_text(strip=True)) for span in spans]
    return ", ".join(part for part in parts if part) or None


def parse_curriculum(raw: str) -> List[CurriculumRow]:
    """Every parseable row. A malformed row is skipped and counted; a page that yields no rows, or
    a semester block whose rows all fail, raises ``DataUnavailableError`` instead of reading as an
    empty curriculum."""
    soup = BeautifulSoup(extract_html(raw), "html.parser")
    rows: List[CurriculumRow] = []
    skipped = 0
    for marker in soup.find_all("div", class_="num"):
        try:
            semester = int(marker.get_text(strip=True))
        except ValueError:
            continue
        # A fragment with unbalanced tags can detach the marker from its row, but the table still
        # follows it in document order.
        table = marker.find_next("table", class_="clsTbl")
        if table is None:
            continue
        candidates = table.find_all("tr")[1:]
        parsed = 0
        for tr in candidates:
            cells = tr.find_all("td", class_="clsTd")
            if len(cells) < _MIN_CELLS:
                skipped += 1
                continue
            parsed += 1
            passed = _PASSED_COLOR in (tr.get("style") or "")
            grade = _text(cells[_GRADE])
            if grade and grade.upper() == _IN_PROGRESS:
                passed = False
            name, course_type = _name_and_type(cells[_NAME])
            button = tr.find("a", class_="button")
            onclick = (button.get("onclick") or "") if button is not None else ""
            rows.append(
                CurriculumRow(
                    semester=semester,
                    portal_code=_code(cells[_CODE], passed),
                    name=name,
                    credits=_int(cells[_CREDITS]),
                    grade=grade,
                    passed=passed,
                    course_type=course_type,
                    requisites=_requisites(cells[_REQUISITES]),
                    sections_action="ShowAvailableAllSections" in onclick,
                    elective_action="ShowElectiveCoursesByElCode" in onclick,
                )
            )
        if candidates and parsed == 0:
            raise DataUnavailableError(f"semester {semester} of the SDU curriculum is unreadable")
    if not rows:
        raise DataUnavailableError("the SDU curriculum page held no course rows")
    if skipped:
        logger.warning("skipped %d malformed curriculum rows", skipped)
    return rows
