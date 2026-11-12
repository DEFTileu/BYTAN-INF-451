"""Saved history needs BYTAN authentication, independently of the upstream SDU session."""

from fastapi import Depends
from sqlalchemy.orm import Session

from app.api.dependencies.auth import get_current_account
from app.db.session import get_session
from app.models.account import AccountModel, AuthMethod
from app.repositories.assistant_conversations import AssistantConversationRepository
from app.repositories.assistant_drafts import AssistantDraftRepository
from app.services.account import AccountSettingsService
from app.services.assistant_conversations import AssistantConversationService


def get_assistant_conversation_service(
    account: AccountModel = Depends(get_current_account), session: Session = Depends(get_session)
) -> AssistantConversationService:
    mode = "live" if account.auth_method == AuthMethod.SDU.value else "fixture"
    return AssistantConversationService(
        AssistantConversationRepository(session, account.id, mode),
        AssistantDraftRepository(session, account.id, mode),
        lambda: AccountSettingsService(session).get_preferences(account),
    )
