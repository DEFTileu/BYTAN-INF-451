from fastapi.testclient import TestClient

from bytan.main import app
from tests.conftest import ws_turn
from tests.test_admin_catalog import admin, grant  # noqa: F401  (fixture)

USERS = "/api/admin/users"


def test_user_routes_require_session_and_role(client):
    assert client.get(USERS).status_code == 401
    me = client.post("/api/auth/register", json={"email": "student@example.com", "password": "password123"}).json()
    assert client.get(USERS).status_code == 403
    assert client.get(f"{USERS}/{me['id']}").status_code == 403


def test_list_and_detail_show_counts_steps_and_timeline_without_message_text(admin):  # noqa: F811
    student = TestClient(app)
    sid = student.post("/api/auth/register", json={"email": "another@example.com", "password": "password123"}).json()["id"]
    chat = student.post("/api/chats", json={}).json()
    ws_turn(student, chat["id"], {"text": "secret question about INF351"})
    plan = student.get("/api/plan?term=s5").json()
    student.post("/api/plan/ops?term=s5", json={
        "expected_version": plan["version"], "ops": [{"op": "remove", "code": "INF351"}]}).raise_for_status()

    users = {u["id"]: u for u in admin.get(USERS).json()}
    row = users[sid]
    assert (row["email"], row["chats"], row["messages"], row["plan_steps"]) == ("another@example.com", 1, 1, 1)
    assert row["last_active_at"] is not None and row["source"] == "email"

    detail = admin.get(f"{USERS}/{sid}").json()
    assert detail["user"] == row
    assert detail["chats"] == [{"id": chat["id"], "messages": 1,
                                "updated_at": detail["chats"][0]["updated_at"]}]
    semester = next(p for p in detail["plans"] if p["chat_id"] is None)
    assert semester["term_id"] == "s5"
    assert semester["steps"] == [{"actor": "student", "items": [{"code": "remove", "params": {"code": "INF351"}}],
                                  "summary": semester["steps"][0]["summary"]}]
    chat_plan = admin.get(f"{USERS}/{sid}").json()  # chat plans come back with their chat id
    assert all(p["chat_id"] in (None, chat["id"]) for p in chat_plan["plans"])
    kinds = [a["kind"] for a in detail["activity"]]
    assert kinds.count("sign_in") == 1 and kinds.count("message") == 1
    assert next(a for a in detail["activity"] if a["kind"] == "message")["chat_id"] == chat["id"]
    assert "secret" not in str(detail)


def test_unknown_user_and_user_without_activity(admin):  # noqa: F811
    assert admin.get(f"{USERS}/nope").status_code == 404
    me = admin.get("/api/auth/me").json()
    detail = admin.get(f"{USERS}/{me['id']}").json()
    assert (detail["chats"], detail["plans"], [a["kind"] for a in detail["activity"]]) == ([], [], ["sign_in"])
