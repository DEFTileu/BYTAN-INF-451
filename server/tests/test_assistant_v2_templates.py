"""Language detection (§8.8) and the template tables: every string exists in ru, en and kk."""

import re
from typing import get_args

import pytest

from bytan.assistant.templates import S, detect_language, issue_text, step_phrase, t, why_not_eligible
from bytan.schemas import IssueCode, OpName, OpReason, PlanIssue, StepCode, StepItem


@pytest.mark.parametrize("text, previous, expected", [
    ("привет", None, "ru"), ("hello", None, "en"), ("кестемді құрастыр", None, "kk"),
    ("сәлем, INF351 қалай?", "ru", "kk"), ("INF351 и MAT351", "en", "ru"),
    ("12345 ???", "ru", "ru"), ("", "kk", "kk"), ("   ", None, "en"), ("add INF271 пожалуйста", None, "ru"),
])
def test_the_language_follows_the_last_message(text, previous, expected):
    assert detect_language(text, previous) == expected


def test_all_three_languages_have_the_same_strings_with_the_same_placeholders():
    fields = lambda s: sorted(set(re.findall(r"{(\w+)}", s)))  # noqa: E731
    for key in S["en"]:
        assert fields(S["ru"][key]) == fields(S["en"][key]) == fields(S["kk"][key]), key


def test_every_refusal_reason_and_operation_has_a_sentence():
    for reason in get_args(OpReason):
        assert f"r_{reason}" in S["en"], reason
    for name in set(get_args(OpName)) - {"set_registered"}:  # the assistant never sends set_registered
        assert f"op_{name}" in S["en"], name


@pytest.mark.parametrize("lang", ["ru", "en", "kk"])
def test_every_issue_code_reads_in_the_students_language_or_falls_back_to_the_code(lang):
    for code in get_args(IssueCode):
        text = issue_text(lang, PlanIssue(code=code, severity="warning", ref="X1", message=""))
        assert text and "{" not in text
    assert t(lang, "tail_credits", credits=12).count("12") == 1


@pytest.mark.parametrize("lang", ["ru", "en", "kk"])
def test_every_step_of_the_history_reads_in_the_students_language(lang):
    for code in get_args(StepCode):
        text = step_phrase(lang, StepItem(code=code, params={"code": "INF271", "slot": "INF3XX", "section": "INF351-02P",
                                                              "id": "B", "text": "free text"}))
        assert text and "{" not in text, code
    assert "INF271" in step_phrase(lang, StepItem(code="add", params={"code": "INF271"}))


def test_a_refusal_names_the_missing_prerequisites_and_the_missing_corequisites_apart():
    both = why_not_eligible("en", {"missing": "INF351,MAT351", "missing_co": "INF352"})
    assert both == "you need to pass INF351, MAT351 first; it has to be taken together with INF352"
    assert why_not_eligible("ru", {"missing_co": "INF352"}) == "её нужно брать вместе с INF352"
    assert why_not_eligible("en", {}) == t("en", "why_rules")
