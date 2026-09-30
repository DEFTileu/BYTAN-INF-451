"""PortalHttp / PortalSessionClient: the contract BYTAN-74 builds on."""

from __future__ import annotations

from pathlib import Path

import httpx
import pytest

from app.core.errors import DataUnavailableError
from app.repositories.sdu.portal import http as portal_http_module
from app.repositories.sdu.portal.http import PortalHttp, looks_like_login_page

from .fake_portal import HOME_PAGE, LOGIN_PAGE

PORTAL_DIR = Path(portal_http_module.__file__).parent


def _http(handler) -> PortalHttp:
    return PortalHttp("https://my.sdu.edu.kz", True, httpx.MockTransport(handler))


def test_get_sends_the_cookie_and_strips_a_utf8_bom():
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["url"] = str(request.url)
        seen["cookie"] = request.headers.get("cookie")
        seen["ua"] = request.headers.get("user-agent")
        return httpx.Response(200, content=b"\xef\xbb\xbf<html>hi</html>")

    text = _http(handler).for_session("abc").get({"mod": "course_reg"})

    assert text == "<html>hi</html>"
    assert seen["url"] == "https://my.sdu.edu.kz/index.php?mod=course_reg"
    assert seen["cookie"] == "PHPSESSID=abc"
    assert "Mozilla" in seen["ua"]


def test_post_is_an_ajax_form_post_to_index_php():
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["method"] = request.method
        seen["path"] = request.url.path
        seen["xhr"] = request.headers.get("x-requested-with")
        seen["type"] = request.headers.get("content-type")
        seen["body"] = request.content.decode()
        return httpx.Response(200, text="ok")

    _http(handler).for_session("abc").post({"a": "1"})

    assert (seen["method"], seen["path"], seen["xhr"]) == ("POST", "/index.php", "XMLHttpRequest")
    assert seen["type"].startswith("application/x-www-form-urlencoded")
    assert seen["body"] == "a=1"


@pytest.mark.parametrize("call", ["get", "post"])
def test_transport_errors_become_data_unavailable(call):
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("slow", request=request)

    session = _http(handler).for_session("abc")

    with pytest.raises(DataUnavailableError):
        getattr(session, call)({})


def test_looks_like_login_page():
    assert looks_like_login_page(LOGIN_PAGE)
    assert looks_like_login_page("Student number or password is incorrect")
    assert looks_like_login_page("<title>SDU Student Portal</title>")
    assert not looks_like_login_page(HOME_PAGE)
    assert not looks_like_login_page("<title>SDU Student Portal</title> logout.php")


def test_portal_package_is_read_only():
    """BYTAN never submits a registration: no write-action name may appear in this package."""

    forbidden = [
        "AddCourse",
        "DeleteCourse",
        "DropCourse",
        "StudConfirm",
        "StudentCancelConfirmedReg",
    ]
    for path in PORTAL_DIR.rglob("*.py"):
        source = path.read_text(encoding="utf-8")
        for name in forbidden:
            assert name not in source, f"{name} found in {path.name}"
