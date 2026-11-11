from bytan.domain.periods import EARLY_CUTOFF, period_span, to_minutes


def test_clock_times_to_minutes():
    assert to_minutes("08:30") == 510
    assert to_minutes("10:30") == 630
    assert to_minutes("21:20") == 1280


def test_early_cutoff_is_1030():
    assert EARLY_CUTOFF == "10:30"


def test_period_span_maps_sdu_periods():
    assert period_span("08:30", "09:20") == (0, 1)   # P1
    assert period_span("08:30", "10:20") == (0, 2)   # P1-P2
    assert period_span("10:30", "11:20") == (2, 1)   # P3
    assert period_span("20:30", "21:20") == (12, 1)  # P13
