from bytan.catalog import catalog
from tests.conftest import EMAIL


def test_profile_shape_comes_from_the_seeded_student(signed_in):
    body = signed_in.get("/api/me/profile").json()
    assert body["me"]["email"] == EMAIL
    assert body["study_plan"] == ["INF271", "INF351", "MAT271", "INF372"]
    assert len(body["transcript"]) == 6
    first = body["transcript"][0]
    assert set(first) == {"code", "title", "grade", "passed", "credits", "semester", "ects", "kind", "in_progress", "grade_point"}
    assert (first["code"], first["passed"]) == ("MAT161", True)
    assert body["preferences"] == {"earliest_start": None, "free_days": []}


def test_patch_applies_only_the_fields_sent(signed_in):
    body = signed_in.patch("/api/me", json={"first_name": "Ayan", "year": 4, "program": None}).json()
    assert (body["first_name"], body["year"], body["program"]) == ("Ayan", 4, "Information Systems")


def test_patch_rejects_out_of_range_year(signed_in):
    assert signed_in.patch("/api/me", json={"year": 9}).status_code == 422


def test_preferences_round_trip_into_the_profile(signed_in):
    prefs = {"earliest_start": "10:30", "free_days": ["fri"]}
    assert signed_in.put("/api/me/preferences", json=prefs).json() == prefs
    assert signed_in.get("/api/me/profile").json()["preferences"] == prefs


def test_preferences_reject_a_bad_clock_time(signed_in):
    response = signed_in.put("/api/me/preferences", json={"earliest_start": "25:99", "free_days": []})
    assert response.status_code == 422
    assert response.json()["error"] == "invalid"


def test_course_list_and_search(signed_in):
    everything = signed_in.get("/api/courses").json()
    assert len(everything) == len(catalog().courses)

    hits = signed_in.get("/api/courses", params={"q": "mat"}).json()
    assert "MAT161" in [c["code"] for c in hits]
    assert all("mat" in (c["code"] + c["title"]).lower() for c in hits)


def test_course_detail_is_case_insensitive(signed_in):
    body = signed_in.get("/api/courses/mat161").json()
    assert body["code"] == "MAT161"
    assert isinstance(body["sections"], list)


def test_unknown_course_is_404(signed_in):
    response = signed_in.get("/api/courses/NOPE999")
    assert response.status_code == 404
    assert response.json()["error"] == "not_found"


def test_catalog_profile_and_patch_need_a_session(client):
    assert client.get("/api/courses").status_code == 401
    assert client.get("/api/courses/MAT161").status_code == 401
    assert client.get("/api/me/profile").status_code == 401
    assert client.patch("/api/me", json={"first_name": "x"}).status_code == 401
