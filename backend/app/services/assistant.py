"""Assistant use case: extract a request, then let deterministic services decide."""

import re
from typing import Optional

from app.ai.orchestration.openrouter import PlanExtractor
from app.ai.schemas.assistant_plan import AssistantPlan
from app.models.account import AccountModel, AuthMethod
from app.repositories.protocols import DataRepository
from app.schemas.assistant import AssistantChatRequest, AssistantChatResponse
from app.services.eligibility import EligibilityService
from app.services.students import StudentResolver


class AssistantService:
    def __init__(
        self,
        repository: DataRepository,
        resolver: StudentResolver,
        extractor: Optional[PlanExtractor] = None,
    ) -> None:
        self._repository = repository
        self._eligibility = EligibilityService(resolver=resolver)
        self._extractor = extractor

    def chat(
        self, request: AssistantChatRequest, *, account: Optional[AccountModel]
    ) -> AssistantChatResponse:
        try:
            plan = (
                self._extractor.extract(request.message)
                if self._extractor
                else self._offline_plan(request.message)
            )
        except RuntimeError:
            return self._missing("unsupported", "I could not safely interpret that request.")
        catalog = self._repository.catalog()
        normalized = {code.upper().replace(" ", ""): code for code in catalog.courses}
        local_codes = self._course_codes(request.message)
        if any(code not in normalized for code in local_codes):
            return self._missing(
                plan.intent, "That course is not in the course data for this session."
            )
        canonical = list(dict.fromkeys(normalized[code] for code in local_codes))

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
            section_ids = sorted(
                section.id for code in canonical for section in catalog.sections_for(code)
            )
            if not section_ids:
                return self._missing("list_sections", "I do not have section data for that course.")
            return AssistantChatResponse(
                intent="list_sections",
                status="ok",
                reply=(
                    "These section records came from SDU. Current registration availability "
                    "and remaining seats are not verified."
                    if account is not None and account.auth_method == AuthMethod.SDU.value
                    else "Section IDs below are from the demo catalog for this session."
                ),
                course_codes=canonical,
                sections=section_ids,
            )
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

    @staticmethod
    def _offline_plan(message: str) -> AssistantPlan:
        return AssistantPlan(
            intent=(
                "list_sections"
                if re.search(r"section|sections|группа|секц|бөлім", message, re.I)
                else "list_courses"
                if re.search(
                    r"list courses|available courses|what courses|"
                    r"какие курсы|қандай курс",
                    message,
                    re.I,
                )
                else "check_eligibility"
                if re.search(r"eligible|can i take|prerequisite|жарам|аламын", message, re.I)
                else "unsupported"
            )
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
    def _missing(intent: str, reply: str) -> AssistantChatResponse:
        return AssistantChatResponse(intent=intent, status="insufficient_data", reply=reply)
