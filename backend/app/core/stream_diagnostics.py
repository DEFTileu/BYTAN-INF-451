"""Privacy-safe server diagnostics for unexpected assistant stream failures.

The client receives a generic error plus a correlation id. The operator receives one log line
that names the failed operation, the exception class and the innermost code location, and the
same correlation id. The exception message is deliberately never logged: it can carry student
dialogue, transcript fragments, identifiers or provider detail.
"""

from __future__ import annotations

import logging
import os
import traceback
import uuid


def record_unexpected_failure(logger: logging.Logger, operation: str, error: BaseException) -> str:
    correlation_id = uuid.uuid4().hex
    frames = traceback.extract_tb(error.__traceback__)
    location = (
        f"{os.path.basename(frames[-1].filename)}:{frames[-1].name}:{frames[-1].lineno}"
        if frames
        else "unknown"
    )
    logger.error(
        "assistant_stream_failed correlation_id=%s operation=%s error_type=%s location=%s",
        correlation_id,
        operation,
        type(error).__name__,
        location,
    )
    return correlation_id
