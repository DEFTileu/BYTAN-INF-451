"""Source cards (spec §8.3): the compact cards that show where an answer's facts came from.

The fact check knows which tool results each sentence leaned on; this picks at most two cards from those. A
locked course in the answer always gets its card, and a tool the answer did not lean on gives none.
"""

from __future__ import annotations

import re
from collections import Counter

from bytan.assistant.contract import SourceCard
from bytan.assistant.facts import Facts
from bytan.assistant.runtime import Candidate, TurnState

MAX_CARDS = 2
# "in the card", "в карточке": the answer points at the card the last card-bearing tool made.
CARD_PHRASE = re.compile(r"карточк|\bcards?\b", re.I)


def locked_card(facts: Facts, code: str) -> SourceCard | None:
    fact = facts.courses.get(code)
    if fact is None or fact.verdict != "locked":
        return None
    return SourceCard(kind="locked", tool="plan", ref=code, data={
        "code": code, "title": fact.title, "credits": fact.credits,
        "missing": [{"code": c, "title": title} for c, title in fact.missing]})


def select(ts: TurnState, relied: Counter, pointed: bool, locked: list[str]) -> list[SourceCard]:
    """`relied` counts, per tool call, how many facts of its result the sentences used; `pointed` says an
    answer sentence referred to "the card"; `locked` lists the locked courses the answer mentions."""
    chosen: list[SourceCard] = []
    for code in locked:
        own = next((c.card for c in ts.candidates if c.card.kind == "locked" and c.card.ref == code), None)
        card = own or locked_card(ts.facts, code)
        if card:
            chosen.append(card)
    chosen += [c.card for c in ts.candidates if c.explicit]
    leaned: list[Candidate] = [c for c in ts.candidates if not c.explicit and relied[c.token]]
    if not leaned and pointed:
        leaned = [c for c in ts.candidates if not c.explicit][-1:]
    chosen += [c.card for c in sorted(leaned, key=lambda c: -relied[c.token])]
    out: list[SourceCard] = []
    for card in chosen:
        if not any(x.kind == card.kind and x.ref == card.ref for x in out):
            out.append(card)
    return out[:MAX_CARDS]
