"""What a read-only course-data source looks like to the services above it."""

from __future__ import annotations

from typing import Protocol

from app.domain.models import Catalog, Student


class DataRepository(Protocol):
    def catalog(self) -> Catalog: ...

    def profile_catalog(self) -> Catalog: ...

    def student(self, student_id: str) -> Student: ...

    def default_student(self) -> Student: ...
