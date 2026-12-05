from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import select, text

from bytan.db import ChatRow, SemesterPlanHistoryRow, SemesterPlanRow, SessionLocal
from tests.assistant_v2 import make_account


def test_upgrade_preserves_legacy_chats_plans_and_undo_history():
    server = Path(__file__).resolve().parents[1]
    cfg = Config(str(server / "alembic.ini"))
    cfg.set_main_option("script_location", str(server / "migrations"))
    command.downgrade(cfg, "0002")
    try:
        with SessionLocal() as db:
            account = make_account(db)
            db.execute(text("""
                INSERT INTO chats (id, account_id, title, meta, variants, updated_at)
                VALUES ('legacy-chat', :account_id, 'Existing chat', '', '[]', now())
            """), {"account_id": account.id})
            plan_id = "legacy-plan"
            db.execute(text("""
                INSERT INTO semester_plans (id, account_id, term_id, state, version, created_at, updated_at)
                VALUES (:id, :account_id, 's5', '{"term_id": "s5"}', 1, now(), now())
            """), {"id": plan_id, "account_id": account.id})
            db.add(SemesterPlanHistoryRow(plan_id=plan_id, turn_id="old-turn", version=0, actor="student",
                                         state={"term_id": "s5"}, summary=[]))
            db.commit()
    finally:
        command.upgrade(cfg, "head")

    with SessionLocal() as db:
        assert db.get(ChatRow, "legacy-chat").isolated_plan is False
        assert db.get(SemesterPlanRow, plan_id).version == 1
        history = db.scalars(select(SemesterPlanHistoryRow).filter_by(plan_id=plan_id)).one()
        assert history.turn_id == "old-turn"
