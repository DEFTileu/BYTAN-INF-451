"""What a curriculum data source hands the planner. The SDU adapter and the demo both build it;
the plan service turns it into a domain PlanContext."""

from dataclasses import dataclass, field
from datetime import date, datetime

from bytan.schemas import Course, CurriculumRow, ElectiveOption


@dataclass
class CurriculumData:
    program: str
    rows: list[CurriculumRow]
    courses: dict[str, Course]
    # Keyed (curriculum semester, slot key within that semester), as SlotRef.options_key in bytan.domain.plan;
    # None means the options could not be loaded.
    elective_options: dict[tuple[int, str], list[ElectiveOption] | None] = field(default_factory=dict)
    # Time of the last refresh forced past every cache; None when seats were never force-refreshed.
    seats_checked_at: datetime | None = None
    # The demo pins "today" so terms and labels do not drift with the calendar; None means the real date.
    today: date | None = None
    # Courses whose sections could not be loaded this time; their `sections` are empty for that reason alone.
    sections_unavailable: frozenset[str] = frozenset()
