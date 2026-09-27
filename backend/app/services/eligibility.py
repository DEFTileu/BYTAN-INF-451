"""Eligibility use cases.

The student every verdict is about comes from ``app.services.students.StudentResolver`` — the same
rule the profile uses, so a signed-in student's verdicts are computed from the transcript their
profile shows, not from the fixture demo student's.
"""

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
from app.models.account import AccountModel
from app.services.catalog import CatalogService
from app.services.students import StudentResolver


class EligibilityService:
    def __init__(
        self,
        catalog_service: Optional[CatalogService] = None,
        resolver: Optional[StudentResolver] = None,
    ) -> None:
        self._resolver = resolver or StudentResolver(catalog_service)
        self._catalog = self._resolver.catalog

    def check(
        self,
        course_code: str,
        *,
        student_id: Optional[str] = None,
        account: Optional[AccountModel] = None,
        selected_codes: Sequence[str] = (),
    ) -> EligibilityResult:
        catalog = self._catalog.catalog()
        student = self._resolver.resolve(student_id=student_id, account=account)

        if not selected_codes:
            return check_eligibility(course_code, student, catalog)
        cart = [code for code in selected_codes if code != course_code] + [course_code]
        return check_selection(cart, student, catalog)[-1]

    def check_many(
        self,
        course_codes: Sequence[str],
        *,
        student_id: Optional[str] = None,
        account: Optional[AccountModel] = None,
    ) -> Tuple[EligibilityResult, ...]:
        return check_selection(
            course_codes,
            self._resolver.resolve(student_id=student_id, account=account),
            self._catalog.catalog(),
        )

    def check_with_summary(
        self,
        course_codes: Sequence[str],
        *,
        student_id: Optional[str] = None,
        account: Optional[AccountModel] = None,
    ) -> Tuple[Tuple[EligibilityResult, ...], SelectionCreditSummary]:
        """Assess ordered eligibility and the whole selection against the same profile."""
        catalog = self._catalog.catalog()
        student = self._resolver.resolve(student_id=student_id, account=account)
        return (
            check_selection(course_codes, student, catalog),
            summarize_selection_credits(course_codes, student, catalog),
        )

    def unlocked_by(
        self,
        course_code: str,
        *,
        student_id: Optional[str] = None,
        account: Optional[AccountModel] = None,
    ) -> List[str]:
        return list(
            unlocked_by(
                course_code,
                self._resolver.resolve(student_id=student_id, account=account),
                self._catalog.catalog(),
            )
        )
