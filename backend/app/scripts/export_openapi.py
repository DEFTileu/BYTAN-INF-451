"""Write the OpenAPI schema to ``backend/openapi.json``.

That file is the input to the TypeScript client generator, so the frontend can regenerate without
the backend running, and CI can detect a client that has drifted from the schema.

    python -m app.scripts.export_openapi
"""

from __future__ import annotations

import json
from pathlib import Path

from app.main import app

OUTPUT = Path(__file__).resolve().parents[2] / "openapi.json"


def main() -> None:
    schema = app.openapi()
    # sort_keys so the file is stable between runs — otherwise CI's "is it dirty?" check
    # would fail on dictionary ordering rather than on a real contract change.
    OUTPUT.write_text(json.dumps(schema, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print(f"wrote {OUTPUT.relative_to(Path.cwd())} ({len(schema.get('paths', {}))} paths)")


if __name__ == "__main__":
    main()
