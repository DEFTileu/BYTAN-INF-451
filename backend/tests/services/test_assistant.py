from types import SimpleNamespace

import pytest

from app.ai.orchestration.openrouter import OpenRouterPlanExtractor
from app.ai.schemas.assistant_plan import AssistantPlan
from app.domain.models import Catalog, Course, Section, SectionKind, Student
from app.models.account import AuthMethod
from app.repositories.fixtures import FixtureRepository
from app.schemas.assistant import AssistantChatRequest
from app.services.assistant import AssistantService
from app.services.catalog import CatalogService
from app.services.students import StudentResolver


class Repository:
    def __init__(self):
        self.student_reads = 0

    def catalog(self):
        return Catalog(
            courses={"INF451": Course("INF451", "Course", 5)},
            sections={"INF451-01N": Section("INF451-01N", "INF451", SectionKind.LECTURE, "01")},
        )

    def student(self, student_id):
        raise AssertionError("fixture/stored lookup must not be attempted")

    def default_student(self):
        self.student_reads += 1
        return Student("live-pseudonym", None, 1, None)


class Extractor:
    def extract(self, message):
        return AssistantPlan(intent="check_eligibility")


class SectionsExtractor:
    def extract(self, message):
        return AssistantPlan(intent="list_sections")


class CoursesExtractor:
    def extract(self, message):
        return AssistantPlan(intent="list_courses")


class IntentOnlyExtractor:
    def extract(self, message):
        return AssistantPlan(intent="list_sections")


def test_sdu_account_uses_live_repository_and_does_not_claim_without_rules():
    repository = Repository()
    resolver = StudentResolver(CatalogService(repository))
    service = AssistantService(repository, resolver, Extractor())
    account = SimpleNamespace(auth_method=AuthMethod.SDU.value, student_id=None)

    result = service.chat(AssistantChatRequest(message="Can I take INF451?"), account=account)

    assert result.status == "insufficient_data"
    assert repository.student_reads == 1


def test_sdu_student_resolver_returns_selected_repository_student():
    repository = Repository()
    resolver = StudentResolver(CatalogService(repository))

    student = resolver.resolve(account=SimpleNamespace(auth_method="sdu", student_id=None))

    assert student.id == "live-pseudonym"
    assert repository.student_reads == 1


def test_sdu_catalog_question_returns_only_repository_sections():
    repository = Repository()
    resolver = StudentResolver(CatalogService(repository))
    service = AssistantService(repository, resolver, SectionsExtractor())
    account = SimpleNamespace(auth_method=AuthMethod.SDU.value, student_id=None)

    result = service.chat(
        AssistantChatRequest(message="What sections for INF451?"), account=account
    )

    assert result.status == "ok"
    assert result.course_codes == ["INF451"]
    assert result.sections == ["INF451-01N"]
    assert repository.student_reads == 0


def test_sdu_course_list_does_not_claim_registration_availability():
    repository = Repository()
    resolver = StudentResolver(CatalogService(repository))
    service = AssistantService(repository, resolver, CoursesExtractor())
    account = SimpleNamespace(auth_method=AuthMethod.SDU.value, student_id=None)

    result = service.chat(AssistantChatRequest(message="What courses?"), account=account)

    assert result.course_codes == ["INF451"]
    assert "study data" in result.reply
    assert "availability is not verified" in result.reply


def test_assistant_does_not_invent_target_when_user_names_no_code():
    repository = Repository()
    resolver = StudentResolver(CatalogService(repository))
    service = AssistantService(repository, resolver, IntentOnlyExtractor())
    account = SimpleNamespace(auth_method=AuthMethod.LOCAL.value, student_id=None)

    result = service.chat(AssistantChatRequest(message="Show sections please"), account=account)

    assert result.status == "insufficient_data"
    assert result.sections == []


def test_empty_live_sections_are_insufficient_data():
    repository = Repository()
    repository.catalog = lambda: Catalog(courses={"INF451": Course("INF451", "Course", 5)})
    resolver = StudentResolver(CatalogService(repository))
    service = AssistantService(repository, resolver, SectionsExtractor())
    account = SimpleNamespace(auth_method=AuthMethod.SDU.value, student_id=None)

    result = service.chat(
        AssistantChatRequest(message="What sections for INF451?"), account=account
    )

    assert result.status == "insufficient_data"


def test_openrouter_request_contains_no_identity_or_transcript(monkeypatch):
    seen = {}

    class Response:
        def raise_for_status(self):
            pass

        def json(self):
            content = '{"intent":"check_eligibility"}'
            return {"choices": [{"message": {"content": content}}]}

    def fake_post(url, *, headers, json, timeout):
        seen.update(json)
        return Response()

    monkeypatch.setattr("app.ai.orchestration.openrouter.httpx.post", fake_post)
    extractor = OpenRouterPlanExtractor("fake-test-key")
    message = (
        "My name is Test User, email test@example.com, student 240103158; "
        "can I take INF451? Transcript: INF300 grade A, INF301 grade B"
    )
    extractor.extract(message)

    serialized = str(seen)
    for private_value in (
        "Test User",
        "test@example.com",
        "240103158",
        "INF300",
        "INF301",
        "INF451",
    ):
        assert private_value not in serialized
    assert "course_codes" not in serialized


def test_request_redaction_drops_transcript_payload_codes():
    from app.ai.orchestration.openrouter import safe_request_text

    sanitized = safe_request_text("Can I take INF451? Transcript: INF300 grade A, INF301 grade B")

    assert sanitized == "can i take"


def test_named_course_code_is_parsed_locally_without_transcript_codes():
    assert AssistantService._course_codes(
        "Can I take INF451? Transcript: INF300 grade A, INF301 grade B"
    ) == ["INF451"]


@pytest.mark.parametrize(
    ("intent", "stage"),
    [("build_timetable", "courses"), ("unsupported", "goal"), ("list_courses", None)],
)
def test_first_guided_turn_classifies_once_and_preserves_the_selected_intent(intent, stage):
    class CountingExtractor:
        calls = 0

        def extract(self, message):
            self.calls += 1
            return AssistantPlan(intent=intent)

    repository = FixtureRepository()
    extractor = CountingExtractor()
    service = AssistantService(repository, StudentResolver(CatalogService(repository)), extractor)

    result = service.guided_chat(AssistantChatRequest(message="Please help me"), account=None)

    assert extractor.calls == 1
    assert result.intent == intent
    assert (result.question.stage if result.question else None) == stage
    if intent == "list_courses":
        assert result.course_codes == sorted(repository.catalog().courses)[:50]
