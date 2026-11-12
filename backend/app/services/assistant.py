"""Assistant use case: extract a request, then let deterministic services decide."""

import logging
import re
from time import monotonic
from typing import Iterator, Optional

from app.ai.orchestration.infeasible_cause import infeasible_cause
from app.ai.orchestration.local_intent import classify_locally, is_recommendation_request
from app.ai.orchestration.openrouter import PlanExtractor
from app.ai.orchestration.provider import ModelProvider
from app.ai.orchestration.schedule_preferences import preference_delta
from app.ai.schemas.assistant_plan import AssistantPlan
from app.ai.schemas.conversation import ConversationState, StoredPreferences
from app.core.errors import BytanError
from app.core.execution_budget import execution_budget
from app.core.stream_diagnostics import record_unexpected_failure
from app.domain.timetable import (
    build_timetables,
    find_conflicts,
    find_incomplete_sections,
    suggest_alternative_sections,
)
from app.models.account import AccountModel, AuthMethod
from app.repositories.protocols import DataRepository
from app.repositories.sdu_platform.repository import SduPlatformRepository
from app.schemas.assistant import AssistantChatRequest, AssistantChatResponse, AssistantStreamEvent
from app.schemas.assistant_questions import AssistantStudentContext
from app.schemas.catalog import CourseRead, SectionRead
from app.schemas.common import ErrorDetail
from app.schemas.timetable import (
    BuildTimetableResponse,
    ConflictCheckResponse,
    ConflictRead,
    PreferencesRequest,
    SectionAlternativesRead,
)
from app.services.eligibility import EligibilityService
from app.services.students import StudentResolver

logger = logging.getLogger(__name__)


