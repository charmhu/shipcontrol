import unittest

from motor import Motor
from worker import decode_message


class MotorTests(unittest.TestCase):
    def setUp(self):
        self.now = 0.0
        self.motor = Motor(lambda: self.now)
        self.motor.hello({"protocol_version": 1, "environment": "demo", "hub_session": "test"})
        self.sequence = 0
        self.command("mode.apply", {"ship": 0}, mode_epoch=1)

    def envelope(self, action, payload=None, **overrides):
        self.sequence += 1
        state = self.motor.snapshot()
        return {
            "protocol_version": 1, "type": action, "hub_session": "test",
            "motor_session": state["motor_session"], "link_id": state["link_id"],
            "command_id": f"command-{self.sequence}", "seq": self.sequence,
            "mode_epoch": state["mode_epoch"], "control_generation": state["control_generation"],
            "lease_id": state["lease_id"], "valid_for_ms": 100,
            "payload": payload or {}, **overrides,
        }

    def command(self, action, payload=None, **overrides):
        return self.motor.handle(self.envelope(action, payload, **overrides))

    def test_follow_and_takeover_rejects_delayed_target(self):
        self.assertEqual(self.command("control.arm")["status"], "applied")
        target = {"targets": [{"axis_id": "rudder", "target_deg": 12}]}
        self.assertEqual(self.command("target.set", target)["status"], "applied")
        delayed = self.envelope("target.set", target)
        self.now += 0.1
        self.motor.tick()
        self.assertAlmostEqual(self.motor.axes["rudder"]["actual_deg"], 3)
        self.command("demo.takeover")
        delayed["seq"] = self.sequence + 1
        self.assertEqual(self.motor.handle(delayed)["reason"], "CONTROL_REVOKED")
        self.assertIsNone(self.motor.axes["rudder"]["target_deg"])

    def test_expired_lease_cannot_be_revived(self):
        self.command("control.arm")
        renewal = self.envelope("lease.renew", {"challenge": self.motor.challenge})
        self.now += 0.81
        result = self.motor.handle(renewal)
        self.assertEqual(result["status"], "rejected")
        self.assertEqual(self.motor.reason, "LEASE_EXPIRED")
        self.assertIsNone(self.motor.lease_id)

    def test_repeated_command_is_not_executed_twice(self):
        message = self.envelope("control.arm")
        result = self.motor.handle(message)
        generation = self.motor.generation
        self.assertEqual(self.motor.handle(message), result)
        self.assertEqual(self.motor.generation, generation)
        message["payload"] = {"changed": True}
        self.assertEqual(self.motor.handle(message)["reason"], "DUPLICATE_CONFLICT")

    def test_targets_validate_atomically(self):
        self.command("control.arm")
        result = self.command("target.set", {"targets": [
            {"axis_id": "rudder", "target_deg": 5},
            {"axis_id": "azimuth_1.horizontal", "target_deg": 10},
        ]})
        self.assertEqual(result["reason"], "AXIS_INACTIVE")
        self.assertIsNone(self.motor.axes["rudder"]["target_deg"])

    def test_mode_change_revokes_and_invalid_ship_does_not_change_mode(self):
        self.command("control.arm")
        self.command("mode.apply", {"ship": 1}, mode_epoch=2)
        self.assertIsNone(self.motor.lease_id)
        self.assertEqual(self.motor.snapshot()["active_groups"], ["azimuth_1", "azimuth_2", "thruster"])
        self.assertEqual(self.command("mode.apply", {"ship": True}, mode_epoch=3)["reason"], "INVALID_SHIP")
        self.assertEqual(self.motor.ship, 1)

    def test_disconnect_and_new_session_invalidate_old_commands(self):
        old = self.envelope("control.arm")
        self.motor.disconnect()
        self.motor.hello({"protocol_version": 1, "environment": "demo", "hub_session": "next"})
        self.assertEqual(self.motor.handle(old)["reason"], "SESSION_MISMATCH")
        self.assertEqual(self.motor.control_mode, "NOT_READY")

    def test_fault_requires_clear_and_explicit_reset(self):
        self.command("demo.fault", {"axis_id": "rudder", "enabled": True})
        self.assertEqual(self.command("fault.reset")["reason"], "FEEDBACK_STALE")
        self.command("demo.fault", {"axis_id": "rudder", "enabled": False})
        self.assertEqual(self.command("control.arm")["reason"], "DRIVER_FAULT")
        self.command("fault.reset")
        self.assertEqual(self.motor.control_mode, "MANUAL")
        self.assertIsNone(self.motor.lease_id)

    def test_loop_overrun_and_stale_challenge(self):
        self.command("control.arm")
        old_challenge = self.motor.challenge
        self.command("lease.renew", {"challenge": old_challenge})
        self.assertEqual(self.command("lease.renew", {"challenge": old_challenge})["reason"], "STALE_COMMAND")
        self.now += 0.26
        self.motor.tick()
        self.assertEqual(self.motor.reason, "LOOP_OVERRUN")

    def test_wire_parser_rejects_malformed_frames(self):
        self.assertEqual(decode_message(b'{"type":"hello"}\n'), {"type": "hello"})
        for raw in [b'[]\n', b'{"x":NaN}\n', b'{"x":1,"x":2}\n',
                    b'{}', b'\xff\n', b' ' * 16385 + b'\n']:
            with self.subTest(raw=raw[:30]), self.assertRaises((ValueError, UnicodeError)):
                decode_message(raw)


if __name__ == "__main__":
    unittest.main()