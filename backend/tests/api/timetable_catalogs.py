"""Hand-built catalogs behind the timetable routes, for scenarios the synthetic fixture lacks."""

from __future__ import annotations

from contextlib import contextmanager

from app.api.dependencies.services import get_timetable_service
from app.domain.models import SectionKind, Weekday
from app.repositories.fixtures import FixtureRepository
from app.services.catalog import CatalogService
from app.services.timetable import TimetableService
from tests.conftest import section, slot, tiny_catalog


class _HandBuiltRepository(FixtureRepository):
    def __init__(self, catalog):
        super().__init__()
        self._hand_built = catalog

    def catalog(self):
        return self._hand_built


@contextmanager
def serving_sections(client, *sections):
    service = TimetableService(CatalogService(_HandBuiltRepository(tiny_catalog(*sections))))
    client.app.dependency_overrides[get_timetable_service] = lambda: service
    try:
        yield
    finally:
        client.app.dependency_overrides.pop(get_timetable_service, None)


def two_day_lectures(code: str):
    """One lecture on Monday 09:00 and one on Tuesday 09:00."""

    return (
        section(f"{code}-01N", code, SectionKind.LECTURE, slot(Weekday.MONDAY, "09:00", "10:00")),
        section(f"{code}-02N", code, SectionKind.LECTURE, slot(Weekday.TUESDAY, "09:00", "10:00")),
    )
