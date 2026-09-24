"""Sections / time-slot parsing for the SDU adapter — NOT YET IMPLEMENTED.

BYTAN-16 only had a real raw sample for the transcript/study-plan endpoint (see
``transcript.py`` and ``fixtures/local/transcript-raw.json``). No sample of the sections
endpoint was available — the transcript payload references it as ``sections_action.endpoint``,
e.g. ``"/api/courses/sections/CSS%20410"`` — so its response shape (lecture ``N`` vs. practice
``P`` numbering, instructor, capacity/enrolled, weekday/time encoding) is unknown.

Per the BYTAN-16 task scope: do not guess this shape. Guessing it would mean inventing what a
graded, defensible adapter claims to parse from a system nobody on the team has actually seen
the response of, which is exactly the kind of guessed product/data decision CLAUDE.md and the
``qa-gate`` skill say to stop and ask about instead of shipping.

Follow-up: once a real ``/api/courses/sections/{code}`` response is captured into
``fixtures/local/`` (same process as the transcript sample — see the BYTAN-16 Jira comment
thread), implement ``parse_sections`` against it and wire it into
``app/scripts/export_sdu_transcript.py`` (or a renamed successor once it covers sections too).
Track this under BYTAN-16 or a follow-up issue.
"""

from __future__ import annotations

from typing import Any, Dict, List

from app.domain.models import Section


def parse_sections(raw_rows: List[Dict[str, Any]]) -> List[Section]:
    """Raises ``NotImplementedError`` — see module docstring for why."""
    raise NotImplementedError(
        "SDU sections endpoint shape is unknown; no raw sample was available for BYTAN-16. "
        "Capture a real /api/courses/sections/{code} response into fixtures/local/ and "
        "implement this against it — see app/repositories/sdu/sections.py docstring."
    )
