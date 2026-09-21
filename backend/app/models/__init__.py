"""SQLAlchemy models.

Importing this package registers every table on ``Base.metadata`` — Alembic autogenerate depends
on that, so do not import a model module directly and skip this one.
"""

from app.db.base import Base
from app.models.account import AccountModel
from app.models.catalog import (
    CourseModel,
    PrerequisiteEdgeModel,
    SectionModel,
    TimeSlotModel,
)
from app.models.student import (
    CompletedCourseModel,
    RegistrationCartItemModel,
    StudentModel,
)

__all__ = [
    "AccountModel",
    "Base",
    "CompletedCourseModel",
    "CourseModel",
    "PrerequisiteEdgeModel",
    "RegistrationCartItemModel",
    "SectionModel",
    "StudentModel",
    "TimeSlotModel",
]
