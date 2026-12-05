"""Read-only view of accounts and what they did, from rows BYTAN already stores. Message text and chat titles
(named after the first message) are not exposed."""

from sqlalchemy import func, null, select
from sqlalchemy.orm import Session

from bytan.db import (Account, AuthSession, ChatPlanHistoryRow, ChatPlanRow, ChatRow, MessageRow,
                      SemesterPlanHistoryRow, SemesterPlanRow)
from bytan.domain.plan import step_text
from bytan.schemas import AdminActivity, AdminChat, AdminPlan, AdminUser, AdminUserDetail, LastStep, StepItem
from bytan.security import fail

ACTIVITY_LIMIT = 100


def _grouped(db: Session, stmt, account_id: str | None) -> dict:
    """`stmt` selects (account_id, value) with account_id as its first column, grouped by it."""
    if account_id is not None:
        stmt = stmt.where(stmt.selected_columns[0] == account_id)
    return dict(db.execute(stmt).all())


def _users(db: Session, account_id: str | None = None) -> list[AdminUser]:
    sent = select(ChatRow.account_id, MessageRow).join(MessageRow, MessageRow.chat_id == ChatRow.id) \
        .where(MessageRow.role == "user").subquery()
    chats = _grouped(db, select(ChatRow.account_id, func.count()).group_by(ChatRow.account_id), account_id)
    messages = _grouped(db, select(sent.c.account_id, func.count()).group_by(sent.c.account_id), account_id)
    last_message = _grouped(db, select(sent.c.account_id, func.max(sent.c.created_at))
                            .group_by(sent.c.account_id), account_id)
    last_session = _grouped(db, select(AuthSession.account_id, func.max(AuthSession.last_used_at))
                            .group_by(AuthSession.account_id), account_id)
    last_plan = _grouped(db, select(SemesterPlanRow.account_id, func.max(SemesterPlanRow.updated_at))
                         .group_by(SemesterPlanRow.account_id), account_id)
    last_chat_plan = _grouped(db, select(ChatRow.account_id, func.max(ChatPlanRow.updated_at))
                              .join(ChatPlanRow, ChatPlanRow.chat_id == ChatRow.id).group_by(ChatRow.account_id),
                              account_id)
    steps = _grouped(db, select(SemesterPlanRow.account_id, func.count())
                     .join(SemesterPlanHistoryRow, SemesterPlanHistoryRow.plan_id == SemesterPlanRow.id)
                     .group_by(SemesterPlanRow.account_id), account_id)
    chat_steps = _grouped(db, select(ChatRow.account_id, func.count())
                          .join(ChatPlanRow, ChatPlanRow.chat_id == ChatRow.id)
                          .join(ChatPlanHistoryRow, ChatPlanHistoryRow.plan_id == ChatPlanRow.id)
                          .group_by(ChatRow.account_id), account_id)
    accounts = select(Account).order_by(Account.created_at.desc())
    if account_id is not None:
        accounts = accounts.where(Account.id == account_id)
    users = []
    for acc in db.scalars(accounts):
        seen = [t for t in (last_message.get(acc.id), last_session.get(acc.id), last_plan.get(acc.id),
                            last_chat_plan.get(acc.id)) if t is not None]
        users.append(AdminUser(
            id=acc.id, email=acc.email, first_name=acc.first_name, last_name=acc.last_name, source=acc.source,
            program=acc.program, year=acc.year, created_at=acc.created_at, last_active_at=max(seen, default=None),
            chats=chats.get(acc.id, 0), messages=messages.get(acc.id, 0),
            plan_steps=steps.get(acc.id, 0) + chat_steps.get(acc.id, 0)))
    return users


def list_users(db: Session) -> list[AdminUser]:
    return _users(db)


def _steps(db: Session, table, plan_ids: list[str]) -> dict[str, list[LastStep]]:
    out: dict[str, list[LastStep]] = {plan_id: [] for plan_id in plan_ids}
    rows = db.execute(select(table.plan_id, table.actor, table.summary)
                      .where(table.plan_id.in_(plan_ids)).order_by(table.id))
    for plan_id, actor, summary in rows:
        items = [StepItem.model_validate(x) if isinstance(x, dict) else StepItem(code="note", params={"text": str(x)})
                 for x in summary or []]
        out[plan_id].append(LastStep(actor=actor, items=items, summary="; ".join(step_text(i) for i in items)))
    return out


def user_detail(db: Session, account_id: str) -> AdminUserDetail:
    users = _users(db, account_id)
    if not users:
        fail(404, "not_found", "Unknown account")
    chat_rows = db.scalars(select(ChatRow).where(ChatRow.account_id == account_id)
                           .order_by(ChatRow.updated_at.desc())).all()
    chat_ids = [c.id for c in chat_rows]
    sent = dict(db.execute(select(MessageRow.chat_id, func.count()).where(
        MessageRow.chat_id.in_(chat_ids), MessageRow.role == "user").group_by(MessageRow.chat_id)).all())
    chats = [AdminChat(id=c.id, messages=sent.get(c.id, 0), updated_at=c.updated_at)
             for c in chat_rows]

    plans = []
    for row_type, history, where in (
            (SemesterPlanRow, SemesterPlanHistoryRow, SemesterPlanRow.account_id == account_id),
            (ChatPlanRow, ChatPlanHistoryRow, ChatPlanRow.chat_id.in_(chat_ids))):
        rows = db.execute(select(row_type.id, row_type.term_id, row_type.demo, row_type.version, row_type.updated_at,
                                 ChatPlanRow.chat_id if row_type is ChatPlanRow else null()).where(where)).all()
        steps = _steps(db, history, [r.id for r in rows])
        plans += [AdminPlan(term_id=term_id, chat_id=chat_id, demo=demo, version=version, updated_at=updated_at,
                            steps=steps[plan_id]) for plan_id, term_id, demo, version, updated_at, chat_id in rows]
    plans.sort(key=lambda p: p.updated_at, reverse=True)

    sign_ins = db.scalars(select(AuthSession.created_at).where(AuthSession.account_id == account_id)
                          .order_by(AuthSession.created_at.desc()).limit(ACTIVITY_LIMIT))
    messages = db.execute(select(MessageRow.created_at, MessageRow.chat_id).where(
        MessageRow.chat_id.in_(chat_ids), MessageRow.role == "user")
        .order_by(MessageRow.created_at.desc()).limit(ACTIVITY_LIMIT)).all()
    activity = [AdminActivity(kind="sign_in", at=at) for at in sign_ins]
    activity += [AdminActivity(kind="message", at=at, chat_id=chat_id)
                 for at, chat_id in messages]
    activity.sort(key=lambda a: a.at, reverse=True)
    return AdminUserDetail(user=users[0], chats=chats, plans=plans, activity=activity[:ACTIVITY_LIMIT])
