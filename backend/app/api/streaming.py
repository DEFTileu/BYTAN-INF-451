"""Synchronous SSE iteration with deterministic cleanup on disconnect."""

import asyncio
from threading import Event

import anyio
from fastapi.responses import StreamingResponse
from starlette.requests import ClientDisconnect


class ClosingStreamingResponse(StreamingResponse):
    def __init__(self, stream, first, *, cancelled: Event, **kwargs):
        self.stream = stream
        self.first = first
        self.cancelled = cancelled
        super().__init__(content=(), **kwargs)

    async def _run_sync(self, func):
        # A direct asyncio Task.cancel bypasses AnyIO's thread cancellation shield.
        # Keep the worker in a separate task and wait for it even under repeated cancels.
        worker = asyncio.create_task(anyio.to_thread.run_sync(func))
        cancellation = None
        with anyio.CancelScope(shield=True):
            while not worker.done():
                try:
                    await asyncio.shield(worker)
                except asyncio.CancelledError as error:
                    self.cancelled.set()
                    cancellation = error
                except BaseException:
                    break
            if cancellation is not None:
                if not worker.cancelled():
                    worker.exception()
                raise cancellation
            return worker.result()

    async def listen_for_disconnect(self, receive):
        await super().listen_for_disconnect(receive)
        self.cancelled.set()

    async def __call__(self, scope, receive, send):
        # Listen even for ASGI 2.4: a blocked synchronous step cannot observe a failed send.
        errors = []
        try:
            async with anyio.create_task_group() as group:

                async def stream():
                    try:
                        await self.stream_response(send)
                    except Exception as error:
                        errors.append(error)
                    finally:
                        group.cancel_scope.cancel()

                async def disconnect():
                    await self.listen_for_disconnect(receive)
                    group.cancel_scope.cancel()

                group.start_soon(stream)
                try:
                    await disconnect()
                except BaseException:
                    self.cancelled.set()
                    raise
        except OSError as error:
            raise ClientDisconnect() from error
        if errors:
            error = errors[0]
            if isinstance(error, OSError):
                raise ClientDisconnect() from error
            raise error
        if self.background is not None:
            await self.background()

    async def stream_response(self, send):
        def next_chunk():
            return next(self.stream, None)

        try:
            await send(
                {
                    "type": "http.response.start",
                    "status": self.status_code,
                    "headers": self.raw_headers,
                }
            )
            chunk = self.first
            while chunk is not None:
                await send(
                    {
                        "type": "http.response.body",
                        "body": chunk.encode(self.charset),
                        "more_body": True,
                    }
                )
                chunk = await self._run_sync(next_chunk)
            await send({"type": "http.response.body", "body": b"", "more_body": False})
        except BaseException:
            self.cancelled.set()
            raise
        finally:
            await self._run_sync(self.stream.close)
