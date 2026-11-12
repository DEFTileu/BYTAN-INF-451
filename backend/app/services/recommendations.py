"""Recommendation use cases.

The student being ranked for comes from ``app.services.students.StudentResolver`` — the same rule
the profile and eligibility use.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from typing import Optional, Tuple

from app.domain.recommendations import Recommendation, recommend_courses
from app.models.account import AccountModel
from app.schemas.registration import DataGapRead
from app.services.catalog import CatalogService
from app.services.students import StudentResolver


@dataclass(frozen=True)
class RecommendationReport:
    """A ranking plus what the ranking could not know."""

    items: Tuple[Recommendation, ...]
    remaining_credits: Optional[int]
    missing_data: Tuple[DataGapRead, ...] = ()

    @property
    def complete(self) -> bool:
        return not self.missing_data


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
        include_ineligible: bool = False,
        limit: int = 10,
        remaining_credits: Optional[int] = None,
    ) -> Tuple[Recommendation, ...]:
        return self.recommend_report(
            student_id=student_id,
            account=account,
            candidates=candidates,
            include_ineligible=include_ineligible,
            limit=limit,
            remaining_credits=remaining_credits,
        ).items

    def recommend_report(
        self,
        *,
        student_id: Optional[str] = None,
        account: Optional[AccountModel] = None,
        candidates: Optional[Sequence[str]] = None,
        include_ineligible: bool = False,
        limit: int = 10,
        remaining_credits: Optional[int] = None,
    ) -> RecommendationReport:
        catalog = self._catalog.catalog()
        items = recommend_courses(
            self._resolver.resolve(student_id=student_id, account=account),
            catalog,
            candidates=candidates,
            remaining_credits=remaining_credits,
            include_ineligible=include_ineligible,
            limit=limit,
        )
        gaps = []
        if not catalog.prerequisites_known:
            gaps.append(
                DataGapRead(field="prerequisites", message="Prerequisite rules were not supplied.")
            )
        return RecommendationReport(
            items=items, remaining_credits=remaining_credits, missing_data=tuple(gaps)
        )
