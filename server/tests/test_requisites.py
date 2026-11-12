"""SDU's requisites labels -> prerequisite codes (sdu_live._read_prerequisites)."""

from bytan.schemas import Course
from bytan.sdu_live import _read_prerequisites


def course(code, title, requisites=None):
    return Course(code=code, title=title, credits=5, kind="mandatory", department="", prerequisites_known=False,
                  requisites_text=requisites)


def test_codes_and_curriculum_titles_become_prerequisites():
    courses = {c.code: c for c in [
        course("INF202", "Programming Basics"),
        course("MAT161", "Calculus"),
        course("INF351", "Databases", "INF 202, Calculus"),
    ]}
    _read_prerequisites(courses)
    assert courses["INF351"].requires == ["INF202", "MAT161"] and courses["INF351"].prerequisites_known
    assert courses["INF202"].requires == [] and courses["INF202"].prerequisites_known  # empty cell: none listed


def test_an_unreadable_label_keeps_the_course_unknown():
    courses = {c.code: c for c in [course("INF202", "Programming"),
                                   course("INF351", "Databases", "INF 202, Some course not in my plan")]}
    _read_prerequisites(courses)
    assert courses["INF351"].requires == ["INF202"] and not courses["INF351"].prerequisites_known


def test_no_requisites_anywhere_means_sdu_sent_none_and_all_stay_unknown():
    courses = {c.code: c for c in [course("INF202", "Programming"), course("INF351", "Databases")]}
    _read_prerequisites(courses)
    assert not any(c.prerequisites_known for c in courses.values())
