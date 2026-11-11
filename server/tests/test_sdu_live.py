import pytest

from bytan.sdu_live import SessionDataCache, map_sections, parse_schedule


def _slots(text):
    return [(s.weekday, s.start, s.end) for s in parse_schedule(text)]


def test_portal_schedule_merges_back_to_back_periods():
    assert _slots("1.19:30,1.20:30,3.08:30") == [("mon", "19:30", "21:20"), ("wed", "08:30", "09:20")]


def test_named_schedule_and_no_schedule():
    assert _slots("Чт 14:30–15:20; Чт 15:30–16:20") == [("thu", "14:30", "16:20")]
    assert _slots("-") == _slots("") == _slots(None) == []


@pytest.mark.parametrize("bad", ["9.10:30", "1.25:30", "someday 10:30-11:20", "1.10:30;nonsense"])
def test_unreadable_schedule_raises(bad):
    with pytest.raises(ValueError):
        parse_schedule(bad)


def test_conflicting_duplicate_sections_are_refused():
    node = {"code": "INF 351", "section": "01", "type": "N", "quota": 10, "stud_count": 1, "schedule": "-"}
    assert len(map_sections({"courses": [node, dict(node)]})) == 1
    with pytest.raises(ValueError, match="conflicting"):
        map_sections({"courses": [node, {**node, "quota": 11}]})


def test_one_unreadable_section_is_skipped_not_fatal():
    good = {"id": "1", "code": "INF 351", "section": "01", "type": "N", "quota": 10, "stud_count": 1, "schedule": "-"}
    bad = {"id": "2", "code": "INF 351", "section": "02", "type": "N", "quota": 10, "stud_count": 1,
           "schedule": "9.99:99"}
    assert [s.id for s in map_sections({"courses": [good, bad]})] == ["INF351-01N"]


def test_cache_expires_by_ttl_and_drops_by_scope():
    now = [0.0]
    cache, loads = SessionDataCache(clock=lambda: now[0]), []

    def load():
        loads.append(1)
        return {"n": len(loads)}

    assert cache.read("s", "r", 10, load) == {"n": 1} == cache.read("s", "r", 10, load)
    now[0] = 11
    assert cache.read("s", "r", 10, load) == {"n": 2}
    cache.drop("s")
    assert cache.read("s", "r", 10, load) == {"n": 3}
    assert cache.read("s", "r", 0, load) == {"n": 4}  # ttl 0 disables the cache
