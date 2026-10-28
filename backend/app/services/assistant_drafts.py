"""Saved plans, scoped live data, and deterministic schedule validation."""

from __future__ import annotations

from datetime import datetime, timezone

from app.core.errors import ConflictError, DataUnavailableError, ValidationError
from app.domain.eligibility.rules import check_selection
from app.domain.timetable import (
    build_timetables,
    find_incomplete_sections,
    suggest_alternative_sections,
)
from app.domain.timetable.draft import check_draft_selection
from app.models.account import AccountModel
from app.models.assistant_draft import AssistantDraftModel
from app.repositories.assistant_drafts import AssistantDraftRepository
from app.repositories.protocols import DataRepository
from app.schemas.assistant_drafts import (
    AssistantDraftBuildRequest,
    AssistantDraftBuildResponse,
    AssistantDraftCreate,
    AssistantDraftList,
    AssistantDraftRead,
    AssistantDraftSummary,
    AssistantDraftUpdate,
    AssistantDraftValidation,
    DraftSectionKind,
)
from app.schemas.catalog import SectionRead
from app.schemas.eligibility import EligibilityRead
from app.schemas.timetable import (
    BuildTimetableResponse,
    ConflictRead,
    PreferencesRequest,
    SectionAlternativesRead,
)
from app.services.selection_catalog import SelectionCatalog, read_selection_catalog
from app.services.students import StudentResolver


