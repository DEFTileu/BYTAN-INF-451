"""Conflict detection and timetable construction use cases."""

from __future__ import annotations

from collections.abc import Iterable, Sequence
from datetime import datetime
from typing import Dict, List, Optional, Tuple

from app.core.errors import DataUnavailableError
from app.domain.models import Preferences, Weekday
from app.domain.timetable import (
    Conflict,
    SectionAlternatives,
    TimetableSearchResult,
    build_timetables,
    find_conflicts,
    find_incomplete_sections,
    suggest_alternative_sections,
)
from app.services.catalog import CatalogService

#: More than this is noise, and the response size starts to matter for the model's context.
MAX_TIMETABLES = 20


class TimetableService:
    def __init__(self, catalog_service: Optional[CatalogService] = None) -> None:
        self._catalog = catalog_service or CatalogService()

    @property
    def section_combinations_verified(self) -> bool:
        return self._catalog.section_combinations_verified

    def seats_fetched_at(self) -> Dict[str, datetime]:
        return self._catalog.seats_fetched_at()

    def detect_conflicts(self, section_ids: List[str]) -> Tuple[Conflict, ...]:
        sections = self._catalog.get_sections(section_ids)
        missing = [section.id for section in sections if not section.slots]
        if missing:
            raise DataUnavailableError(
                "Conflict checking requires meeting times for every selected section.",
                details={"section_ids": missing, "missing_fields": ["schedule"]},
            )
        return find_conflicts(sections)

    def suggest_alternatives(
        self, section_ids: List[str], required_free_days: Iterable[Weekday] = ()
    ) -> Tuple[SectionAlternatives, ...]:
        sections = self._catalog.get_sections(section_ids)
        catalog = self._catalog.catalog_for({section.course_code for section in sections})
        return suggest_alternative_sections(
            sections, catalog, required_free_days=required_free_days
        )

    def build(
        self,
        course_codes: Sequence[str],
        preferences: Optional[Preferences] = None,
        *,
        limit: int = 5,
    ) -> TimetableSearchResult:
        for code in course_codes:
            self._catalog.get_course(code)  # 404 early rather than "no timetable found"
        catalog = self._catalog.catalog()
        incomplete = find_incomplete_sections(course_codes, catalog)
        if incomplete:
            raise DataUnavailableError(
                "Timetable construction requires known schedules and reported capacities.",
                details={
                    "missing_schedule_section_ids": list(incomplete.missing_schedule_section_ids),
                    "unknown_capacity_section_ids": list(incomplete.unknown_capacity_section_ids),
                },
            )
        return build_timetables(
            course_codes,
            catalog,
            preferences,
            limit=min(limit, MAX_TIMETABLES),
        )
