"""SQLAlchemy models.

Importing this package registers every table on ``Base.metadata``; Alembic depends on it, so never
import a model module directly and skip this one.
"""

from app.db.base import Base
from app.models.account import AccountModel, AccountPreferenceModel
from app.models.app_setting import AppSettingModel
from app.models.assistant_conversation import AssistantConversationModel, AssistantTurnModel
from app.models.assistant_draft import AssistantDraftModel
from app.models.catalog import (
    CourseModel,
    PrerequisiteEdgeModel,
    SectionModel,
    TimeSlotModel,
)
from app.models.revoked_session import RevokedSessionModel
from app.models.sdu_platform import SduPlatformStateModel, SduPlatformTokenModel
from app.models.student import (
    CompletedCourseModel,
    RegistrationCartItemModel,
    StudentModel,
)

__all__ = [
    "AccountModel",
    "AccountPreferenceModel",
    "AppSettingModel",
    "AssistantConversationModel",
    "AssistantDraftModel",
    "AssistantTurnModel",
    "Base",
    "CompletedCourseModel",
    "CourseModel",
    "PrerequisiteEdgeModel",
    "RegistrationCartItemModel",
    "RevokedSessionModel",
    "SduPlatformStateModel",
    "SduPlatformTokenModel",
    "SectionModel",
    "StudentModel",
    "TimeSlotModel",
]
