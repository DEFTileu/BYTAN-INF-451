"""What one assistant v2 turn works with: the plan service, the curriculum data, the facts the answer may use.

Tools, clicks and the fallback all act through a `TurnState`, so they read and write the plan the same way
the panel's REST routes do (spec §7.2).
"""

from __future__ import annotations

import uuid
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import UTC, date, datetime
from typing import Any

from sqlalchemy.orm import Session

from bytan.assistant.contract import QuestionV2, SourceCard
from bytan.assistant.facts import Facts
from bytan.db import Account
from bytan.domain.plan import PlanContext
from bytan.plan_service import CurriculumLoader, PlanService
from bytan.schemas import PlanView

# §8.2: at most 5 rounds and 8 tool calls in a text turn; §8.10: a tool that keeps failing is given up on.
MAX_ROUNDS = 5
MAX_TOOL_CALLS = 8
MAX_TOOL_RETRIES = 2


@dataclass
class Env:
    """Everything a turn needs from outside, so the evals can swap the data and the model."""

    db: Session
    account: Account
    loader: CurriculumLoader
    provider: Callable[..., Any] | None = None  # llm.stream_chat's shape; None means the real client
    clock: Callable[[], datetime] = lambda: datetime.now(UTC)
    demo_override: bool = False


@dataclass
class ToolOut:
    status: str = "ok"  # ok | validation_error | insufficient_data | system_error
    note: str = ""
    data: dict[str, Any] = field(default_factory=dict)
    view: PlanView | None = None  # set when the plan (or its alternatives, seats, checklist) may have changed
    card: SourceCard | None = None
    explicit: bool = False  # the student asked to see it (`show`): attached whatever the answer says
    stop: bool = False  # the model's own text broke the fact check: end the turn with the template summary


@dataclass
class Candidate:
    token: str  # the tool call this card came from
    card: SourceCard
    explicit: bool


@dataclass
class Call:
    id: str
    name: str
    status: str
    note: str = ""


class TurnState:
    def __init__(self, env: Env, term_id: str, lang: str, turn_id: str | None = None, chat_id: str | None = None,
                 *, isolated_plan: bool = False):
        self.env, self.term_id, self.lang, self.chat_id = env, term_id, lang, chat_id
        self.turn_id = turn_id or uuid.uuid4().hex[:12]
        self.service = PlanService(env.db, env.account, env.loader, env.clock,
                                   chat_id=chat_id if isolated_plan else None,
                                   demo_override=env.demo_override)
        self.facts = Facts()
        self.view: PlanView | None = None
        self.version_start: int | None = None
        self._ctx: dict[str, PlanContext] = {}
        self.calls: list[Call] = []
        self.candidates: list[Candidate] = []
        self.question: QuestionV2 | None = None
        self.matches: list[dict[str, Any]] = []  # the last find_courses result, for a clarify question the server builds
        self.pending: set[str] = set()  # confirm ids the server already asked
        self.actions: list[str] = []  # the "[actions: ...]" line for history, English
        self.sentences: list[str] = []  # the same, as ru/en/kk sentences for the template summary
        self.ops_log: list[str] = []  # "add:INF271:applied", for the turn log line (codes only)
        self.violations = 0
        self.finalize_issues: list[Any] = []
        self.ui: str | None = None
        self._q_priority = 0
        self.stopped: str | None = None  # why the model's answer ended early: violation | limit | failed
        self.fallback = False  # the model was unavailable before it did anything: the keyword router answers
        self.dirty = False  # a tool changed (or re-read) the plan, so the client needs a `plan` event
        self.rounds = 0

    # ---------- data ----------

    def ctx(self, term_id: str | None = None) -> PlanContext:
        """The curriculum, student and courses of a term, from the service. It holds until the seats are refreshed."""
        term_id = term_id or self.term_id
        if term_id not in self._ctx:
            self._ctx[term_id] = self.service.context(term_id)
        return self._ctx[term_id]

    def today(self) -> date:
        """The data's own "today" (the demo pins it), as the plan context carries it."""
        return self.ctx().today

    def reload(self) -> None:
        """Seats were force-refreshed: read the data again."""
        self._ctx.clear()

    # ---------- the plan as the turn last saw it ----------

    @property
    def version(self) -> int | None:
        return self.view.version if self.view else None

    def set_view(self, view: PlanView) -> PlanView:
        """Remember the newest view and teach the fact check what it shows."""
        self.view = view
        if self.version_start is None:
            self.version_start = view.version
        self.facts.view(view, self.ctx().courses)
        return view

    def current_view(self) -> PlanView:
        view, ctx = self.service.view_with_context(self.term_id)
        self._ctx.setdefault(self.term_id, ctx)
        return self.set_view(view)

    def say(self, sentence: str, action: str | None = None) -> None:
        self.sentences.append(sentence)
        if action:
            self.actions.append(action)

    def ask(self, question: QuestionV2, priority: int = 0) -> None:
        """One question per turn; a confirmation outranks a question the model chose."""
        if self.question is None or priority >= self._q_priority:
            self.question, self._q_priority = question, priority

    def drop_question(self, purpose: str) -> None:
        """A question that no longer fits what the turn did since (the concessions of a timetable that is built now)."""
        if self.question is not None and self.question.purpose == purpose:
            self.question, self._q_priority = None, 0
