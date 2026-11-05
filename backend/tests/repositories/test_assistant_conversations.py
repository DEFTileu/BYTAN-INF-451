"""Multiple database sessions cannot lose turns or overwrite a recovered claim."""

import os
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Barrier

import pytest
from sqlalchemy import create_engine, select, text, update
from sqlalchemy.orm import Session

from app.core.errors import ConflictError, NotFoundError
from app.db.base import Base
from app.models.account import AccountModel
from app.models.assistant_conversation import (
    AssistantConversationModel,
    AssistantTurnModel,
    utcnow,
)
from app.models.assistant_draft import AssistantDraftModel
from app.repositories.assistant_conversations import TURN_LEASE, AssistantConversationRepository
from app.repositories.assistant_drafts import AssistantDraftRepository
from app.schemas.assistant import AssistantChatResponse
from app.schemas.assistant_conversations import AssistantTurnRequest
from app.services.assistant_conversations import AssistantConversationService


@pytest.fixture(
    params=["sqlite", "postgres"] if os.getenv("BYTAN_TEST_POSTGRES_URL") else ["sqlite"]
)
def conversation_db(tmp_path, request):
    admin = None
    schema = "chat_test_" + uuid.uuid4().hex
    if request.param == "postgres":
        url = os.environ["BYTAN_TEST_POSTGRES_URL"]
        admin = create_engine(url, hide_parameters=True)
        with admin.begin() as connection:
            connection.execute(text(f'CREATE SCHEMA "{schema}"'))
        engine = create_engine(
            url, hide_parameters=True, connect_args={"options": f"-c search_path={schema}"}
        )
    else:
        engine = create_engine(
            f"sqlite:///{tmp_path / 'chats.db'}", connect_args={"check_same_thread": False}
        )
    Base.metadata.create_all(engine)
    with Session(engine, expire_on_commit=False) as session:
        account = AccountModel(
            id="synthetic-owner", email="owned@example.com", password_hash="synthetic"
        )
        session.add(account)
        session.commit()
        draft = AssistantDraftModel(
            account_id=account.id, data_source="fixture", title="Saved plan"
        )
        session.add(draft)
        session.commit()
        conversation = AssistantConversationRepository(session, account.id, "fixture").create(
            draft.id, draft.title
        )
        conversation_id = conversation.id
    yield engine, conversation_id
    engine.dispose()
    if admin is not None:
        with admin.begin() as connection:
            connection.execute(text(f'DROP SCHEMA "{schema}" CASCADE'))
        admin.dispose()


def payload(revision=1, request_id=None):
    return AssistantTurnRequest(
        revision=revision, request_id=request_id or uuid.uuid4(), message="Show sections INF271"
    )


def test_draft_change_between_lookup_and_admission_is_rejected(conversation_db, monkeypatch):
    engine, conversation_id = conversation_db
    with Session(engine, expire_on_commit=False) as session:
        repository = AssistantConversationRepository(session, "synthetic-owner", "fixture")
        drafts = AssistantDraftRepository(session, "synthetic-owner", "fixture")
        service = AssistantConversationService(repository, drafts)
        original = repository.begin

        def race(*args, **kwargs):
            draft_id = repository.get(conversation_id).draft_id
            with Session(engine) as writer:
                writer.execute(
                    update(AssistantDraftModel)
                    .where(AssistantDraftModel.id == draft_id)
                    .values(revision=2, course_codes=["INF451"])
                )
                writer.commit()
            return original(*args, **kwargs)

        monkeypatch.setattr(repository, "begin", race)
        with pytest.raises(ConflictError, match="plan changed"):
            service.prepare(conversation_id, payload())
        assert repository.turns(conversation_id, None, 20) == []


