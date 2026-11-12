import pytest

from bytan.config import Settings, assert_local_db

LOCAL = "postgresql+psycopg://u:p@127.0.0.1:55440/"


def test_the_local_container_is_allowed(monkeypatch):
    monkeypatch.delenv("BYTAN_ENV", raising=False)
    assert_local_db(LOCAL + "bytan_v2")
    assert_local_db("postgresql+psycopg://u:p@localhost:55440/bytan_v2_test", test=True)


@pytest.mark.parametrize("url", [
    "postgresql+psycopg://u:p@127.0.0.1:5433/bytan_v2",
    "postgresql+psycopg://u:p@127.0.0.1:55432/bytan_v2",
    "postgresql+psycopg://u:p@db.example.com:55440/bytan_v2",
    "postgresql+psycopg://u:p@127.0.0.1:5432/bytan_v2",
])
def test_other_hosts_and_ports_are_refused_outside_production(monkeypatch, url):
    monkeypatch.delenv("BYTAN_ENV", raising=False)
    with pytest.raises(RuntimeError):
        assert_local_db(url)


def test_a_test_database_name_must_end_in_test(monkeypatch):
    monkeypatch.delenv("BYTAN_ENV", raising=False)
    with pytest.raises(RuntimeError, match="_test"):
        assert_local_db(LOCAL + "bytan_v2", test=True)


def test_production_allows_its_own_url_but_never_the_forbidden_ports(monkeypatch):
    monkeypatch.setenv("BYTAN_ENV", "production")
    assert_local_db("postgresql+psycopg://u:p@db.internal:5432/bytan_v2")
    for port in (5433, 55432):
        with pytest.raises(RuntimeError):
            assert_local_db(f"postgresql+psycopg://u:p@127.0.0.1:{port}/bytan")


def test_production_requires_secure_cookies():
    prod = dict(env="production", jwt_secret="x" * 40)
    with pytest.raises(RuntimeError, match="COOKIE_SECURE"):
        Settings(**prod, cookie_secure=False).check()
    Settings(**prod, cookie_secure=True).check()


def test_platform_urls_get_the_psycopg_driver():
    from bytan.config import _driver
    assert _driver("postgres://u:p@h:5432/d") == "postgresql+psycopg://u:p@h:5432/d"
    assert _driver("postgresql://u:p@h:5432/d") == "postgresql+psycopg://u:p@h:5432/d"
    assert _driver("postgresql+psycopg://u:p@h:5432/d") == "postgresql+psycopg://u:p@h:5432/d"
