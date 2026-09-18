"""Conversation state.

Preferences are kept apart from academic truth on purpose. A student saying "I'm sure I passed
INF 251" is a preference-level claim; it can never justify an eligibility statement.
"""

from __future__ import annotations

from datetime import time
from typing import List, Optional

from pydantic import BaseModel, ConfigDict, Field


class PreferencesDelta(BaseModel):
    """A change to the stored preferences, not the whole set.

    ``None`` means "the student said nothing about this" and leaves the stored value alone.
    To *remove* a preference the model emits ``clear_*`` — without that, a preference could never
    be withdrawn and the assistant would keep honouring a constraint dropped three turns ago.
    """

    model_config = ConfigDict(extra="forbid")

    earliest_start: Optional[time] = None
    latest_end: Optional[time] = None
    preferred_free_days: Optional[List[str]] = None
    preferred_instructors: Optional[List[str]] = None

    clear_earliest_start: bool = False
    clear_latest_end: bool = False
    clear_free_days: bool = False


class StoredPreferences(BaseModel):
    earliest_start: Optional[time] = None
    latest_end: Optional[time] = None
    preferred_free_days: List[str] = Field(default_factory=list)
    preferred_instructors: List[str] = Field(default_factory=list)


class ConversationState(BaseModel):
    """Small, typed, and the same shape every turn.

    The whole conversation is never replayed into a model call — see
    ``.claude/skills/ai-ml-engineering/context-engineering.md``.
    """

    conversation_id: str
    student_id: Optional[str] = None
    preferences: StoredPreferences = Field(default_factory=StoredPreferences)
    cart_section_ids: List[str] = Field(default_factory=list)

    def apply(self, delta: Optional[PreferencesDelta]) -> ConversationState:
        """Merge a delta, returning a new state. Absent leaves alone; ``clear_*`` removes."""

        if delta is None:
            return self

        prefs = self.preferences.model_copy(deep=True)

        if delta.clear_earliest_start:
            prefs.earliest_start = None
        elif delta.earliest_start is not None:
            prefs.earliest_start = delta.earliest_start

        if delta.clear_latest_end:
            prefs.latest_end = None
        elif delta.latest_end is not None:
            prefs.latest_end = delta.latest_end

        if delta.clear_free_days:
            prefs.preferred_free_days = []
        elif delta.preferred_free_days is not None:
            # Accumulate: "and keep Tuesday free too" adds rather than replaces.
            merged = list(prefs.preferred_free_days)
            for day in delta.preferred_free_days:
                if day not in merged:
                    merged.append(day)
            prefs.preferred_free_days = merged

        if delta.preferred_instructors is not None:
            prefs.preferred_instructors = list(delta.preferred_instructors)

        return self.model_copy(update={"preferences": prefs})
