"""Compare timetable implementations: python -m app.scripts.benchmark_timetable."""

from __future__ import annotations

import argparse
import gc
import json
import subprocess
import sys
import time as timer
import tracemalloc
import types
from datetime import time
from random import Random

from app.domain.models import Catalog, Course, Preferences, Section, SectionKind, TimeSlot, Weekday
from app.domain.timetable.solver import build_timetables


def _catalog(codes, choices, kinds, *, varied=False):
    random = Random(7)
    sections = {}
    for course, code in enumerate(codes):
        for kind in kinds:
            for index in range(choices):
                start = random.randrange(9, 15) if varied else 9 + course
                day = random.choice(tuple(Weekday)) if varied else Weekday.MONDAY
                section = Section(
                    id=f"{code}-{index:02}{kind.value}",
                    course_code=code,
                    kind=kind,
                    number=str(index),
                    capacity=30,
                    instructor="Preferred" if index == 2 else "Other",
                    slots=(TimeSlot(day, time(start), time(start + 1)),),
                )
                sections[section.id] = section
    return Catalog(courses={code: Course(code, code, 5) for code in codes}, sections=sections)


def _measure(function, codes, catalog, preferences):
    gc.collect()
    tracemalloc.start()
    start = timer.perf_counter()
    result = function(codes, catalog, preferences, limit=5)
    elapsed = timer.perf_counter() - start
    _, peak = tracemalloc.get_traced_memory()
    tracemalloc.stop()
    return result, {
        "seconds": round(elapsed, 4),
        "peak_mib": round(peak / 1024 / 1024, 3),
        "examined": result.combinations_examined,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--baseline", default="b870d70", help="Local Git revision to compare")
    args = parser.parse_args()
    legacy = types.ModuleType("bytan_benchmark_baseline")
    sys.modules[legacy.__name__] = legacy
    source = subprocess.check_output(
        ["git", "show", f"{args.baseline}:backend/app/domain/timetable/solver.py"], text=True
    )
    exec(compile(source, "baseline_solver.py", "exec"), legacy.__dict__)
    cases = [
        (
            "46656 feasible combinations",
            list("ABCDEF"),
            _catalog(list("ABCDEF"), 6, (SectionKind.LECTURE,)),
            Preferences(),
        ),
        (
            "59049 theoretical combinations with conflicts and preferences",
            list("ABCDE"),
            _catalog(list("ABCDE"), 3, (SectionKind.LECTURE, SectionKind.PRACTICE), varied=True),
            Preferences(
                earliest_start=time(10),
                latest_end=time(15),
                preferred_free_days=(Weekday.FRIDAY,),
                preferred_instructors=("Preferred",),
            ),
        ),
    ]
    for name, codes, catalog, preferences in cases:
        old, old_stats = _measure(legacy.build_timetables, codes, catalog, preferences)
        new, new_stats = _measure(build_timetables, codes, catalog, preferences)
        assert [(t.score, t.section_ids) for t in old.timetables] == [
            (t.score, t.section_ids) for t in new.timetables
        ]
        assert new.search_complete
        print(
            json.dumps(
                {
                    "case": name,
                    "baseline": args.baseline,
                    "legacy": old_stats,
                    "bounded_solver": new_stats,
                    "same_top_5": True,
                }
            )
        )


if __name__ == "__main__":
    main()
