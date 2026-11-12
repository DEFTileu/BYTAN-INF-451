"""An infeasible build names its cause from the backend fields, in every reply path."""

import pytest

from app.ai.orchestration.agent_reply import localized_reply
from app.ai.orchestration.infeasible_cause import infeasible_cause
from app.ai.tools.live_agent import compact_response
from app.schemas.assistant import AssistantChatRequest, AssistantChatResponse
from app.schemas.assistant_questions import AssistantQuestionAnswer
from app.schemas.timetable import BlockingCourseSetRead, BuildTimetableResponse

TRIPLE = ["INF271", "INF351", "MAT271"]


def build(*sets, unavailable=(), found=False, complete=True) -> BuildTimetableResponse:
    return BuildTimetableResponse(
        found=found,
        combinations_examined=0,
        search_complete=complete,
        search_limit_reached=not complete,
        unavailable_courses=list(unavailable),
        blocking_course_sets=[
            BlockingCourseSetRead(courses=list(courses), explanation="x") for courses in sets
        ],
    )


def reply(timetables: BuildTimetableResponse) -> AssistantChatResponse:
    return AssistantChatResponse(
        intent="build_timetable", status="ok", reply="base", timetables=timetables
    )


@pytest.mark.parametrize(
    ("language", "lead"),
    [
        ("ru", "Эти курсы не помещаются в одно расписание: "),
        ("kk", "Бұл пәндер бір кестеге сыймайды: "),
    ],
)
def test_three_way_clash_names_the_courses_in_every_language(language, lead):
    text = localized_reply(reply(build(TRIPLE)), language)
    assert lead + "INF271, INF351, MAT271." in text


def test_plain_pair_reply_is_unchanged():
    pair_only = build()
    assert infeasible_cause(pair_only, "en") == ""
    assert localized_reply(reply(pair_only), "ru") == "При этих условиях варианты не найдены."
    assert localized_reply(reply(pair_only), "kk") == "Осы шарттарда нұсқалар табылмады."


def test_unavailable_and_conflict_are_both_named():
    text = infeasible_cause(build(TRIPLE, unavailable=["PHY101"]), "en")
    assert "PHY101" in text
    assert "INF271, INF351, MAT271" in text
    assert "PHY101" in localized_reply(reply(build(TRIPLE, unavailable=["PHY101"])), "ru")


def test_many_sets_are_capped_at_three_and_say_more_exist():
    sets = [["A1", "B1", "C1"], ["A2", "B2", "C2"], ["A3", "B3", "C3"], ["A4", "B4", "C4"]]
    text = infeasible_cause(build(*sets), "en")
    assert "A3, B3, C3" in text
    assert "A4" not in text
    assert "and 1 more" in text


def test_early_stopped_search_does_not_claim_a_cause_or_infeasibility():
    text = localized_reply(reply(build(complete=False)), "en")
    assert text == "base"
    ru = localized_reply(reply(build(complete=False)), "ru")
    assert "не доказывает" in ru
    assert "не помещаются" not in ru


def test_found_timetable_has_no_cause():
    assert infeasible_cause(build(TRIPLE, found=True), "en") == ""


def test_agent_tool_result_carries_the_course_sets():
    data = compact_response(reply(build(["A1"], TRIPLE, ["A1", "B1"])))
    assert data["blocking_course_set_count"] == 3
    assert data["blocking_course_sets"][0] == {"courses": ["A1"]}
    assert data["blocking_course_sets"][1] == {"courses": TRIPLE}


@pytest.mark.parametrize(
    ("language", "expected"),
    [
        ("en", "INF271 cannot be scheduled: its own sections overlap."),
        ("ru", "INF271 нельзя поставить в расписание: его занятия пересекаются между собой."),
        ("kk", "INF271 кестеге қойылмайды: оның сабақтары өзара қабаттасады."),
    ],
)
def test_one_course_set_has_its_own_sentence(language, expected):
    text = infeasible_cause(build(["INF271"]), language)
    assert text == expected
    assert "fit together" not in text


def test_one_course_set_and_a_joint_set_are_both_named():
    text = infeasible_cause(build(["INF271"], ["A1", "B1", "C1"]), "en")
    assert "INF271 cannot be scheduled" in text
    assert "A1, B1, C1" in text


def clash_service():
    from dataclasses import replace

    from app.domain.models import SectionKind, Weekday
    from app.repositories.fixtures import FixtureRepository
    from app.services.assistant import AssistantService
    from app.services.catalog import CatalogService
    from app.services.students import StudentResolver
    from tests.conftest import section, slot

    codes = ["INF271", "INF351", "MAT271"]

    def lectures(code):
        monday = slot(Weekday.MONDAY, "09:00", "10:00")
        tuesday = slot(Weekday.TUESDAY, "09:00", "10:00")
        return (
            section(f"{code}-01N", code, SectionKind.LECTURE, monday),
            section(f"{code}-02N", code, SectionKind.LECTURE, tuesday),
        )

    class Clash(FixtureRepository):
        def catalog(self):
            base = super().catalog()
            rows = [row for code in codes for row in lectures(code)]
            return replace(base, sections={row.id: row for row in rows})

    repository = Clash()
    service = AssistantService(repository, StudentResolver(CatalogService(repository)))
    return service, codes


def test_english_service_reply_names_a_real_three_way_clash():
    service, codes = clash_service()
    response = service.chat(
        AssistantChatRequest(message="Build timetable", course_codes=codes), account=None
    )
    assert not response.timetables.found
    assert "These courses cannot fit together: INF271, INF351, MAT271." in response.reply


@pytest.mark.parametrize(
    ("opening", "lead"),
    [
        ("Build a timetable", "These courses cannot fit together: "),
        ("Собери расписание", "Эти курсы не помещаются в одно расписание: "),
        ("Кесте құрастыр", "Бұл пәндер бір кестеге сыймайды: "),
    ],
)
def test_guided_no_result_reply_names_the_clashing_courses(opening, lead):
    service, codes = clash_service()
    first = service.guided_chat(AssistantChatRequest(message=opening), account=None)
    second = service.guided_chat(
        AssistantChatRequest(message=" "),
        account=None,
        previous=first,
        answer=AssistantQuestionAnswer(question_id=first.question.id, selected=codes),
    )
    third = service.guided_chat(
        AssistantChatRequest(message=" "),
        account=None,
        previous=second,
        answer=AssistantQuestionAnswer(question_id=second.question.id, selected=["after_10"]),
    )
    assert not third.timetables.found
    assert lead + "INF271, INF351, MAT271." in third.reply