def test_rename_is_data_source_scoped_and_revisions_are_atomic(conversation_db):
    engine, conversation_id = conversation_db
    with Session(engine) as session:
        fixture = AssistantConversationRepository(session, "synthetic-owner", "fixture")
        live = AssistantConversationRepository(session, "synthetic-owner", "live")
        with pytest.raises(NotFoundError):
            live.update(conversation_id, 1, "Wrong mode")
        renamed = fixture.update(conversation_id, 1, "My chat")
        assert renamed.title == "My chat"
        assert renamed.revision == 2
        with pytest.raises(ConflictError) as stale:
            fixture.update(conversation_id, 1, "Lost update")
        assert stale.value.details["reason"] == "stale_revision"
        assert fixture.get(conversation_id).title == "My chat"
        fixture.delete(conversation_id)
        with pytest.raises(NotFoundError):
            fixture.update(conversation_id, 3, "Deleted")


def test_concurrent_distinct_turns_have_one_atomic_winner(conversation_db):
    engine, conversation_id = conversation_db
    barrier = Barrier(2)

    def attempt():
        with Session(engine, expire_on_commit=False) as session:
            repo = AssistantConversationRepository(session, "synthetic-owner", "fixture")
            get = repo.get

            def snapshot(key):
                value = get(key)
                barrier.wait(timeout=5)
                return value

            repo.get = snapshot
            try:
                repo.begin(conversation_id, payload(), 1)
            except ConflictError:
                return "conflict"
            return "accepted"

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda _: attempt(), range(2)))
    assert sorted(results) == ["accepted", "conflict"]
    with Session(engine) as session:
        repo = AssistantConversationRepository(session, "synthetic-owner", "fixture")
        assert len(repo.turns(conversation_id, None, 50)) == 1
        assert repo.get(conversation_id).revision == 2


def test_pending_recovery_fences_the_crashed_worker_and_reuses_one_turn(conversation_db):
    engine, conversation_id = conversation_db
    with Session(engine, expire_on_commit=False) as session:
        repo = AssistantConversationRepository(session, "synthetic-owner", "fixture")
        request = payload()
        turn, old_claim = repo.begin(conversation_id, request, 1)
        with pytest.raises(ConflictError):
            repo.begin(conversation_id, payload(2, request.request_id), 1)
        session.execute(
            update(AssistantTurnModel)
            .where(AssistantTurnModel.id == turn.id)
            .values(started_at=utcnow() - TURN_LEASE - timedelta(seconds=1))
        )
        session.commit()
        service = AssistantConversationService(
            repo, AssistantDraftRepository(session, "synthetic-owner", "fixture")
        )
        assert service.read(conversation_id, None, 50).turns[0].status == "interrupted"
        recovered, claim = repo.begin(conversation_id, payload(2, request.request_id), 1)
        assert recovered.id == turn.id
        assert claim != old_claim
        assert not repo.finish(turn, old_claim, result={"reply": "obsolete"})
        assert repo.finish(
            recovered,
            claim,
            result={"intent": "unsupported", "status": "insufficient_data", "reply": "Saved"},
        )
        assert len(repo.turns(conversation_id, None, 50)) == 1
        assert repo.turns(conversation_id, None, 50)[0].result["reply"] == "Saved"


def test_disconnect_before_execution_releases_claim_and_completed_delivery_is_replayable(
    conversation_db,
):
    engine, conversation_id = conversation_db
    with Session(engine, expire_on_commit=False) as session:
        repo = AssistantConversationRepository(session, "synthetic-owner", "fixture")
        service = AssistantConversationService(
            repo, AssistantDraftRepository(session, "synthetic-owner", "fixture")
        )
        prepared = service.prepare(conversation_id, payload())
        stream = service.stream(prepared, None, None)
        assert "event: status" in next(stream)
        stream.close()
        assert repo.get(conversation_id).active_turn_id is None
        row = session.scalar(
            select(AssistantTurnModel)
            .where(AssistantTurnModel.id == prepared.turn.id)
            .execution_options(populate_existing=True)
        )
        assert row.status == "interrupted"
        assert row.message == prepared.request.message


