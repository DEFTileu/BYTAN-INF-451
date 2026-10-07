"""Create validated questions without reading student data or mutating a plan."""

import uuid

from app.schemas.assistant_questions import AskQuestionInput, AskQuestionOutput, AssistantQuestion


class AssistantQuestionService:
    def ask(self, question: AskQuestionInput) -> AskQuestionOutput:
        return AskQuestionOutput(
            question=AssistantQuestion(id=uuid.uuid4().hex, **question.model_dump())
        )
