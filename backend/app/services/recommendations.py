"""Recommendation use cases.

The student being ranked for comes from ``app.services.students.StudentResolver`` — the same rule
the profile and eligibility use.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Optional, Tuple

from app.domain.recommendations import Recommendation, recommend_courses
from app.models.account import AccountModel
from app.services.catalog import CatalogService
from app.services.students import StudentResolver


class RecommendationService:
    def __init__(
        self,
        catalog_service: Optional[CatalogService] = None,
        resolver: Optional[StudentResolver] = None,
    ) -> None:
        self._resolver = resolver or StudentResolver(catalog_service)
        self._catalog = self._resolver.catalog

    def recommend(
        self,
        *,
        student_id: Optional[str] = None,
        account: Optional[AccountModel] = None,
        candidates: Optional[Sequence[str]] = None,
        remaining_credits: Optional[int] = None,
        include_ineligible: bool = False,
        limit: int = 10,
    ) -> Tuple[Recommendation, ...]:
        return recommend_courses(
            self._resolver.resolve(student_id=student_id, account=account),
            self._catalog.catalog(),
            candidates=candidates,
            remaining_credits=remaining_credits,
            include_ineligible=include_ineligible,
            limit=limit,
        )