def test_scope_and_deleted_chat_reject_late_worker_result(conversation_db):
    engine, conversation_id = conversation_db
    with Session(engine, expire_on_commit=False) as session:
        repo = AssistantConversationRepository(session, "synthetic-owner", "fixture")
        with pytest.raises(NotFoundError):
            AssistantConversationRepository(session, "synthetic-owner", "live").get(conversation_id)
        turn, claim = repo.begin(conversation_id, payload(), 1)
        turn_id = turn.id
        draft_id = repo.get(conversation_id).draft_id
        repo.delete(conversation_id)
        assert not repo.finish(turn, claim, result={"reply": "Late"})
        saved_turn = session.scalar(
            select(AssistantTurnModel).where(AssistantTurnModel.id == turn_id)
        )
        assert saved_turn is not None
        assert saved_turn.status == "interrupted"
        assert saved_turn.result is None
        saved_chat = session.scalar(
            select(AssistantConversationModel).where(
                AssistantConversationModel.id == conversation_id
            )
        )
        assert saved_chat is not None
        assert saved_chat.deleted_at is not None
        assert saved_chat.active_turn_id is None
        fresh = repo.create(draft_id, "Fresh chat")
        assert fresh.id != conversation_id
        assert fresh.revision == 1
        assert repo.turns(fresh.id, None, 50) == []
        assert repo.get(fresh.id).active_turn_id is None


def test_stream_does_not_retry_fenced_finish_after_chat_is_deleted(conversation_db):
    engine, conversation_id = conversation_db
    with Session(engine, expire_on_commit=False) as session:
        repo = AssistantConversationRepository(session, "synthetic-owner", "fixture")
        service = AssistantConversationService(
            repo, AssistantDraftRepository(session, "synthetic-owner", "fixture")
        )
        prepared = service.prepare(conversation_id, payload())

        class DeletingAssistant:
            def chat(self, *_args, **_kwargs):
                repo.delete(conversation_id)
                return AssistantChatResponse(
                    intent="unsupported", status="insufficient_data", reply="Late answer"
                )

        events = list(service.stream(prepared, DeletingAssistant(), None))
        assert len(events) == 2
        assert '"event":"error"' in events[-1]
        assert '"http_status":409' in events[-1]
        saved = session.scalar(
            select(AssistantTurnModel).where(AssistantTurnModel.conversation_id == conversation_id)
        )
        assert saved is not None
        assert saved.status == "interrupted"
        assert saved.result is None


def test_deleted_chats_are_scoped_and_can_be_recreated_from_same_plan(conversation_db):
    engine, conversation_id = conversation_db
    with Session(engine, expire_on_commit=False) as session:
        repo = AssistantConversationRepository(session, "synthetic-owner", "fixture")
        original = repo.get(conversation_id)
        draft_id, title = original.draft_id, original.title
        with pytest.raises(NotFoundError):
            AssistantConversationRepository(session, "synthetic-owner", "live").delete(
                conversation_id
            )
        repo.delete(conversation_id)
        assert not repo.list(0, 50)
        assert [chat.id for chat in repo.list_deleted(0, 50)] == [conversation_id]
        for foreign in (
            AssistantConversationRepository(session, "another-owner", "fixture"),
            AssistantConversationRepository(session, "synthetic-owner", "live"),
        ):
            with pytest.raises(NotFoundError):
                foreign.delete(conversation_id)
        with pytest.raises(NotFoundError):
            repo.begin(conversation_id, payload(), 1)
        assert repo.latest_result(conversation_id) is None
        with pytest.raises(NotFoundError):
            repo.delete(conversation_id)
        assert (
            AssistantDraftRepository(session, "synthetic-owner", "fixture").get(draft_id).title
            == title
        )
        recreated = repo.create(draft_id, title)
        assert recreated.id != conversation_id
        assert repo.create(draft_id, title).id == recreated.id
        assert [chat.id for chat in repo.list_deleted(0, 50)] == [conversation_id]
        assert repo.get(conversation_id, include_deleted=True).draft_id == draft_id


