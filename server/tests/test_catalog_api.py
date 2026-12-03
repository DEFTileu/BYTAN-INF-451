"""GET /api/catalog on the synthetic demo: the planned semester's courses, the filters, and their combinations."""

from bytan.db import CourseOverride, SessionLocal

OFFERED = ["HUM351", "HUM352", "HUM353", "INF271", "INF351", "INF352", "INF361", "INF372", "INF373", "INF380", "MAT351"]


def codes(response):
    assert response.status_code == 200, response.text
    return [c["code"] for c in response.json()["courses"]]


def test_the_catalog_needs_a_signed_in_student(client):
    assert client.get("/api/catalog").status_code == 401


def test_the_catalog_lists_every_course_offered_now_with_its_sections(signed_in):
    body = signed_in.get("/api/catalog").json()
    assert [c["code"] for c in body["courses"]] == OFFERED
    assert body["total"] == len(OFFERED)
    assert body["program"] == "Information Systems"
    inf352 = next(c for c in body["courses"] if c["code"] == "INF352")
    assert (inf352["credits"], inf352["kind"], inf352["department"]) == (5, "mandatory", "Computer Science")
    assert [s["id"] for s in inf352["sections"]] == [
        "INF352-01N", "INF352-02N", "INF352-01P", "INF352-02P", "INF352-01L", "INF352-02L"]
    lecture = inf352["sections"][0]
    assert lecture["instructor"] == "Dr. A. Bolat" and lecture["seats_left"] == 18
    assert lecture["slots"] == [{"weekday": "tue", "start": "13:30", "end": "15:20", "room": "A-205"}]


def test_courses_not_open_for_registration_are_left_out(signed_in):
    listed = codes(signed_in.get("/api/catalog"))
    # Passed (MAT101), a later semester (INF451) and the options of a slot the portal does not offer yet (INF456).
    assert not {"MAT101", "INF451", "INF456", "INF3XX"} & set(listed)


def test_the_filter_options_are_the_values_the_offered_courses_have(signed_in):
    assert signed_in.get("/api/catalog").json()["filters"] == {
        "credits": [3, 4, 5],
        "weekdays": ["mon", "tue", "wed", "thu", "fri"],
        "kinds": ["mandatory", "elective"],
        "departments": ["Computer Science", "Humanities", "Mathematics"],
        "elective_groups": ["Humanities elective", "Technical elective"],
    }


def test_a_complete_list_carries_no_notice(signed_in):
    assert signed_in.get("/api/catalog").json()["notices"] == []


def test_filter_by_credits(signed_in):
    assert codes(signed_in.get("/api/catalog", params={"credits": 3})) == ["HUM351", "HUM352", "HUM353"]


def test_filter_by_weekday(signed_in):
    assert codes(signed_in.get("/api/catalog", params={"weekday": "fri"})) == ["HUM351", "INF271", "INF351", "INF373"]


def test_filter_by_kind_and_department(signed_in):
    assert codes(signed_in.get("/api/catalog", params={"kind": "mandatory"})) == ["INF271", "INF351", "INF352", "MAT351"]
    assert codes(signed_in.get("/api/catalog", params={"department": "Mathematics"})) == ["MAT351"]


def test_filter_by_elective_group(signed_in):
    found = codes(signed_in.get("/api/catalog", params={"elective_group": "Humanities elective"}))
    assert found == ["HUM351", "HUM352", "HUM353"]


def test_a_blank_text_filter_is_no_filter(signed_in):
    assert codes(signed_in.get("/api/catalog", params={"department": " ", "elective_group": "", "q": " "})) == OFFERED


def test_filters_combine_with_the_text_search(signed_in):
    found = signed_in.get("/api/catalog", params={"q": "inf", "credits": 4, "weekday": "fri"})
    assert codes(found) == ["INF373"]
    body = found.json()
    assert body["total"] == len(OFFERED)
    assert body["filters"]["credits"] == [3, 4, 5]


def test_nothing_matching_is_an_empty_list_not_an_error(signed_in):
    body = signed_in.get("/api/catalog", params={"credits": 3, "kind": "mandatory"}).json()
    assert body["courses"] == [] and body["total"] == len(OFFERED)


def test_an_unknown_weekday_or_kind_is_rejected(signed_in):
    for params in ({"weekday": "sun"}, {"kind": "optional"}, {"credits": "five"}, {"credits": -1}):
        response = signed_in.get("/api/catalog", params=params)
        assert response.status_code == 422 and response.json()["error"] == "invalid"


def test_admin_edits_of_title_and_credits_show_and_filter(signed_in):
    with SessionLocal() as db:
        db.add(CourseOverride(code="MAT351", title="Applied Statistics", credits=6))
        db.commit()
    body = signed_in.get("/api/catalog", params={"credits": 6}).json()
    assert [(c["code"], c["title"]) for c in body["courses"]] == [("MAT351", "Applied Statistics")]
    assert body["filters"]["credits"] == [3, 4, 5, 6]
    assert codes(signed_in.get("/api/catalog", params={"q": "statistics"})) == ["MAT351"]
