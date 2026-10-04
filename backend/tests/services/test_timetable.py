from __future__ import annotations

import pytest

from app.core.errors import DataUnavailableError
from app.domain.models import SectionKind
from app.services.timetable import TimetableService
from tests.conftest import section


def test_missing_meeting_times_do_not_become_a_no_conflict_claim():
    class Catalog:
        def get_sections(self, section_ids):
            return (section("A-1N", "A", SectionKind.LECTURE),)

    service = TimetableService(Catalog())

    with pytest.raises(DataUnavailableError) as caught:
        service.detect_conflicts(["A-1N"])

    assert caught.value.details == {"section_ids": ["A-1N"], "missing_fields": ["schedule"]}
