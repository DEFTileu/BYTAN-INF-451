from itertools import combinations

from bytan.domain.periods import to_minutes
from bytan.schemas import Conflict, Section


def find_conflicts(sections: list[Section]) -> list[Conflict]:
    """One Conflict per overlapping slot pair. Half-open [start, end): touching is not a clash."""
    unique = list({s.id: s for s in sections}.values())
    found = []
    for x, y in combinations(unique, 2):
        a, b = sorted((x, y), key=lambda s: s.id)
        for p in a.slots:
            for q in b.slots:
                if p.weekday != q.weekday:
                    continue
                if max(to_minutes(p.start), to_minutes(q.start)) < min(to_minutes(p.end), to_minutes(q.end)):
                    found.append(Conflict(
                        a=a.id, b=b.id, weekday=p.weekday,
                        start=max(p.start, q.start, key=to_minutes),
                        end=min(p.end, q.end, key=to_minutes),
                    ))
    return found
