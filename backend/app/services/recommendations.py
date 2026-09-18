"""Recommendation use cases."""

from __future__ import annotations

from collections.abc import Sequence
from typing import Optional, Tuple

from app.domain.recommendations import Recommendation, recommend_courses
from app.services.catalog import CatalogService


class RecommendationService:
    def __init__(self, catalog_service: Optional[CatalogService] = None) -> None:
        self._catalog = catalog_service or CatalogService()

    def recommend(
        self,
        *,
        student_id: Optional[str] = None,
        candidates: Optional[Sequence[str]] = None,
        remaining_credits: Optional[int] = None,
        include_ineligible: bool = False,
        limit: int = 10,
    ) -> Tuple[Recommendation, ...]:
        return recommend_courses(
            self._catalog.student(student_id),
            self._catalog.catalog(),
            candidates=candidates,
            remaining_credits=remaining_credits,
            include_ineligible=include_ineligible,
            limit=limit,
        )
