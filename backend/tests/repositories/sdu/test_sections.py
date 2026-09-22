"""BYTAN-16 leaves sections/time-slot parsing unimplemented - no real raw sample exists yet.

This locks in that ``parse_sections`` fails loudly (not silently, not with invented data) until
a real ``/api/courses/sections/{code}`` sample lands and the follow-up implements it.
"""

from __future__ import annotations

import pytest

from app.repositories.sdu.sections import parse_sections


def test_parse_sections_is_not_implemented():
    with pytest.raises(NotImplementedError):
        parse_sections([{"anything": "at all"}])
