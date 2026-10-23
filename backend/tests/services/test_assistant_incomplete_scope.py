"""The assistant's schedule pre-check only looks at the courses being built."""

from datetime import time
from types import SimpleNamespace

from app.ai.schemas.assistant_plan import AssistantPlan
from app.domain.models import Catalog, Course, Section, SectionKind, Student, TimeSlot, Weekday
from app.models.account import AuthMethod
from app.schemas.assistant import AssistantChatRequest
from app.services.assistant import AssistantService
from app.services.catalog import CatalogService
from app.services.students import StudentResolver


class Repository:
    def catalog(self):
        monday = TimeSlot(Weekday.MONDAY, time(10, 0), time(11, 0))
        return Catalog(
            courses={
                "AAA100": Course("AAA100", "Complete", 5),
                "BBB100": Course("BBB100", "Gap", 5),
            },
            sections={
                "AAA100-01N": Section(
                    "AAA100-01N", "AAA100", SectionKind.LECTURE, "01", (monday,), "X", 30, 0
                ),
                "BBB100-01N": Section("BBB100-01N", "BBB100", SectionKind.LECTURE, "01"),
            },
        )

    def profile_catalog(self):
        return self.catalog()

    def default_student(self):
        return Student("s", None, 1, None)


class BuildExtractor:
    def extract(self, message):
        return AssistantPlan(intent="build_timetable")


def _chat(codes):
    repository = Repository()
    service = AssistantService(
        repository, StudentResolver(CatalogService(repository)), BuildExtractor()
    )
    account = SimpleNamespace(auth_method=AuthMethod.LOCAL.value, student_id=None)
    return service.chat(
        AssistantChatRequest(message="build my timetable", course_codes=codes), account=account
    )


def test_unrelated_incomplete_course_does_not_block_the_build():
    result = _chat(["AAA100"])

    assert result.status == "ok"
    assert result.timetables.found


def test_requested_incomplete_course_is_insufficient_data():
    result = _chat(["BBB100"])

    assert result.status == "insufficient_data"
    assert result.reasons == ["BBB100-01N"]
