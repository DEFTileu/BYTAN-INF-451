"""Guard: Alembic must have exactly one head at any time.

When two PRs merge without rebasing, we end up with two heads, conflict markers and a broken state.
This test fails immediately if that happens.
"""

from pathlib import Path

from alembic.config import Config
from alembic.script import ScriptDirectory


def test_alembic_single_head() -> None:
    """Assert the Alembic migration script directory has exactly one head.

    Raises:
        AssertionError: If zero, two, or more heads are found, naming them all.
    """

    test_file = Path(__file__)
    backend_root = test_file.parent.parent
    alembic_ini = backend_root / "alembic.ini"

    config = Config(str(alembic_ini))
    config.set_main_option("sqlalchemy.url", "sqlite:///:memory:")

    script = ScriptDirectory.from_config(config)
    heads = script.get_heads()

    assert len(heads) == 1, f"Expected exactly one Alembic head, found {len(heads)}: {heads}"
