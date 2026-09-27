"""Eligibility use cases."""

from __future__ import annotations

from collections.abc import Sequence
from typing import List, Optional, Tuple

from app.domain.eligibility import (
    EligibilityResult,
    SelectionCreditSummary,
    check_eligibility,
    check_selection,
    summarize_selection_credits,
    unlocked_by,
)
from app.services.catalog import CatalogService


class EligibilityService:
    def __init__(self, catalog_service: Optional[CatalogService] = None) -> None:
        self._catalog = catalog_service or CatalogService()

    def check(
        self,
        course_code: str,
        *,
        student_id: Optional[str] = None,
        selected_codes: Sequence[str] = (),
    ) -> EligibilityResult:
        catalog = self._catalog.catalog()
        student = self._catalog.student(student_id)

        selected_credits = 0
        for code in selected_codes:
            course = catalog.course(code)
            if course is not None and code != course_code:
                selected_credits += course.credits

        return check_eligibility(
            course_code,
            student,
            catalog,
            selected_credits=selected_credits,
            selected_codes=selected_codes,
        )

    def check_many(
        self,
        course_codes: Sequence[str],
        *,
        student_id: Optional[str] = None,
    ) -> Tuple[EligibilityResult, ...]:
        return check_selection(
            course_codes,
            self._catalog.student(student_id),
            self._catalog.catalog(),
        )

    def check_with_summary(
        self,
        course_codes: Sequence[str],
        *,
        student_id: Optional[str] = None,
    ) -> Tuple[Tuple[EligibilityResult, ...], SelectionCreditSummary]:
        """Assess ordered eligibility and the whole selection against the same profile."""
        catalog = self._catalog.catalog()
        student = self._catalog.student(student_id)
        return (
            check_selection(course_codes, student, catalog),
            summarize_selection_credits(course_codes, student, catalog),
        )

    def unlocked_by(self, course_code: str, *, student_id: Optional[str] = None) -> List[str]:
        return list(
            unlocked_by(
                course_code,
                self._catalog.student(student_id),
                self._catalog.catalog(),
            )
        )
