"""Account settings API models (BYTAN-54).

Four separate request bodies rather than one "update the account" object, because the four changes
do not carry the same authority: changing a name or the studies record needs only a session, while
changing the email or the password needs the current password in the same request. One combined
body would have to make ``current_password`` optional and then decide, in code, when it was
actually required — a rule that would live nowhere the contract can state it.

Everything here is a request model. The responses are ``AccountRead``
(``app.schemas.auth``) and :class:`StudentStudiesRead`; the password change returns no body at all.
"""

from __future__ import annotations

from datetime import time
from typing import Optional

from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator

from app.domain.models import Weekday

#: ``accounts.first_name``/``last_name`` are ``String(80)``; the API caps at the same number so a
#: too-long name is a 422 on the contract rather than a database error at commit time.
NAME_MAX_LENGTH = 80

#: ``students.program`` is ``String(120)``. The floor of 2 rejects "" and a single stray character:
#: a program name is a real label a student can recognise on their profile, and the profile screen
#: renders it as the heading of everything else it shows.
PROGRAM_MIN_LENGTH = 2
PROGRAM_MAX_LENGTH = 120

#: Year of study, 1-based. An SDU bachelor programme is 4 years; 5 and 6 are left reachable for an
#: extended or second-cycle study plan. Anything outside this is a typo, not a year — and an
#: unbounded integer here would feed ``app.domain`` a student in "year 2026", which the eligibility
#: and recommendation engines would treat as a real academic standing.
YEAR_MIN = 1
YEAR_MAX = 6

#: Matches ``RegisterRequest.password``: the same policy for setting a password as for choosing
#: one at registration.
PASSWORD_MIN_LENGTH = 8
PASSWORD_MAX_LENGTH = 128

_CURRENT_PASSWORD_DESCRIPTION = (
    "The account's current password, verified against the stored hash. A wrong one fails with the "
    "same generic invalid_credentials as a wrong login, and reveals nothing about which field was "
    "wrong."
)


class AccountNameUpdate(BaseModel):
    """A full replacement of the name, not a patch.

    Both keys are required and both are nullable, so ``null`` unambiguously means "clear this".
    An optional key would make an omitted field and an explicitly-cleared field look identical on
    the wire, and the API would have to guess which the student meant.
    """

    first_name: Optional[str] = Field(
        max_length=NAME_MAX_LENGTH,
        description="Trimmed; blank or whitespace-only is stored as null. Null clears it.",
    )
    last_name: Optional[str] = Field(
        max_length=NAME_MAX_LENGTH,
        description="Trimmed; blank or whitespace-only is stored as null. Null clears it.",
    )

    @field_validator("first_name", "last_name", mode="before")
    @classmethod
    def _blank_to_none(cls, value: object) -> object:
        """Trim, and treat an all-whitespace submission as "no name given".

        Runs before the length check so a padded name is trimmed rather than rejected. Without
        this, clearing a name field in the UI would store ``""`` while never having set it stores
        ``NULL``, and every reader downstream would have to handle both.
        """

        if not isinstance(value, str):
            return value
        return value.strip() or None


class AccountEmailUpdate(BaseModel):
    """Change the login email. Requires the current password in the same request."""

    current_password: str = Field(
        max_length=PASSWORD_MAX_LENGTH, description=_CURRENT_PASSWORD_DESCRIPTION
    )
    email: EmailStr = Field(
        description="The new address. Must be @sdu.edu.kz and must not already belong to another "
        "account — the same normalization and the same domain rule registration uses "
        "(app.core.email)."
    )


class AccountPasswordUpdate(BaseModel):
    """Change the password. Requires the current password in the same request."""

    current_password: str = Field(
        max_length=PASSWORD_MAX_LENGTH, description=_CURRENT_PASSWORD_DESCRIPTION
    )
    new_password: str = Field(
        min_length=PASSWORD_MIN_LENGTH,
        max_length=PASSWORD_MAX_LENGTH,
        description="At least 8 characters, matching the registration policy.",
    )


