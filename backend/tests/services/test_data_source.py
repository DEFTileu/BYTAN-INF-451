"""select_repository — the per-request choice of data repository (BYTAN-49)."""

from __future__ import annotations

import pytest

from app.core.errors import SduSourceDisabledError, SduSourceUnavailableError
from app.models.account import AccountModel, AuthMethod
from app.repositories.fixtures import FixtureRepository
from app.services.data_source import select_repository


def _account(method: AuthMethod) -> AccountModel:
    return AccountModel(id="a", email="a@sdu.edu.kz", auth_method=method.value)


@pytest.mark.parametrize("ceiling", ["fixture", "live"])
def test_no_account_and_local_accounts_get_fixtures(ceiling):
    assert isinstance(select_repository(None, ceiling), FixtureRepository)
    assert isinstance(select_repository(_account(AuthMethod.LOCAL), ceiling), FixtureRepository)


def test_sdu_account_is_refused_under_the_fixture_ceiling():
    with pytest.raises(SduSourceDisabledError):
        select_repository(_account(AuthMethod.SDU), "fixture")


def test_sdu_account_under_live_never_falls_back_to_fixtures():
    with pytest.raises(SduSourceUnavailableError):
        select_repository(_account(AuthMethod.SDU), "live")
