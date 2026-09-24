"""The SDU portal adapter.

This package is the **only** place in the backend that knows what a raw SDU portal response
looks like (CLAUDE.md §4, ``fastapi-backend`` skill). It is read-only: it never submits a
registration to the live portal. Everything it produces is anonymized before it reaches disk
(CLAUDE.md §11) and is written in the exact shape of ``fixtures/synthetic/*.json`` — see
``app.repositories.fixtures`` for the schema the rest of the project reads.

BYTAN-16 scope: only the transcript/study-plan side (``transcript.py``) is implemented, against
a real sample saved at ``fixtures/local/transcript-raw.json`` (gitignored). The sections/course
catalog side (``sections.py``) has no real sample to build against yet and deliberately raises
``NotImplementedError`` — see that module's docstring.
"""

from __future__ import annotations
