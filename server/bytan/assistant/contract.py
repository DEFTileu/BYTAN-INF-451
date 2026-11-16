"""The assistant v2 wire contract (spec §7.4, §8.3, §8.4): what travels over the chat socket and into stored messages.

Kept apart from bytan/schemas.py, which the planner core owns. The plan itself (PlanView, ops) is that core's
contract; this module only names what the chat adds around it.
"""

from __future__ import annotations

from datetime import datetime
from typing import Annotated, Any, Literal, Optional, get_args

from pydantic import BaseModel, Field, model_validator

from bytan.schemas import PlanView

Lang = Literal["ru", "en", "kk"]
LANGS: tuple[str, ...] = ("ru", "en", "kk")

# ADR-0005 statuses. "running" exists only for the traces the interface shows while a tool works.
ToolStatusV2 = Literal["ok", "validation_error", "insufficient_data", "system_error"]
TraceStatus = Literal["running", "ok", "validation_error", "insufficient_data", "system_error"]

# §8.4. The model names the purpose; the server builds the options (except for clarify).
Purpose = Literal["choose_term", "choose_elective", "choose_alternative", "pick_section", "relax", "confirm",
                  "next_step", "clarify"]
PURPOSES: tuple[str, ...] = get_args(Purpose)
# A click can also ask for the opening brief of a term (§8.2, the greeting path).
GREETING = "greeting"

SourceCardKind = Literal["record", "course", "locked", "electives", "sections", "alternatives", "checklist", "issues"]


class ActionV2(BaseModel):
    """A click: the student's answer to a question card, or a button in the pane. `question_id` is
    '<purpose>' or '<purpose>:<ref>' (the server builds it, so the client only echoes it back)."""

    question_id: str = Field(min_length=1, max_length=120)
    option_ids: list[Annotated[str, Field(max_length=120)]] = Field(default_factory=list, max_length=8)


class SendMessageV2(BaseModel):
    """One client frame: the term the chat is looking at, and either the student's text or a click."""

    term_id: str = Field(pattern=r"^s(?:[1-9]|1[0-2])$", description="The semester the pane shows, e.g. s5")
    text: Optional[str] = Field(default=None, min_length=1, max_length=2000)
    action: Optional[ActionV2] = None

    @model_validator(mode="after")
    def _one_of(self) -> "SendMessageV2":
        if (self.text is None) == (self.action is None):
            raise ValueError("send either text or action")
        return self


class QuestionOptionV2(BaseModel):
    id: str
    label: str
    meta: str = ""


class QuestionV2(BaseModel):
    id: str = Field(description="'<purpose>' or '<purpose>:<ref>': the click echoes it as action.question_id")
    purpose: Purpose
    ref: Optional[str] = None
    title: str
    options: list[QuestionOptionV2]
    multi: bool = False


class ToolTraceV2(BaseModel):
    id: str
    name: str
    status: TraceStatus
    note: str = ""


class SourceCard(BaseModel):
    """A compact card that shows where the facts of an answer came from (§8.3)."""

    kind: str = Field(description="SourceCardKind; older v1 card kinds can appear in chats made before v2")
    tool: str = ""
    ref: Optional[str] = None
    data: dict[str, Any] = Field(default_factory=dict)


class PlanEvent(BaseModel):
    term_id: str
    version: int
    view: PlanView


class MessageV2(BaseModel):
    id: str
    role: Literal["user", "assistant"]
    text: str
    term_id: Optional[str] = None
    plan_version: Optional[int] = Field(default=None, description="The plan's version when the reply was written")
    tools: list[ToolTraceV2] = Field(default_factory=list)
    cards: list[SourceCard] = Field(default_factory=list)
    question: Optional[QuestionV2] = None
    created_at: datetime


class ChatV2(BaseModel):
    """GET /api/chats/{id} while the v2 agent is on: the v1 shape, with v2 messages. `variants` and `saved`
    stay for old clients and are always empty."""

    id: str
    title: str
    messages: list[MessageV2]
    variants: list[Any] = Field(default_factory=list)
    saved: Optional[Any] = None


FrameEvent = Literal["tool", "plan", "card", "question", "ui", "delta", "done", "error"]


class Frame(BaseModel):
    """Every socket frame carries the turn and a sequence number, so a client drops duplicates (§7.4)."""

    event: FrameEvent
    turn_id: str
    seq: int
    data: dict[str, Any]
