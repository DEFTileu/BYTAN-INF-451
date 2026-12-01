"""One assistant v2 turn (spec §8.2): a click, the greeting, or a text turn with the model.

`run_turn_v2` is an async generator of socket frames. Every frame carries the turn's id and a sequence number
(§7.4). The student's message is saved before anything runs, so closing the socket (Stop) cancels the turn and
leaves only that message behind; changes the turn already made to the plan stay, as one undo step.
"""

from __future__ import annotations

import asyncio
import json
import logging
import time
import uuid
from collections import Counter
from collections.abc import AsyncGenerator, Callable
from contextlib import aclosing, nullcontext
from pathlib import Path
from typing import Any

from fastapi.concurrency import run_in_threadpool

from bytan.assistant import cards, clicks, context, fallback_v2, llm, questions, templates
from bytan.assistant.contract import (
    ChatV2, Frame, MessageV2, PlanEvent, QuestionV2, SendMessageV2, SourceCard, ToolTraceV2,
)
from bytan.assistant.facts import SentenceSplitter, Violation, check, claims_change
from bytan.assistant.runtime import MAX_ROUNDS, MAX_TOOL_CALLS, MAX_TOOL_RETRIES, Env, ToolOut, TurnState
from bytan.assistant.templates import detect_language, t
from bytan.assistant.tools_v2 import envelope, execute, openai_tools
from bytan.config import settings
from bytan.db import DEFAULT_CHAT_TITLE, ChatRow, MessageRow, now
from bytan.plan_service import PlanError
from bytan.schemas import ApiError, PlanView

log = logging.getLogger(__name__)
SYSTEM_PROMPT = (Path(__file__).parent / "prompts" / "system_v2.md").read_text()
MODEL_TOOLS = openai_tools()


# ---------- stored messages ----------

def message_of_v2(row: MessageRow) -> MessageV2:
    payload = row.payload or {}
    v2 = payload.get("v2")
    if v2 is None:  # written by the v1 agent: keep it readable
        return MessageV2(
            id=row.id, role=row.role, text=row.text, term_id=row.term_id, created_at=row.created_at,
            tools=[ToolTraceV2(id=x["id"], name=x["name"], status="ok" if x["status"] == "ok" else "system_error",
                               note=x.get("note", "")) for x in payload.get("tools", [])],
            cards=[SourceCard(kind=c["kind"], data=c["data"]) for c in payload.get("cards", [])])
    return MessageV2(
        id=row.id, role=row.role, text=row.text, term_id=row.term_id, plan_version=v2.get("plan_version"),
        tools=[ToolTraceV2(**x) for x in v2.get("tools", [])], cards=[SourceCard(**c) for c in v2.get("cards", [])],
        question=QuestionV2(**v2["question"]) if v2.get("question") else None, created_at=row.created_at)


def chat_v2(row: ChatRow) -> ChatV2:
    return ChatV2(id=row.id, title=row.title, messages=[message_of_v2(m) for m in row.messages])


# ---------- helpers ----------

async def _in_thread(fn: Callable[..., Any], *args: Any) -> Any:
    """Run blocking work (the database, SDU) off the event loop. If the turn is cancelled meanwhile, the step
    finishes first: the session must not close under a running query."""
    task = asyncio.ensure_future(run_in_threadpool(fn, *args))
    try:
        return await asyncio.shield(task)
    except asyncio.CancelledError:
        await asyncio.wait({task})
        if not task.cancelled():
            task.exception()  # retrieved, so a late failure is not reported as never awaited
        raise


