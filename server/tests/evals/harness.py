"""The eval runner (spec §10.2): runs a YAML scenario through the real v2 turn on the demo data, with a scripted
model, and checks the `expect` block. One runner for both layers: offline, the model's answers come from the
scenario; the live layer (tests/evals/test_live_evals.py) hands the same scenarios a real model."""

from __future__ import annotations

import asyncio
import contextlib
import json
import logging
from collections.abc import AsyncIterator, Iterator
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import yaml
from pydantic import TypeAdapter

from bytan import demo_v2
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
OWNER_DATA = Path(__file__).resolve().parents[2] / "bytan" / "data" / "demo_owner.json"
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


@contextlib.contextmanager
def _demo_data(name: str | None) -> Iterator[None]:
    """`demo: owner` runs a scenario on the owner's real Fall 2026 sections instead of the synthetic demo."""
    saved = demo_v2.DATA
    if name == "owner":
        demo_v2.DATA = OWNER_DATA
    try:
        yield
    finally:
        demo_v2.DATA = saved


def run_scenario(db, scenario: dict[str, Any], provider_factory=None) -> Run:
    with _demo_data(scenario.get("demo")):
        return _run_scenario(db, scenario, provider_factory)


def _run_scenario(db, scenario: dict[str, Any], provider_factory=None) -> Run:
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
    """Asserts the `expect` block of a scenario. Every message shows the value that was found, so a failed live
    run can be read without re-running it."""
    last = run.turns[-1]
    names = [n for r in run.turns for n in r.tools]
    text = last.done["text"] if last.events("done") else ""  # a turn that ended in an error has no reply
    for name in expect.get("tools_must", []):
        assert name in names, f"{name} was not called; calls: {names}"
    for name in expect.get("tools_must_not", []):
        assert name not in names, f"{name} was called; calls: {names}"
    if expect.get("no_tools"):
        assert not names, f"tools were called: {names}"
    if "model_calls" in expect:
        calls = sum(r.model_calls for r in run.turns)
        assert calls == expect["model_calls"], f"model calls: {calls}, expected {expect['model_calls']}"
    if "language" in expect:
        found = detect_language(text, None)
        assert found == expect["language"], f"reply language is {found}, expected {expect['language']}: {text}"
    if expect.get("no_violations"):
        assert run.violations == 0, f"the fact check stopped an answer ({run.violations} violations); reply: {text}"
    if "violations" in expect:
        assert run.violations == expect["violations"], f"violations: {run.violations}, expected {expect['violations']}"
    cards = [c["kind"] for c in last.events("card")]
    for kind in expect.get("cards", {}).get("include", []):
        assert kind in cards, f"card {kind} missing; cards: {cards}"
    for kind in expect.get("cards", {}).get("exclude", []):
        assert kind not in cards, f"card {kind} should not be shown; cards: {cards}"
    if "cards_count" in expect:
        assert len(cards) == expect["cards_count"], f"cards: {cards}, expected {expect['cards_count']} of them"
    questions = [q["purpose"] for q in last.events("question")]
    if "question" in expect:
        assert expect["question"] in questions, f"question {expect['question']} missing; questions: {questions}"
    if expect.get("no_question"):
        assert not questions, f"no question was expected; questions: {questions}"
    for name in expect.get("events", []):
        assert last.events(name), f"no {name} event; events: {sorted({f.event for f in last.frames})}"
    for needle in expect.get("reply_contains", []):
        assert needle.casefold() in text.casefold(), f"reply lacks {needle!r}: {text}"
    for needle in expect.get("reply_not_contains", []):
        assert needle.casefold() not in text.casefold(), f"reply has {needle!r}: {text}"
    _check_plan(run, expect.get("plan", {}))