def test_deleted_listing_is_scoped_and_recreation_preserves_history(conversation_db):
    engine, conversation_id = conversation_db
    with Session(engine, expire_on_commit=False) as session:
        repo = AssistantConversationRepository(session, "synthetic-owner", "fixture")
        draft_repo = AssistantDraftRepository(session, "synthetic-owner", "fixture")
        conversations = [conversation_id]
        for _ in range(2):
            draft = draft_repo.create({"title": "Another plan"})
            conversations.append(repo.create(draft.id, draft.title).id)
        legacy_turn, legacy_claim = repo.begin(conversations[0], payload(), 1)
        assert repo.finish(legacy_turn, legacy_claim, result={"reply": "Old history"})
        for chat_id in conversations:
            session.execute(
                update(AssistantConversationModel)
                .where(AssistantConversationModel.id == chat_id)
                .values(deleted_at=utcnow())
            )
        session.commit()
        first_page = repo.list_deleted(0, 2)
        second_page = repo.list_deleted(2, 2)
        assert len(first_page) == 3
        assert len(second_page) == 1
        assert {row.id for row in first_page[:2] + second_page} == set(conversations)
        for foreign in (
            AssistantConversationRepository(session, "another-owner", "fixture"),
            AssistantConversationRepository(session, "synthetic-owner", "live"),
        ):
            assert foreign.list_deleted(0, 50) == []
        first = repo.get(conversations[0], include_deleted=True)
        replacement = repo.create(first.draft_id, first.title)
        assert replacement.id != conversations[0]
        assert repo.turns(replacement.id, None, 50) == []
        assert (
            session.scalar(
                select(AssistantTurnModel)
                .where(AssistantTurnModel.id == legacy_turn.id)
                .execution_options(populate_existing=True)
            ).result["reply"]
            == "Old history"
        )
        assert {row.id for row in repo.list_deleted(0, 50)} == set(conversations)


def test_completion_between_prepare_and_admission_uses_fresh_compact_context(conversation_db):
    engine, conversation_id = conversation_db
    with Session(engine, expire_on_commit=False) as session:
        repo = AssistantConversationRepository(session, "synthetic-owner", "fixture")
        service = AssistantConversationService(
            repo, AssistantDraftRepository(session, "synthetic-owner", "fixture")
        )
        first = service.prepare(conversation_id, payload())
        begin = repo.begin

        def complete_then_admit(*args):
            assert repo.finish(
                first.turn,
                first.claim,
                result={"intent": "unsupported", "status": "insufficient_data", "reply": "First"},
                context={
                    "preferences": {"earliest_start": "10:00"},
                    "context_draft_preferences": {},
                    "target_codes": ["INF271"],
                },
            )
            return begin(*args)

        repo.begin = complete_then_admit
        next_turn = service.prepare(conversation_id, payload(revision=2))
        assert next_turn.request.preferences.earliest_start.hour == 10
        assert next_turn.target_codes == ["INF271"]


def question_result(question_id, stage):
    return {
        "intent": "build_timetable",
        "status": "ok",
        "reply": "Choose courses",
        "question": {
            "id": question_id,
            "stage": stage,
            "prompt": "Choose courses",
            "options": [{"id": "INF271", "title": "INF271"}],
            "mode": "single",
            "allow_other": True,
            "optional": False,
        },
        "flow": {"stage": stage, "language": "en", "goal": "build_timetable"},
    }


def test_completion_during_admission_uses_fresh_guided_question(conversation_db):
    engine, conversation_id = conversation_db
    with Session(engine, expire_on_commit=False) as session:
        repo = AssistantConversationRepository(session, "synthetic-owner", "fixture")
        service = AssistantConversationService(
            repo, AssistantDraftRepository(session, "synthetic-owner", "fixture")
        )
        first = service.prepare(conversation_id, payload())
        begin = repo.begin
        fresh = question_result(uuid.uuid4().hex, "courses")

        def complete_then_admit(*args):
            assert repo.finish(first.turn, first.claim, result=fresh)
            return begin(*args)

        repo.begin = complete_then_admit
        next_turn = service.prepare(
            conversation_id,
            AssistantTurnRequest(revision=2, request_id=uuid.uuid4(), message="INF271"),
        )
        assert next_turn.previous.question.id == fresh["question"]["id"]
        assert next_turn.previous.flow.stage == "courses"


