"""Read the signed-in student's academic transcript without storing it in BYTAN."""

from __future__ import annotations

from app.domain.profile.transcript import TranscriptRecord
from app.repositories.sdu_platform.http import SduPlatformHttp
from app.repositories.sdu_platform.transcript import map_transcript


class TranscriptService:
    def __init__(self, http: SduPlatformHttp, token: str) -> None:
        self._http = http
        self._token = token

    def read(self) -> TranscriptRecord:
        return map_transcript(self._http.get_json("/api/integrations/v1/transcript", self._token))
