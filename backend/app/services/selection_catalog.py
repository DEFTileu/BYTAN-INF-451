"""Resolve only the courses a plan needs, without loading an entire live catalog."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime

from app.core.errors import NotFoundError
from app.domain.models import Catalog
from app.repositories.protocols import DataRepository
from app.repositories.sdu_platform.repository import SduPlatformRepository


@dataclass(frozen=True)
class SelectionCatalog:
    catalog: Catalog
    sections_fetched_at: dict[str, datetime]


def read_selection_catalog(repository: DataRepository, course_codes: list[str]) -> SelectionCatalog:
    profile = repository.profile_catalog()
    for code in course_codes:
        if code not in profile.courses:
            raise NotFoundError(f"No course {code} in the current study data.")
    timestamps = {}
    if isinstance(repository, SduPlatformRepository):
        sections = {}
        for code in course_codes:
            snapshot, timestamps[code] = repository.section_snapshot(code)
            sections.update(
                {section.id: section for section in snapshot if section.course_code == code}
            )
    else:
        sections = {
            key: section
            for key, section in repository.catalog().sections.items()
            if section.course_code in course_codes
        }
    return SelectionCatalog(
        Catalog(
            courses=profile.courses,
            sections=sections,
            prerequisites=profile.prerequisites,
            prerequisites_known=profile.prerequisites_known,
        ),
        timestamps,
    )
