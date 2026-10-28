"""Live scoped snapshots and incomplete draft validation never use fixture fallback."""

from dataclasses import replace
from datetime import datetime, timezone

import pytest
from sqlalchemy.orm import Session

from app.core.errors import DataUnavailableError
from app.domain.models import Preferences, SectionKind, Weekday
from app.domain.timetable.draft import check_draft_selection
from app.models.account import AuthMethod
from app.repositories.assistant_drafts import AssistantDraftRepository
from app.repositories.fixtures import FixtureRepository
from app.repositories.sdu_platform.repository import SduPlatformRepository
from app.schemas.assistant_drafts import (
    AssistantDraftBuildRequest,
    AssistantDraftCreate,
    AssistantDraftUpdate,
)
from app.services.assistant_drafts import AssistantDraftService
from tests.accounts import create_account
from tests.conftest import section, slot, tiny_catalog


class LiveRepository(SduPlatformRepository):
    def __init__(self, catalog, student):
        self.profile = replace(catalog, sections={}, prerequisites_known=False)
        self.offered = dict(catalog.sections)
        self.person = replace(student, credit_limit=None, credit_limit_known=False)
        self.requested = []
        self.received = datetime(2026, 10, 7, 10, tzinfo=timezone.utc)

    def profile_catalog(self):
        return self.profile

    def catalog(self):
        raise AssertionError("Live plan must not fetch all study sections")

    def section_snapshot(self, code):
        self.requested.append(code)
        return [
            value for value in self.offered.values() if value.course_code == code
        ], self.received

    def default_student(self):
        return self.person


class Resolver:
    def __init__(self, student):
        self.student = student

    def resolve(self, **kwargs):
        return self.student


@pytest.fixture
def live_service(test_db_engine, simple_student, request):
    with Session(test_db_engine, expire_on_commit=False) as session:
        account = create_account(session, f"{request.node.name}@example.com")
        account.auth_method = AuthMethod.SDU.value
        session.commit()
        lecture = section(
            "B200-01N", "B200", SectionKind.LECTURE, slot(Weekday.MONDAY, "09:15", "10:40")
        )
        practice = section(
            "B200-01P", "B200", SectionKind.PRACTICE, slot(Weekday.MONDAY, "10:40", "11:30")
        )
        repository = LiveRepository(tiny_catalog(lecture, practice), simple_student)
        service = AssistantDraftService(
            AssistantDraftRepository(session, account.id, "live"),
            repository,
            account,
            Resolver(repository.person),
        )
        yield service, repository, session, account


def test_live_targeted_data_receipt_and_academic_unknowns(live_service):
    service, repository, _, _ = live_service
    draft = service.create(
        AssistantDraftCreate(
            title="Live plan", course_codes=["B200"], section_ids=list(repository.offered)
        )
    )
    assert repository.requested == ["B200"]
    assert not draft.validation.prerequisites_known
    assert "credit_limit_known" not in draft.validation.model_dump()
    assert not draft.validation.section_combination_known
    assert not draft.validation.complete
    assert not draft.validation.valid
    assert not draft.validation.conflicts
    assert not draft.validation.missing_kinds
    assert draft.sections_fetched_at == {"B200": repository.received}
    assert len(draft.sections) == 2
    assert service.build(draft.id, AssistantDraftBuildRequest(revision=1)).alternatives.found
    assert service.read(draft.id).section_ids == draft.section_ids


def test_disappeared_sections_preserved_removable_and_course_absence_explained(live_service):
    service, repository, _, _ = live_service
    draft = service.create(
        AssistantDraftCreate(
            title="Live plan", course_codes=["B200"], section_ids=list(repository.offered)
        )
    )
    vanished = draft.section_ids[0]
    del repository.offered[vanished]
    restored = service.read(draft.id)
    assert restored.section_ids == draft.section_ids
    assert restored.missing_section_ids == [vanished]
    assert not restored.validation.complete
    renamed = service.update(draft.id, AssistantDraftUpdate(revision=1, note="keep this"))
    assert renamed.missing_section_ids == [vanished]
    removed = service.update(
        draft.id, AssistantDraftUpdate(revision=2, section_ids=[draft.section_ids[1]])
    )
    assert not removed.missing_section_ids
    repository.profile = replace(repository.profile, courses={})
    restored = service.read(draft.id)
    assert restored.section_ids == removed.section_ids
    assert restored.validation.unavailable_courses == ["B200"]
    assert restored.missing_section_ids == removed.section_ids
    cleared = service.update(draft.id, AssistantDraftUpdate(revision=3, course_codes=[]))
    assert cleared.section_ids == []
    assert cleared.missing_section_ids == []
    assert cleared.sections == []


