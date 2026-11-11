"""Server log output for the ``app`` loggers.

Nothing else in the app configures logging, so the root logger stays at WARNING and every
``logger.info`` under ``app.*`` is dropped. uvicorn only configures its own loggers.
"""

from __future__ import annotations

import logging
import sys

APP_LOGGER = "app"
LOG_FORMAT = "%(levelname)s:%(name)s:%(message)s"


class _StderrHandler(logging.StreamHandler):
    """Writes to whatever ``sys.stderr`` is at emit time, so a captured stream is never kept."""

    def __init__(self) -> None:
        logging.Handler.__init__(self)

    @property
    def stream(self):
        return sys.stderr


def configure_app_logging() -> None:
    """Send ``app.*`` records at INFO and above to stderr. Safe to call more than once."""
    logger = logging.getLogger(APP_LOGGER)
    if logger.handlers:
        return
    handler = _StderrHandler()
    handler.setFormatter(logging.Formatter(LOG_FORMAT))
    logger.addHandler(handler)
    logger.setLevel(logging.INFO)
