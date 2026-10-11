"""A request-local deadline shared by synchronous upstream reads."""

from contextlib import contextmanager
from contextvars import ContextVar
from time import monotonic
from typing import Optional

from app.core.errors import DataUnavailableError

_deadline: ContextVar[Optional[float]] = ContextVar("execution_deadline", default=None)


class ExecutionDeadlineExceeded(DataUnavailableError):
    code = "assistant_timeout"

    def __init__(self):
        super().__init__("This request timed out. Retry or use a manual tool.")


def remaining_seconds() -> Optional[float]:
    deadline = _deadline.get()
    if deadline is None:
        return None
    remaining = deadline - monotonic()
    if remaining <= 0:
        raise ExecutionDeadlineExceeded()
    return remaining


@contextmanager
def execution_budget(seconds: float):
    token = _deadline.set(monotonic() + seconds)
    try:
        yield
    finally:
        _deadline.reset(token)
