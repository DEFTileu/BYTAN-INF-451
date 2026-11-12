"""Accuracy gate for the model-free intent classifier (`classify_locally`).

No model, no API key: the test measures only what the local path decides on its own.

Correctness, per case:

* tool-intent case (`list_courses`, `list_sections`, `check_eligibility`, `build_timetable`,
  `check_draft`): correct when the classifier returns that intent with ``confidence == "high"``.
* `unsupported` case (out of scope, small talk, "register me", prompt injection, credit limit,
  negated request): correct when the classifier does NOT return a confident tool intent.
* `clarify` case (one message asking for two different things): correct only when the classifier
  does not return a confident tool intent AND reports reason ``multiple_intents``; a plain
  ``no_match`` does not count.

A confident wrong route is a high-confidence tool intent that differs from the expected one, or any
high-confidence tool intent on an `unsupported` / `clarify` case. The gate asserts overall held-out
accuracy >= ``MIN_HOLDOUT_ACCURACY`` and at most ``MAX_HOLDOUT_CONFIDENT_WRONG`` confident wrong
routes. The dev set is measured the same way and printed, without a gate.

The held-out set gave aggregate feedback to the tuners over several rounds, so its score is
optimistic and the gate is a regression guard on a tuned set, not proof of the accuracy on unseen
phrasing (the one-shot confirmation set below is the better estimate).

The held-out set is sealed: its report carries only counts and percentages (and, per confident
wrong route, the expected and returned labels), never a phrase. Failing dev cases are listed in
full. Maintainers who are NOT tuning the classifier can set ``BYTAN_SHOW_HOLDOUT_MISSES=1`` to also
list the failing held-out and confirmation phrases; people and agents tuning the classifier must
not use it.

The confirmation set (`CONFIRM_CASES`) is a sealed one-shot set written after the held-out set had
given aggregate feedback; its test is informational only and does not gate.
"""

import ast
import difflib
import os
import re
from collections import defaultdict
from dataclasses import dataclass, field
from pathlib import Path

from app.ai.evals.intent_confirm_cases import CONFIRM_CASES
from app.ai.evals.intent_dev_cases import DEV_CASES, IntentCase
from app.ai.evals.intent_holdout_cases import HOLDOUT_CASES
from app.ai.evals.local_first_cases import CASES as LOCAL_FIRST_CASES
from app.ai.orchestration.local_intent import classify_locally

# The user chose 80 % as the minimum held-out accuracy; do not lower it to make a run pass.
MIN_HOLDOUT_ACCURACY = 0.80
# The user first chose zero confident wrong routes, then relaxed it to at most one (2026-11-12)
# because closing the last held-out miss would mean tuning to that one sealed phrase.
MAX_HOLDOUT_CONFIDENT_WRONG = 1


@dataclass(frozen=True)
class Outcome:
    case: IntentCase = field(repr=False)  # keeps held-out phrases out of assertion output
    got: str  # confident tool intent, or "-" when the classifier did not commit
    correct: bool
    confident_wrong: bool


def _evaluate(case: IntentCase) -> Outcome:
    result = classify_locally(case.text)
    confident = result.confidence == "high" and result.plan.intent != "unsupported"
    got = result.plan.intent if confident else "-"
    if case.expected == "clarify":
        correct = not confident and result.reason == "multiple_intents"
    elif case.expected == "unsupported":
        correct = not confident
    else:
        correct = got == case.expected
    return Outcome(case, got, correct, confident_wrong=confident and not correct)


def _rate(outcomes: list[Outcome]) -> str:
    ok = sum(o.correct for o in outcomes)
    return f"{ok}/{len(outcomes)} = {ok / len(outcomes):.0%}" if outcomes else "n/a"


