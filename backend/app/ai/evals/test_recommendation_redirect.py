"""Recommendation requests get an honest redirect to the Courses page, never a list or a ranking."""

import pytest

from app.ai.evals.local_first_cases import _service
from app.ai.orchestration.agent import NativeAgent
from app.ai.orchestration.local_intent import classify_locally, is_recommendation_request
from app.ai.orchestration.provider import ModelResponse, ScriptedProvider
from app.ai.orchestration.recommendation_redirect import REDIRECT
from app.repositories.fixtures import FixtureRepository
from app.schemas.assistant import AssistantChatRequest
from app.services.assistant import AssistantService
from app.services.catalog import CatalogService
from app.services.students import StudentResolver

RECOMMENDATIONS = [
    ("What should I take this semester?", "en"),
    ("What courses should I take next semester?", "en"),
    ("Recommend me some courses", "en"),
    ("Что мне взять в этом семестре?", "ru"),
    ("Какие курсы мне стоит взять в следующем семестре?", "ru"),
    ("Посоветуй курсы", "ru"),
    ("Қандай курстар алуым керек?", "kk"),
    ("Қандай курстарды таңдауым керек", "kk"),
    ("Маған курстар ұсын", "kk"),
]

STILL_ROUTED_AS_BEFORE = [
    ("Can I take INF451?", "check_eligibility"),
    ("List available courses", "list_courses"),
    ("What courses are available", "list_courses"),
    ("Какие курсы доступны", "list_courses"),
    ("Қандай курстар бар", "list_courses"),
    ("Show free seats INF451", "list_sections"),
    ("Build me a timetable for INF451", "build_timetable"),
    ("Suggest alternative sections for my conflict", "check_draft"),
    ("Какие курсы я могу взять в этом семестре?", "list_courses"),
    ("Which courses can I take?", "check_eligibility"),
    ("Қандай курстарды ала аламын", "check_eligibility"),
]

# "Take/choose/pick" without a course object is a choice inside an existing result, not a request
# to rank the catalog; these must reach the model or tools exactly as before.
NOT_A_COURSE_RECOMMENDATION = [
    "Which variant should I take?",
    "Which option should I choose?",
    "Which one should I pick?",
    "What should I take first, INF271 or INF351?",
    "Which variant do you recommend?",
    "Какой вариант мне взять?",
    "Какую опцию мне выбрать?",
    "Что мне взять первым, INF271 или INF351?",
    "Посоветуй вариант",
    "Қандай нұсқаны алуым керек?",
    "Нұсқа ұсын",
]


class NoProvider:
    calls = 0

    def extract(self, message):
        self.calls += 1
        raise AssertionError("a recommendation request must not reach the provider")


@pytest.mark.parametrize(("message", "lang"), RECOMMENDATIONS)
def test_recommendation_request_is_recognised_locally_without_a_model(message, lang):
    local = classify_locally(message)
    assert (local.plan.intent, local.confidence, local.reason) == (
        "unsupported",
        "high",
        "recommendation",
    )
    extractor = NoProvider()
    plan, route = _service(extractor).interpret_with_route(message)
    assert (plan.intent, route, extractor.calls) == ("unsupported", "local", 0)


@pytest.mark.parametrize(("message", "lang"), RECOMMENDATIONS)
def test_stateless_chat_redirects_to_the_courses_page_and_lists_nothing(message, lang):
    response = _service(NoProvider()).chat(AssistantChatRequest(message=message), account=None)
    assert response.intent == "unsupported"
    assert response.reply == REDIRECT[lang]
    assert response.tools_called == []
    assert response.course_codes == [] and response.sections == []
    assert response.eligible is None and response.timetables is None


@pytest.mark.parametrize(("message", "lang"), RECOMMENDATIONS)
def test_guided_chat_gives_the_same_redirect(message, lang):
    response = _service(NoProvider()).guided_chat(
        AssistantChatRequest(message=message), account=None
    )
    assert response.reply == REDIRECT[lang]
    assert response.course_codes == []
    assert set(response.tools_called) <= {"get_student_context", "ask_question"}


