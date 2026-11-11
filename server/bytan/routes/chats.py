"""Chats for the signed-in account. Another account's chat is a 404, never a 403."""

import json

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response, StreamingResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from bytan.assistant.agent import message_of, run_turn, save_variant
from bytan.assistant.tools import Ctx
from bytan.catalog import Catalog, Student
from bytan.data_source import get_catalog, get_student
from bytan.db import Account, ChatRow, SessionLocal, get_db
from bytan.schemas import (
    Chat, ChatCreate, ChatRename, ChatSummary, SavedPlan, SavePlan, SendMessage, Variant,
)
from bytan.security import current_account

router = APIRouter(prefix="/api/chats", tags=["chats"])


def _owned(db: Session, account: Account, chat_id: str) -> ChatRow:
    chat = db.get(ChatRow, chat_id)
    if chat is None or chat.account_id != account.id:
        raise HTTPException(404, {"error": "not_found", "message": "Chat not found."})
    return chat


def _summary(row: ChatRow) -> ChatSummary:
    return ChatSummary(id=row.id, title=row.title, meta=row.meta, updated_at=row.updated_at)


def _chat(row: ChatRow) -> Chat:
    return Chat(
        id=row.id, title=row.title,
        messages=[message_of(m) for m in row.messages],
        variants=[Variant.model_validate(v) for v in row.variants or []],
        saved=SavedPlan.model_validate(row.saved) if row.saved else None,
    )


@router.get("", response_model=list[ChatSummary])
def list_chats(account: Account = Depends(current_account), db: Session = Depends(get_db)) -> list[ChatSummary]:
    rows = db.scalars(select(ChatRow).where(ChatRow.account_id == account.id)
                      .order_by(ChatRow.updated_at.desc())).all()
    return [_summary(r) for r in rows]


@router.post("", response_model=Chat, status_code=201)
def create_chat(body: ChatCreate | None = None, account: Account = Depends(current_account),
                db: Session = Depends(get_db)) -> Chat:
    row = ChatRow(account_id=account.id, title=(body.title if body and body.title else "New chat"))
    db.add(row)
    db.commit()
    return _chat(row)


@router.get("/{chat_id}", response_model=Chat)
def get_chat(chat_id: str, account: Account = Depends(current_account), db: Session = Depends(get_db)) -> Chat:
    return _chat(_owned(db, account, chat_id))


@router.patch("/{chat_id}", response_model=ChatSummary)
def rename_chat(chat_id: str, body: ChatRename, account: Account = Depends(current_account),
                db: Session = Depends(get_db)) -> ChatSummary:
    row = _owned(db, account, chat_id)
    row.title = body.title
    db.commit()
    return _summary(row)


@router.delete("/{chat_id}", status_code=204)
def delete_chat(chat_id: str, account: Account = Depends(current_account), db: Session = Depends(get_db)) -> Response:
    db.delete(_owned(db, account, chat_id))
    db.commit()
    return Response(status_code=204)


@router.post("/{chat_id}/messages")
def send_message(chat_id: str, body: SendMessage, account: Account = Depends(current_account),
                 student: Student = Depends(get_student), cat: Catalog = Depends(get_catalog),
                 db: Session = Depends(get_db)) -> StreamingResponse:
    _owned(db, account, chat_id)
    account_id = account.id

    async def events():
        # Own session, reloaded by id: the request session closes before the stream ends.
        # The `with` commits nothing itself; run_turn commits on success and rolls back on error.
        with SessionLocal() as session:
            acc = session.get(Account, account_id)
            chat = session.get(ChatRow, chat_id)
            ctx = Ctx(account=acc, student=student, cat=cat, db=session, chat=chat)
            async for name, data in run_turn(ctx, chat, body.text, body.answer):
                yield f"event: {name}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"

    return StreamingResponse(events(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"})


@router.put("/{chat_id}/plan", response_model=SavedPlan)
def save_plan(chat_id: str, body: SavePlan, account: Account = Depends(current_account),
              db: Session = Depends(get_db)) -> SavedPlan:
    row = _owned(db, account, chat_id)
    saved = save_variant(row, body.variant_id)
    if saved is None:
        raise HTTPException(404, {"error": "not_found", "message": "That variant is not in this chat."})
    db.commit()
    return saved
