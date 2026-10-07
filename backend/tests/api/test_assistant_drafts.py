"""Owned durable plans, explicit apply and version protection through HTTP."""

from tests.accounts import create_account_for_client

BASE = "/api/v1/assistant/drafts"


def login(client, email):
    create_account_for_client(client, email)
    assert (
        client.post(
            "/api/v1/auth/login", json={"email": email, "password": "correct-horse"}
        ).status_code
        == 200
    )


def test_drafts_require_account(client):
    assert client.get(BASE).status_code == 401
    assert client.post(BASE, json={"title": "Draft"}).status_code == 401


def test_save_reload_build_preview_apply_and_stale_revision(client, catalog):
    login(client, "draft-flow@example.com")
    code = "INF271"
    selected = [section.id for section in catalog.sections_for(code)][:1]
    response = client.post(
        BASE,
        json={
            "title": "Morning plan",
            "course_codes": [code],
            "section_ids": selected,
            "note": "Free Friday",
            "preferences": {"preferred_free_days": ["friday"]},
        },
    )
    assert response.status_code == 201, response.text
    draft = response.json()
    assert draft["sections"][0]["id"] == selected[0]
    assert draft["validation"]["missing_kinds"]
    path = f"{BASE}/{draft['id']}"
    assert client.get(path).json() == draft
    assert client.get(BASE).json()["items"][0]["id"] == draft["id"]
    built = client.post(f"{path}/build", json={"revision": draft["revision"]})
    assert built.status_code == 200, built.text
    assert built.json()["alternatives"]["found"]
    assert client.get(path).json()["section_ids"] == selected
    variant = built.json()["alternatives"]["timetables"][0]
    ids = [section["id"] for section in variant["sections"]]
    applied = client.patch(path, json={"revision": draft["revision"], "section_ids": ids})
    assert applied.status_code == 200, applied.text
    assert applied.json()["revision"] == 2
    assert not applied.json()["validation"]["missing_kinds"]
    assert client.post(f"{path}/check").json()["section_ids"] == ids
    stale = client.patch(path, json={"revision": 1, "note": "lost update"})
    assert stale.status_code == 409
    assert client.get(path).json()["note"] == "Free Friday"
    assert client.post(f"{path}/build", json={"revision": 1}).status_code == 409


def test_other_account_cannot_read_update_check_build(client):
    login(client, "draft-owner@example.com")
    draft = client.post(BASE, json={"title": "Private plan"}).json()
    path = f"{BASE}/{draft['id']}"
    client.cookies.clear()
    login(client, "draft-intruder@example.com")
    assert not client.get(BASE).json()["items"]
    assert client.get(path).status_code == 404
    assert client.patch(path, json={"revision": 1, "title": "stolen"}).status_code == 404
    assert client.post(f"{path}/check").status_code == 404
    assert client.post(f"{path}/build", json={"revision": 1}).status_code == 404


def test_malformed_or_fabricated_selections_are_not_saved(client):
    login(client, "draft-invalid@example.com")
    assert client.post(BASE, json={"title": "X", "course_codes": ["NOTREAL"]}).status_code == 400
    assert (
        client.post(
            BASE, json={"title": "X", "course_codes": ["INF271"], "section_ids": ["invented"]}
        ).status_code
        == 400
    )
    assert client.post(BASE, json={"title": "X", "section_ids": ["INF271-01N"]}).status_code == 400
    assert client.post(BASE, json={"title": " "}).status_code == 422
    assert client.post(BASE, json={"title": "X", "note": "x" * 501}).status_code == 422
    assert (
        client.post(
            BASE, json={"title": "X", "preferences": {"preferred_instructors": ["x" * 121]}}
        ).status_code
        == 422
    )
    assert (
        client.post(
            BASE,
            json={"title": "X", "preferences": {"earliest_start": "12:00", "latest_end": "10:00"}},
        ).status_code
        == 422
    )
    draft = client.post(BASE, json={"title": "X"}).json()
    assert (
        client.patch(
            f"{BASE}/{draft['id']}", json={"revision": 1, "course_codes": ["NOTREAL"]}
        ).status_code
        == 400
    )
    assert client.get(BASE).json()["items"] == [
        {key: draft[key] for key in ("id", "title", "revision", "updated_at", "data_source")}
    ]
