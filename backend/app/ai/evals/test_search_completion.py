from __future__ import annotations

import json
from datetime import time

from app.ai.evals.harness import extraction, says, tool_call
from app.ai.orchestration.assistant import Assistant
from app.ai.schemas.intents import Intent
from app.ai.tools.registry import ToolRegistry
from app.domain.models import Catalog, Course, Section, SectionKind, Student, TimeSlot, Weekday
from app.domain.timetable import build_timetables
from app.schemas.timetable import BuildTimetableResponse
from app.services.catalog import CatalogService
from app.services.timetable import TimetableService


def _registry(budget, *, impossible=False):
    sections = [
        Section(
            id=f"INF101-0{index}N",
            course_code="INF101",
            kind=SectionKind.LECTURE,
            number=str(index),
            capacity=30,
            slots=(TimeSlot(Weekday.MONDAY, time(9), time(10)),),
        )
        for index in (1, 2)
    ]
    sections.append(
        Section(
            id="INF102-01N",
            course_code="INF102",
            kind=SectionKind.LECTURE,
            number="1",
            capacity=30,
            slots=(TimeSlot(Weekday.MONDAY if impossible else Weekday.TUESDAY, time(9), time(10)),),
        )
    )
    catalog = Catalog(
        courses={code: Course(code, code, 5) for code in ("INF101", "INF102")},
        sections={section.id: section for section in sections},
    )

    class Repository:
        def catalog(self):
            return catalog

        def default_student(self):
            return Student("anonymous-fixture", None, 1, 20)

    class LimitedTimetableService(TimetableService):
        def build(self, course_codes, preferences=None, *, limit=5):
            return build_timetables(
                course_codes, catalog, preferences, limit=limit, max_combinations=budget
            )

    return ToolRegistry(catalog=CatalogService(Repository()), timetable=LimitedTimetableService())


def test_unfinished_empty_search_cannot_be_interpreted_as_infeasible(fake_model):
    registry = _registry(1)
    fake_model.script(
        extraction(Intent.BUILD_TIMETABLE, course_codes=["INF101", "INF102"]),
        tool_call("build_timetable", course_codes=["INF101", "INF102"]),
        says("No feasible timetable exists."),
    )

    result = Assistant(fake_model, registry).ask("Build a timetable for my selection.")

    typed = BuildTimetableResponse.model_validate(result.tool_results[0].data)
    assert result.tools_called == ["build_timetable"]
    assert not typed.found and not typed.search_complete
    assert typed.search_limit_reached
    assert typed.blocking_pairs == []
    assert "can't confirm" in result.text
    assert "no feasible timetable exists" not in result.text.lower()
    assert len(fake_model.calls) == 2


def test_partial_nonempty_search_preserves_valid_options_and_incomplete_context(fake_model):
    registry = _registry(2)
    fake_model.script(
        extraction(Intent.BUILD_TIMETABLE, course_codes=["INF101", "INF102"]),
        tool_call("build_timetable", course_codes=["INF101", "INF102"]),
        says(
            "A valid timetable was found. Search is incomplete; optimal ranking is not confirmed."
        ),
    )

    result = Assistant(fake_model, registry).ask("Build a timetable for my selection.")

    typed = BuildTimetableResponse.model_validate(result.tool_results[0].data)
    assert typed.found and typed.timetables
    assert not typed.search_complete and typed.search_limit_reached
    context = json.loads(fake_model.calls[-1].messages[-1]["content"])["data"]
    assert context["found"] is True
    assert context["search_complete"] is False
    assert context["search_limit_reached"] is True
    assert context["timetables"]
    assert result.grounding.grounded
    assert "not confirmed" in result.text


def test_complete_empty_search_still_explains_proven_infeasibility(fake_model):
    registry = _registry(100, impossible=True)
    fake_model.script(
        extraction(Intent.BUILD_TIMETABLE, course_codes=["INF101", "INF102"]),
        tool_call("build_timetable", course_codes=["INF101", "INF102"]),
        says("These section groups always overlap. The selection has no feasible timetable."),
    )

    result = Assistant(fake_model, registry).ask("Build a timetable for my selection.")

    typed = BuildTimetableResponse.model_validate(result.tool_results[0].data)
    assert not typed.found
    assert typed.search_complete and not typed.search_limit_reached
    assert typed.blocking_pairs
    assert len(fake_model.calls) == 3
    assert "no feasible timetable" in result.text
