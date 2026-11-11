"""SDU class periods: P1 starts 08:30, each period lasts 50 minutes, periods are 10 minutes apart."""

EARLY_CUTOFF = "10:30"
DAY_START = 8 * 60 + 30  # P1


def to_minutes(hhmm: str) -> int:
    hours, minutes = hhmm.split(":")
    return int(hours) * 60 + int(minutes)


def period_span(start: str, end: str) -> tuple[int, int]:
    """(first 0-based period, number of periods) covered by a class from start to end."""
    s, e = to_minutes(start), to_minutes(end)
    return round((s - DAY_START) / 60), round((e - s + 10) / 60)
