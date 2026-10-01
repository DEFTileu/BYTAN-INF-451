"""SQLAlchemy models.

Importing this package registers every table on ``Base.metadata``; Alembic depends on it, so never
import a model module directly and skip this one.
"""

from app.db.base import Base
from app.models.account import AccountModel
from app.models.app_setting import AppSettingModel
from app.models.catalog import (
    CourseModel,
    PrerequisiteEdgeModel,
    SectionModel,
    TimeSlotModel,
)
from app.models.portal import PortalChallengeModel, PortalSessionModel
from app.models.sdu_platform import SduPlatformStateModel, SduPlatformTokenModel
from app.models.student import (
    CompletedCourseModel,
    RegistrationCartItemModel,
    StudentModel,
)

__all__ = [
    "AccountModel",
    "AppSettingModel",
    "Base",
    "CompletedCourseModel",
    "CourseModel",
    "PortalChallengeModel",
    "PortalSessionModel",
    "PrerequisiteEdgeModel",
    "RegistrationCartItemModel",
    "SduPlatformStateModel",
    "SduPlatformTokenModel",
    "SectionModel",
    "StudentModel",
    "TimeSlotModel",
]