class AssistantService:
    def __init__(
        self,
        repository: DataRepository,
        resolver: StudentResolver,
        extractor: Optional[PlanExtractor] = None,
        agent_provider: Optional[ModelProvider] = None,
    ) -> None:
        self._repository = repository
        self._resolver = resolver
        self._eligibility = EligibilityService(resolver=resolver)
        self._extractor = extractor
        self.agent_provider = agent_provider

    def agent_chat(self, request, **context):
        from app.ai.orchestration.agent import TURN_SECONDS, NativeAgent

        with execution_budget(TURN_SECONDS):
            return NativeAgent(self, self.agent_provider).run(request, **context)

    def agent_chat_steps(self, request, **context):
        from app.ai.orchestration.agent import TURN_SECONDS, NativeAgent

        deadline = monotonic() + TURN_SECONDS
        steps = NativeAgent(self, self.agent_provider).run_steps(request, **context)
        try:
            while True:
                try:
                    # ContextVar tokens must be reset before yielding to the ASGI server.
                    with execution_budget(deadline - monotonic()):
                        progress = next(steps)
                except StopIteration as done:
                    return done.value
                yield progress
        finally:
            steps.close()

    def stream(
        self, request: AssistantChatRequest, *, account: Optional[AccountModel]
    ) -> Iterator[str]:
        def encode(event: AssistantStreamEvent) -> str:
            return f"event: {event.event}\ndata: {event.model_dump_json(exclude_none=True)}\n\n"

        yield encode(
            AssistantStreamEvent(event="status", message="Checking your registration data.")
        )
        try:
            result = self.chat(request, account=account)
        except BytanError as error:
            yield encode(
                AssistantStreamEvent(
                    event="error",
                    error=ErrorDetail(code=error.code, message=error.message),
                    http_status=error.status_code,
                )
            )
            return
        except Exception as error:
            correlation_id = record_unexpected_failure(logger, "stateless_stream", error)
            yield encode(
                AssistantStreamEvent(
                    event="error",
                    http_status=500,
                    error=ErrorDetail(
                        code="internal_error",
                        message="The assistant could not complete this request.",
                        details={"correlation_id": correlation_id},
                    ),
                )
            )
            return
        yield encode(AssistantStreamEvent(event="result", result=result))

    def chat(
        self,
        request: AssistantChatRequest,
        *,
        account: Optional[AccountModel],
        target_codes: Optional[list[str]] = None,
        plan: Optional[AssistantPlan] = None,
    ) -> AssistantChatResponse:
        if plan is None:
            plan, _, goals = self._interpret(request.message)
            if goals:
                return self._ask_which(request.message, goals)
        result = self._execute_plan(request, account=account, target_codes=target_codes, plan=plan)
        return result.model_copy(
            update={"tools_called": [plan.intent] if plan.intent != "unsupported" else []}
        )

    def _execute_plan(
        self,
        request: AssistantChatRequest,
        *,
        account: Optional[AccountModel],
        target_codes: Optional[list[str]],
        plan: AssistantPlan,
    ) -> AssistantChatResponse:
        profile_catalog = getattr(self._repository, "profile_catalog", self._repository.catalog)
        catalog = profile_catalog()
        normalized = {code.upper().replace(" ", ""): code for code in catalog.courses}
        local_codes = self._course_codes(request.message)
        if any(code not in normalized for code in local_codes):
            return self._missing(
                plan.intent, "That course is not in the course data for this session."
            )
        context_codes = [code.upper().replace(" ", "") for code in request.course_codes]
        if any(code not in normalized for code in context_codes):
            return self._missing(plan.intent, "A draft course is no longer in the session catalog.")
        canonical = list(dict.fromkeys(normalized[code] for code in local_codes))
        if not local_codes and plan.intent in {"list_sections", "check_eligibility"}:
            targets = [code.upper().replace(" ", "") for code in (target_codes or [])]
            if any(code not in normalized for code in targets):
                return self._missing(
                    plan.intent, "The earlier course is no longer in the session catalog."
                )
            canonical = list(dict.fromkeys(normalized[code] for code in targets))
        if plan.intent in {"build_timetable", "check_draft"}:
            canonical = list(
                dict.fromkeys([*(normalized[code] for code in context_codes), *canonical])
            )
            return self._schedule_response(request, plan.intent, canonical)

        if plan.intent == "list_courses":
            live = account is not None and account.auth_method == AuthMethod.SDU.value
            return AssistantChatResponse(
                intent="list_courses",
                status="ok",
                reply=(
                    "These courses appear in your SDU study data. Current registration "
                    "availability is not verified."
                    if live
                    else "Courses below are from the demo catalog for this session."
                ),
                course_codes=sorted(catalog.courses)[:50],
            )
        if plan.intent == "list_sections":
            if not canonical:
                return self._missing("list_sections", "Name a course code to see its sections.")
            sections = []
            fetched_at = {}
            snapshot = getattr(self._repository, "section_snapshot", None)
            for code in canonical:
                if snapshot is not None:
                    rows, observed_at = snapshot(code)
                    fetched_at[code] = observed_at
                    sections.extend(rows)
                else:
                    sections.extend(catalog.sections_for(code))
            section_ids = sorted(section.id for section in sections)
            if not section_ids:
                return self._missing(
                    "list_sections", "I do not have section data for that course.", canonical
                )
            return AssistantChatResponse(
                intent="list_sections",
                status="ok",
                reply=(
                    "These sections and reported seat counts came from SDU Platform. "
                    "The source may return cached data; seats can change before registration."
                    if account is not None and account.auth_method == AuthMethod.SDU.value
                    else "Section IDs below are from the demo catalog for this session."
                ),
                course_codes=canonical,
                sections=section_ids,
                section_details=[
                    SectionRead.from_domain(row, fetched_at.get(row.course_code))
                    for row in sections
                ],
                sections_fetched_at=fetched_at,
            )
        if plan.intent == "unsupported" and is_recommendation_request(request.message):
            from app.ai.orchestration.guided_assistant import message_language
            from app.ai.orchestration.recommendation_redirect import recommendation_redirect

            return self._missing(
                "unsupported", recommendation_redirect(message_language(request.message) or "en")
            )
        if plan.intent == "unsupported":
            return self._capabilities(request.message)
        if plan.intent != "check_eligibility" or not canonical:
            return self._missing("unsupported", "Name a course code to check eligibility.")

        # SDU Platform currently provides transcript and sections, not prerequisite rules. An
        # empty rule set is missing data, not evidence that the student is eligible.
        if account is not None and account.auth_method == AuthMethod.SDU.value:
            self._repository.default_student()
            return self._missing(
                "check_eligibility",
                "I have your SDU study data, but prerequisite rules are not available to "
                "verify this course.",
                canonical,
            )

        results = self._eligibility.check_many(canonical, account=account)
        verdicts = [item.eligible for item in results]
        return AssistantChatResponse(
            intent="check_eligibility",
            status="ok",
            reply="Eligibility was checked against the available registration data.",
            course_codes=canonical,
            eligible=all(verdicts),
            reasons=[reason.message for item in results for reason in item.reasons],
        )

    def interpret(self, message: str) -> AssistantPlan:
        return self.interpret_with_route(message)[0]

    def interpret_with_route(self, message: str) -> tuple[AssistantPlan, str]:
        plan, route, _ = self._interpret(message)
        return plan, route

    def _interpret(self, message: str) -> tuple[AssistantPlan, str, tuple[str, ...]]:
        """Pick a tool locally when that is unambiguous; ask the optional provider otherwise.

        Routes: ``local`` (no provider call), ``provider``, ``fallback_no_provider``,
        ``fallback_provider_error`` and ``fallback_provider_unsupported``. A negated request never
        falls back to its un-negated intent, because that would act on the opposite of the ask.
        Usage-guard rejections are not provider failures and propagate to the caller.

        The third value is non-empty when the message asks for several things and no provider
        chose one: the intents to ask the student about, instead of acting on the first.
        """
        local = classify_locally(message)
        plan, route = self._route(message, local)
        goals: tuple[str, ...] = ()
        if route.startswith("fallback") and local.reason == "multiple_intents":
            from app.ai.orchestration.guided_assistant import GOALS

            goals = tuple(local.matched) or GOALS
        logger.info(
            "assistant_route route=%s intent=%s reason=%s",
            route,
            "clarify" if goals else plan.intent,
            local.reason,
        )
        return plan, route, goals

    def _route(self, message: str, local) -> tuple[AssistantPlan, str]:
        if local.confidence == "high":
            return local.plan, "local"
        fallback = local.plan
        if self._extractor is None:
            return fallback, "fallback_no_provider"
        try:
            extracted = self._extractor.extract(message)
        except RuntimeError:
            return fallback, "fallback_provider_error"
        if extracted.intent == "unsupported":
            return fallback, "fallback_provider_unsupported"
        return extracted, "provider"

    def guided_chat(
        self,
        request: AssistantChatRequest,
        *,
        account,
        previous=None,
        answer=None,
        start=False,
        navigation=None,
        language=None,
        target_codes=None,
        tool=None,
    ):
        from app.ai.orchestration.guided_assistant import (
            GuidedAssistant,
            localize_result,
            message_language,
        )

        plan = None
        if (
            not start
            and navigation is None
            and answer is None
            and tool is None
            and (previous is None or previous.flow is None)
        ):
            plan, _, goals = self._interpret(request.message)
            if goals:
                return GuidedAssistant(self, account).run(
                    request,
                    previous=previous,
                    language=language,
                    target_codes=target_codes,
                    goals=goals,
                )
            if plan.intent not in {"unsupported", "build_timetable"}:
                result = self.chat(request, account=account, target_codes=target_codes, plan=plan)
                return localize_result(
                    result, message_language(request.message) or language or "en"
                )
        return GuidedAssistant(self, account).run(
            request,
            previous=previous,
            answer=answer,
            start=start,
            navigation=navigation,
            language=language,
            target_codes=target_codes,
            plan=plan,
            tool=tool,
        )

    def study_context(self, account: Optional[AccountModel]) -> AssistantStudentContext:
        student = self._resolver.resolve(account=account)
        catalog = getattr(self._repository, "profile_catalog", self._repository.catalog)()
        source = (
            "sdu"
            if account is not None and account.auth_method == AuthMethod.SDU.value
            else "stored"
            if account is not None and account.student_id is not None
            else "fixture"
        )
        return AssistantStudentContext(
            source=source,
            program=student.program,
            year=student.year,
            course_count=len(catalog.courses),
        )

    def study_courses(self, *, account=None, scheduling=False) -> list[CourseRead]:
        catalog = getattr(self._repository, "profile_catalog", self._repository.catalog)()
        codes = set(catalog.courses)
        if scheduling:
            student = self._resolver.resolve(account=account)
            codes.intersection_update(student.study_plan)
        return [CourseRead.from_domain(catalog.courses[code]) for code in sorted(codes)]

    def _schedule_response(
        self, request: AssistantChatRequest, intent: str, codes: list[str]
    ) -> AssistantChatResponse:
        from app.services.selection_catalog import read_selection_catalog

        if not codes:
            return self._missing(
                intent, "Add courses to your draft or name course codes to build a timetable."
            )
        base = request.preferences or PreferencesRequest()
        state = ConversationState(
            conversation_id="request", preferences=StoredPreferences.from_domain(base.to_domain())
        ).apply(preference_delta(request.message))
        preferences = PreferencesRequest.model_validate(state.preferences.model_dump())
        selection = read_selection_catalog(self._repository, codes)
        catalog = selection.catalog
        if intent == "check_draft":
            if not request.section_ids:
                return self._missing(
                    intent, "Select sections in your draft before checking conflicts."
                )
            missing = [key for key in request.section_ids if key not in catalog.sections]
            if missing:
                return self._missing(
                    intent, "Some selected sections are no longer available. Refresh your draft."
                )
            sections = [catalog.sections[key] for key in dict.fromkeys(request.section_ids)]
            if any(not row.slots for row in sections):
                return self._missing(
                    intent,
                    "Meeting times are missing for selected sections; "
                    "conflicts cannot be verified.",
                )
            conflicts = find_conflicts(sections)
            alternatives = (
                suggest_alternative_sections(
                    sections,
                    catalog,
                    required_free_days=preferences.to_domain().required_free_days,
                )
                if conflicts
                else ()
            )
            return AssistantChatResponse(
                intent="check_draft",
                status="ok",
                course_codes=codes,
                reply=(
                    "The backend found timetable conflicts. Review the reported pairs."
                    if conflicts
                    else "No time overlaps were found in the returned meeting times. "
                    "Academic eligibility and registration availability are not confirmed."
                ),
                conflicts=ConflictCheckResponse(
                    has_conflict=bool(conflicts),
                    conflicts=[ConflictRead.from_domain(row) for row in conflicts],
                    alternatives=[
                        SectionAlternativesRead.from_domain(row, selection.sections_fetched_at)
                        for row in alternatives
                    ],
                ),
                preferences=preferences,
            )
        incomplete = find_incomplete_sections(codes, catalog)
        unknown = list(
            dict.fromkeys(
                incomplete.missing_schedule_section_ids + incomplete.unknown_capacity_section_ids
            )
        )
        if unknown:
            return AssistantChatResponse(
                intent="build_timetable",
                status="insufficient_data",
                course_codes=codes,
                reply=(
                    "Some candidate sections have no meeting times or seat capacity; "
                    "a complete timetable search cannot be verified."
                ),
                reasons=unknown,
                preferences=preferences,
            )
        result = build_timetables(codes, catalog, preferences.to_domain(), limit=3)
        response = BuildTimetableResponse.from_domain(
            result,
            section_combinations_verified=not isinstance(self._repository, SduPlatformRepository),
            seats_fetched_at=selection.sections_fetched_at,
        )
        return AssistantChatResponse(
            intent="build_timetable",
            status="ok",
            course_codes=codes,
            reply=(
                "These are proposed timetables from the backend. "
                "Download an image or take a screenshot; "
                "academic eligibility and current seats remain unverified."
                if result.found
                else "The search found no timetable for these courses and constraints. "
                + (
                    infeasible_cause(response, "en")
                    or "Review unavailable courses and blocking pairs."
                )
                if result.search_complete
                else "The search limit was reached before finding a timetable; "
                "feasibility is not proven. " + infeasible_cause(response, "en")
            ).strip()
            + (
                " This result assumes one section per offered kind; "
                "SDU requirements and permitted pairings are unverified."
                if not response.section_combinations_verified
                else ""
            ),
            timetables=response,
            preferences=preferences,
        )

    @staticmethod
    def _ask_which(message: str, goals: tuple[str, ...]) -> AssistantChatResponse:
        from app.ai.orchestration.guided_assistant import TEXT, message_language

        language = message_language(message) or "en"
        words = TEXT[language]
        options = " / ".join(words[goal] for goal in goals)
        return AssistantService._missing(
            "unsupported", f"{words['ambiguous']} {options}"
        ).model_copy(update={"language": language})

    @staticmethod
    def _capabilities(message: str) -> AssistantChatResponse:
        from app.ai.orchestration.guided_assistant import TEXT, message_language

        language = message_language(message) or "en"
        return AssistantService._missing("unsupported", TEXT[language]["about"]).model_copy(
            update={"language": language}
        )

    @staticmethod
    def _offline_plan(message: str) -> AssistantPlan:
        # Keyword match only: the native agent supplies its own pending-flow context.
        local = classify_locally(message)
        # Two requests in one message: the first family must not stand in for the student's choice.
        return (
            AssistantPlan(intent="unsupported")
            if local.reason == "multiple_intents"
            else local.candidate
        )

    @staticmethod
    def _course_codes(message: str) -> list[str]:
        # Transcript-like tails often contain completed course codes. They are personal data and
        # are not request targets, so only inspect the request text before those markers.
        request_text = re.split(
            r"(?i)\b(?:transcript|academic record|i passed|i completed|my grades)\b",
            message,
            maxsplit=1,
        )[0]
        return [
            "".join(parts)
            for parts in re.findall(
                r"(?<![A-Z0-9])([A-Z]{2,4})\s*-?\s*(\d{2,4})(?![A-Z0-9])",
                request_text.upper(),
            )
        ]

    @staticmethod
    def _missing(
        intent: str, reply: str, codes: Optional[list[str]] = None
    ) -> AssistantChatResponse:
        return AssistantChatResponse(
            intent=intent, status="insufficient_data", reply=reply, course_codes=codes or []
        )
