import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { MotorClient } from '../service/motor-client.js';

test('real Python process: handshake, mode, motion, takeover and stale generation', async () => {
  const motor = new MotorClient({ root: path.resolve('.') });
  try {
    await motor.start();
    assert.equal(motor.state?.driver, 'simulated');
    assert.equal(motor.state?.control_mode, 'NOT_READY');
    const mode = await motor.command('mode.apply', { ship: 0 }, { mode_epoch: 1, control_generation: 0 });
    assert.equal(mode.status, 'applied');
    assert.equal((await motor.command('control.arm')).status, 'applied');
    const expected = { mode_epoch: motor.state!.mode_epoch,
      control_generation: motor.state!.control_generation };
    const target = { targets: [{ axis_id: 'rudder', target_deg: 10 }] };
    assert.equal((await motor.command('target.set', target, expected)).status, 'applied');
    assert.equal(motor.state?.control_mode, 'AUTO');
    assert.equal((await motor.command('demo.takeover')).status, 'applied');
    assert.equal((await motor.command('target.set', target, expected)).reason, 'CONTROL_REVOKED');
    assert.equal(motor.state?.axes.rudder?.target_deg, null);
  } finally { await motor.close(); }
});

test('mode changes cover all three profiles and reject an inactive axis', async () => {
  const motor = new MotorClient({ root: path.resolve('.') });
  try {
    await motor.start();
    for (const ship of [0, 1, 2]) {
      const ack = await motor.command('mode.apply', { ship },
        { mode_epoch: ship + 1, control_generation: motor.state!.control_generation });
      assert.equal(ack.status, 'applied');
      assert.equal(ack.state.ship, ship);
    }
    await motor.command('control.arm');
    const ack = await motor.command('target.set', {
      targets: [{ axis_id: 'azimuth_1.horizontal', target_deg: 20 }],
    });
    assert.equal(ack.reason, 'AXIS_INACTIVE');
  } finally { await motor.close(); }
});

test('release bypasses a full target queue and queued targets cannot restore AUTO', async () => {
  const motor = new MotorClient({ root: path.resolve('.') });
  try {
    await motor.start();
    await motor.command('mode.apply', { ship: 0 }, { mode_epoch: 1, control_generation: 0 });
    await motor.command('control.arm');
    const targets = Array.from({ length: 32 }, () => motor.command('target.set', {
      targets: [{ axis_id: 'rudder', target_deg: 10 }],
    }));
    const results = Promise.allSettled(targets);
    assert.equal((await motor.command('control.release')).status, 'applied');
    await results;
    assert.equal(motor.state?.control_mode, 'MANUAL');
    assert.equal(motor.state?.axes.rudder?.target_deg, null);
  } finally { await motor.close(); }
});

test('missing Python executable fails without hanging cleanup', { timeout: 5000 }, async () => {
  const motor = new MotorClient({ root: path.resolve('.'), python: path.resolve('missing-python-executable') });
  await assert.rejects(() => motor.start(), /ENOENT/);
  await motor.close();
});