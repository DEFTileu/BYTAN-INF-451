"""Validate the directed requirement graph without changing eligibility rules."""

from __future__ import annotations

from typing import Dict, Iterable

from app.domain.eligibility.rules import detect_prerequisite_cycles
from app.domain.models import Catalog, PrerequisiteRule


def validate_prerequisite_graph(
    course_codes: Iterable[str], rules: Iterable[PrerequisiteRule]
) -> Dict[str, PrerequisiteRule]:
    """Index a valid graph, rejecting ambiguous rows and dangling or cyclic requirements.

    Only ``requires`` edges must be acyclic. Reciprocal co-requisites are valid because
    they can be selected together; neither edge type is expanded into transitive rules.
    """
    known = set(course_codes)
    indexed: Dict[str, PrerequisiteRule] = {}
    for rule in rules:
        if rule.course_code not in known:
            raise ValueError(f"unknown course in prerequisite rule: {rule.course_code}")
        if rule.course_code in indexed:
            raise ValueError(f"duplicate prerequisite rule: {rule.course_code}")
        for kind, targets in (("requires", rule.requires), ("corequires", rule.corequires)):
            seen = set()
            for target in targets:
                if target not in known:
                    raise ValueError(f"unknown {kind} target: {rule.course_code} -> {target}")
                if target in seen:
                    raise ValueError(f"duplicate {kind} edge: {rule.course_code} -> {target}")
                seen.add(target)
        indexed[rule.course_code] = rule

    cycles = detect_prerequisite_cycles(Catalog(prerequisites=indexed))
    if cycles:
        paths = "; ".join(" -> ".join(cycle) for cycle in cycles)
        raise ValueError(f"prerequisite cycle: {paths}")
    return indexed