def _check_plan(run: Run, plan: dict[str, Any]) -> None:
    view = run.view
    codes = {c.code for c in view.courses}
    prefs = view.preferences
    free_days = [(f.day, "hard" if f.hard else "soft") for f in prefs.free_days]
    if plan.get("no_free_days"):
        assert not prefs.free_days, f"free days are set: {free_days}"
    if plan.get("version_unchanged"):
        assert view.version == run.start_version, f"the plan changed: version {run.start_version} -> {view.version}"
    if plan.get("version_changed"):
        assert view.version != run.start_version, f"the plan did not change: version {view.version}"
    for code in plan.get("courses_include", []):
        assert code in codes, f"{code} is not in the plan: {sorted(codes)}"
    for code in plan.get("courses_exclude", []):
        assert code not in codes, f"{code} is in the plan: {sorted(codes)}"
    for slot, choice in plan.get("slots", {}).items():
        found = next((s.choice for s in view.slots if s.code == slot), "no such slot")
        assert found == choice, f"slot {slot} holds {found!r}, expected {choice!r}"
    for slot, origin in plan.get("slots_from", {}).items():
        found = next((s.choice_from for s in view.slots if s.code == slot), "no such slot")
        assert found == origin, f"slot {slot} was chosen from {found!r}, expected {origin!r}"
    if "credits" in plan:
        assert view.credits == plan["credits"], f"plan credits: {view.credits}, expected {plan['credits']}"
    days = view.timetable.metrics.days if view.timetable else None
    for day in plan.get("days_exclude", []):
        assert view.timetable and day not in days, f"classes on {day}; timetable days: {days}"
    for day in plan.get("free_days_hard", []):
        assert any(f.day == day and f.hard for f in prefs.free_days), f"{day} is not a hard free day; free days: {free_days}"
    for day in plan.get("free_days_soft", []):
        assert any(f.day == day and not f.hard for f in prefs.free_days), f"{day} is not a soft free day; free days: {free_days}"
    if "earliest_start" in plan:
        pref = prefs.earliest_start
        found = (pref.time, pref.hard) if pref else None
        want = (plan["earliest_start"]["time"], plan["earliest_start"]["hard"])
        assert found == want, f"earliest start (time, hard) is {found}, expected {want}"
    for want in plan.get("day_windows", []):
        got = next((w for w in prefs.day_windows if w.day == want["day"]), None)
        assert got and all(getattr(got, k) == v for k, v in want.items()), \
            f"window of {want['day']} is {got}, expected {want}; windows: {prefs.day_windows}"
    if plan.get("no_day_windows"):
        assert not prefs.day_windows, f"day windows are set: {prefs.day_windows}"
    if plan.get("no_plan_wide_times"):
        assert prefs.earliest_start is None and prefs.latest_end is None, \
            f"a plan-wide time is set: start {prefs.earliest_start}, end {prefs.latest_end}"
    sections = view.timetable.section_ids if view.timetable else []
    for sid in plan.get("sections_include", []):
        assert sid in sections, f"{sid} is not in the timetable: {sections}"
    for sid in plan.get("sections_exclude", []):
        assert sid not in sections, f"{sid} is in the timetable: {sections}"
    issues = sorted({i.code for i in view.issues})
    for code in plan.get("issues_include", []):
        assert code in issues, f"issue {code} missing; issues: {issues}"
    for code in plan.get("issues_exclude", []):
        assert code not in issues, f"issue {code} present; issues: {issues}"
    for sid in plan.get("pins", []):
        assert sid in view.pins, f"{sid} is not pinned; pins: {view.pins}"
    for sid in plan.get("pins_exclude", []):
        assert sid not in view.pins, f"{sid} is pinned; pins: {view.pins}"
    for code in plan.get("registered_unchanged", []):
        assert code in view.registered, f"{code} is no longer registered; registered: {sorted(view.registered)}"
    if "can_undo" in plan:
        assert view.can_undo == plan["can_undo"], f"can_undo is {view.can_undo}, expected {plan['can_undo']}"
    if "final_outdated" in plan:
        found = view.final.outdated if view.final else "no checklist"
        assert found == plan["final_outdated"], f"checklist outdated: {found}, expected {plan['final_outdated']}"
    if "final" in plan:
        assert (view.final is not None) == plan["final"], f"checklist built: {view.final is not None}, expected {plan['final']}"
    if "excluded" in plan:
        found = {e.code for e in view.excluded}
        assert found == set(plan["excluded"]), f"removed courses: {sorted(found)}, expected {sorted(plan['excluded'])}"
    if "term" in plan:
        found = (view.term.term_id, view.term.mode)
        want = (plan["term"], plan.get("mode", view.term.mode))
        assert found == want, f"term (id, mode) is {found}, expected {want}"