def test_stale_answer_after_interleaved_completion_does_not_admit_or_leave_claim(conversation_db):
    from app.schemas.assistant_questions import AssistantQuestionAnswer

    engine, conversation_id = conversation_db
    with Session(engine, expire_on_commit=False) as session:
        repo = AssistantConversationRepository(session, "synthetic-owner", "fixture")
        service = AssistantConversationService(
            repo, AssistantDraftRepository(session, "synthetic-owner", "fixture")
        )
        first = service.prepare(conversation_id, payload())
        old = question_result(uuid.uuid4().hex, "courses")
        assert repo.finish(first.turn, first.claim, result=old)
        second = service.prepare(conversation_id, payload(revision=2))
        begin = repo.begin
        fresh = question_result(uuid.uuid4().hex, "preferences")

        def complete_then_admit(*args):
            assert repo.finish(second.turn, second.claim, result=fresh)
            return begin(*args)

        repo.begin = complete_then_admit
        with pytest.raises(ConflictError) as rejected:
            service.prepare(
                conversation_id,
                AssistantTurnRequest(
                    revision=3,
                    request_id=uuid.uuid4(),
                    answer=AssistantQuestionAnswer(
                        question_id=old["question"]["id"], selected=["INF271"]
                    ),
                ),
            )
        assert rejected.value.details["reason"] == "stale_question"
        assert repo.get(conversation_id).active_turn_id is None
        assert repo.get(conversation_id).revision == 3
        assert len(repo.turns(conversation_id, None, 50)) == 2


def test_native_progress_disconnect_interrupts_claim_without_running_next_step(conversation_db):
    from app.ai.orchestration.provider import ModelResponse, ScriptedProvider
    from app.repositories.fixtures import FixtureRepository
    from app.services.assistant import AssistantService
    from app.services.catalog import CatalogService
    from app.services.students import StudentResolver

    engine, conversation_id = conversation_db
    with Session(engine, expire_on_commit=False) as session:
        repo = AssistantConversationRepository(session, "synthetic-owner", "fixture")
        service = AssistantConversationService(
            repo, AssistantDraftRepository(session, "synthetic-owner", "fixture")
        )
        fixture = FixtureRepository()
        provider = ScriptedProvider([ModelResponse(text="secret")])
        assistant = AssistantService(
            fixture, StudentResolver(CatalogService(fixture)), agent_provider=provider
        )
        prepared = service.prepare(conversation_id, payload())
        stream = service.stream(prepared, assistant, None)
        assert "event: status" in next(stream)
        assert "Thinking about your request." in next(stream)
        assert not provider.calls
        stream.close()
        assert repo.get(conversation_id).active_turn_id is None
        assert repo.turns(conversation_id, None, 10)[0].status == "interrupted"
        assert not provider.calls


def test_asgi_disconnect_closes_started_stream_and_releases_claim(conversation_db):
    from threading import Event

    import anyio

    from app.api.streaming import ClosingStreamingResponse

    engine, conversation_id = conversation_db
    with Session(engine, expire_on_commit=False) as session:
        repo = AssistantConversationRepository(session, "synthetic-owner", "fixture")
        service = AssistantConversationService(
            repo, AssistantDraftRepository(session, "synthetic-owner", "fixture")
        )
        prepared = service.prepare(conversation_id, payload())
        stream = service.stream(prepared, None, None)
        response = ClosingStreamingResponse(
            stream, next(stream), cancelled=Event(), media_type="text/event-stream"
        )

        async def send(message):
            if message["type"] == "http.response.body":
                raise OSError("disconnected")

        async def exercise():
            with pytest.raises(OSError, match="disconnected"):
                await response.stream_response(send)

        anyio.run(exercise)
        assert repo.get(conversation_id).active_turn_id is None
        assert repo.turns(conversation_id, None, 10)[0].status == "interrupted"


