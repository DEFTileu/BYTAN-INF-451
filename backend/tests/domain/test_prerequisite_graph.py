from __future__ import annotations

import pytest

from app.domain.eligibility.graph import validate_prerequisite_graph
from app.domain.eligibility.rules import check_eligibility
from app.domain.models import Catalog, CompletedCourse, Course, PrerequisiteRule, Student


@pytest.mark.parametrize(
    ("rules", "message"),
    [
        ([PrerequisiteRule("Z")], "unknown course"),
        ([PrerequisiteRule("A", requires=("Z",))], "unknown requires target"),
        ([PrerequisiteRule("A", corequires=("Z",))], "unknown corequires target"),
        ([PrerequisiteRule("A"), PrerequisiteRule("A")], "duplicate prerequisite rule"),
        ([PrerequisiteRule("A", requires=("B", "B"))], "duplicate requires edge"),
        ([PrerequisiteRule("A", corequires=("B", "B"))], "duplicate corequires edge"),
        ([PrerequisiteRule("A", requires=("A",))], "prerequisite cycle: A -> A"),
        (
            [PrerequisiteRule("A", requires=("B",)), PrerequisiteRule("B", requires=("A",))],
            "prerequisite cycle: A -> B -> A",
        ),
    ],
)
def test_rejects_invalid_graph(rules, message):
    with pytest.raises(ValueError, match=message):
        validate_prerequisite_graph(("A", "B"), rules)


def test_reciprocal_corequisites_can_be_selected_together():
    rules = validate_prerequisite_graph(
        ("A", "B"),
        [PrerequisiteRule("A", corequires=("B",)), PrerequisiteRule("B", corequires=("A",))],
    )
    catalog = Catalog(
        courses={code: Course(code, code, 3) for code in ("A", "B")}, prerequisites=rules
    )
    student = Student("student-test", "CS", 1, 20)
    assert not check_eligibility("A", student, catalog).eligible
    assert all(
        check_eligibility(code, student, catalog, selected_codes=("A", "B")).eligible
        for code in ("A", "B")
    )


def test_graph_keeps_direct_prerequisites_without_transitive_expansion():
    rules = validate_prerequisite_graph(
        ("A", "B", "C"),
        [PrerequisiteRule("A", requires=("B",)), PrerequisiteRule("B", requires=("C",))],
    )
    catalog = Catalog(
        courses={code: Course(code, code, 3) for code in ("A", "B", "C")}, prerequisites=rules
    )
    student = Student("student-test", "CS", 1, 20, completed=(CompletedCourse("B"),))
    assert check_eligibility("A", student, catalog).eligible
    assert catalog.rule("A").requires == ("B",)
