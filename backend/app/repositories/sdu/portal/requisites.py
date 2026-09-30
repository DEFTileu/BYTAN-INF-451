"""Requisites text -> ``PrerequisiteRule``, only where the text is unambiguous."""

from __future__ import annotations

import re
from typing import Dict, Iterable, List, Optional

from app.domain.models import PrerequisiteRule
from app.repositories.sdu.transcript import normalize_course_code

_CODE = r"[A-Za-z]{2,4}\s?\d{3}"
_LIST = re.compile(rf"^{_CODE}(?:\s*[,;]\s*{_CODE})*$")
_ONE = re.compile(_CODE)


def parse_requisite_codes(text: Optional[str]) -> Optional[List[str]]:
    """The codes in a text that is nothing but course codes separated by commas or semicolons.

    ``None`` for anything else, including empty text: an ``or``, a bracket, a co-requisite
    marker or any other word makes the whole text unreadable, never partially read.
    """
    cleaned = " ".join((text or "").split())
    if not cleaned or _LIST.match(cleaned) is None:
        return None
    codes: List[str] = []
    for found in _ONE.findall(cleaned):
        code = normalize_course_code(found).upper()
        if code not in codes:
            codes.append(code)
    return codes


def build_prerequisite_rules(
    requisites: Dict[str, Optional[str]], known_codes: Iterable[str]
) -> Dict[str, PrerequisiteRule]:
    """A rule per course whose requisites parse and whose codes are all in ``known_codes``.

    A self-reference or a code outside the student's curriculum leaves that course without a rule.
    """
    known = set(known_codes)
    rules: Dict[str, PrerequisiteRule] = {}
    for code, text in requisites.items():
        codes = parse_requisite_codes(text)
        if codes is None or code in codes or not set(codes) <= known:
            continue
        rules[code] = PrerequisiteRule(course_code=code, requires=tuple(codes))
    return rules
