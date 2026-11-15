"""Phase F0 of the semester planner (spec 11): record real SDU Platform answers as anonymised JSON fixtures.

    SDU_PLATFORM_BASE_URL=... SDU_PLATFORM_TOKEN=... python -m bytan.scripts.record_sdu_fixtures [out_dir]

Run by a developer with their own token, never in CI. It reads the course list, the options of up to 3 slots and the
sections of up to 5 choosable courses (the list and the sections with refresh=true), through the same read-only
allowlist the adapter uses. Teachers become stable pseudonyms; student ids, emails, names and photo URLs are removed.
The token is read from the environment, sent only as a bearer header and never printed.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
from pathlib import Path
from typing import Any

from bytan import sdu_live
from bytan.sdu_live import Action, Entry, map_curriculum_row

DEFAULT_DIR = "fixtures/sdu-recorded"
MAX_SLOTS, MAX_COURSES = 3, 5

_DROPPED_KEY = re.compile(r"e_?mail|photo|avatar|phone|student_?(id|no|number)|sdu_id|first_?name|last_?name"
                          r"|full_?name|^user$|^did$|^iin$|passport|cookie|token|password", re.I)
_TEACHER_KEYS = {"teacher", "teacher_name", "instructor", "lecturer"}
_EMAIL = re.compile(r"[^@\s\"]+@[^@\s\"]+\.[A-Za-z]{2,}")
_STUDENT_ID = re.compile(r"\b\d{9}\b")
_PHOTO_URL = re.compile(r"https?://\S+\.(?:png|jpe?g|gif|webp)\b", re.I)


class Anonymizer:
    """Pseudonyms stay the same for one person across every file of one run."""

    def __init__(self) -> None:
        self._teachers: dict[str, str] = {}
        self.messages_removed = 0

    def teacher(self, name: str) -> str:
        key = " ".join(name.split()).casefold()
        return self._teachers.setdefault(key, f"Teacher {len(self._teachers) + 1}")

    def _teacher_value(self, value: Any) -> Any:
        if isinstance(value, dict):
            name = next((str(value[k]) for k in ("full_name", "full_name_en", "full_name_kz") if value.get(k)), "")
            return {"id": None, "full_name": self.teacher(name) if name.strip() else None,
                    "full_name_en": None, "full_name_kz": None, "level": None}
        return self.teacher(value) if isinstance(value, str) and value.strip() else value

    def __call__(self, value: Any) -> Any:
        if isinstance(value, list):
            return [self(v) for v in value]
        if isinstance(value, str):
            return _PHOTO_URL.sub("[photo removed]", _STUDENT_ID.sub("[id removed]", _EMAIL.sub("[email removed]", value)))
        if not isinstance(value, dict):
            return value
        out: dict[str, Any] = {}
        for key, item in value.items():
            if _DROPPED_KEY.search(str(key)):
                continue
            if str(key).lower() in _TEACHER_KEYS:
                out[key] = self._teacher_value(item)
            elif key == "message" and item:
                # Whether a message can name someone is a question for the person who reads the real answer.
                self.messages_removed += 1
                out[key] = "[message removed]"
            else:
                out[key] = self(item)
        return out


def _file_name(prefix: str, code: str) -> str:
    return f"{prefix}-{re.sub(r'[^A-Za-z0-9_-]+', '', code)}.json"


def _write(out_dir: Path, name: str, action: Action, params: dict[str, str], response: Any, anon: Anonymizer) -> None:
    text = json.dumps({"endpoint": action.endpoint, "params": params, "response": anon(response)},
                      ensure_ascii=False, indent=2)
    if _EMAIL.search(text) or _STUDENT_ID.search(text):  # a safety net: refuse rather than write a leak
        raise SystemExit(f"{name}: still looks personal after anonymising; nothing written for it")
    (out_dir / name).write_text(text + "\n", encoding="utf-8")


def record(token: str, out_dir: Path) -> list[str]:
    """Fetch and write the fixtures; returns the names of the files written."""
    anon, written = Anonymizer(), []
    out_dir.mkdir(parents=True, exist_ok=True)
    list_action, list_params = Action("/api/student-courses", {}), {"refresh": "true"}
    listing = sdu_live._get(list_action.endpoint, token, params=list_params)
    rows = listing.get("courses") if isinstance(listing, dict) else None
    if not isinstance(rows, list):
        raise SystemExit("SDU Platform returned no course list")
    _write(out_dir, "student-courses.json", list_action, list_params, listing, anon)
    written.append("student-courses.json")

    entries: list[Entry] = [e for e in map(map_curriculum_row, (r for r in rows if isinstance(r, dict))) if e]
    slots = [e for e in entries if e.row.is_slot and e.electives][:MAX_SLOTS]
    courses = [e for e in entries if not e.row.is_slot and e.sections][:MAX_COURSES]
    jobs = [("electives", f"{n}-{e.row.code}", e.electives, e.electives.params, False) for n, e in enumerate(slots, 1)]
    jobs += [("sections", e.row.code, e.sections, {**e.sections.params, "refresh": "true"}, True) for e in courses]
    for prefix, code, action, params, missing_ok in jobs:
        try:
            response = sdu_live._get(action.endpoint, token, missing_ok=missing_ok, params=params)
        except sdu_live._Unavailable as exc:
            print(f"skipped {prefix} {code}: {exc}", file=sys.stderr)
            continue
        if response is None:
            print(f"skipped {prefix} {code}: not available this term", file=sys.stderr)
            continue
        name = _file_name(prefix, code)
        _write(out_dir, name, action, params, response, anon)
        written.append(name)
    if anon.messages_removed:
        print(f"{anon.messages_removed} section message(s) were removed; read the real answer to see if they are personal.")
    return written


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Record anonymised SDU Platform answers as fixtures.")
    parser.add_argument("out_dir", nargs="?", default=DEFAULT_DIR, help=f"default {DEFAULT_DIR}/")
    args = parser.parse_args(argv)
    token = os.environ.get("SDU_PLATFORM_TOKEN", "").strip()
    if not os.environ.get("SDU_PLATFORM_BASE_URL") or not token:
        print("Set SDU_PLATFORM_BASE_URL and SDU_PLATFORM_TOKEN.", file=sys.stderr)
        return 2
    try:
        written = record(token, Path(args.out_dir))
    except sdu_live._Rejected:
        print("SDU Platform rejected the token.", file=sys.stderr)
        return 1
    except sdu_live._Unavailable as exc:
        print(f"SDU Platform failed: {exc}", file=sys.stderr)
        return 1
    print(f"Wrote {len(written)} file(s) to {args.out_dir}: {', '.join(written)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
