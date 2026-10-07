"""Account-owned saved plan service."""

from fastapi import Depends
from sqlalchemy.orm import Session

from app.api.dependencies.auth import get_current_account
from app.api.dependencies.data_source import get_data_repository
from app.api.dependencies.services import get_student_resolver
from app.db.session import get_session
from app.models.account import AccountModel, AuthMethod
from app.repositories.assistant_drafts import AssistantDraftRepository
from app.repositories.protocols import DataRepository
from app.services.assistant_drafts import AssistantDraftService
from app.services.students import StudentResolver


def get_assistant_draft_service(
    account: AccountModel = Depends(get_current_account),
    session: Session = Depends(get_session),
    repository: DataRepository = Depends(get_data_repository),
    resolver: StudentResolver = Depends(get_student_resolver),
) -> AssistantDraftService:
    mode = "live" if account.auth_method == AuthMethod.SDU.value else "fixture"
    return AssistantDraftService(
        AssistantDraftRepository(session, account.id, mode), repository, account, resolver
    )
