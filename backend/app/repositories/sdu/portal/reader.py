"""The read-only view of the SDU portal: three read requests, nothing that changes registration."""

from __future__ import annotations

from typing import Dict, FrozenSet, List

from bs4 import BeautifulSoup

from app.core.errors import DataUnavailableError, SduSessionExpiredError
from app.domain.models import Section
from app.repositories.sdu.portal.curriculum import CurriculumRow, parse_curriculum
from app.repositories.sdu.portal.http import looks_like_login_page
from app.repositories.sdu.portal.transport import PortalTransport
from app.repositories.sdu.sections import parse_sections

MODULE = "course_reg"
ALLOWED_POST_ACTIONS: FrozenSet[str] = frozenset({"ShowSearchTypesChanged", "SearchCourse"})


class ForbiddenPortalRequestError(RuntimeError):
    """The reader was asked to send something outside the read allow-list."""


class PortalReader:
    def __init__(self, transport: PortalTransport) -> None:
        self._transport = transport

    def track_id(self) -> str:
        page = self._checked(self._transport.get({"mod": MODULE}))
        select = BeautifulSoup(page, "html.parser").find("select", id="selectTrack")
        option = None
        if select is not None:
            option = select.find("option", selected=True) or select.find("option")
        track = str(option.get("value") or "").strip() if option is not None else ""
        if not track:
            raise DataUnavailableError("the SDU portal did not name a study track")
        return track

    def curriculum(self) -> List[CurriculumRow]:
        response = self._post(
            {
                "mod": MODULE,
                "action": "ShowSearchTypesChanged",
                "mtype": "by_prog",
                "id": self.track_id(),
            }
        )
        return parse_curriculum(response)

    def sections(self, portal_code: str) -> List[Section]:
        response = self._post(
            {
                "mod": MODULE,
                "action": "SearchCourse",
                "dk": portal_code.upper(),
                "track": "TRACK0",
            }
        )
        try:
            return parse_sections(response)
        except ValueError as error:
            raise DataUnavailableError("the SDU portal returned sections we cannot read") from error

    def _post(self, data: Dict[str, str]) -> str:
        if data.get("mod") != MODULE or data.get("action") not in ALLOWED_POST_ACTIONS:
            raise ForbiddenPortalRequestError(
                f"portal action {data.get('action')!r} is not allowed"
            )
        return self._checked(self._transport.post({"ajx": "1", **data}))

    @staticmethod
    def _checked(text: str) -> str:
        if looks_like_login_page(text):
            raise SduSessionExpiredError("the SDU session has expired; sign in again")
        return text