class StudentStudiesUpdate(BaseModel):
    """Program and year of study.

    These live on ``StudentModel``, not on the account: they are academic facts the domain engines
    read, and they stay on the pseudonymous side of the schema. Both are required together — a
    programme without a year is not a usable academic standing.
    """

    program: str = Field(
        min_length=PROGRAM_MIN_LENGTH,
        max_length=PROGRAM_MAX_LENGTH,
        description='The degree programme as the student names it, e.g. "Information Systems".',
    )
    year: int = Field(
        ge=YEAR_MIN,
        le=YEAR_MAX,
        description=f"Year of study, 1-based, {YEAR_MIN}-{YEAR_MAX}.",
    )

    @field_validator("program", mode="before")
    @classmethod
    def _trim_program(cls, value: object) -> object:
        """Trim first, so the length bounds mean something — "  " is not a 2-character programme."""

        if not isinstance(value, str):
            return value
        return value.strip()


class StudentStudiesRead(BaseModel):
    """What the settings screen shows back after a save.

    Deliberately not the whole profile: the transcript is a separate, larger read
    (``GET /api/v1/profile``), and a settings form that writes two fields has no business
    re-delivering it. No student handle appears here, for the reason
    ``app.schemas.profile`` gives.
    """

    program: str
    year: int = Field(description="Year of study, 1-based.")
    credit_limit: int = Field(
        description="Maximum credits the student may register in one semester. Not settable here — "
        "it is an academic policy value, not a preference, so it keeps the stored default."
    )


class PreferenceRead(BaseModel):
    """Student's timetable preferences returned from ``GET /account/preferences``."""

    earliest_start: Optional[time] = Field(
        default=None,
        description="Earliest time the student is willing to start classes, e.g. 08:00. "
        "Null means no constraint.",
    )
    latest_end: Optional[time] = Field(
        default=None,
        description="Latest time the student is willing to end classes, e.g. 17:00. "
        "Null means no constraint.",
    )
    preferred_free_days: list[Weekday] = Field(
        default_factory=list,
        description="Weekdays the student prefers free (soft constraint, ranks timetables). "
        "Empty list means no preference.",
    )
    preferred_instructors: list[str] = Field(
        default_factory=list,
        description="Names of instructors the student prefers, if known. "
        "Empty list means no preference.",
    )
    max_credits: Optional[int] = Field(
        default=None,
        description="Maximum total credits the student wants to register in this semester. "
        "Null means no preference (defaults to the account's credit_limit).",
    )


class PreferenceUpdate(BaseModel):
    """Update student's timetable preferences via ``PUT /account/preferences``."""

    earliest_start: Optional[time] = Field(
        default=None,
        description="Earliest time the student is willing to start classes. "
        "Null clears the constraint.",
    )
    latest_end: Optional[time] = Field(
        default=None,
        description="Latest time the student is willing to end classes. "
        "Null clears the constraint.",
    )
    preferred_free_days: list[Weekday] = Field(
        default_factory=list,
        description="Weekdays the student prefers to have free. Empty list clears all.",
    )
    preferred_instructors: list[str] = Field(
        default_factory=list,
        description="Names of preferred instructors. Empty list clears all.",
    )
    max_credits: Optional[int] = Field(
        default=None,
        description="Maximum total credits to register. Null clears this preference.",
    )

    @field_validator("earliest_start", "latest_end", mode="before")
    @classmethod
    def _validate_time(cls, value: object) -> object:
        """Accept time objects and HH:MM strings."""

        if value is None or isinstance(value, time):
            return value
        if isinstance(value, str):
            try:
                return time.fromisoformat(value)
            except ValueError as e:
                raise ValueError(f"Invalid time format: {value}. Use HH:MM or HH:MM:SS") from e
        raise ValueError(f"Expected time, got {type(value).__name__}")

    @model_validator(mode="after")
    def _validate_window(self) -> PreferenceUpdate:
        """Field validators run in declaration order, so the pair can only be compared here."""

        if (
            self.earliest_start is not None
            and self.latest_end is not None
            and self.earliest_start >= self.latest_end
        ):
            raise ValueError("earliest_start must be before latest_end")
        return self