@pytest.mark.parametrize(("message", "lang"), RECOMMENDATIONS)
def test_native_agent_redirects_without_a_model_call_or_tool(message, lang):
    provider = ScriptedProvider([])
    repository = FixtureRepository()
    assistant = AssistantService(
        repository, StudentResolver(CatalogService(repository)), agent_provider=provider
    )
    outcome = NativeAgent(assistant, provider).run(
        AssistantChatRequest(message=message),
        account=None,
        previous=None,
        state=None,
        answer=None,
        language="en",
        target_codes=[],
        turn_id="a" * 32,
        draft_revision=1,
        referenced_result=None,
    )
    assert provider.calls == []
    assert outcome.response.reply == REDIRECT[lang]
    assert outcome.response.tools_called == []
    assert outcome.response.timetables is None and outcome.response.course_codes == []


def test_redirect_names_the_page_the_way_the_ui_does_and_invents_no_course():
    assert "Courses page" in REDIRECT["en"] and "«Курсы»" in REDIRECT["ru"]
    assert "«Пәндер»" in REDIRECT["kk"]
    for text in REDIRECT.values():
        assert not any(character.isdigit() for character in text)


@pytest.mark.parametrize(("message", "intent"), STILL_ROUTED_AS_BEFORE)
def test_neighbouring_requests_keep_their_routing(message, intent):
    assert not is_recommendation_request(message)
    assert classify_locally(message).candidate.intent == intent


@pytest.mark.parametrize("message", NOT_A_COURSE_RECOMMENDATION)
def test_choice_inside_a_result_is_not_redirected(message):
    assert not is_recommendation_request(message)
    assert classify_locally(message).reason != "recommendation"
    response = _service(None).chat(AssistantChatRequest(message=message), account=None)
    assert response.reply not in REDIRECT.values()


def test_real_eligibility_question_is_still_decided_by_the_engine():
    response = _service(NoProvider()).chat(
        AssistantChatRequest(message="Can I take INF451?"), account=None
    )
    assert response.intent == "check_eligibility"
    assert response.eligible is not None
    assert response.reply != REDIRECT["en"]


@pytest.mark.parametrize(
    "message",
    [
        "Don't recommend courses",
        "Recommend me courses and build a timetable",
        "What should I take? Show seats for INF451",
        "Не рекомендуй курсы",
    ],
)
def test_negated_or_mixed_requests_are_not_claimed_as_recommendations(message):
    assert not is_recommendation_request(message)


def _agent(provider):
    repository = FixtureRepository()
    return NativeAgent(
        AssistantService(
            repository, StudentResolver(CatalogService(repository)), agent_provider=provider
        ),
        provider,
    )


def _turn(provider, message, **changes):
    params = dict(
        account=None,
        previous=None,
        state=None,
        answer=None,
        language="en",
        target_codes=[],
        turn_id="a" * 32,
        draft_revision=1,
        referenced_result=None,
    )
    params.update(changes)
    return _agent(provider).run(AssistantChatRequest(message=message), **params)


def test_pending_question_is_not_replaced_by_the_redirect():
    pause = ScriptedProvider(
        [
            ModelResponse(
                tool_name="ask_question",
                tool_call_id="ask_1",
                tool_arguments={
                    "stage": "preferences",
                    "prompt": "Must Friday be free?",
                    "allow_other": False,
                    "options": [
                        {"id": "required", "title": "Required"},
                        {"id": "preferred", "title": "Preferred"},
                    ],
                },
            )
        ]
    )
    paused = _turn(pause, "Build INF271 timetable with free Friday")
    assert paused.state.pending_question is not None
    provider = ScriptedProvider([])
    outcome = _turn(
        provider,
        "What should I take this semester?",
        previous=paused.response,
        state=paused.state,
    )
    assert outcome.response.reply != REDIRECT["en"]
    assert outcome.response.question is not None
    assert provider.calls == []


def test_referenced_result_skips_the_redirect_shortcut():
    provider = ScriptedProvider([ModelResponse(text="ok")])
    first = _turn(provider, "Build INF271 timetable")
    result = first.response
    provider = ScriptedProvider([ModelResponse(text="ok")])
    outcome = _turn(provider, "What should I take?", referenced_result=result)
    assert outcome.response.reply != REDIRECT["en"]
    assert len(provider.calls) == 1
