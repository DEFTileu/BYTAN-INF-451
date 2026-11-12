import logging

import pytest

from app.core.app_logging import APP_LOGGER, LOG_FORMAT, configure_app_logging
from app.main import create_app


@pytest.fixture
def app_logger():
    """A clean ``app`` logger; alembic's fileConfig in other tests may have disabled it."""
    logger = logging.getLogger(APP_LOGGER)
    saved = (list(logger.handlers), logger.level, logger.disabled)
    logger.handlers.clear()
    logger.disabled = False
    yield logger
    logger.handlers[:] = saved[0]
    logger.level, logger.disabled = saved[1], saved[2]


def test_factory_makes_app_info_records_reach_the_handler(app_logger, capsys):
    create_app()
    child = logging.getLogger("app.services.assistant")
    child.disabled = False
    child.info("assistant_route route=local intent=list_sections reason=single_match")
    assert capsys.readouterr().err.strip() == (
        "INFO:app.services.assistant:"
        "assistant_route route=local intent=list_sections reason=single_match"
    )
    assert app_logger.level == logging.INFO


def test_calling_it_twice_adds_one_handler(app_logger):
    configure_app_logging()
    configure_app_logging()
    create_app()
    assert len(app_logger.handlers) == 1
    assert app_logger.handlers[0].formatter._fmt == LOG_FORMAT


def test_an_existing_app_handler_is_left_alone(app_logger):
    existing = logging.NullHandler()
    app_logger.addHandler(existing)
    configure_app_logging()
    assert app_logger.handlers == [existing]


def test_uvicorn_loggers_are_not_touched(app_logger):
    before = {
        name: (logging.getLogger(name).handlers[:], logging.getLogger(name).level)
        for name in ("uvicorn", "uvicorn.error", "uvicorn.access")
    }
    configure_app_logging()
    assert before == {
        name: (logging.getLogger(name).handlers[:], logging.getLogger(name).level)
        for name in before
    }


def test_record_is_seen_once_by_caplog_and_the_route_record_has_no_text(app_logger, caplog, capsys):
    from app.repositories.fixtures import FixtureRepository
    from app.schemas.assistant import AssistantChatRequest
    from app.services.assistant import AssistantService
    from app.services.catalog import CatalogService
    from app.services.students import StudentResolver

    configure_app_logging()
    logging.getLogger("app.services.assistant").disabled = False
    repository = FixtureRepository()
    service = AssistantService(repository, StudentResolver(CatalogService(repository)))
    service.chat(AssistantChatRequest(message="Show seats INF351 zebra-private-note"), account=None)
    routes = [r for r in caplog.records if r.getMessage().startswith("assistant_route")]
    assert [r.getMessage() for r in routes] == [
        "assistant_route route=local intent=list_sections reason=single_match"
    ]
    err = capsys.readouterr().err
    assert err.count("assistant_route") == 1
    assert "zebra-private-note" not in err and "INF351" not in err