class Gate:
    """Sentence-gated streaming (§8.9): text is held until a sentence ends, and the sentence goes to the student
    only if it passes the fact check. A sentence that reports a plan change as done passes only when this turn
    changed the plan. Tracks what the sentences leaned on, for the source cards."""

    def __init__(self, ts: TurnState, started: float):
        self.ts, self.started = ts, started
        self.splitter = SentenceSplitter()
        self.relied: Counter = Counter()
        self.locked: list[str] = []
        self.pointed = False
        self.violated = False
        self.kinds: list[str] = []
        self.first_sentence_ms: int | None = None
        self.text = ""

    def feed(self, chunk: str) -> list[str]:
        return self._pass(self.splitter.feed(chunk))

    def flush(self) -> list[str]:
        return self._pass(self.splitter.flush())

    def _pass(self, sentences: list[str]) -> list[str]:
        out = []
        for s in sentences:
            if self.violated:
                break
            result = check(s, self.ts.facts)
            if self.ts.version == self.ts.version_start and claims_change(s):
                result.violations.append(Violation("plan_change", ""))
            if not result.ok:
                self.violated = True
                self.ts.violations += 1
                self.kinds = sorted({v.kind for v in result.violations})
                break
            self.relied.update(result.sources)
            self.locked += [c for c in result.locked if c not in self.locked]
            self.pointed = self.pointed or bool(cards.CARD_PHRASE.search(s))
            if self.text and not self.text[-1].isspace() and not s[0].isspace():
                s = " " + s
            self.text += s
            if self.first_sentence_ms is None:
                self.first_sentence_ms = round((time.monotonic() - self.started) * 1000)
            out.append(s)
        return out


def summary(ts: TurnState, reason: str) -> str:
    """The template summary that replaces the rest of an answer (§8.9): what the turn did, from its results."""
    parts = [t(ts.lang, {"violation": "stopped", "limit": "limit", "failed": "failed"}[reason])] if reason != "empty" else []
    parts += ts.sentences
    if ts.sentences and ts.view is not None:
        parts.append(templates.render_tail(ts.lang, ts.view))
    if not parts:
        parts.append(t(ts.lang, "help"))
    return " ".join(parts)


def trace(call_id: str, name: str, status: str, note: str = "") -> dict[str, Any]:
    return ToolTraceV2(id=call_id, name=name, status=status, note=note[:200]).model_dump(mode="json")


def plan_event(ts: TurnState) -> dict[str, Any]:
    return PlanEvent(term_id=ts.term_id, version=ts.view.version, view=ts.view).model_dump(mode="json")


# ---------- the turn ----------

async def run_turn_v2(env: Env, chat: ChatRow, body: SendMessageV2) -> AsyncGenerator[Frame, None]:
    turn_id = uuid.uuid4().hex[:12]
    seq = 0
    async with aclosing(_turn(env, chat, body, turn_id)) as turn:
        async for event, data in turn:
            seq += 1
            yield Frame(event=event, turn_id=turn_id, seq=seq, data=data)


