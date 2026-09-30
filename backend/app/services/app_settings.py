"""Reads and writes the admin-controlled runtime settings, per request (BYTAN-77)."""

from __future__ import annotations

from sqlalchemy.orm import Session

from app.models.app_setting import AppSettingModel

SDU_SIGN_IN_OPEN_KEY = "sdu_sign_in_open"


class AppSettingsStore:
    def __init__(self, session: Session) -> None:
        self._session = session

    def sdu_sign_in_open(self) -> bool:
        row = self._session.get(AppSettingModel, SDU_SIGN_IN_OPEN_KEY)
        return row is not None and row.value == "true"

    def set_sdu_sign_in_open(self, is_open: bool) -> None:
        value = "true" if is_open else "false"
        row = self._session.get(AppSettingModel, SDU_SIGN_IN_OPEN_KEY)
        if row is None:
            self._session.add(AppSettingModel(key=SDU_SIGN_IN_OPEN_KEY, value=value))
        else:
            row.value = value
        self._session.commit()
