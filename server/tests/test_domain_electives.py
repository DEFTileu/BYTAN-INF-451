from bytan.domain.electives import WEIGHTS, option_facts, rank, tags_for
from bytan.schemas import ElectiveOption, PlanPreferences
from tests.planner_data import OPTIONS, context, course, sec, sem5_courses


def facts_for(options, courses=None, interests=(), timetable=(), plan=("INF351", "MAT351")):
    ctx = context(courses=courses)
    courses = ctx.courses
    plan_courses = [courses[c] for c in plan]
    return [option_facts(o, courses.get(o.code), student=ctx.student, planned=set(plan), interests=list(interests),
                         curriculum=list(courses.values()), plan_courses=plan_courses, timetable=list(timetable),
                         prefs=PlanPreferences())
            for o in options]


def test_tags_come_from_the_title_in_three_languages():
    assert tags_for("Machine Learning") == ["ai_ml"]
    assert tags_for("Машинное обучение") == ["ai_ml"]
    assert tags_for("Деректер қоры") == ["data"]
    assert "security" in tags_for("Network Security")
    assert tags_for("Linux Administration") == []  # "ux" is matched as a whole word only


def test_ranking_uses_named_signals_and_puts_unknown_prerequisites_last():
    view = rank("INF3XX", facts_for(OPTIONS[(5, "INF3XX")], interests=["ai_ml"]))
    assert [f.code for f in view.ranked] == ["INF361", "INF372", "INF390"]
    top = view.ranked[0]
    assert {s.name for s in top.signals} == {"interest", "fits_unchanged", "seats_open"}
    assert top.score == WEIGHTS["interest"] + WEIGHTS["fits_unchanged"] + WEIGHTS["seats_open"]
    assert view.ranked[-1].eligible is None
    assert [(f.code, f.eligible) for f in view.unavailable] == [("INF380", False)]
    assert "INF999" in view.unavailable[0].reason


def test_credits_take_no_part_in_the_rank():
    a = ElectiveOption(code="INF361", title="Machine Learning", credits=3)
    b = ElectiveOption(code="INF361", title="Machine Learning", credits=10)
    fa, fb = facts_for([a]) + facts_for([b])
    assert fa.score == fb.score and fa.signals == fb.signals


def test_unlocking_future_courses_adds_one_each_and_low_seats_subtracts():
    courses = sem5_courses() | {
        "INF461": course("INF461", requires=["INF372"]), "INF462": course("INF462", requires=["INF372"]),
        "TGT": course("TGT", sec("TGT-01N", "lecture", 1, ("sat", "08:30", "09:20")), title="Tight Topic"),
    }
    options = [ElectiveOption(code="INF372", title="Web Development"), ElectiveOption(code="TGT", title="Tight Topic")]
    web, tight = facts_for(options, courses=courses)
    assert web.unlocks == ["INF461", "INF462"]
    assert [s.name for s in web.signals].count("unlocks") == 2
    assert "low_seats" in [s.name for s in tight.signals]


def test_fits_unchanged_is_false_when_only_a_reshuffle_makes_room():
    courses = sem5_courses() | {
        "CLS": course("CLS", sec("CLS-01N", "lecture", 9, ("mon", "10:30", "11:20")), title="Clash"),
    }
    option = ElectiveOption(code="CLS", title="Clash")
    current = ["INF351-01N", "INF351-01P", "MAT351-01N", "MAT351-01P"]
    (facts,) = facts_for([option], courses=courses, timetable=current)
    assert facts.fits and not facts.fits_unchanged


def test_option_without_course_data_is_unknown_not_open():
    (facts,) = facts_for([ElectiveOption(code="NEW1", title="Brand New")])
    assert facts.eligible is None and not facts.has_sections


def test_empty_option_list_ranks_to_nothing():
    view = rank("INF3XX", [])
    assert view.ranked == [] and view.unavailable == []
