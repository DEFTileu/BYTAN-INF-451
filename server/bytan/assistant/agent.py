"""One assistant turn. Persists the user message, runs tools (OpenRouter when keyed, the keyword
router otherwise), streams events, persists the reply. Per tool: tool running/final, card,
variants, question. Model text goes out as delta the moment OpenRouter sends it; then done (or error)."""

import json
import logging
import uuid
from collections.abc import AsyncIterator, Iterator
from typing import Any

from bytan.assistant import fallback, llm
from bytan.assistant.tools import TOOLS, Ctx, ToolResult, openai_tools
from bytan.config import settings
from bytan.db import ChatRow, MessageRow, now
from bytan.schemas import ApiError, Card, Message, Question, SavedPlan, ToolTrace, Variant

log = logging.getLogger(__name__)
HISTORY = 8
MAX_ROUNDS = 4


class Turn:
    """What one turn collected: trace, cards, variants, question, and the final text."""

    def __init__(self, ctx: Ctx):
        self.ctx = ctx
        self.tools: list[ToolTrace] = []
        self.cards: list[Card] = []
        self.variants: list[Variant] | None = None
        self.question: Question | None = None
        self.results: dict[str, ToolResult] = {}
        self.last: ToolResult | None = None
        self.text = ""

    def run(self, name: str, args: dict[str, Any], call_id: str | None = None) -> Iterator[tuple[str, dict]]:
        call_id = call_id or uuid.uuid4().hex[:8]
        yield "tool", ToolTrace(id=call_id, name=name, status="running").model_dump(mode="json")
        result = TOOLS[name].run(self.ctx, **args)
        self.results[name] = self.last = result
        trace = ToolTrace(id=call_id, name=name, status=result.status, note=result.note)
        self.tools.append(trace)
        yield "tool", trace.model_dump(mode="json")
        if result.card:
            self.cards.append(result.card)
            yield "card", result.card.model_dump(mode="json")
        if result.variants is not None:
            self.variants = result.variants
            yield "variants", {"variants": [v.model_dump(mode="json") for v in result.variants]}
        if result.question:
            self.question = result.question
            yield "question", result.question.model_dump(mode="json")


SYSTEM_PROMPT = llm.SYSTEM_PROMPT


def message_of(row: MessageRow) -> Message:
    p = row.payload or {}
    return Message(
        id=row.id, role=row.role, text=row.text,
        tools=[ToolTrace(**t) for t in p.get("tools", [])],
        cards=[Card(**c) for c in p.get("cards", [])],
        question=Question(**p["question"]) if p.get("question") else None,
        created_at=row.created_at,
    )


def _args(raw: str) -> dict[str, Any]:
    try:
        value = json.loads(raw or "{}")
    except ValueError:
        return {}
    return value if isinstance(value, dict) else {}


def _payload(result: ToolResult | None) -> dict[str, Any]:
    if result is None:
        return {"status": "error", "note": "no result"}
    return {"status": result.status, "note": result.note, "data": result.data}


def _fallback_turn(turn: Turn, text: str) -> Iterator[tuple[str, dict]]:
    plan = fallback.route(text)
    for name, args in plan.steps:
        resolved = args(turn.results) if callable(args) else args
        if resolved is None:
            continue
        yield from turn.run(name, resolved)
    turn.text = fallback.answer(plan, turn.results)


async def _llm_turn(turn: Turn, text: str, answer: dict | None,
                    history: list[tuple[str, str]]) -> AsyncIterator[tuple[str, dict]]:
    user = text if not answer else f"{text}\n(answered: {json.dumps(answer, ensure_ascii=False)})"
    system_prompt = SYSTEM_PROMPT
    if turn.ctx.account.source == "email":
        system_prompt += ("\nThis is a demo scenario set before an upcoming semester, like planning in August; "
                          "do not claim this is the actual date. The demo study plan is a starting draft, "
                          "not enrolled or registered courses. Its credits are draft credits, not occupied "
                          "registration places. Include eligible draft courses among options, distinguish "
                          "passed courses from upcoming choices, and help the student choose or replace "
                          "courses and build a timetable using explicit course_codes when requested. Never claim that a saved timetable changes the study plan. Saving a timetable is not SDU registration.")
    messages: list[dict[str, Any]] = [{"role": "system", "content": system_prompt},
                                      *({"role": r, "content": t} for r, t in history),
                                      {"role": "user", "content": user}]
    tools = openai_tools()
    rounds = 0
    try:
        while rounds < MAX_ROUNDS:
            rounds += 1
            said, calls = "", []
            async for part in llm.stream_chat(messages, tools, session_id=turn.ctx.chat.id):
                if part["type"] == "text":
                    if not said and turn.text:
                        yield "delta", {"text": "\n\n"}
                        turn.text += "\n\n"
                    said += part["text"]
                    turn.text += part["text"]
                    yield "delta", {"text": part["text"]}
                else:
                    calls = part["calls"]
            if not calls:
                return
            messages.append({"role": "assistant", "content": said or None, "tool_calls": [
                {"id": c["id"], "type": "function", "function": {"name": c["name"], "arguments": c["arguments"]}}
                for c in calls]})
            for call in calls:
                if call["name"] in TOOLS:
                    for event in turn.run(call["name"], _args(call["arguments"]), call["id"]):
                        yield event
                    payload = _payload(turn.last)
                else:
                    payload = {"status": "error", "note": "unknown tool"}
                messages.append({"role": "tool", "tool_call_id": call["id"],
                                 "content": json.dumps(payload, ensure_ascii=False)})
        tail = ("\n\n" if turn.text else "") + "I could not finish that answer. Please try again."
        turn.text += tail
        yield "delta", {"text": tail}
    finally:
        log.info("llm_turn rounds=%d tools=%d tool_errors=%d", rounds, len(turn.tools),
                 sum(t.status == "error" for t in turn.tools))


