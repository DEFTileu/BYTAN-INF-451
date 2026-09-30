"""What the reader needs from a portal session."""

from __future__ import annotations

from typing import Mapping, Protocol


class PortalTransport(Protocol):
    """Both calls hit ``/index.php`` and return BOM-stripped text.

    A transport failure raises ``DataUnavailableError``.
    """

    def get(self, params: Mapping[str, str]) -> str: ...

    def post(self, data: Mapping[str, str]) -> str: ...
