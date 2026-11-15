"""What the server stores for one semester plan: the student's decisions only (spec §4.4).

Everything else is derived on read. These models are storage, not contract; the client never sends
or receives them.
"""

from __future__ import annotations

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field

from bytan.schemas import (
    AlternativeRef,
    FinalSnapshot,
    InterestTag,
    PlanPreferences,
    RepairProposal,
    Section,
)


class AddedCourse(BaseModel):
    code: str
    source: Literal["retake", "debt", "ahead", "added"]


class TimetableRef(BaseModel):
    section_ids: list[str] = Field(default_factory=list)
    built_at: Optional[datetime] = None


class PlanState(BaseModel):
    term_id: str
    excluded: list[str] = Field(default_factory=list)
    added: list[AddedCourse] = Field(default_factory=list)
    slot_choices: dict[str, Optional[str]] = Field(default_factory=dict, description="None clears the portal cart's pick")
    skipped_slots: list[str] = Field(default_factory=list)
    pins: list[str] = Field(default_factory=list)
    registered: dict[str, list[Section]] = Field(default_factory=dict, description="IP course -> its sections with meeting times")
    preferences: PlanPreferences = Field(default_factory=PlanPreferences)
    interests: list[InterestTag] = Field(default_factory=list)
    timetable: TimetableRef = Field(default_factory=TimetableRef)
    alternatives: list[AlternativeRef] = Field(default_factory=list)
    repair: Optional[RepairProposal] = None
    repair_dismissed: list[str] = Field(default_factory=list, description="Proposal ids the student declined; 'done' then asks about the warning instead")
    final: Optional[FinalSnapshot] = None
    version: int = 0
