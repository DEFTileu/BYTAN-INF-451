"""Chats for the signed-in account. Another account's chat is a 404, never a 403."""

import asyncio
import contextlib
import json
from collections.abc import AsyncGenerator, AsyncIterator
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse, Response
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from bytan import sdu_live
from bytan.admin_catalog import demo_data_enabled
from bytan.assistant.agent import message_of, run_turn, save_variant
from bytan.assistant.contract import Frame, SendMessageV2
from bytan.assistant.runtime import Env
from bytan.assistant.tools import Ctx
from bytan.assistant.turn_v2 import chat_v2, run_turn_v2
from bytan.data_source import get_catalog, get_student, live_data
from bytan.db import DEFAULT_CHAT_TITLE, Account, ChatRow, SessionLocal, get_db
from bytan.schemas import (
    Chat, ChatCreate, ChatRename, ChatSummary, SavedPlan, SavePlan, SendMessage, Variant,
)
from bytan.config import settings
from bytan.routes.plan import curriculum_loader
from bytan.security import AuthContext, current_account, current_auth, make_socket_ticket, session_auth, ticket_auth

router = APIRouter()
chat_router = APIRouter(prefix="/api/chats", tags=["chats"])
planner_router = APIRouter(prefix="/api/planner/chats", tags=["chats"])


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
        **({"isolated_plan": True} if row.isolated_plan else {}),
    )


@chat_router.get("", response_model=list[ChatSummary])
def list_chats(account: Account = Depends(current_account), db: Session = Depends(get_db)) -> list[ChatSummary]:
    rows = db.scalars(select(ChatRow).where(ChatRow.account_id == account.id)
                      .order_by(ChatRow.updated_at.desc())).all()
    return [_summary(r) for r in rows]


@chat_router.post("", response_model=Chat, response_model_exclude_unset=True, status_code=201)
def create_chat(body: ChatCreate | None = None, account: Account = Depends(current_account),
                db: Session = Depends(get_db)) -> Chat:
    row = ChatRow(account_id=account.id, title=(body.title if body and body.title else DEFAULT_CHAT_TITLE),
                  isolated_plan=bool(body and body.isolated_plan))
    db.add(row)
    db.commit()
    return _chat(row)


@chat_router.get("/{chat_id}", response_model=Chat, response_model_exclude_unset=True)
def get_chat(chat_id: str, account: Account = Depends(current_account), db: Session = Depends(get_db)) -> Chat:
    row = _owned(db, account, chat_id)
    if row.isolated_plan or settings().assistant_v2:
        data = chat_v2(row).model_dump(mode="json")
        if row.isolated_plan:
            data["isolated_plan"] = True
        return JSONResponse(data)
    return _chat(row)


@chat_router.patch("/{chat_id}", response_model=ChatSummary)
def rename_chat(chat_id: str, body: ChatRename, account: Account = Depends(current_account),
                db: Session = Depends(get_db)) -> ChatSummary:
    row = _owned(db, account, chat_id)
    row.title = body.title
    db.commit()
    return _summary(row)


@chat_router.delete("/{chat_id}", status_code=204)
def delete_chat(chat_id: str, account: Account = Depends(current_account), db: Session = Depends(get_db)) -> Response:
    db.delete(_owned(db, account, chat_id))
    db.commit()
    return Response(status_code=204)


@chat_router.post("/{chat_id}/socket")
def socket_ticket(chat_id: str, auth: AuthContext = Depends(current_auth), db: Session = Depends(get_db)) -> dict:
    """A one-minute ticket for this chat's WebSocket, for clients that connect to the API host directly."""
    _owned(db, auth.account, chat_id)
    return {"ticket": make_socket_ticket(auth, chat_id)}


