"""Turn ``fixtures/local/sections-raw*.json`` into ``fixtures/local/sections.json``.

Instructor names are pseudonymized. Offline; never writes to ``fixtures/synthetic/``.
"""

from __future__ import annotations

import argparse
from dataclasses import replace
from pathlib import Path
from typing import Dict, List

from app.domain.models import Section
from app.repositories.sdu.export import write_sections
from app.repositories.sdu.sections import merge_sections, parse_sections


def pseudonymize_instructors(sections: List[Section]) -> List[Section]:
    labels: Dict[str, str] = {}
    result = []
    for section in sections:
        if section.instructor:
            label = labels.setdefault(section.instructor, f"Instructor {len(labels) + 1:02d}")
            section = replace(section, instructor=label)
        result.append(section)
    return result


REPO_ROOT = Path(__file__).resolve().parents[3]
DEFAULT_DIR = REPO_ROOT / "fixtures" / "local"


def run(*, input_dir: Path, output_dir: Path) -> int:
    files = sorted(input_dir.glob("sections-raw*.json"))
    if not files:
        raise SystemExit(f"no sections-raw*.json files found in {input_dir}")
    sections = merge_sections(parse_sections(f.read_text(encoding="utf-8")) for f in files)
    output_dir.mkdir(parents=True, exist_ok=True)
    write_sections(pseudonymize_instructors(sections), output_dir)
    print(f"wrote {len(sections)} sections from {len(files)} file(s) to {output_dir}")
    return len(sections)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input-dir", type=Path, default=DEFAULT_DIR)
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_DIR)
    args = parser.parse_args()
    run(input_dir=args.input_dir, output_dir=args.output_dir)


if __name__ == "__main__":
    main()