def test_native_stream_emits_steps_then_replays_only_saved_result(conversation_db):
    import json

    from app.ai.orchestration.provider import ModelResponse, ScriptedProvider
    from app.repositories.fixtures import FixtureRepository
    from app.services.assistant import AssistantService
    from app.services.catalog import CatalogService
    from app.services.students import StudentResolver

    engine, conversation_id = conversation_db
    with Session(engine, expire_on_commit=False) as session:
        repo = AssistantConversationRepository(session, "synthetic-owner", "fixture")
        service = AssistantConversationService(
            repo, AssistantDraftRepository(session, "synthetic-owner", "fixture")
        )
        fixture = FixtureRepository()
        provider = ScriptedProvider(
            [
                ModelResponse(
                    tool_name="get_course_details",
                    tool_arguments={"course_code": "INF271"},
                    tool_call_id="call_1",
                ),
                ModelResponse(text="fabricated private claim"),
            ]
        )
        assistant = AssistantService(
            fixture, StudentResolver(CatalogService(fixture)), agent_provider=provider
        )
        request = payload()
        stream = service.stream(service.prepare(conversation_id, request), assistant, None)
        chunks = list(stream)
        events = [json.loads(chunk.split("data: ", 1)[1]) for chunk in chunks]
        assert [event["event"] for event in events] == [
            "status",
            "status",
            "status",
            "status",
            "result",
        ]
        assert [event.get("message") for event in events[1:4]] == [
            "Thinking about your request.",
            "Checking registration information.",
            "Thinking about your request.",
        ]
        assert "fabricated private claim" not in "".join(chunks)
        replay = service.prepare(conversation_id, request)
        assert replay.claim is None
        assert len(list(service.stream(replay, assistant, None))) == 1
        assert len(provider.calls) == 2


