"""Bounded local parsing of explicit schedule preferences; no academic decisions."""

import re
from datetime import time

from app.ai.schemas.conversation import PreferencesDelta

DAY_WORDS = {
    "monday": r"monday|понедельник\w*|дүйсенбі\w*",
    "tuesday": r"tuesday|вторник\w*|сейсенбі\w*",
    "wednesday": r"wednesday|сред[ауе]|сәрсенбі\w*",
    "thursday": r"thursday|четверг\w*|бейсенбі\w*",
    "friday": r"friday|пятниц\w*|жұма\w*",
    "saturday": r"saturday|суббот\w*|сенбі\w*",
}


def preference_delta(message: str) -> PreferencesDelta:
    # Transcript tails are not scheduling instructions.
    text = re.split(r"(?i)\b(?:transcript|academic record|my grades)\b", message)[0].lower()
    delta = PreferencesDelta()
    hard, soft = [], []
    for day, pattern in DAY_WORDS.items():
        day_word = f"(?:{pattern})"
        if re.search(rf"\b(?:without|no classes on|no|без)\s+{day_word}\b", text):
            hard.append(day)
        elif re.search(rf"\b{day_word}\s+(?:free|off|бос)\b", text) or re.search(
            rf"\b(?:free|off|свободн\w*)\s+{day_word}\b", text
        ):
            soft.append(day)
    if hard:
        delta.required_free_days = hard
    if soft:
        delta.preferred_free_days = soft
    if re.search(r"\b(?:any day|all days are fine|любой день|без ограничений по дням)\b", text):
        delta.clear_free_days = True
        delta.clear_required_free_days = True
    if re.search(r"\b(?:mornings are fine|any start time|утро подходит)\b", text):
        delta.clear_earliest_start = True
    for field, prefix in (
        ("earliest_start", r"nothing before|no classes before|not before|after|не раньше|после"),
        ("latest_end", r"finish by|end by|до"),
    ):
        match = re.search(rf"\b(?:{prefix})\s+(\d{{1,2}})(?::(\d{{2}}))?\b", text)
        if match:
            hour, minute = int(match[1]), int(match[2] or 0)
            if hour < 24 and minute < 60:
                setattr(delta, field, time(hour, minute))
    return delta


_DAY = "|".join(f"(?:{pattern})" for pattern in DAY_WORDS.values())
_PREFERENCE_SPANS = re.compile(
    rf"\b(?:without|no classes on|no|без)\s+(?:{_DAY})\b"
    rf"|\b(?:{_DAY})\s+(?:free|off|бос)\b"
    rf"|\b(?:free|off|свободн\w*)\s+(?:{_DAY})\b"
    r"|\b(?:nothing before|no classes before|not before|after|не раньше|после|finish by|end by|до)"
    r"\s+\d{1,2}(?::\d{2})?\b"
    r"|\b(?:any day|all days are fine|любой день|без ограничений по дням|mornings are fine"
    r"|any start time|утро подходит)\b",
    re.IGNORECASE,
)


def remove_preference_spans(message: str) -> str:
    """Drop the phrases preference_delta reads, so their negation words are not mistaken for the
    negation of the request itself."""
    return _PREFERENCE_SPANS.sub(" ", message)
