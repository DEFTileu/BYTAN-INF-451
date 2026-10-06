"""Conversation state.

Preferences are kept apart from academic truth: "I'm sure I passed INF 251" is a claim, not
evidence, and can never justify an eligibility statement.
"""

from __future__ import annotations

from datetime import time
from typing import List, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.domain.models import Preferences, Weekday


class PreferencesDelta(BaseModel):
    """A change to the stored preferences, not the whole set.

    ``None`` leaves the stored value alone; ``clear_*`` removes it. Without the explicit clear a
    preference could never be withdrawn.
    """

    model_config = ConfigDict(extra="forbid")

    earliest_start: Optional[time] = None
    latest_end: Optional[time] = None
    preferred_free_days: Optional[List[str]] = None
    required_free_days: Optional[List[str]] = None
    preferred_instructors: Optional[List[str]] = None

    clear_earliest_start: bool = False
    clear_latest_end: bool = False
    clear_free_days: bool = False
    clear_required_free_days: bool = False

    @field_validator("preferred_free_days", "required_free_days")
    @classmethod
    def validate_days(cls, values):
        if values is None:
            return None
        return list(dict.fromkeys(Weekday(value).value for value in values))


class StoredPreferences(BaseModel):
    earliest_start: Optional[time] = None
    latest_end: Optional[time] = None
    preferred_free_days: List[str] = Field(default_factory=list)
    required_free_days: List[str] = Field(default_factory=list)
    preferred_instructors: List[str] = Field(default_factory=list)

    @classmethod
    def from_domain(cls, preferences: Preferences) -> StoredPreferences:
        return cls(
            earliest_start=preferences.earliest_start,
            latest_end=preferences.latest_end,
            preferred_free_days=[day.value for day in preferences.preferred_free_days],
            required_free_days=[day.value for day in preferences.required_free_days],
            preferred_instructors=list(preferences.preferred_instructors),
        )

    def to_domain(self) -> Preferences:
        return Preferences(
            earliest_start=self.earliest_start,
            latest_end=self.latest_end,
            preferred_free_days=tuple(Weekday(day) for day in self.preferred_free_days),
            required_free_days=tuple(Weekday(day) for day in self.required_free_days),
            preferred_instructors=tuple(self.preferred_instructors),
        )


class ConversationState(BaseModel):
    """Small, typed, the same shape every turn. The conversation is never replayed wholesale."""

    conversation_id: str
    student_id: Optional[str] = None
    preferences: StoredPreferences = Field(default_factory=StoredPreferences)
    cart_section_ids: List[str] = Field(default_factory=list)

    def apply(self, delta: Optional[PreferencesDelta]) -> ConversationState:
        """Merge a delta into a new state. Absent leaves alone; ``clear_*`` removes."""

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
            # "and keep Tuesday free too" adds rather than replaces.
            merged = list(prefs.preferred_free_days)
            for day in delta.preferred_free_days:
                if day not in merged:
                    merged.append(day)
            prefs.preferred_free_days = merged

        if delta.preferred_instructors is not None:
            prefs.preferred_instructors = list(delta.preferred_instructors)

        if delta.clear_required_free_days:
            prefs.required_free_days = []
        elif delta.required_free_days is not None:
            prefs.required_free_days = list(
                dict.fromkeys([*prefs.required_free_days, *delta.required_free_days])
            )

        return self.model_copy(update={"preferences": prefs})
