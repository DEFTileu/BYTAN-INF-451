"""Read a raw SDU transcript export from ``fixtures/local/`` and write a normalized fixture.

This is the transcript/study-plan half of the BYTAN-16 SDU adapter. It does not touch the
course-catalog/sections side of the portal — see ``app/repositories/sdu/sections.py`` for why
that is out of scope here.

It writes into ``fixtures/local/`` by default, never into ``fixtures/synthetic/``: promoting an
export to the committed synthetic fixture is a deliberate, manual step a human takes after
reviewing the anonymized output (see ``fixtures/README.md``). The output directory only ever
gets ``courses.json`` and ``students.json`` — ``sections.json`` and ``prerequisites.json`` are
not produced by this script and are not required for it to run.

Usage::

    python -m app.scripts.export_sdu_transcript \\
        --student-ref "<anything identifying your own account, e.g. your SDU email>" \\
        --program "Information Systems" --year 3 --credit-limit 21

``--student-ref`` is hashed into a synthetic id (``app.repositories.sdu.anonymize``) and is
never written to disk, logged, or otherwise reproduced.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import List

from app.repositories.sdu.anonymize import anonymize_student_id
from app.repositories.sdu.export import write_courses, write_students
from app.repositories.sdu.transcript import build_student, parse_courses

REPO_ROOT = Path(__file__).resolve().parents[3]
DEFAULT_INPUT = REPO_ROOT / "fixtures" / "local" / "transcript-raw.json"
DEFAULT_OUTPUT_DIR = REPO_ROOT / "fixtures" / "local"


def run(
    *,
    input_path: Path,
    output_dir: Path,
    student_ref: str,
    program: str,
    year: int,
    credit_limit: int,
    interests: List[str],
) -> None:
    raw = json.loads(input_path.read_text(encoding="utf-8"))
    raw_rows = raw["courses"]

    courses = parse_courses(raw_rows)
    synthetic_id = anonymize_student_id(student_ref)
    student = build_student(
        raw_rows,
        student_id=synthetic_id,
        program=program,
        year=year,
        credit_limit=credit_limit,
        interests=interests,
    )

    output_dir.mkdir(parents=True, exist_ok=True)
    write_courses(courses, output_dir)
    write_students([student], output_dir)

    try:
        shown_dir = output_dir.relative_to(REPO_ROOT)
    except ValueError:
        shown_dir = output_dir
    print(
        f"wrote {len(courses)} courses and 1 student ({student.id}) to {shown_dir}.\n"
        "sections.json and prerequisites.json were NOT written — the sections side of the "
        "adapter is not implemented yet (app/repositories/sdu/sections.py, BYTAN-16 follow-up)."
    )


def _parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--input",
        type=Path,
        default=DEFAULT_INPUT,
        help="raw transcript JSON (default: %(default)s)",
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=DEFAULT_OUTPUT_DIR,
        help="directory to write courses.json/students.json into (default: %(default)s)",
    )
    parser.add_argument(
        "--student-ref",
        required=True,
        help="anything identifying your own account (e.g. your SDU email); hashed, never stored",
    )
    parser.add_argument("--program", required=True)
    parser.add_argument("--year", type=int, required=True)
    parser.add_argument("--credit-limit", type=int, required=True)
    parser.add_argument(
        "--interest", action="append", dest="interests", default=[], help="repeatable"
    )
    return parser.parse_args()


def main() -> None:
    args = _parse_args()
    run(
        input_path=args.input,
        output_dir=args.output_dir,
        student_ref=args.student_ref,
        program=args.program,
        year=args.year,
        credit_limit=args.credit_limit,
        interests=args.interests,
    )


if __name__ == "__main__":
    main()
