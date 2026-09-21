"""The domain layer must stay pure.

``app.domain`` is where the graded algorithms live. It takes dataclasses and returns dataclasses.
The moment it imports SQLAlchemy, FastAPI or the AI package, the algorithms stop being testable in
milliseconds and stop being defensible at the exam — so this is checked mechanically rather than
left to review.
"""

from __future__ import annotations

import ast
from collections.abc import Iterator
from pathlib import Path

DOMAIN = Path(__file__).resolve().parents[2] / "app" / "domain"

FORBIDDEN_PREFIXES = (
    "sqlalchemy",
    "fastapi",
    "pydantic",
    "alembic",
    "httpx",
    "requests",
    "app.api",
    "app.db",
    "app.models",
    "app.schemas",
    "app.services",
    "app.repositories",
    "app.ai",
    "app.core",
)

#: Non-determinism has the same effect as I/O: the same input stops producing the same output,
#: and an eval or a demo can no longer rely on it.
FORBIDDEN_MODULES = ("random", "secrets", "uuid")


def _domain_files() -> Iterator[Path]:
    return DOMAIN.rglob("*.py")


def _imported_names(tree: ast.AST) -> Iterator[str]:
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                yield alias.name
        elif isinstance(node, ast.ImportFrom) and node.module:
            yield node.module


def test_domain_imports_nothing_it_should_not():
    offences = []
    for path in _domain_files():
        tree = ast.parse(path.read_text(encoding="utf-8"))
        for name in _imported_names(tree):
            if name.startswith(FORBIDDEN_PREFIXES) or name in FORBIDDEN_MODULES:
                offences.append(f"{path.relative_to(DOMAIN.parent.parent)} imports {name}")

    assert not offences, "domain purity violated:\n  " + "\n  ".join(offences)


def test_domain_does_not_read_the_clock():
    """A rule that depends on "now" cannot be reproduced in a test or a demo. Inject it instead."""

    offences = []
    for path in _domain_files():
        source = path.read_text(encoding="utf-8")
        for needle in ("datetime.now(", "date.today(", "time.time("):
            if needle in source:
                offences.append(f"{path.name} calls {needle}")

    assert not offences, "domain reads the clock:\n  " + "\n  ".join(offences)