def _allowed_origin(ws: WebSocket) -> bool:
    """Browsers always send Origin on a WebSocket and CORS does not apply, so check it here: the
    socket's own host, or a site listed in BYTAN_ALLOWED_ORIGINS."""
    origin = ws.headers.get("origin")
    if origin is None:
        return True  # not a browser
    hosts = {ws.headers.get("host"), ws.headers.get("x-forwarded-host")}
    return urlsplit(origin).netloc in hosts or origin in settings().allowed_origins


async def _emit(ws: WebSocket, name: str, data: dict) -> None:
    await ws.send_text(json.dumps({"event": name, "data": data}, ensure_ascii=False))


def _authenticate(db: Session, ws: WebSocket, chat_id: str, ticket: str | None, planner: bool) -> tuple[str, str]:
    auth = ticket_auth(db, ticket, chat_id) if ticket else current_auth(ws, db)
    chat = _owned(db, auth.account, chat_id)
    if chat.isolated_plan and not planner:
        raise HTTPException(409, {"error": "planner_socket_required", "message": "Open the planner for this chat."})
    return auth.account.id, auth.session.id


def _load(db: Session, who: tuple[str, str], chat_id: str) -> tuple[AuthContext, sdu_live.Loaded | None]:
    """Per turn: the session must still be alive (a socket outlives a logout otherwise), then the data."""
    auth = session_auth(db, *who)
    _owned(db, auth.account, chat_id)
    return auth, live_data(auth, db)  # may call SDU


def _default_v2_loader(auth: AuthContext, db: Session):
    """The curriculum data of the signed-in account for the v2 agent; the same source the plan routes use."""
    return curriculum_loader(auth, db, demo=demo_data_enabled(db))


v2_loader = _default_v2_loader


async def _until_disconnect(ws: WebSocket) -> None:
    while (await ws.receive())["type"] != "websocket.disconnect":
        pass  # frames sent during a turn are ignored: the client sends one message at a time


async def _pump(ws: WebSocket, turn: AsyncIterator[tuple[str, dict]]) -> None:
    async for name, data in turn:
        await _emit(ws, name, data)


async def _turn(ws: WebSocket, chat_id: str, who: tuple[str, str], body: SendMessage) -> bool:
    """One assistant turn on an open socket. False when the client went away (or must sign in again)."""
    with SessionLocal() as db:
        try:
            auth, live = await run_in_threadpool(_load, db, who, chat_id)
        except HTTPException as exc:
            # shortcut: an SDU expiry cannot clear cookies over a socket; the client redirects to sign-in anyway.
            await _emit(ws, "error", exc.detail)
            await ws.close()
            return False
        chat = db.get(ChatRow, chat_id)
        cat = await run_in_threadpool(get_catalog, live, db)
        ctx = Ctx(account=auth.account, student=get_student(auth, live), cat=cat, db=db, chat=chat,
                  demo_data=(live is None), demo_override=(live is None and auth.account.source == "sdu"))
        pump = asyncio.create_task(_pump(ws, run_turn(ctx, chat, body.text, body.answer)))
        gone = asyncio.create_task(_until_disconnect(ws))
        finished, _ = await asyncio.wait({pump, gone}, return_when=asyncio.FIRST_COMPLETED)
        pump.cancel()
        gone.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await pump
        return gone not in finished


async def _pump_v2(ws: WebSocket, frames: AsyncGenerator[Frame, None]) -> None:
    async with contextlib.aclosing(frames):
        async for frame in frames:
            await ws.send_text(json.dumps(frame.model_dump(mode="json"), ensure_ascii=False))


def _authorize(db: Session, who: tuple[str, str], chat_id: str) -> AuthContext:
    auth = session_auth(db, *who)
    _owned(db, auth.account, chat_id)
    return auth


