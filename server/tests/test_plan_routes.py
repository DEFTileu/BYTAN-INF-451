from bytan.catalog import catalog


def test_plan_routes_need_a_signed_in_account(client):
    assert client.post("/api/plan/check", json={"section_ids": []}).status_code == 401
    assert client.post("/api/plan/build", json={"course_codes": []}).status_code == 401
    assert client.get("/api/recommendations").status_code == 401


def test_check_reports_conflicts_retakes_and_credits(signed_in):
    body = signed_in.post("/api/plan/check", json={"section_ids": ["INF271-01N", "INF451-01N", "NOPE-1"]}).json()
    assert [c["code"] for c in body["courses"]] == ["INF271", "INF451"]
    inf271 = body["courses"][0]
    assert (inf271["retake"], inf271["eligible"]) == (True, True)
    assert [(c["a"], c["b"]) for c in body["conflicts"]] == [("INF271-01N", "INF451-01N")]
    assert (body["credits"], body["credit_limit"], body["over_limit"]) == (10, 21, False)


def test_check_flags_over_limit(signed_in):
    ids = ["INF351-01N", "INF451-01N", "INF372-01N", "INF361-01N"]  # 6 + 5 + 5 + 6 = 22 credits
    body = signed_in.post("/api/plan/check", json={"section_ids": ids}).json()
    assert (body["credits"], body["credit_limit"], body["over_limit"]) == (22, 21, True)


def test_check_with_empty_selection_is_empty(signed_in):
    body = signed_in.post("/api/plan/check", json={"section_ids": []}).json()
    assert (body["courses"], body["conflicts"], body["credits"]) == ([], [], 0)


def test_check_rejects_a_missing_body_field_with_flat_error(signed_in):
    response = signed_in.post("/api/plan/check", json={})
    assert response.status_code == 422
    assert response.json()["error"] == "invalid"


def test_build_returns_three_variants_for_the_seeded_plan(signed_in):
    body = signed_in.post("/api/plan/build", json={"course_codes": ["INF271", "INF351", "MAT271", "INF372"]}).json()
    assert body["unplaced"] == []
    assert [v["id"] for v in body["variants"]] == ["A", "B", "C"]
    assert all("INF351-01P" not in v["section_ids"] for v in body["variants"])


def test_build_unknown_course_is_404_with_flat_error(signed_in):
    response = signed_in.post("/api/plan/build", json={"course_codes": ["INF271", "XYZ999"]})
    assert response.status_code == 404
    assert response.json()["error"] == "not_found"
    assert "XYZ999" in response.json()["message"]


def test_build_uses_saved_preferences_when_none_are_sent(signed_in):
    signed_in.put("/api/me/preferences", json={"earliest_start": None, "free_days": ["fri"]})
    codes = ["INF271", "INF351", "MAT271", "INF372"]
    saved = signed_in.post("/api/plan/build", json={"course_codes": codes}).json()
    explicit = signed_in.post("/api/plan/build", json={
        "course_codes": codes, "preferences": {"earliest_start": None, "free_days": ["fri"]}}).json()
    assert saved == explicit


def test_build_sent_preferences_override_saved_ones(signed_in):
    signed_in.put("/api/me/preferences", json={"earliest_start": None, "free_days": ["fri"]})
    body = signed_in.post("/api/plan/build", json={
        "course_codes": ["INF372"], "preferences": {"earliest_start": None, "free_days": []}}).json()
    assert body["variants"][0]["metrics"]["free_day_classes"] == 0
    assert body["variants"][0]["section_ids"] == ["INF372-01L", "INF372-01N", "INF372-01P"]


def test_recommendations_list_electives_with_the_plan_last(signed_in):
    body = signed_in.get("/api/recommendations").json()
    codes = [r["code"] for r in body]
    assert codes[0] == "INF361"
    assert codes[-1] == "INF372" and body[-1]["reasons"] == ["Already in your plan"]
    assert all(catalog().get(c).kind == "elective" for c in codes)
