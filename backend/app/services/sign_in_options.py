"""Which sign-in doors a deployment offers (BYTAN-76).

Deliberately reads settings only, never the database: a per-student or admin gate is a separate
concern layered on top of what the deployment can technically do.
"""

from __future__ import annotations

from app.core.config import Settings
from app.schemas.auth import SignInMethod, SignInMethods
from app.services.sdu_platform_auth import sdu_platform_available


def sign_in_methods(settings: Settings) -> SignInMethods:
    return SignInMethods(
        sdu_platform=SignInMethod(available=_sdu_platform_available(settings)),
        email=SignInMethod(available=True),
        email_registration=SignInMethod(available=email_registration_available(settings)),
    )


def email_registration_available(settings: Settings) -> bool:
    """E-mail registration exists only where SDU Platform sign-in does not (BYTAN-83)."""

    return not _sdu_platform_available(settings)


def _sdu_platform_available(settings: Settings) -> bool:
    return sdu_platform_available(settings, settings.bytan_data_source)