@pytest.mark.parametrize("missing", ["schedule", "capacity"])
def test_build_refuses_unknown_times_or_capacity(live_service, missing):
    service, repository, _, _ = live_service
    chosen = next(iter(repository.offered))
    repository.offered[chosen] = replace(
        repository.offered[chosen], **({"slots": ()} if missing == "schedule" else {"capacity": 0})
    )
    draft = service.create(
        AssistantDraftCreate(title="Unknown data", course_codes=["B200"], section_ids=[chosen])
    )
    ids = (
        draft.validation.missing_schedule_section_ids
        if missing == "schedule"
        else draft.validation.unknown_capacity_section_ids
    )
    assert ids == [chosen]
    assert not draft.validation.complete
    with pytest.raises(DataUnavailableError):
        service.build(draft.id, AssistantDraftBuildRequest(revision=1))
    assert service.read(draft.id).revision == 1


def test_data_source_scope_does_not_show_same_account_fixture_drafts(live_service):
    service, _, session, account = live_service
    draft = service.create(AssistantDraftCreate(title="Live only"))
    assert AssistantDraftRepository(session, account.id, "fixture").list() == []
    assert AssistantDraftRepository(session, account.id, "live").get(draft.id)


def test_domain_conflicts_duplicate_kinds_full_and_hard_days():
    one = section(
        "B200-01N",
        "B200",
        SectionKind.LECTURE,
        slot(Weekday.FRIDAY, "09:15", "10:40"),
        capacity=10,
        enrolled=10,
    )
    two = section("B200-02N", "B200", SectionKind.LECTURE, slot(Weekday.FRIDAY, "10:20", "11:00"))
    practice = section("B200-01P", "B200", SectionKind.PRACTICE)
    catalog = tiny_catalog(one, two, practice)
    check = check_draft_selection(
        ["B200"], [one, two], catalog, Preferences(required_free_days=(Weekday.FRIDAY,))
    )
    assert len(check.conflicts) == 1
    assert check.duplicate_kinds == (("B200", "N"),)
    assert check.missing_kinds == (("B200", "P"),)
    assert check.full_section_ids == (one.id,)
    assert check.required_free_day_section_ids == (one.id, two.id)
    unknown = check_draft_selection(["B200"], [practice], catalog, Preferences())
    assert unknown.missing_schedule_section_ids == (practice.id,)


def test_live_unknown_component_policy_never_claims_missing_or_duplicate_kinds(live_service):
    service, repository, _, _ = live_service
    lecture = next(
        section for section in repository.offered.values() if section.kind == SectionKind.LECTURE
    )
    draft = service.create(
        AssistantDraftCreate(title="Lecture only", course_codes=["B200"], section_ids=[lecture.id])
    )
    assert not draft.validation.section_combination_known
    assert draft.validation.missing_kinds == []
    assert draft.validation.duplicate_kinds == []
    assert not draft.validation.complete
    other = replace(lecture, id="B200-02N", number="02")
    repository.offered[other.id] = other
    updated = service.update(
        draft.id, AssistantDraftUpdate(revision=1, section_ids=[lecture.id, other.id])
    )
    assert not updated.validation.section_combination_known
    assert updated.validation.missing_kinds == []
    assert updated.validation.duplicate_kinds == []
    assert updated.validation.conflicts  # Observable times still support deterministic checks.


def test_remove_course_clears_vanished_ids_from_authoritative_saved_map(live_service):
    service, repository, _, _ = live_service
    other = section(
        "opaque-other-id", "C300", SectionKind.LECTURE, slot(Weekday.TUESDAY, "12:20", "13:10")
    )
    source = repository.profile
    repository.profile = replace(
        source, courses={**source.courses, "C300": replace(source.courses["B200"], code="C300")}
    )
    repository.offered[other.id] = other
    ids = list(repository.offered)
    draft = service.create(
        AssistantDraftCreate(title="Two courses", course_codes=["B200", "C300"], section_ids=ids)
    )
    repository.offered = {other.id: other}
    updated = service.update(
        draft.id, AssistantDraftUpdate(revision=1, course_codes=["C300"], section_ids=ids)
    )
    assert updated.section_ids == [other.id]
    assert updated.missing_section_ids == []


