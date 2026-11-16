"""Builders for the assistant v2 tests: a turn state on the demo data, and a way to run one turn to the end."""

from __future__ import annotations

import asyncio
import uuid
from typing import Any

from bytan.assistant.contract import ActionV2, Frame, SendMessageV2
from bytan.assistant.runtime import Env, TurnState
from bytan.assistant.turn_v2 import run_turn_v2
from bytan.db import Account, ChatRow
from tests.evals.harness import NOW, DemoLoader, ScriptedProvider


def make_account(db, language: str = "en") -> Account:
    account = Account(email=f"v2-{uuid.uuid4().hex[:8]}@example.com", program="Information Systems", year=3, credit_limit=21, source="email",
                      language=language)
    db.add(account)
    db.commit()
    return account


def make_env(db, overlay: str | None = None, provider: Any = None, language: str = "en") -> Env:
    return Env(db=db, account=make_account(db, language), loader=DemoLoader(overlay), provider=provider, clock=lambda: NOW)


def make_ts(db, overlay: str | None = None, lang: str = "en", term: str = "s5") -> TurnState:
    ts = TurnState(make_env(db, overlay), term, lang)
    ts.current_view()
    return ts


def make_chat(db, env: Env) -> ChatRow:
    chat = ChatRow(account_id=env.account.id)
    db.add(chat)
    db.commit()
    return chat


def run_turn(env: Env, chat: ChatRow, *, text: str | None = None, action: tuple[str, list[str]] | None = None,
             term: str = "s5") -> list[Frame]:
    body = SendMessageV2(term_id=term, text=text,
                         action=ActionV2(question_id=action[0], option_ids=action[1]) if action else None)

    async def collect() -> list[Frame]:
        return [f async for f in run_turn_v2(env, chat, body)]

    return asyncio.run(collect())


def scripted(*rounds: dict[str, Any]) -> ScriptedProvider:
    return ScriptedProvider(list(rounds))


def events(frames: list[Frame], name: str) -> list[dict[str, Any]]:
    return [f.data for f in frames if f.event == name]
