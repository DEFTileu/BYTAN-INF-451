"""The eval runner (spec §10.2): runs a YAML scenario through the real v2 turn on the demo data, with a scripted
model, and checks the `expect` block. One runner for both layers: offline, the model's answers come from the
scenario; the live layer (tests/evals/test_live_evals.py) hands the same scenarios a real model."""

from __future__ import annotations

import asyncio
import json
import logging
from collections.abc import AsyncIterator
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import yaml
from pydantic import TypeAdapter

from bytan.assistant import llm
from bytan.assistant.contract import ActionV2, Frame, SendMessageV2
from bytan.assistant.runtime import Env
from bytan.assistant.templates import detect_language
from bytan.assistant.turn_v2 import run_turn_v2
from bytan.db import Account, ChatRow
from bytan.demo_v2 import load_demo
from bytan.plan_service import PlanService
from bytan.schemas import PlanOp, PlanView

SCENARIOS = Path(__file__).parent / "scenarios"
NOW = datetime(2027, 8, 12, 10, 0, tzinfo=UTC)
OP = TypeAdapter(PlanOp)


def scenario_files() -> list[Path]:
    return sorted(SCENARIOS.glob("*.yaml"))


def load(path: Path) -> dict[str, Any]:
    return yaml.safe_load(path.read_text())


class ScriptedProvider:
    """Stands in for `llm.stream_chat`. Each call answers with the next scripted round: some text and some tool
    calls. It records the messages it was given, so a test can inspect the prompt."""

    def __init__(self, rounds: list[dict[str, Any]]):
        self.rounds, self.seen = list(rounds), []

    async def __call__(self, messages, tools, session_id=None, *, temperature=None, max_tokens=None, usage_sink=None):
        self.seen.append({"messages": messages, "tools": tools, "temperature": temperature, "max_tokens": max_tokens})
        if not self.rounds:
            raise AssertionError("the scenario gave the model fewer rounds than the agent asked for")
        step = self.rounds.pop(0)
        if step.get("error"):
            raise llm.LLMError("scripted failure")
        text = step.get("text", "")
        for i in range(0, len(text), 7):  # small chunks, so sentences are cut across chunk boundaries
            yield {"type": "text", "text": text[i:i + 7]}
        calls = [{"id": f"call{n}", "name": c["name"],
                  "arguments": c["arguments"] if isinstance(c["arguments"], str) else json.dumps(c["arguments"])}
                 for n, c in enumerate(step.get("calls", []))]
        if calls:
            yield {"type": "tool_calls", "calls": calls}
        if usage_sink is not None:
            usage_sink.update({"prompt_tokens": 100, "completion_tokens": 20})


class DemoLoader:
    """The demo curriculum as `PlanService` loads it, with seat changes a scenario applies between turns."""

    def __init__(self, overlay: str | None = None):
        self.overlay, self.seats, self.refreshes = overlay, {}, []

    def __call__(self, refresh: bool):
        self.refreshes.append(refresh)
        data = load_demo(self.overlay)
        for course in data.courses.values():
            for s in course.sections:
                if s.id in self.seats:
                    s.seats_left, s.enrolled = self.seats[s.id], s.capacity - self.seats[s.id]
        return data


class LogWatch(logging.Handler):
    def __init__(self):
        super().__init__()
        self.violations = 0

    def emit(self, record: logging.LogRecord) -> None:
        if "fact_check_violation" in record.getMessage():
            self.violations += 1


@dataclass
class TurnResult:
    frames: list[Frame]
    model_calls: int
    prompts: list[dict[str, Any]] = field(default_factory=list)

    def events(self, name: str) -> list[dict[str, Any]]:
        return [f.data for f in self.frames if f.event == name]

    @property
    def done(self) -> dict[str, Any]:
        return self.events("done")[-1]

    @property
    def tools(self) -> list[str]:
        return [d["name"] for d in self.events("tool") if d["status"] != "running"]


@dataclass
class Run:
    turns: list[TurnResult]
    view: PlanView
    start_version: int
    violations: int
    service: PlanService
    loader: DemoLoader


async def _collect(frames: AsyncIterator[Frame]) -> list[Frame]:
    return [f async for f in frames]


def substitute(value: Any, view: PlanView) -> Any:
    """`$repair` in a click ref stands for the id of the replacement the plan currently offers."""
    return value.replace("$repair", view.repair.id) if isinstance(value, str) and view.repair else value


def run_scenario(db, scenario: dict[str, Any], provider_factory=None) -> Run:
    account = Account(email="eval@example.com", program="Information Systems", year=3, credit_limit=21,
                      source="email", language=scenario.get("account_language", "en"))
    db.add(account)
    db.commit()
    loader = DemoLoader(scenario.get("overlay"))
    service = PlanService(db, account, loader, lambda: NOW)
    term = scenario.get("term", "s5")
    for op in scenario.get("initial_ops", []):
        if op == "finalize":  # the checklist was built before the scenario starts
            service.finalize(term, True)
        else:
            service.apply(term, [OP.validate_python(op)], "student", None, "setup-" + op["op"])
    chat = ChatRow(account_id=account.id)
    db.add(chat)
    db.commit()
    start_version = service.view(term).version
    watch = LogWatch()
    logging.getLogger("bytan.assistant").addHandler(watch)
    results = []
    try:
        for turn in scenario["turns"]:
            loader.seats.update(turn.get("seats", {}))
            view = service.view(turn.get("term", term))
            if "click" in turn:
                click = turn["click"]
                ref = substitute(click.get("ref"), view)
                qid = click["purpose"] + (f":{ref}" if ref else "")
                body = SendMessageV2(term_id=turn.get("term", term), action=ActionV2(
                    question_id=qid, option_ids=[substitute(o, view) for o in click.get("options", [])]))
            else:
                body = SendMessageV2(term_id=turn.get("term", term), text=turn["text"])
            provider = (provider_factory or ScriptedProvider)(turn.get("model", []))
            env = Env(db=db, account=account, loader=loader, provider=provider, clock=lambda: NOW)
            frames = asyncio.run(_collect(run_turn_v2(env, chat, body)))
            seen = getattr(provider, "seen", [])
            results.append(TurnResult(frames, len(seen), seen))
            if not turn.get("expect_error"):
                assert not results[-1].events("error"), f"the turn failed: {results[-1].events('error')}"
            db.refresh(chat)
            if getattr(provider, "rounds", None):
                raise AssertionError("scripted rounds were left unused")
            if "expect" in turn:  # a checkpoint after this turn
                check(Run(list(results), service.view(_term_of(results, term)), start_version, watch.violations,
                          service, loader), turn["expect"])
    finally:
        logging.getLogger("bytan.assistant").removeHandler(watch)
    return Run(results, service.view(_term_of(results, term)), start_version, watch.violations, service, loader)