async def _turn(env: Env, chat: ChatRow, body: SendMessageV2, turn_id: str) -> AsyncGenerator[tuple[str, dict], None]:
    started = time.monotonic()
    env.db.refresh(chat, attribute_names=["messages"])  # a long-lived session may hold a stale list
    messages = list(chat.messages)
    last_reply = next((m for m in reversed(messages) if m.role == "assistant"), None)
    last_v2 = ((last_reply.payload or {}).get("v2") or {}) if last_reply else {}
    text = body.text
    lang = detect_language(text or "", last_v2.get("lang"), env.account.language or "en")
    ts = TurnState(env, body.term_id, lang, turn_id, chat.id, isolated_plan=chat.isolated_plan)
    path, usage, rounds = "text", Counter(), 0
    answer: str | None = None
    clarify_click = offline_window_answer = offline_window_question = False
    named: list[str] = []  # the problem courses the server named in this reply (once per chat)
    gate = Gate(ts, started)
    error: dict | None = None

    if body.action is not None and body.action.question_id.partition(":")[0] == clicks.GREETING \
            and any(m.term_id == body.term_id for m in messages):
        yield "error", ApiError(error="already_greeted", message="This chat already has a message for this semester.").model_dump()
        return

    # A retry after an error: the last message is this same text with no reply, so reuse it.
    retry = text is not None and bool(messages) and messages[-1].role == "user" and messages[-1].text == text
    history = context.history(messages[:-1] if retry else messages)
    user_row: MessageRow | None = messages[-1] if retry else None
    if text is not None and not retry:
        if chat.title == DEFAULT_CHAT_TITLE:  # a chat opened by the greeting has messages but no title yet
            chat.title = text.strip()[:60]
        user_row = MessageRow(chat_id=chat.id, role="user", text=text, term_id=body.term_id, payload={"v2": {}})
        env.db.add(user_row)
    chat.updated_at = now()
    try:
        env.db.commit()
    except Exception:
        log.exception("saving the user message failed")
        env.db.rollback()
        yield "error", ApiError(error="message_not_saved", message="Your message could not be saved. Try again.").model_dump()
        return

    try:
        if body.action is not None:
            path = "greeting" if body.action.question_id.partition(":")[0] == clicks.GREETING else "click"
            last_q = last_v2.get("question")
            click = await _in_thread(clicks.run, ts, body.action, QuestionV2(**last_q) if last_q else None)
            if click.model_text is None:
                if click.label:
                    user_row = MessageRow(chat_id=chat.id, role="user", text=click.label, term_id=body.term_id,
                                          payload={"v2": {"click": click.line, "action": body.action.model_dump()}})
                    env.db.add(user_row)
                yield "plan", plan_event(ts)
                if ts.ui:
                    yield "ui", {"action": ts.ui}
                answer = " ".join(ts.sentences)
                if answer:
                    yield "delta", {"text": answer}
            else:  # clarify: the one click that goes to the model
                clarify_click = True
                offline_window_answer = bool(
                    last_reply and last_reply.term_id == body.term_id and last_q
                    and last_v2.get("offline_window_question") and len(body.action.option_ids) == 1
                    and body.action.question_id in ("clarify", last_q["id"])
                    and body.action.option_ids[0] in {o["id"] for o in last_q["options"]}
                )
                text = click.model_text
                user_row = MessageRow(chat_id=chat.id, role="user", text=click.label, term_id=body.term_id,
                                      payload={"v2": {"click": click.line, "action": body.action.model_dump()}})
                env.db.add(user_row)
                body = SendMessageV2(term_id=body.term_id, text=text)
        if body.text is not None:
            await _in_thread(ts.current_view)
            ts.facts.absorb_text(text)
            done = fallback_v2.is_done(text)  # the «Готово» button, typed: no model, the same path as the click
            fell_back = done or offline_window_answer or (env.provider is None and not settings().openrouter_key)
            if not fell_back:
                path = "text"
                async with (nullcontext(env.provider) if env.provider is not None else llm.turn_provider()) as provider:
                    async with aclosing(_model_turn(ts, gate, provider, history, ts.view, text, usage)) as model_turn:
                        async for event in model_turn:
                            yield event
                rounds = ts.rounds
                answer = gate.text
                fell_back = ts.fallback
            if fell_back:
                path, answer = ("done" if done else "fallback"), ""
                if clarify_click and not offline_window_answer:
                    # Model-authored labels can omit other pending wishes or their hardness.
                    fallback_v2.restate_wishes(ts)
                else:
                    await _in_thread(fallback_v2.run, ts, text)
                for call in ts.calls:
                    yield "tool", trace(call.id, call.name, call.status, call.note)
                if ts.dirty:
                    yield "plan", plan_event(ts)
                if ts.ui:
                    yield "ui", {"action": ts.ui}
            if ts.stopped != "violation":  # a stopped answer ends the turn as it is
                await _in_thread(questions.settle, ts, text, not fell_back)
            if fell_back:
                offline_window_question = ts.question is not None and ts.question.purpose == "clarify"
                answer = " ".join(ts.sentences)
                if answer:
                    yield "delta", {"text": answer}
                gate.pointed = True  # the router's sentences send the student to the cards it fetched
            elif ts.stopped or (not answer.strip() and ts.question is None):
                tail = summary(ts, ts.stopped or "empty")
                if answer and not answer[-1].isspace():
                    tail = " " + tail
                answer += tail
                yield "delta", {"text": tail}
            elif ts.view is not None:  # a model answer that leaves a problem course unnamed gets one sentence for it
                said = {c for m in messages if m.role == "assistant"
                        for c in ((m.payload or {}).get("v2") or {}).get("named", [])}
                note, named = templates.unplaced_note(lang, ts.view, answer, said)
                if note:
                    note = (" " if answer and not answer[-1].isspace() else "") + note
                    answer += note
                    yield "delta", {"text": note}
        selected = cards.select(ts, gate.relied, gate.pointed, gate.locked)
        for card in selected:
            yield "card", card.model_dump(mode="json")
        if ts.question is not None:
            yield "question", ts.question.model_dump(mode="json")

        reply = MessageRow(chat_id=chat.id, role="assistant", text=(answer or "").strip(), term_id=ts.term_id, payload={"v2": {
            "tools": [trace(c.id, c.name, c.status, c.note) for c in ts.calls],
            "cards": [c.model_dump(mode="json") for c in selected],
            "question": ts.question.model_dump(mode="json") if ts.question else None,
            **({"offline_window_question": True} if offline_window_question else {}),
            "actions": ts.actions, "named": named, "lang": lang, "path": path, "plan_version": ts.version, "turn_id": turn_id}})
        env.db.add(reply)
        if ts.view is not None:
            chat.meta = f"{templates.term_label(lang, ts.view.term)} · {t(lang, 'm_credits', n=ts.view.credits)}"
        chat.updated_at = now()
        env.db.commit()
        yield "done", message_of_v2(reply).model_dump(mode="json")
    except clicks.ClickError as click_error:
        env.db.rollback()
        error = {"error": click_error.error, "message": click_error.message}
        yield "error", error
    except PlanError as plan_error:
        env.db.rollback()
        error = {"error": plan_error.error, "message": plan_error.message}
        yield "error", error
    except Exception:
        log.exception("assistant turn failed")
        env.db.rollback()
        error = {"error": "assistant_failed", "message": "The assistant could not answer. Your message is saved; try again."}
        yield "error", error
    finally:
        _log_turn(path, ts, gate, rounds, usage, started, error)