async def _turn_v2(ws: WebSocket, chat_id: str, who: tuple[str, str], body: SendMessageV2) -> bool:
    """One v2 assistant turn (spec §7.4). Frames carry {event, turn_id, seq, data}. False when the client went away."""
    with SessionLocal() as db:
        try:
            auth = await run_in_threadpool(_authorize, db, who, chat_id)
        except HTTPException as exc:
            await _emit(ws, "error", exc.detail)
            await ws.close()
            return False
        chat = db.get(ChatRow, chat_id)
        demo = await run_in_threadpool(demo_data_enabled, db)
        loader = curriculum_loader(auth, db, demo=demo) if v2_loader is _default_v2_loader else v2_loader(auth, db)
        env = Env(db=db, account=auth.account, loader=loader, demo_override=(auth.account.source == "sdu" and demo))
        pump = asyncio.create_task(_pump_v2(ws, run_turn_v2(env, chat, body)))
        gone = asyncio.create_task(_until_disconnect(ws))
        finished, _ = await asyncio.wait({pump, gone}, return_when=asyncio.FIRST_COMPLETED)
        pump.cancel()
        gone.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await pump
        return gone not in finished


@chat_router.websocket("/{chat_id}/ws")
async def chat_socket(ws: WebSocket, chat_id: str) -> None:
    await _chat_socket(ws, chat_id, planner=False)


@planner_router.websocket("/{chat_id}/ws")
async def planner_chat_socket(ws: WebSocket, chat_id: str) -> None:
    await _chat_socket(ws, chat_id, planner=True)


async def _chat_socket(ws: WebSocket, chat_id: str, *, planner: bool) -> None:
    """One socket per open chat. The client's first frame is {"ticket"} (or {} with cookies); the server
    answers "ready", then each SendMessage frame runs one turn whose {"event", "data"} frames end with
    done or error, and the socket stays open for the next. Closing the socket cancels a running turn,
    model call included; the user message stays saved and nothing else is. A first frame that already
    carries a message (the one-turn clients) runs that turn without "ready"."""
    if not _allowed_origin(ws):
        await ws.close(code=1008)
        return
    await ws.accept()
    with contextlib.suppress(WebSocketDisconnect):
        try:
            # The ticket rides in this first frame, not the URL: a URL lands in access logs.
            first = await ws.receive_json()
        except ValueError:
            await _emit(ws, "error", {"error": "invalid", "message": "Send JSON frames."})
            await ws.close()
            return
        first = first if isinstance(first, dict) else {}
        ticket = first.pop("ticket", None)
        with SessionLocal() as db:
            try:
                who = await run_in_threadpool(
                    _authenticate, db, ws, chat_id, ticket if isinstance(ticket, str) else None, planner)
            except HTTPException as exc:
                await _emit(ws, "error", exc.detail)
                await ws.close()
                return
        v2 = planner or settings().assistant_v2
        pending = first if "text" in first or (v2 and "action" in first) else None
        if pending is None:
            await _emit(ws, "ready", {})
        while True:
            try:
                frame = pending if pending is not None else await ws.receive_json()
                body = (SendMessageV2 if v2 else SendMessage).model_validate(frame)
            except (ValueError, ValidationError):
                await _emit(ws, "error", {"error": "invalid", "message": "Send {term_id, text | action} as JSON."
                                          if v2 else "Send {text, answer?} as JSON."})
                if pending is not None:
                    await ws.close()
                    return
                continue
            one_turn = pending is not None
            pending = None
            if not await (_turn_v2 if v2 else _turn)(ws, chat_id, who, body):
                return
            if one_turn:
                await ws.close()
                return


@chat_router.put("/{chat_id}/plan", response_model=SavedPlan)
def save_plan(chat_id: str, body: SavePlan, account: Account = Depends(current_account),
              db: Session = Depends(get_db)) -> SavedPlan:
    row = _owned(db, account, chat_id)
    saved = save_variant(row, body.variant_id)
    if saved is None:
        raise HTTPException(404, {"error": "not_found", "message": "That variant is not in this chat."})
    db.commit()
    return saved


router.include_router(chat_router)
router.include_router(planner_router)