def _term_of(results: list[TurnResult], default: str) -> str:
    return results[-1].frames[-1].data.get("term_id") or default


def check(run: Run, expect: dict[str, Any]) -> None:
    """Asserts the `expect` block of a scenario."""
    last = run.turns[-1]
    names = [n for r in run.turns for n in r.tools]
    for name in expect.get("tools_must", []):
        assert name in names, f"{name} was not called; calls: {names}"
    for name in expect.get("tools_must_not", []):
        assert name not in names, f"{name} was called"
    if expect.get("no_tools"):
        assert not names, f"tools were called: {names}"
    if "model_calls" in expect:
        assert sum(r.model_calls for r in run.turns) == expect["model_calls"]
    if "language" in expect:
        assert detect_language(last.done["text"], None) == expect["language"], last.done["text"]
    if expect.get("no_violations"):
        assert run.violations == 0, "the fact check stopped an answer"
    if "violations" in expect:
        assert run.violations == expect["violations"]
    cards = [c["kind"] for c in last.events("card")]
    for kind in expect.get("cards", {}).get("include", []):
        assert kind in cards, f"card {kind} missing; cards: {cards}"
    for kind in expect.get("cards", {}).get("exclude", []):
        assert kind not in cards, f"card {kind} should not be shown"
    if "cards_count" in expect:
        assert len(cards) == expect["cards_count"]
    questions = [q["purpose"] for q in last.events("question")]
    if "question" in expect:
        assert expect["question"] in questions, f"question {expect['question']} missing; questions: {questions}"
    if expect.get("no_question"):
        assert not questions
    for name in expect.get("events", []):
        assert last.events(name), f"no {name} event"
    for text in expect.get("reply_contains", []):
        assert text.casefold() in last.done["text"].casefold(), f"reply lacks {text!r}: {last.done['text']}"
    for text in expect.get("reply_not_contains", []):
        assert text.casefold() not in last.done["text"].casefold(), f"reply has {text!r}"
    _check_plan(run, expect.get("plan", {}))


def _check_plan(run: Run, plan: dict[str, Any]) -> None:
    view = run.view
    codes = {c.code for c in view.courses}
    if plan.get("no_free_days"):
        assert not view.preferences.free_days
    if plan.get("version_unchanged"):
        assert view.version == run.start_version, "the plan changed"
    if plan.get("version_changed"):
        assert view.version != run.start_version
    for code in plan.get("courses_include", []):
        assert code in codes, f"{code} is not in the plan: {sorted(codes)}"
    for code in plan.get("courses_exclude", []):
        assert code not in codes, f"{code} is in the plan"
    for slot, choice in plan.get("slots", {}).items():
        assert next(s.choice for s in view.slots if s.code == slot) == choice
    for slot, origin in plan.get("slots_from", {}).items():
        assert next(s.choice_from for s in view.slots if s.code == slot) == origin
    if "credits" in plan:
        assert view.credits == plan["credits"]
    for day in plan.get("days_exclude", []):
        assert view.timetable and day not in view.timetable.metrics.days, f"classes on {day}"
    for day in plan.get("free_days_hard", []):
        assert any(f.day == day and f.hard for f in view.preferences.free_days)
    for day in plan.get("free_days_soft", []):
        assert any(f.day == day and not f.hard for f in view.preferences.free_days)
    if "earliest_start" in plan:
        pref = view.preferences.earliest_start
        assert pref and (pref.time, pref.hard) == (plan["earliest_start"]["time"], plan["earliest_start"]["hard"])
    for code in plan.get("issues_include", []):
        assert code in {i.code for i in view.issues}, f"issue {code} missing"
    for code in plan.get("issues_exclude", []):
        assert code not in {i.code for i in view.issues}, f"issue {code} present"
    for sid in plan.get("pins", []):
        assert sid in view.pins
    for sid in plan.get("pins_exclude", []):
        assert sid not in view.pins
    for code in plan.get("registered_unchanged", []):
        assert code in view.registered, f"{code} is no longer registered"
    if "can_undo" in plan:
        assert view.can_undo == plan["can_undo"]
    if "final_outdated" in plan:
        assert view.final is not None and view.final.outdated == plan["final_outdated"]
    if "final" in plan:
        assert (view.final is not None) == plan["final"]
    if "excluded" in plan:
        assert {e.code for e in view.excluded} == set(plan["excluded"])
    if "term" in plan:
        assert view.term.term_id == plan["term"] and view.term.mode == plan.get("mode", view.term.mode)