def _update_chat(chat: ChatRow, turn: Turn) -> None:
    chat.updated_at = now()
    if turn.variants:
        first = turn.variants[0]
        chat.variants = [v.model_dump(mode="json") for v in turn.variants]
        chat.meta = f"Variant {first.id} · " + ("no conflicts" if not first.conflicts else f"{len(first.conflicts)} conflicts")
    conflict = next((c for c in turn.cards if c.kind == "conflict"), None)
    if any(c.kind == "missing_data" for c in turn.cards):
        chat.meta = "Needs SDU data"
    elif conflict:
        n = len(conflict.data["conflicts"])
        chat.meta = f"{n} conflict" + ("" if n == 1 else "s")


def save_variant(chat: ChatRow, variant_id: str) -> SavedPlan | None:
    """Store one of the chat's variants as its saved plan. None when the chat has no such variant."""
    match = next((v for v in chat.variants or [] if v["id"] == variant_id), None)
    if match is None:
        return None
    saved = SavedPlan(variant=Variant.model_validate(match), saved_at=now())
    chat.saved = saved.model_dump(mode="json")
    return saved


def _chosen_variant(chat: ChatRow, answer: dict[str, list[str]] | None) -> str | None:
    """The variant picked on the save question: the last question asked, answered with variant ids."""
    if not answer:
        return None
    last = next((m for m in reversed(chat.messages) if m.role == "assistant"), None)
    question = (last.payload or {}).get("question") if last else None
    if not question or question["id"] not in answer:
        return None
    ids = {v["id"] for v in chat.variants or []}
    return next((v for v in answer[question["id"]] if v in ids), None)


async def run_turn(ctx: Ctx, chat: ChatRow, text: str,
                   answer: dict[str, list[str]] | None = None) -> AsyncIterator[tuple[str, dict]]:
    messages = list(chat.messages)
    # A retry after an error: the last message is this same user text with no reply, so reuse it.
    retry = bool(messages) and messages[-1].role == "user" and messages[-1].text == text
    history = [(m.role, m.text) for m in (messages[:-1] if retry else messages)][-HISTORY:]
    if not retry:
        if not messages:
            chat.title = text.strip()[:60]
        ctx.db.add(MessageRow(chat_id=chat.id, role="user", text=text,
                              payload={"answer": answer} if answer else {}))
    chat.updated_at = now()
    try:
        ctx.db.commit()
    except Exception:
        log.exception("saving the user message failed")
        ctx.db.rollback()
        yield "error", ApiError(error="message_not_saved",
                                message="Your message could not be saved. Try again.").model_dump()
        return

    turn = Turn(ctx)
    chosen = _chosen_variant(chat, answer)
    try:
        streamed = False
        if chosen:
            saved = save_variant(chat, chosen)
            card = Card(kind="saved", data={"variant": saved.variant.model_dump(mode="json")})
            turn.cards.append(card)
            turn.text = f"Saved variant {chosen}. Enroll in these sections in the SDU portal yourself."
            chat.meta = f"Saved variant {chosen}"
            yield "card", card.model_dump(mode="json")
        elif settings().openrouter_key:
            streamed = True
            try:
                async for event in _llm_turn(turn, text, answer, history):
                    yield event
            except llm.LLMError:
                if turn.text or turn.tools:
                    raise
                # e.g. no provider meets the privacy and parameter requirements: answer with the keyword router
                log.warning("model unavailable, keyword router answers this turn")
                streamed = False
                for event in _fallback_turn(turn, text):
                    yield event
        else:
            for event in _fallback_turn(turn, text):
                yield event
        if not streamed and turn.text.strip():
            yield "delta", {"text": turn.text.strip()}
        row = MessageRow(chat_id=chat.id, role="assistant", text=turn.text.strip(), payload={
            "tools": [t.model_dump(mode="json") for t in turn.tools],
            "cards": [c.model_dump(mode="json") for c in turn.cards],
            "question": turn.question.model_dump(mode="json") if turn.question else None})
        ctx.db.add(row)
        _update_chat(chat, turn)
        ctx.db.commit()
        yield "done", message_of(row).model_dump(mode="json")
    except Exception:
        log.exception("assistant turn failed")
        ctx.db.rollback()
        yield "error", ApiError(error="assistant_failed",
                                message="The assistant could not answer. Your message is saved; try again.").model_dump()
