"""Which sign-in doors a deployment offers (BYTAN-76).

Deliberately reads settings only, never the database: a per-student or admin gate is a separate
concern layered on top of what the deployment can technically do.
"""

from __future__ import annotations

from app.core.config import Settings
from app.core.errors import SduSessionKeyMissingError
from app.core.session_crypto import assert_sdu_session_key
from app.schemas.auth import SignInMethod, SignInMethods
from app.services.sdu_platform_auth import sdu_platform_available


def sign_in_methods(settings: Settings) -> SignInMethods:
    return SignInMethods(
        sdu=SignInMethod(available=_sdu_available(settings)),
        sdu_platform=SignInMethod(
            available=sdu_platform_available(settings, settings.bytan_data_source)
        ),
        email=SignInMethod(available=True),
    )


def _sdu_available(settings: Settings) -> bool:
    if settings.bytan_data_source != "live":
        return False
    try:
        assert_sdu_session_key(settings)
    except SduSessionKeyMissingError:
        return False
    return True
