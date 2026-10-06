"""One registration context from the request's repository and resolved student."""

from __future__ import annotations

from typing import Optional

from app.domain.models import Preferences
from app.models.account import AccountModel, AuthMethod
from app.schemas.catalog import CourseRead
from app.schemas.registration import (
    DataGapRead,
    RegistrationContextRead,
    RegistrationStudentRead,
)
from app.schemas.timetable import PreferencesRequest
from app.services.students import StudentResolver


class RegistrationContextService:
    def __init__(
        self,
        resolver: StudentResolver,
        account: Optional[AccountModel] = None,
        preferences: Optional[Preferences] = None,
    ) -> None:
        self.resolver = resolver
        self.account = account
        self.preferences = preferences or Preferences()

    def read(self) -> RegistrationContextRead:
        student = self.resolver.resolve(account=self.account)
        catalog = self.resolver.catalog.catalog()
        gaps = []
        if not catalog.prerequisites_known:
            gaps.append(
                DataGapRead(field="prerequisites", message="Prerequisite rules were not supplied.")
            )
        if not student.credit_limit_known:
            gaps.append(
                DataGapRead(
                    field="credit_limit", message="The semester credit limit was not supplied."
                )
            )
        if student.program is None:
            gaps.append(
                DataGapRead(field="program", message="The degree program was not supplied.")
            )
        missing_courses = sorted(set(student.study_plan) - set(catalog.courses))
        if missing_courses:
            gaps.append(
                DataGapRead(
                    field="courses",
                    message="Study-plan courses are missing from the catalog.",
                    course_codes=missing_courses,
                )
            )
        unscheduled = sorted(s.id for s in catalog.sections.values() if not s.slots)
        if unscheduled:
            gaps.append(
                DataGapRead(
                    field="schedule",
                    message="Some sections have no known meeting times.",
                    section_ids=unscheduled,
                )
            )
        source = "fixture"
        if self.account is not None:
            if self.account.auth_method == AuthMethod.SDU.value:
                source = "sdu"
            elif self.account.student_id:
                source = "stored"
        return RegistrationContextRead(
            source=source,
            student=RegistrationStudentRead(
                program=student.program,
                year=student.year,
                credit_limit=student.credit_limit,
                credit_limit_known=student.credit_limit_known,
                passed_codes=sorted(student.passed_codes),
                failed_codes=sorted(student.failed_codes),
                study_plan=list(student.study_plan),
                interests=list(student.interests),
            ),
            prerequisites_known=catalog.prerequisites_known,
            offered_courses=[
                CourseRead.from_domain(catalog.courses[code])
                for code in sorted(catalog.courses)
                if catalog.sections_for(code)
            ],
            section_count=len(catalog.sections),
            preferences=PreferencesRequest(
                earliest_start=self.preferences.earliest_start,
                latest_end=self.preferences.latest_end,
                preferred_free_days=list(self.preferences.preferred_free_days),
                required_free_days=list(self.preferences.required_free_days),
                preferred_instructors=list(self.preferences.preferred_instructors),
            ),
            missing_data=gaps,
        )