class AssistantDraftService:
    def __init__(
        self,
        drafts: AssistantDraftRepository,
        repository: DataRepository,
        account: AccountModel,
        resolver: StudentResolver,
    ):
        self._drafts, self._repository, self._account, self._resolver = (
            drafts,
            repository,
            account,
            resolver,
        )

    @staticmethod
    def _summary(row: AssistantDraftModel) -> AssistantDraftSummary:
        return AssistantDraftSummary(
            id=row.id,
            title=row.title,
            revision=row.revision,
            updated_at=row.updated_at,
            data_source=row.data_source,
        )

    def list(self) -> AssistantDraftList:
        return AssistantDraftList(items=[self._summary(row) for row in self._drafts.list()])

    def _saved_selection(self, course_codes: list[str]) -> SelectionCatalog:
        known = self._repository.profile_catalog().courses
        return read_selection_catalog(
            self._repository, [code for code in course_codes if code in known]
        )

    def _validate_new_selection(
        self, course_codes: list[str], section_ids: list[str], *, retained_ids: list[str] = ()
    ) -> SelectionCatalog:
        selection = self._saved_selection(course_codes)
        unknown = [
            key
            for key in section_ids
            if key not in selection.catalog.sections and key not in retained_ids
        ]
        if unknown:
            raise ValidationError(
                "Selected sections are unavailable or do not belong to the requested courses.",
                details={"section_ids": unknown},
            )
        return selection

    def _check_new_courses(self, courses: list[str], retained: list[str]) -> None:
        known = self._repository.profile_catalog().courses
        unknown = [code for code in courses if code not in known and code not in retained]
        if unknown:
            raise ValidationError(
                "Requested courses are unavailable.", details={"course_codes": unknown}
            )

    def create(self, payload: AssistantDraftCreate) -> AssistantDraftRead:
        self._check_new_courses(payload.course_codes, [])
        selection = self._validate_new_selection(payload.course_codes, payload.section_ids)
        values = payload.model_dump(mode="json")
        values["section_courses"] = {
            key: selection.catalog.sections[key].course_code for key in payload.section_ids
        }
        row = self._drafts.create(values)
        return self._read(row, selection)

    def read(self, draft_id: str) -> AssistantDraftRead:
        row = self._drafts.get(draft_id)
        return self._read(row, self._saved_selection(row.course_codes))

    def update(self, draft_id: str, payload: AssistantDraftUpdate) -> AssistantDraftRead:
        row = self._drafts.get(draft_id)
        if row.revision != payload.revision:
            raise ConflictError(
                "This plan changed. Reload before saving.", details={"reason": "stale_revision"}
            )
        values = payload.model_dump(mode="json", exclude_unset=True, exclude={"revision"})
        if any(value is None for value in values.values()):
            raise ValidationError("Plan fields cannot be null.")
        courses, ids = (
            values.get("course_codes", row.course_codes),
            values.get("section_ids", row.section_ids),
        )
        self._check_new_courses(courses, row.course_codes)
        removed_courses = set(row.course_codes) - set(courses)
        if removed_courses:
            ids = [key for key in ids if row.section_courses.get(key) not in removed_courses]
            values["section_ids"] = ids
        selection = (
            self._validate_new_selection(
                courses,
                ids,
                retained_ids=row.section_ids,
            )
            if "section_ids" in values or "course_codes" in values
            else self._saved_selection(courses)
        )
        values["section_courses"] = {
            key: selection.catalog.sections[key].course_code
            if key in selection.catalog.sections
            else row.section_courses[key]
            for key in ids
            if key in selection.catalog.sections or key in row.section_courses
        }
        values["updated_at"] = datetime.now(timezone.utc)
        return self._read(self._drafts.update(draft_id, payload.revision, values), selection)

    def check(self, draft_id: str) -> AssistantDraftRead:
        return self.read(draft_id)

    def build(
        self, draft_id: str, payload: AssistantDraftBuildRequest
    ) -> AssistantDraftBuildResponse:
        row = self._drafts.get(draft_id)
        if row.revision != payload.revision:
            raise ConflictError(
                "This plan changed. Reload before building.", details={"reason": "stale_revision"}
            )
        selection = self._saved_selection(row.course_codes)
        incomplete = find_incomplete_sections(row.course_codes, selection.catalog)
        if incomplete:
            raise DataUnavailableError(
                "Timetable construction requires known schedules and reported capacities.",
                details={
                    "missing_schedule_section_ids": list(incomplete.missing_schedule_section_ids),
                    "unknown_capacity_section_ids": list(incomplete.unknown_capacity_section_ids),
                },
            )
        result = build_timetables(
            row.course_codes,
            selection.catalog,
            PreferencesRequest.model_validate(row.preferences).to_domain(),
            limit=payload.limit,
        )
        return AssistantDraftBuildResponse(
            draft=self._read(row, selection),
            alternatives=BuildTimetableResponse.from_domain(
                result,
                section_combinations_verified=row.data_source != "live",
                seats_fetched_at=selection.sections_fetched_at,
            ),
        )

    def _read(self, row: AssistantDraftModel, selection: SelectionCatalog) -> AssistantDraftRead:
        catalog = selection.catalog
        sections = [catalog.sections[key] for key in row.section_ids if key in catalog.sections]
        missing = [key for key in row.section_ids if key not in catalog.sections]
        preferences = PreferencesRequest.model_validate(row.preferences)
        combination_known = row.data_source != "live"
        checked = check_draft_selection(
            row.course_codes, sections, catalog, preferences.to_domain()
        )
        alternatives = (
            suggest_alternative_sections(
                sections,
                catalog,
                required_free_days=preferences.to_domain().required_free_days,
            )
            if checked.conflicts
            else ()
        )
        student = self._resolver.resolve(account=self._account)
        eligibility = (
            check_selection(row.course_codes, student, catalog) if row.course_codes else ()
        )
        complete = (
            bool(row.course_codes)
            and not (
                missing
                or checked.missing_schedule_section_ids
                or checked.unknown_capacity_section_ids
                or checked.unavailable_courses
            )
            and catalog.prerequisites_known
            and row.data_source != "live"
            and all(item.complete for item in eligibility)
        )
        valid = (
            complete
            and not (
                checked.conflicts
                or checked.missing_kinds
                or checked.duplicate_kinds
                or checked.full_section_ids
                or checked.required_free_day_section_ids
            )
            and all(item.eligible for item in eligibility)
        )
        validation = AssistantDraftValidation(
            valid=valid,
            complete=complete,
            prerequisites_known=catalog.prerequisites_known,
            section_combination_known=combination_known,
            conflicts=[ConflictRead.from_domain(value) for value in checked.conflicts],
            conflict_alternatives=[
                SectionAlternativesRead.from_domain(value, selection.sections_fetched_at)
                for value in alternatives
            ],
            missing_schedule_section_ids=list(checked.missing_schedule_section_ids),
            missing_kinds=[
                DraftSectionKind(course_code=code, kind=kind)
                for code, kind in checked.missing_kinds
                if combination_known
            ],
            duplicate_kinds=[
                DraftSectionKind(course_code=code, kind=kind)
                for code, kind in checked.duplicate_kinds
                if combination_known
            ],
            full_section_ids=list(checked.full_section_ids),
            unknown_capacity_section_ids=list(checked.unknown_capacity_section_ids),
            required_free_day_section_ids=list(checked.required_free_day_section_ids),
            unavailable_courses=list(checked.unavailable_courses),
            eligibility=[EligibilityRead.from_domain(value) for value in eligibility],
        )
        return AssistantDraftRead(
            **self._summary(row).model_dump(),
            course_codes=row.course_codes,
            section_ids=row.section_ids,
            preferences=preferences,
            note=row.note,
            sections=[
                SectionRead.from_domain(value, selection.sections_fetched_at.get(value.course_code))
                for value in sections
            ],
            sections_fetched_at=selection.sections_fetched_at,
            missing_section_ids=missing,
            validation=validation,
        )
