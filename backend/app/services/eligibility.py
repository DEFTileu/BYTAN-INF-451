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
    check_eligibility,
    check_selection,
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
        account: Optional[AccountModel] = None,
    ) -> Tuple[EligibilityResult, ...]:
        return check_selection(
            course_codes,
            self._resolver.resolve(student_id=student_id, account=account),
            self._catalog.catalog(),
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
