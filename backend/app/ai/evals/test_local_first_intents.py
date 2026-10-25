"""Local-first intent routing: clear requests skip the paid model, the rest fall back explicitly."""

import pytest

from app.ai.evals.local_first_cases import (
    CASES,
    RecordedExtractor,
    _service,
    legacy_interpret,
    measure,
)
from app.ai.orchestration.local_intent import classify_locally
from app.ai.orchestration.openrouter import safe_request_text
from app.ai.schemas.assistant_plan import AssistantPlan
from app.core.errors import AssistantRateLimitedError
from app.schemas.assistant import AssistantChatRequest


class Failing:
    calls = 0

    def extract(self, message):
        self.calls += 1
        raise RuntimeError("Assistant could not interpret the request")


class Unsupported:
    def extract(self, message):
        return AssistantPlan(intent="unsupported")


@pytest.mark.parametrize("case", CASES, ids=lambda case: case.message[:40])
def test_route_and_intent_match_the_expected_outcome(case):
    extractor = RecordedExtractor()
    plan, route = _service(extractor).interpret_with_route(case.message)
    assert (plan.intent, route) == (case.expected, case.route)
    assert extractor.calls == (0 if case.route == "local" else 1)


@pytest.mark.parametrize("case", CASES, ids=lambda case: case.message[:40])
def test_anonymous_service_without_extractor_never_needs_a_provider(case):
    plan, route = _service(None).interpret_with_route(case.message)
    assert route == ("local" if case.route == "local" else "fallback_no_provider")
    if case.route == "local":
        assert plan.intent == case.expected
    elif case.kind == "negated":
        assert plan.intent == "unsupported" or case.expected == "check_eligibility"


def test_new_policy_makes_fewer_calls_and_is_more_accurate():
    result = measure()
    assert result["before"]["provider_calls"] == len(CASES)
    assert result["after"]["provider_calls"] < result["before"]["provider_calls"]
    assert result["after"]["correct"] > result["before"]["correct"]


def test_baseline_shows_the_negation_loss_the_sanitizer_fix_removes():
    message = "Can I not take INF451?"
    assert legacy_interpret(message, RecordedExtractor(shown_negation=False)) == "check_eligibility"
    assert _service(RecordedExtractor()).interpret(message).intent == "unsupported"


@pytest.mark.parametrize("extractor", [Failing(), Unsupported()])
@pytest.mark.parametrize(
    "message", ["Show seats and build a timetable for INF451", "Tell me a joke"]
)
def test_provider_failure_or_unsupported_falls_back_to_the_local_choice(extractor, message):
    plan, route = _service(extractor).interpret_with_route(message)
    assert route in {"fallback_provider_error", "fallback_provider_unsupported"}
    assert plan.intent == classify_locally(message).plan.intent


def test_negated_request_never_falls_back_to_the_opposite_action():
    plan, route = _service(Failing()).interpret_with_route("Can I not take INF451?")
    assert (plan.intent, route) == ("unsupported", "fallback_provider_error")


def test_usage_guard_rejection_is_not_swallowed_as_a_provider_failure():
    class Limited:
        def extract(self, message):
            raise AssistantRateLimitedError("slow down", retry_after=3)

    with pytest.raises(AssistantRateLimitedError):
        _service(Limited()).interpret("Please help me")


def test_clear_request_does_not_touch_the_provider_or_its_usage_guard():
    extractor = Failing()
    _service(extractor).interpret("Show free seats INF451")
    assert extractor.calls == 0


@pytest.mark.parametrize(
    ("plain", "negated"),
    [
        ("Can I take INF451", "Can I not take INF451"),
        ("Can I take INF451", "I can't take INF451"),
        ("Покажи квоты", "Не покажи квоты"),
        ("Покажи квоты", "Нельзя показать квоты"),
        ("Кесте құрастыр", "Кесте құрастыр емес"),
    ],
)
def test_sanitizer_keeps_negation_as_one_neutral_token(plain, negated):
    assert "not" not in safe_request_text(plain).split()
    assert "not" in safe_request_text(negated).split()
    assert "INF451" not in safe_request_text(negated)


def test_sanitizer_still_discards_free_text_and_identifiers():
    sent = safe_request_text(
        "My name is Test Student, email test@example.com, id 240000000, do not email my "
        "advisor Smith about INF451; can I take it"
    )
    assert sent == "not can i take"


def test_preference_negation_is_left_to_the_preference_parser():
    sent = safe_request_text("No classes before 10, please").split()
    assert "not" not in sent and "build" in sent


def test_negated_request_does_not_reach_a_verdict_without_a_provider():
    response = _service(None).chat(
        AssistantChatRequest(message="Can I not take INF451?"), account=None
    )
    assert response.status == "insufficient_data"
    assert response.eligible is None
    assert response.tools_called == []


def test_clear_eligibility_request_is_still_decided_by_the_engine_with_no_model_call():
    extractor = Failing()
    response = _service(extractor).chat(
        AssistantChatRequest(message="Can I take INF451?"), account=None
    )
    assert extractor.calls == 0
    assert response.intent == "check_eligibility"
    assert response.eligible is not None


def test_clear_request_with_private_text_sends_nothing_to_the_provider():
    extractor = RecordedExtractor()
    message = "My name is Test Student, email test@example.com, id 240000000; show quotas INF451"
    plan, route = _service(extractor).interpret_with_route(message)
    assert (plan.intent, route) == ("list_sections", "local")
    assert extractor.calls == 0 and extractor.sent == []


@pytest.mark.parametrize(
    "message",
    [
        "Don't build a timetable, no classes on Friday",
        "не строй расписание без пятницы",
        "Жұма бос, бірақ кесте құрастырма",
    ],
)
def test_negated_verb_next_to_a_preference_is_not_routed_locally(message):
    assert classify_locally(message).confidence == "low"
    assert "not" in safe_request_text(message).split()