@pytest.mark.parametrize("termination", ["disconnect", "task_cancel"])
@pytest.mark.parametrize("asgi_spec", ["2.3", "2.4"])
def test_asgi_inflight_cancellation_waits_for_worker_and_interrupts_claim(
    conversation_db, termination, asgi_spec
):
    import asyncio
    from contextlib import suppress
    from threading import Event

    from fastapi import FastAPI

    from app.ai.orchestration.provider import ModelResponse
    from app.api.dependencies.assistant_conversations import get_assistant_conversation_service
    from app.api.dependencies.auth import get_current_account
    from app.api.dependencies.services import get_assistant_service
    from app.api.routes.assistant_conversations import router
    from app.repositories.fixtures import FixtureRepository
    from app.services.assistant import AssistantService
    from app.services.catalog import CatalogService
    from app.services.students import StudentResolver

    engine, conversation_id = conversation_db
    release = Event()
    worker_running = Event()
    session_closed = Event()
    concurrent_finish = Event()
    request = payload()
    application = FastAPI()
    application.include_router(router, prefix="/api/v1")

    async def exercise():
        loop = asyncio.get_running_loop()
        started = asyncio.Event()
        messages = []
        incoming = asyncio.Queue()
        incoming.put_nowait({"type": "http.request", "body": request.model_dump_json().encode()})

        class BlockingProvider:
            def complete(self, call):
                worker_running.set()
                loop.call_soon_threadsafe(started.set)
                try:
                    assert release.wait(5), "test failed to release model call"
                finally:
                    worker_running.clear()
                return ModelResponse(text="unverified model text")

        def conversation_service():
            with Session(engine, expire_on_commit=False) as session:
                repo = AssistantConversationRepository(session, "synthetic-owner", "fixture")
                finish = repo.finish

                def checked_finish(*args, **kwargs):
                    if worker_running.is_set():
                        concurrent_finish.set()
                    return finish(*args, **kwargs)

                repo.finish = checked_finish
                try:
                    yield AssistantConversationService(
                        repo, AssistantDraftRepository(session, "synthetic-owner", "fixture")
                    )
                finally:
                    session_closed.set()

        fixture = FixtureRepository()
        assistant = AssistantService(
            fixture, StudentResolver(CatalogService(fixture)), agent_provider=BlockingProvider()
        )
        application.dependency_overrides[get_assistant_conversation_service] = conversation_service
        application.dependency_overrides[get_assistant_service] = lambda: assistant
        application.dependency_overrides[get_current_account] = lambda: None

        async def receive():
            return await incoming.get()

        async def send(message):
            messages.append(message)

        scope = {
            "type": "http",
            "asgi": {"version": "3.0", "spec_version": asgi_spec},
            "http_version": "1.1",
            "method": "POST",
            "scheme": "http",
            "path": f"/api/v1/assistant/conversations/{conversation_id}/turns/stream",
            "raw_path": f"/api/v1/assistant/conversations/{conversation_id}/turns/stream".encode(),
            "query_string": b"",
            "headers": [(b"content-type", b"application/json")],
            "client": ("test", 1234),
            "server": ("test", 80),
            "root_path": "",
        }
        task = asyncio.create_task(application(scope, receive, send))
        try:
            await asyncio.wait_for(started.wait(), 3)
            bodies = b"".join(m.get("body", b"") for m in messages)
            assert b"Thinking about your request." in bodies
            assert worker_running.is_set()
            if termination == "disconnect":
                incoming.put_nowait({"type": "http.disconnect"})
            else:
                task.cancel()
                await asyncio.sleep(0)
                task.cancel()
            await asyncio.sleep(0.05)
            assert not task.done()
            assert not session_closed.is_set()
            assert not concurrent_finish.is_set()
            with Session(engine) as check:
                repo = AssistantConversationRepository(check, "synthetic-owner", "fixture")
                assert repo.get(conversation_id).active_turn_id is not None
            release.set()
            if termination == "task_cancel":
                with pytest.raises(asyncio.CancelledError):
                    await asyncio.wait_for(task, 3)
            else:
                await asyncio.wait_for(task, 3)
            assert session_closed.is_set()
            assert not concurrent_finish.is_set()
            bodies = b"".join(m.get("body", b"") for m in messages)
            assert b"event: result" not in bodies
            assert b"unverified model text" not in bodies
        finally:
            release.set()
            if not task.done():
                task.cancel()
                with suppress(asyncio.CancelledError):
                    await task

    asyncio.run(exercise())
    with Session(engine) as session:
        repo = AssistantConversationRepository(session, "synthetic-owner", "fixture")
        assert repo.get(conversation_id).active_turn_id is None
        turn = repo.turns(conversation_id, None, 10)[0]
        assert turn.status == "interrupted"
        assert turn.result is None


def test_asgi_send_failure_propagates_disconnect_and_releases_claim(conversation_db):
    import asyncio
    from threading import Event

    from starlette.requests import ClientDisconnect

    from app.api.streaming import ClosingStreamingResponse

    engine, conversation_id = conversation_db
    with Session(engine, expire_on_commit=False) as session:
        repo = AssistantConversationRepository(session, "synthetic-owner", "fixture")
        service = AssistantConversationService(
            repo, AssistantDraftRepository(session, "synthetic-owner", "fixture")
        )
        cancelled = Event()
        prepared = service.prepare(conversation_id, payload())
        stream = service.stream(prepared, None, None, cancelled=cancelled)
        response = ClosingStreamingResponse(
            stream, next(stream), cancelled=cancelled, media_type="text/event-stream"
        )

        async def exercise():
            async def send(message):
                if message["type"] == "http.response.body":
                    raise OSError("connection closed")

            async def receive():
                return await asyncio.Queue().get()

            with pytest.raises(ClientDisconnect):
                await response({"type": "http", "asgi": {"spec_version": "2.4"}}, receive, send)

        asyncio.run(exercise())
        assert cancelled.is_set()
        assert repo.get(conversation_id).active_turn_id is None
        assert repo.turns(conversation_id, None, 10)[0].status == "interrupted"
