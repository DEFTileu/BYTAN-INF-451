"""select_repository — the per-request choice of data repository (BYTAN-49, BYTAN-74)."""

from __future__ import annotations

import pytest

from app.core.errors import SduSessionExpiredError, SduSourceDisabledError
from app.models.account import AccountModel, AuthMethod
from app.repositories.fixtures import FixtureRepository
from app.repositories.sdu.live import SduLiveRepository
from app.services.data_source import select_repository
from tests.repositories.sdu.portal.fakes import FakePortal


def _account(method: AuthMethod) -> AccountModel:
    return AccountModel(id="a", email="a@sdu.edu.kz", auth_method=method.value)


def _with_session(_account):
    return FakePortal()


def _without_session(_account):
    return None


@pytest.mark.parametrize("ceiling", ["fixture", "live"])
@pytest.mark.parametrize("provider", [_with_session, _without_session])
def test_no_account_and_local_accounts_get_fixtures(ceiling, provider):
    assert isinstance(select_repository(None, ceiling, provider), FixtureRepository)
    assert isinstance(
        select_repository(_account(AuthMethod.LOCAL), ceiling, provider), FixtureRepository
    )


@pytest.mark.parametrize("provider", [_with_session, _without_session])
def test_sdu_account_is_refused_under_the_fixture_ceiling(provider):
    with pytest.raises(SduSourceDisabledError):
        select_repository(_account(AuthMethod.SDU), "fixture", provider)


def test_sdu_account_with_a_session_under_live_reads_the_portal():
    repository = select_repository(_account(AuthMethod.SDU), "live", _with_session)

    assert isinstance(repository, SduLiveRepository)


def test_sdu_account_without_a_session_under_live_never_falls_back_to_fixtures():
    with pytest.raises(SduSessionExpiredError):
        select_repository(_account(AuthMethod.SDU), "live", _without_session)


def test_the_provider_is_asked_about_the_requesting_account():
    account = _account(AuthMethod.SDU)
    asked = []

    def provider(candidate):
        asked.append(candidate)
        return FakePortal()

    select_repository(account, "live", provider)

    assert asked == [account]


def test_a_platform_repository_wins_over_a_portal_session():
    platform = object()

    repository = select_repository(
        _account(AuthMethod.SDU), "live", _with_session, lambda _account: platform
    )

    assert repository is platform


def test_the_portal_session_is_used_when_there_is_no_platform_token():
    repository = select_repository(
        _account(AuthMethod.SDU), "live", _with_session, lambda _account: None
    )

    assert isinstance(repository, SduLiveRepository)


def test_neither_a_platform_token_nor_a_portal_session_means_sign_in_again():
    with pytest.raises(SduSessionExpiredError):
        select_repository(_account(AuthMethod.SDU), "live", _without_session, lambda _a: None)


def test_a_platform_token_is_not_used_by_local_accounts_or_the_fixture_ceiling():
    assert isinstance(
        select_repository(_account(AuthMethod.LOCAL), "live", _without_session, lambda _a: 1),
        FixtureRepository,
    )
    with pytest.raises(SduSourceDisabledError):
        select_repository(_account(AuthMethod.SDU), "fixture", _without_session, lambda _a: 1)
