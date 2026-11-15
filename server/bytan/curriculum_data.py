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
    # Keyed exactly as bytan.domain.plan looks options up; None means the options could not be loaded.
    elective_options: dict[str, list[ElectiveOption] | None] = field(default_factory=dict)
    # Time of the last refresh forced past every cache; None when seats were never force-refreshed.
    seats_checked_at: datetime | None = None
    # The demo pins "today" so terms and labels do not drift with the calendar; None means the real date.
    today: date | None = None
