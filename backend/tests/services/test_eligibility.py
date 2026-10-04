from __future__ import annotations

from app.domain.models import Catalog, Course, PrerequisiteRule, Student
from app.services.catalog import CatalogService
from app.services.eligibility import EligibilityService


def test_single_course_check_validates_selected_corequisite():
    class Repository:
        def catalog(self):
            return Catalog(
                courses={code: Course(code, code, 5) for code in ("A1", "B2", "C3")},
                prerequisites={
                    "A1": PrerequisiteRule("A1", corequires=("B2",)),
                    "B2": PrerequisiteRule("B2", requires=("C3",)),
                },
            )

        def default_student(self):
            return Student("s", None, 1, 20)

    result = EligibilityService(CatalogService(Repository())).check("A1", selected_codes=["B2"])

    assert not result.eligible
    assert result.missing_prerequisites == ("B2",)