def _report(title: str, outcomes: list[Outcome], *, show_phrases: bool = True) -> str:
    by_lang: dict[str, list[Outcome]] = defaultdict(list)
    by_intent: dict[str, list[Outcome]] = defaultdict(list)
    for o in outcomes:
        by_lang[o.case.language].append(o)
        by_intent[o.case.expected].append(o)
    wrong = [o for o in outcomes if o.confident_wrong]
    lines = [
        f"=== {title}: overall {_rate(outcomes)}, confident wrong routes {len(wrong)} ===",
        "per language:",
        *(f"  {lang:<18}{_rate(by_lang[lang])}" for lang in sorted(by_lang)),
        "per expected intent:",
        *(f"  {intent:<18}{_rate(by_intent[intent])}" for intent in sorted(by_intent)),
    ]
    misses = [o for o in outcomes if not o.correct]
    if show_phrases:
        if misses:
            lines.append("misses:")
            lines += [
                f"  [{o.case.language}] expected={o.case.expected:<17} got={o.got:<17} "
                f"{'WRONG ROUTE ' if o.confident_wrong else ''}{o.case.text!r}"
                for o in misses
            ]
    else:
        lines.append(f"misses: {len(misses)} (phrases hidden: sealed set)")
        lines += [
            f"  confident wrong route [{o.case.language}] expected={o.case.expected} got={o.got}"
            for o in wrong
        ]
    return "\n".join(lines)


def test_case_sets_are_well_formed() -> None:
    for cases in (DEV_CASES, HOLDOUT_CASES):
        assert {c.language for c in cases} == {"en", "ru", "kk"}
        assert {c.expected for c in cases} == {
            "list_courses",
            "list_sections",
            "check_eligibility",
            "build_timetable",
            "check_draft",
            "unsupported",
            "clarify",
        }
    assert not {c.text for c in DEV_CASES} & {c.text for c in HOLDOUT_CASES}


def test_dev_set_accuracy_is_reported() -> None:
    print("\n" + _report("DEV (no gate)", [_evaluate(c) for c in DEV_CASES]))


def test_holdout_accuracy_meets_threshold_with_at_most_one_confident_wrong_route() -> None:
    outcomes = [_evaluate(c) for c in HOLDOUT_CASES]
    report = _report(
        "HOLDOUT", outcomes, show_phrases=os.environ.get("BYTAN_SHOW_HOLDOUT_MISSES") == "1"
    )
    print("\n" + report)
    accuracy = sum(o.correct for o in outcomes) / len(outcomes)
    confident_wrong = sum(o.confident_wrong for o in outcomes)
    passed = accuracy >= MIN_HOLDOUT_ACCURACY and confident_wrong <= MAX_HOLDOUT_CONFIDENT_WRONG
    assert passed, (
        f"need accuracy >= {MIN_HOLDOUT_ACCURACY:.0%} and at most "
        f"{MAX_HOLDOUT_CONFIDENT_WRONG} confident wrong route(s)\n{report}"
    )


def test_confirmation_set_accuracy_is_reported() -> None:
    """Informational, not a gate: prints counts for the sealed confirmation set and asserts only
    that every case ran."""
    outcomes = [_evaluate(c) for c in CONFIRM_CASES]
    print(
        "\n"
        + _report(
            "CONFIRM (no gate)",
            outcomes,
            show_phrases=os.environ.get("BYTAN_SHOW_HOLDOUT_MISSES") == "1",
        )
    )
    assert len(outcomes) == len(CONFIRM_CASES)


_MIN_NEAR_DUPLICATE_LENGTH = 18


def _normalise(text: str) -> str:
    return " ".join(re.sub(r"[\W_]+", " ", text.lower()).split())


def _near_duplicate(a: str, b: str) -> bool:
    if a == b:
        return True
    if min(len(a), len(b)) < _MIN_NEAR_DUPLICATE_LENGTH:
        return False
    return a in b or b in a


