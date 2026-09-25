"""Student profile use cases. Loads the student and the catalog, hands both to the domain."""

from __future__ import annotations

from typing import Optional

from app.domain.profile import StudentProgress, summarize_progress
from app.services.catalog import CatalogService


class ProfileService:
    def __init__(self, catalog_service: Optional[CatalogService] = None) -> None:
        self._catalog = catalog_service or CatalogService()

    def progress(self, *, student_id: Optional[str] = None) -> StudentProgress:
        """``student_id`` omitted falls back to the fixture's default student, as the other
        read endpoints do — there is no account-to-student link yet (see the route)."""

        return summarize_progress(self._catalog.student(student_id), self._catalog.catalog())
