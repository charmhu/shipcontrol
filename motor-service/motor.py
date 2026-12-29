from __future__ import annotations

import copy
import json
import math
import time
import uuid
from collections import OrderedDict
from collections.abc import Callable
from typing import Any


GROUPS = {
    0: ("rudder", "telegraph", "thruster"),
    1: ("azimuth_1", "azimuth_2", "thruster"),
    2: ("rudder", "telegraph"),
}
AXES = {
    "rudder": ("rudder", -35.0, 35.0),
    "telegraph.left": ("telegraph", -90.0, 90.0),
    "telegraph.right": ("telegraph", -90.0, 90.0),
    "thruster.axis_a": ("thruster", -90.0, 90.0),
    "thruster.axis_b": ("thruster", -90.0, 90.0),
    "azimuth_1.horizontal": ("azimuth_1", -180.0, 180.0),
    "azimuth_1.lever": ("azimuth_1", -90.0, 90.0),
    "azimuth_2.horizontal": ("azimuth_2", -180.0, 180.0),
    "azimuth_2.lever": ("azimuth_2", -90.0, 90.0),
}


class Rejected(Exception):
    pass


class Motor:
    def __init__(self, clock: Callable[[], float] = time.monotonic) -> None:
        self.clock = clock
        self.motor_session = str(uuid.uuid4())
        self.hub_session = ""
        self.link_id = ""
        self.ship: int | None = None
        self.mode_epoch = -1
        self.generation = 0
        self.revision = 0
        self.control_mode = "NOT_READY"
        self.reason: str | None = None
        self.lease_id: str | None = None
        self.deadline = 0.0
        self.challenge: str | None = None
        self.challenge_deadline = 0.0
        self.last_tick = clock()
        self.seq = 0
        self.cache: OrderedDict[str, tuple[str, dict[str, Any]]] = OrderedDict()
        self.axes = {
            name: {"actual_deg": 0.0, "target_deg": None, "fault": False}
            for name in AXES
        }

    def revoke(self, reason: str, fault: bool = False) -> None:
        self.generation += 1
        self.lease_id = None
        self.challenge = None
        self.deadline = 0.0
        for axis in self.axes.values():
            axis["target_deg"] = None
        self.reason = reason
        if fault or self.control_mode == "FAULT":
            self.control_mode = "FAULT"
        else:
            self.control_mode = "MANUAL" if self.ship is not None else "NOT_READY"
        self.revision += 1

    def disconnect(self) -> None:
        self.revoke("LINK_LOST")
        self.hub_session = ""
        self.link_id = ""

    def tick(self) -> None:
        now = self.clock()
        elapsed = max(0.0, now - self.last_tick)
        self.last_tick = now
        if self.lease_id and now >= self.deadline:
            self.revoke("LEASE_EXPIRED", fault=True)
        elif self.lease_id and elapsed > 0.25:
            self.revoke("LOOP_OVERRUN", fault=True)
        if self.control_mode == "AUTO":
            for axis in self.axes.values():
                target = axis["target_deg"]
                if target is not None and not axis["fault"]:
                    delta = target - axis["actual_deg"]
                    axis["actual_deg"] += max(-30.0 * elapsed, min(30.0 * elapsed, delta))
        self.revision += 1

    def snapshot(self) -> dict[str, Any]:
        now = self.clock()
        return {
            "environment": "demo",
            "driver": "simulated",
            "motor_session": self.motor_session,
            "hub_session": self.hub_session,
            "link_id": self.link_id,
            "state_revision": self.revision,
            "ship": self.ship,
            "mode_epoch": self.mode_epoch,
            "control_generation": self.generation,
            "control_mode": self.control_mode,
            "reason": self.reason,
            "active_groups": list(GROUPS.get(self.ship, ())),
            "lease_id": self.lease_id,
            "lease_remaining_ms": max(0, int((self.deadline - now) * 1000)),
            "challenge": self.challenge,
            "axes": {
                name: {
                    **axis,
                    "quality": "invalid" if axis["fault"] else "simulated",
                    "settled": axis["target_deg"] is not None
                    and abs(axis["actual_deg"] - axis["target_deg"]) < 0.1,
                }
                for name, axis in self.axes.items()
            },
        }

    def hello(self, message: dict[str, Any]) -> dict[str, Any]:
        session = message.get("hub_session")
        if message.get("protocol_version") != 1 or message.get("environment") != "demo":
            raise Rejected("PROTOCOL_MISMATCH")
        if not isinstance(session, str) or not 1 <= len(session) <= 128:
            raise Rejected("SESSION_MISMATCH")
        self.revoke("NEW_SESSION")
        self.hub_session = session
        self.link_id = str(uuid.uuid4())
        self.ship = None
        self.mode_epoch = -1
        if self.control_mode != "FAULT":
            self.control_mode = "NOT_READY"
        self.cache.clear()
        self.seq = 0
        return {"type": "hello_ack", "protocol_version": 1, "state": self.snapshot()}

    def challenge_next(self) -> None:
        self.challenge = str(uuid.uuid4())
        self.challenge_deadline = self.clock() + 0.3

    def handle(self, message: dict[str, Any]) -> dict[str, Any]:
        self.tick()
        command_id = message.get("command_id")
        try:
            if not isinstance(command_id, str) or not 1 <= len(command_id) <= 128:
                raise Rejected("INVALID_COMMAND")
            if (
                message.get("protocol_version") != 1
                or not self.link_id
                or message.get("hub_session") != self.hub_session
                or message.get("motor_session") != self.motor_session
                or message.get("link_id") != self.link_id
            ):
                raise Rejected("SESSION_MISMATCH")
            fingerprint = json.dumps(message, sort_keys=True, allow_nan=False)
            if command_id in self.cache:
                previous, result = self.cache[command_id]
                if previous != fingerprint:
                    raise Rejected("DUPLICATE_CONFLICT")
                return copy.deepcopy(result)
            sequence = message.get("seq")
            if type(sequence) is not int or sequence <= self.seq or sequence > 2**53 - 1:
                raise Rejected("STALE_COMMAND")
            self.seq = sequence
            try:
                self.apply(message)
                result = self.ack(command_id, "applied", None)
            except Rejected as error:
                result = self.ack(command_id, "rejected", str(error))
            self.cache[command_id] = (fingerprint, copy.deepcopy(result))
            if len(self.cache) > 256:
                self.cache.popitem(last=False)
            return result
        except (ValueError, TypeError):
            return self.ack(command_id, "rejected", "INVALID_COMMAND")
        except Rejected as error:
            return self.ack(command_id, "rejected", str(error))

    def ack(self, command_id: Any, status: str, reason: str | None) -> dict[str, Any]:
        return {"type": "ack", "command_id": command_id, "status": status,
                "reason": reason, "state": self.snapshot()}

    def apply(self, message: dict[str, Any]) -> None:
        action = message.get("type")
        payload = message.get("payload", {})
        if not isinstance(payload, dict):
            raise Rejected("INVALID_COMMAND")
        if action == "control.release":
            self.revoke("RELEASED")
            return
        if action == "mode.apply":
            ship = payload.get("ship")
            epoch = message.get("mode_epoch")
            if type(ship) is not int or ship not in GROUPS:
                raise Rejected("INVALID_SHIP")
            if type(epoch) is not int or epoch <= self.mode_epoch:
                raise Rejected("MODE_MISMATCH")
            self.revoke("MODE_CHANGED")
            self.ship = ship
            self.mode_epoch = epoch
            if self.control_mode != "FAULT":
                self.control_mode = "MANUAL"
            return
        if message.get("mode_epoch") != self.mode_epoch or self.ship is None:
            raise Rejected("MODE_MISMATCH")
        if message.get("control_generation") != self.generation:
            raise Rejected("CONTROL_REVOKED")
        if action == "demo.fault":
            axis_id = payload.get("axis_id")
            enabled = payload.get("enabled")
            if axis_id not in self.axes or type(enabled) is not bool:
                raise Rejected("INVALID_COMMAND")
            self.axes[axis_id]["fault"] = enabled
            if enabled:
                self.revoke("FEEDBACK_STALE", fault=True)
            return
        if action == "fault.reset":
            if any(axis["fault"] for axis in self.axes.values()):
                raise Rejected("FEEDBACK_STALE")
            if self.control_mode != "FAULT":
                raise Rejected("NOT_READY")
            self.control_mode = "MANUAL"
            self.revoke("FAULT_RESET")
            return
        if action == "demo.takeover":
            if self.control_mode != "AUTO":
                raise Rejected("NOT_READY")
            self.revoke("MANUAL_TAKEOVER")
            return
        if self.control_mode == "FAULT":
            raise Rejected("DRIVER_FAULT")
        if action == "control.arm":
            if self.control_mode != "MANUAL":
                raise Rejected("NOT_READY")
            self.generation += 1
            self.lease_id = str(uuid.uuid4())
            self.deadline = self.clock() + 0.8
            self.challenge_next()
            self.control_mode = "ARMING"
            self.reason = None
            return
        if not self.lease_id or message.get("lease_id") != self.lease_id:
            raise Rejected("LEASE_EXPIRED")
        if action == "lease.renew":
            if payload.get("challenge") != self.challenge or self.clock() >= self.challenge_deadline:
                raise Rejected("STALE_COMMAND")
            self.deadline = self.clock() + 0.8
            self.challenge_next()
            return
        if action != "target.set":
            raise Rejected("UNKNOWN_COMMAND")
        validity = message.get("valid_for_ms")
        if type(validity) is not int or not 1 <= validity <= 1000:
            raise Rejected("INVALID_COMMAND")
        targets = payload.get("targets")
        if not isinstance(targets, list) or not 1 <= len(targets) <= len(AXES):
            raise Rejected("INVALID_COMMAND")
        values: dict[str, float] = {}
        for target in targets:
            if not isinstance(target, dict):
                raise Rejected("INVALID_COMMAND")
            axis_id, angle = target.get("axis_id"), target.get("target_deg")
            if not isinstance(axis_id, str) or axis_id not in AXES or axis_id in values:
                raise Rejected("INVALID_COMMAND")
            group, minimum, maximum = AXES[axis_id]
            if group not in GROUPS[self.ship]:
                raise Rejected("AXIS_INACTIVE")
            if type(angle) not in (int, float) or not math.isfinite(angle) or not minimum <= angle <= maximum:
                raise Rejected("OUT_OF_RANGE")
            values[axis_id] = float(angle)
        for axis_id, angle in values.items():
            self.axes[axis_id]["target_deg"] = angle
        self.control_mode = "AUTO"