def test_live_no_result_keeps_unverified_construction_assumption(live_service):
    service, repository, _, _ = live_service
    lecture = next(
        value for value in repository.offered.values() if value.kind == SectionKind.LECTURE
    )
    practice = next(
        value for value in repository.offered.values() if value.kind == SectionKind.PRACTICE
    )
    repository.offered[practice.id] = replace(practice, slots=lecture.slots)
    draft = service.create(
        AssistantDraftCreate(
            title="Overlap", course_codes=["B200"], section_ids=list(repository.offered)
        )
    )
    result = service.build(draft.id, AssistantDraftBuildRequest(revision=1)).alternatives
    assert not result.found
    assert not result.section_combinations_verified
    assert "One section per offered kind" in result.construction_assumption
    assert "unverified" in result.construction_assumption
    from app.schemas.assistant import AssistantChatRequest
    from app.services.assistant import AssistantService
    from app.services.catalog import CatalogService
    from app.services.students import StudentResolver

    reply = AssistantService(repository, StudentResolver(CatalogService(repository))).chat(
        AssistantChatRequest(message="Build timetable", course_codes=["B200"]), account=None
    )
    assert not reply.timetables.found
    assert not reply.timetables.section_combinations_verified
    assert "assumes one section per offered kind" in reply.reply


def test_removing_course_preserves_unmapped_historical_selection(live_service):
    service, _, session, _ = live_service
    draft = service.create(AssistantDraftCreate(title="Historical", course_codes=["B200"]))
    row = service._drafts.get(draft.id)
    row.section_ids = ["historical-id-without-known-course"]
    row.section_courses = {}
    session.commit()
    updated = service.update(draft.id, AssistantDraftUpdate(revision=1, course_codes=[]))
    assert updated.section_ids == ["historical-id-without-known-course"]
    assert updated.missing_section_ids == updated.section_ids


@pytest.mark.parametrize("credit_limit,known", [(0, True), (1, True), (None, False)])
def test_complete_draft_does_not_depend_on_credit_metadata(
    test_db_engine, simple_student, credit_limit, known, request
):
    lecture = section(
        "B200-01N", "B200", SectionKind.LECTURE, slot(Weekday.MONDAY, "09:15", "10:40")
    )
    catalog = tiny_catalog(lecture)

    class Repository(FixtureRepository):
        def profile_catalog(self):
            return catalog

        def catalog(self):
            return catalog

    student = replace(simple_student, credit_limit=credit_limit, credit_limit_known=known)
    with Session(test_db_engine, expire_on_commit=False) as session:
        account = create_account(session, f"{request.node.name}@example.com")
        service = AssistantDraftService(
            AssistantDraftRepository(session, account.id, "fixture"),
            Repository(),
            account,
            Resolver(student),
        )
        draft = service.create(
            AssistantDraftCreate(
                title="No credit restriction",
                course_codes=["B200"],
                section_ids=[lecture.id],
            )
        )
        assert draft.validation.complete and draft.validation.valid
        assert all(item.eligible and item.complete for item in draft.validation.eligibility)
        assert "credit_limit_known" not in draft.validation.model_dump()


def test_draft_conflicts_carry_alternative_sections(live_service):
    service, repository, _, _ = live_service
    clashing = section(
        "B200-02P", "B200", SectionKind.PRACTICE, slot(Weekday.MONDAY, "10:00", "11:00")
    )
    tuesday = section(
        "B200-02N", "B200", SectionKind.LECTURE, slot(Weekday.TUESDAY, "09:15", "10:40")
    )
    repository.offered.update({clashing.id: clashing, tuesday.id: tuesday})

    draft = service.create(
        AssistantDraftCreate(
            title="Clash", course_codes=["B200"], section_ids=["B200-01N", clashing.id]
        )
    )

    offered = {
        item.section_id: [s.id for s in item.alternatives]
        for item in draft.validation.conflict_alternatives
    }
    assert offered == {"B200-01N": ["B200-02N"], "B200-02P": ["B200-01P"]}
    assert draft.validation.conflict_alternatives[0].alternatives[0].seats_fetched_at == (
        repository.received
    )

    tuesday_off = service.create(
        AssistantDraftCreate(
            title="Clash, Tuesday off",
            course_codes=["B200"],
            section_ids=["B200-01N", clashing.id],
            preferences={"required_free_days": ["tuesday"]},
        )
    )
    offered = {
        item.section_id: [s.id for s in item.alternatives]
        for item in tuesday_off.validation.conflict_alternatives
    }
    assert offered["B200-01N"] == []


def test_a_conflict_free_draft_has_no_alternatives(live_service):
    service, repository, _, _ = live_service
    draft = service.create(
        AssistantDraftCreate(
            title="Clean", course_codes=["B200"], section_ids=list(repository.offered)
        )
    )
    assert draft.validation.conflict_alternatives == []
