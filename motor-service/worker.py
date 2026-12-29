from __future__ import annotations

import argparse
import asyncio
import contextlib
import hmac
import json
import os
import sys
from typing import Any

from motor import Motor, Rejected


MAX_FRAME = 16384


def reject_constant(value: str) -> None:
    raise ValueError(f"Invalid JSON constant: {value}")


def unique_object(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    result: dict[str, Any] = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("Duplicate JSON key")
        result[key] = value
    return result


def decode_message(raw: bytes) -> dict[str, Any]:
    if len(raw) > MAX_FRAME or not raw.endswith(b"\n"):
        raise ValueError("Invalid frame length or delimiter")
    value = json.loads(raw.decode("utf-8"), parse_constant=reject_constant,
                       object_pairs_hook=unique_object)
    if not isinstance(value, dict):
        raise ValueError("Expected an object")
    return value


class Worker:
    def __init__(self, token: str) -> None:
        self.token = token
        self.motor = Motor()
        self.active = False
        self.owner_ready = asyncio.Event()
        self.finished = asyncio.Event()

    async def send(self, writer: asyncio.StreamWriter, value: dict[str, Any]) -> None:
        if writer.transport.get_write_buffer_size() > MAX_FRAME * 4:
            raise ConnectionError("Slow client")
        writer.write((json.dumps(value, allow_nan=False, separators=(",", ":")) + "\n").encode())
        await asyncio.wait_for(writer.drain(), 0.2)

    async def tick(self) -> None:
        while True:
            self.motor.tick()
            await asyncio.sleep(0.01)

    async def telemetry(self, writer: asyncio.StreamWriter) -> None:
        while True:
            await asyncio.sleep(0.1)
            await self.send(writer, {"type": "state", "state": self.motor.snapshot()})

    async def client(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        owned = False
        telemetry: asyncio.Task[None] | None = None
        try:
            message = decode_message(await asyncio.wait_for(reader.readline(), 3))
            token = message.pop("auth_token", "")
            if not isinstance(token, str) or not hmac.compare_digest(token, self.token):
                raise Rejected("UNAUTHORIZED")
            if self.active or message.get("type") != "hello":
                raise Rejected("BUSY")
            response = self.motor.hello(message)
            self.active = owned = True
            self.owner_ready.set()
            await self.send(writer, response)
            telemetry = asyncio.create_task(self.telemetry(writer))
            telemetry.add_done_callback(lambda task: writer.close() if not task.cancelled() else None)
            while raw := await reader.readline():
                message = decode_message(raw)
                await self.send(writer, self.motor.handle(message))
                await asyncio.sleep(0)
        except (ValueError, UnicodeError, Rejected, ConnectionError, TimeoutError) as error:
            print(f"motor connection closed: {error}", file=sys.stderr)
        finally:
            if telemetry:
                telemetry.cancel()
                with contextlib.suppress(asyncio.CancelledError, ConnectionError, TimeoutError):
                    await telemetry
            if owned:
                self.motor.disconnect()
                self.active = False
                self.finished.set()
            writer.close()
            with contextlib.suppress(ConnectionError):
                await writer.wait_closed()


async def run() -> None:
    parser = argparse.ArgumentParser(description="Simulation only; no physical motor driver.")
    parser.add_argument("--port", type=int, default=0)
    parser.add_argument("--socket")
    args = parser.parse_args()
    token = os.environ.get("HUB_MOTOR_TOKEN", "")
    if len(token) < 32:
        raise ValueError("HUB_MOTOR_TOKEN must contain at least 32 characters")
    worker = Worker(token)
    if args.socket:
        if os.path.exists(args.socket):
            raise ValueError("Socket path already exists")
        server = await asyncio.start_unix_server(worker.client, path=args.socket, limit=MAX_FRAME)
        os.chmod(args.socket, 0o600)
        ready = {"event": "ready", "socket": args.socket, "environment": "demo"}
    else:
        server = await asyncio.start_server(worker.client, "127.0.0.1", args.port, limit=MAX_FRAME)
        ready = {"event": "ready", "port": server.sockets[0].getsockname()[1], "environment": "demo"}
    print(json.dumps(ready), flush=True)
    ticker = asyncio.create_task(worker.tick())
    try:
        async with server:
            await asyncio.wait_for(worker.owner_ready.wait(), 10)
            await worker.finished.wait()
    finally:
        ticker.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await ticker
        worker.motor.disconnect()
        if args.socket:
            with contextlib.suppress(FileNotFoundError):
                os.unlink(args.socket)


if __name__ == "__main__":
    try:
        asyncio.run(run())
    except KeyboardInterrupt:
        pass