"""select_repository — the per-request choice of data repository (BYTAN-49, BYTAN-85)."""

from __future__ import annotations

import pytest

from app.core.errors import SduSessionExpiredError, SduSourceDisabledError
from app.models.account import AccountModel, AuthMethod
from app.repositories.fixtures import FixtureRepository
from app.services.data_source import select_repository


def _account(method: AuthMethod) -> AccountModel:
    return AccountModel(id="a", email="a@sdu.edu.kz", auth_method=method.value)


def _without_token(_account):
    return None


@pytest.mark.parametrize("ceiling", ["fixture", "live"])
def test_no_account_and_local_accounts_get_fixtures(ceiling):
    assert isinstance(select_repository(None, ceiling, _without_token), FixtureRepository)
    assert isinstance(
        select_repository(_account(AuthMethod.LOCAL), ceiling, _without_token), FixtureRepository
    )


def test_sdu_account_is_refused_under_the_fixture_ceiling():
    with pytest.raises(SduSourceDisabledError):
        select_repository(_account(AuthMethod.SDU), "fixture", lambda _a: object())


def test_sdu_account_with_a_platform_token_reads_the_platform_repository():
    platform = object()

    assert select_repository(_account(AuthMethod.SDU), "live", lambda _a: platform) is platform


def test_sdu_account_without_a_token_never_falls_back_to_fixtures():
    with pytest.raises(SduSessionExpiredError):
        select_repository(_account(AuthMethod.SDU), "live", _without_token)


def test_the_provider_is_asked_about_the_requesting_account():
    account = _account(AuthMethod.SDU)
    asked = []

    def provider(candidate):
        asked.append(candidate)
        return object()

    select_repository(account, "live", provider)

    assert asked == [account]


def test_a_platform_repository_is_not_used_by_local_accounts():
    assert isinstance(
        select_repository(_account(AuthMethod.LOCAL), "live", lambda _a: object()),
        FixtureRepository,
    )