def _log_turn(path: str, ts: TurnState, gate: Gate, rounds: int, usage: Counter, started: float, error: dict | None) -> None:
    """One line per turn (§8.14): no message text, no names. Operations are codes only."""
    log.info(
        "assistant_turn path=%s rounds=%d tools=%s ops=%s version=%s->%s violations=%d first_sentence_ms=%s total_ms=%d "
        "tokens_in=%s tokens_cached=%s tokens_out=%s cost=%s error=%s",
        path, rounds, ",".join(f"{c.name}:{c.status}" for c in ts.calls) or "-", ",".join(ts.ops_log) or "-",
        ts.version_start, ts.version, ts.violations, gate.first_sentence_ms, (time.monotonic() - started) * 1000,
        usage.get("prompt_tokens"), usage.get("cached_tokens"), usage.get("completion_tokens"),
        round(usage.get("cost", 0), 6) if usage.get("cost") else None, (error or {}).get("error"))


RETRY_NOTE = ("[server: that answer was not shown. It stated something about {kinds} that no tool result of this turn "
              "and no fact in <state> supports. If the student asked for a change that has not been made yet, call the "
              "tool now. Otherwise answer again using only facts from <state> and tool results, and describe a "
              "change from an earlier turn as earlier.]")


async def _model_turn(ts: TurnState, gate: Gate, provider: Callable[..., Any], history: list[dict[str, str]],
                      view: PlanView, text: str, usage: Counter) -> AsyncGenerator[tuple[str, dict], None]:
    """The model loop (§8.2): up to 5 rounds and 8 tool calls, the plan event after every change, the text
    sentence by sentence through the fact check. Leaves `ts.stopped` set when the answer ended early."""
    cfg = settings()
    other = [f"{templates.term_label('en', x)} ({x.mode})" for x in (await _in_thread(ts.service.terms)).terms
             if x.term_id != ts.term_id]
    state = context.render_state(ts, view, other)
    messages: list[dict[str, Any]] = [{"role": "system", "content": SYSTEM_PROMPT}, *history,
                                      {"role": "user", "content": context.user_content(state, text)}]
    calls_made = 0
    errors: Counter = Counter()
    pending: list[dict[str, Any]] = []
    retried = False
    while ts.rounds < MAX_ROUNDS and not ts.stopped:
        ts.rounds += 1
        call_usage: dict[str, Any] = {}
        pending = []
        stream = provider(messages, MODEL_TOOLS, session_id=ts.chat_id, temperature=cfg.assistant_temperature,
                          max_tokens=cfg.assistant_max_tokens, usage_sink=call_usage)
        text_round = ""
        try:
            async for part in stream:
                if part["type"] == "text":
                    text_round += part["text"]
                else:
                    pending = part["calls"]
            if not pending:  # the round's text is the answer: the student sees it sentence by sentence, checked
                for sentence in [*gate.feed(text_round), *([] if gate.violated else gate.flush())]:
                    yield "delta", {"text": sentence}
        except llm.LLMError:
            if gate.text or ts.calls:
                ts.stopped = "failed"  # keep what was done; the summary says the model gave up
            else:
                ts.fallback = True  # nothing happened yet: the keyword router answers this turn
            break
        finally:
            close = getattr(stream, "aclose", None)
            if close:
                await close()
            usage.update({k: call_usage.get(k) or 0 for k in ("prompt_tokens", "completion_tokens")})
            usage["cached_tokens"] += (call_usage.get("prompt_tokens_details") or {}).get("cached_tokens") or 0
            usage["cost"] += call_usage.get("cost") or 0
        if gate.violated:
            # Nothing reached the student yet: one more round, told why, before the template summary takes over.
            if not gate.text and not retried and ts.rounds < MAX_ROUNDS:
                log.warning("fact_check_retry kinds=%s", ",".join(gate.kinds))
                retried, gate.violated, gate.splitter = True, False, SentenceSplitter()
                messages += [{"role": "assistant", "content": text_round},
                             {"role": "user", "content": RETRY_NOTE.format(kinds=", ".join(gate.kinds))}]
                continue
            log.warning("fact_check_violation kinds=%s", ",".join(gate.kinds))
            ts.stopped = "violation"
            break
        if not pending:
            return
        # What the model said before its calls is for the model's own history: the student never sees it.
        messages.append({"role": "assistant", "content": text_round or None, "tool_calls": [
            {"id": c["id"], "type": "function", "function": {"name": c["name"], "arguments": c["arguments"]}}
            for c in pending]})
        for call in pending:
            if calls_made >= MAX_TOOL_CALLS:
                result: Any = {"status": "system_error", "data": {},
                               "note": "the tool call limit for this turn is reached; answer with what you have"}
                ts.stopped = ts.stopped or "limit"
            else:
                calls_made += 1
                yield "tool", trace(call["id"], call["name"], "running")
                out: ToolOut = await _in_thread(execute, ts, call["id"], call["name"], call["arguments"])
                yield "tool", trace(call["id"], call["name"], out.status, out.note)
                if out.view is not None:
                    yield "plan", plan_event(ts)
                if out.status == "validation_error":
                    errors[call["name"]] += 1
                    if errors[call["name"]] > MAX_TOOL_RETRIES:
                        ts.stopped = "limit"
                if out.stop:
                    ts.stopped = "violation"
                result = envelope(out)
            messages.append({"role": "tool", "tool_call_id": call["id"], "content": json.dumps(result, ensure_ascii=False)})
            if ts.stopped:
                break
    if not ts.stopped and not ts.fallback and ts.rounds >= MAX_ROUNDS and pending:
        ts.stopped = "limit"