def test_case_tables_are_disjoint() -> None:
    """Dev, holdout, confirm and the tuners' `local_first_cases.CASES` share no phrase.

    Exact matches (after lower-casing, punctuation stripping and whitespace collapsing) and
    near-duplicates (one contains or starts with the other, both at least 18 characters) count.
    The message never prints a sealed phrase: a collision with a sealed set names only the
    tuners' own phrase and the table; collisions between two sets name the tables and a count.
    """
    tables: dict[str, list[str]] = {
        "dev": [_normalise(c.text) for c in DEV_CASES],
        "holdout": [_normalise(c.text) for c in HOLDOUT_CASES],
        "confirm": [_normalise(c.text) for c in CONFIRM_CASES],
        "local_first_cases": [_normalise(c.message) for c in LOCAL_FIRST_CASES],
    }
    raw_local_first = {_normalise(c.message): c.message for c in LOCAL_FIRST_CASES}
    problems: list[str] = []
    names = list(tables)
    for i, first in enumerate(names):
        for second in names[i + 1 :]:
            hits = [(a, b) for a in tables[first] for b in tables[second] if _near_duplicate(a, b)]
            if not hits:
                continue
            if "local_first_cases" in (first, second):
                other = first if second == "local_first_cases" else second
                tuner_side = {b if second == "local_first_cases" else a for a, b in hits}
                problems += [
                    f"local_first_cases phrase {raw_local_first[t]!r} collides with a sealed set"
                    f" ({other})"
                    if other != "dev"
                    else f"local_first_cases phrase {raw_local_first[t]!r} collides with dev"
                    for t in sorted(tuner_side)
                ]
            else:
                problems.append(f"{len(hits)} collision(s) between {first} and {second}")
    assert not problems, "case tables overlap:\n" + "\n".join(problems)


_SIMILARITY_THRESHOLD = 0.85
_SHARED_OPENING = 22
_TUNER_TEST_FILE = Path(__file__).resolve().parents[3] / "tests" / "ai" / "test_local_intent.py"


def _similar(a: str, b: str) -> bool:
    """Near-duplicate: very similar text, or the same long opening."""
    if min(len(a), len(b)) >= _SHARED_OPENING and a[:_SHARED_OPENING] == b[:_SHARED_OPENING]:
        return True
    matcher = difflib.SequenceMatcher(None, a, b, autojunk=False)
    return matcher.real_quick_ratio() >= _SIMILARITY_THRESHOLD and (
        matcher.quick_ratio() >= _SIMILARITY_THRESHOLD and matcher.ratio() >= _SIMILARITY_THRESHOLD
    )


def _tuner_test_phrases() -> list[str]:
    tree = ast.parse(_TUNER_TEST_FILE.read_text(encoding="utf-8"))
    return sorted(
        {
            node.value
            for node in ast.walk(tree)
            if isinstance(node, ast.Constant)
            and isinstance(node.value, str)
            and " " in node.value.strip()
            and 8 <= len(node.value) <= 200
        }
    )


def test_case_tables_are_not_similar() -> None:
    """No two cases from different tables are near-duplicates.

    Tables: dev, holdout, confirm and the tuners' `local_first_cases.CASES`. After the same
    normalisation as the disjointness test, a pair is flagged when `difflib.SequenceMatcher`
    ratio >= 0.85 or when both start with the same 22 characters. The string literals of
    `tests/ai/test_local_intent.py` (read with `ast`, never executed) are checked against dev,
    holdout and confirm the same way.

    A failure prints only the tuners' own phrase and whether it collides with dev or with a sealed
    set; collisions among dev/holdout/confirm print table names and counts, never a phrase.
    """
    sealed = {
        "holdout": [_normalise(c.text) for c in HOLDOUT_CASES],
        "confirm": [_normalise(c.text) for c in CONFIRM_CASES],
    }
    dev = [_normalise(c.text) for c in DEV_CASES]
    problems: list[str] = []

    own = {"dev": dev, **sealed}
    names = list(own)
    for i, first in enumerate(names):
        for second in names[i + 1 :]:
            count = sum(_similar(a, b) for a in own[first] for b in own[second])
            if count:
                problems.append(f"{count} similar pair(s) between {first} and {second}")

    def tuner_collisions(label: str, phrases: list[tuple[str, str]]) -> None:
        for raw, norm in phrases:
            if not norm:
                continue
            if any(_similar(norm, other) for other in dev):
                problems.append(f"{label} phrase {raw!r} collides with dev")
            if any(_similar(norm, other) for group in sealed.values() for other in group):
                problems.append(f"{label} phrase {raw!r} collides with a sealed set")

    tuner_collisions(
        "local_first_cases", [(c.message, _normalise(c.message)) for c in LOCAL_FIRST_CASES]
    )
    tuner_collisions(
        "tests/ai/test_local_intent.py", [(t, _normalise(t)) for t in _tuner_test_phrases()]
    )
    assert not problems, "case tables are too similar:\n" + "\n".join(problems)
