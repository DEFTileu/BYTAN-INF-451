"""The grounding check.

Mechanical enforcement of the one rule: **no fact without a tool result**. Every course code and
section id an answer mentions must appear in this turn's tool results.

It catches the regression that matters — a prompt edit that makes the model helpfully add an
example course — and it catches it in CI, without a model call.

It is a floor, not a proof: it checks entities, not claims. A reviewer still reads AI diffs.
"""

from __future__ import annotations

import json
import re
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from typing import List, Set

from app.ai.schemas.tools import ToolResult

#: Course codes look like INF451 / MAT 271; section ids like INF351-01N.
SECTION_PATTERN = re.compile(r"\b([A-Z]{2,4}\s?\d{3})-(\d{2}[NP])\b")
COURSE_PATTERN = re.compile(r"\b([A-Z]{2,4})\s?(\d{3})\b")

#: Phrases that assert a verdict the assistant may only repeat from a tool result.
ELIGIBILITY_CLAIMS = re.compile(
    r"\b(you can take|you are eligible|you're eligible|you may take|you cannot take|"
    r"you are not eligible|you're not eligible|is locked|is open to you)\b",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class GroundingReport:
    grounded: bool
    ungrounded_courses: Sequence[str] = ()
    ungrounded_sections: Sequence[str] = ()
    unsupported_eligibility_claim: bool = False

    def describe(self) -> str:
        parts: List[str] = []
        if self.ungrounded_courses:
            parts.append(f"courses not in any tool result: {', '.join(self.ungrounded_courses)}")
        if self.ungrounded_sections:
            parts.append(f"sections not in any tool result: {', '.join(self.ungrounded_sections)}")
        if self.unsupported_eligibility_claim:
            parts.append("claims eligibility without an eligibility tool result")
        return "; ".join(parts) or "grounded"


def _normalize_course(text: str) -> str:
    return text.replace(" ", "").upper()


def entities_in(text: str) -> tuple[Set[str], Set[str]]:
    """Course codes and section ids mentioned in ``text``."""

    sections = {
        f"{_normalize_course(code)}-{number}" for code, number in SECTION_PATTERN.findall(text)
    }
    courses = {
        _normalize_course(f"{prefix}{number}") for prefix, number in COURSE_PATTERN.findall(text)
    }
    # A section id contains a course code; do not report the course twice.
    return courses, sections


def _tool_text(results: Iterable[ToolResult]) -> str:
    chunks: List[str] = []
    for result in results:
        chunks.append(result.tool)
        if result.message:
            chunks.append(result.message)
        if result.data is not None:
            chunks.append(json.dumps(result.data, default=str))
        if result.details:
            chunks.append(json.dumps(result.details, default=str))
    return " ".join(chunks)


def check_grounding(answer: str, tool_results: Sequence[ToolResult]) -> GroundingReport:
    """Verify every entity in ``answer`` appears in ``tool_results``."""

    available_text = _tool_text(tool_results)
    available_courses, available_sections = entities_in(available_text.upper())

    claimed_courses, claimed_sections = entities_in(answer)

    ungrounded_courses = sorted(claimed_courses - available_courses)
    ungrounded_sections = sorted(claimed_sections - available_sections)

    claims_eligibility = bool(ELIGIBILITY_CLAIMS.search(answer))
    eligibility_tools = {"check_eligibility", "explain_locked_course"}
    has_eligibility_result = any(r.tool in eligibility_tools and r.ok for r in tool_results)
    unsupported_claim = claims_eligibility and not has_eligibility_result

    return GroundingReport(
        grounded=not (ungrounded_courses or ungrounded_sections or unsupported_claim),
        ungrounded_courses=ungrounded_courses,
        ungrounded_sections=ungrounded_sections,
        unsupported_eligibility_claim=unsupported_claim,
    )
