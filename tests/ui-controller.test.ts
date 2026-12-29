import test from 'node:test';
import assert from 'node:assert/strict';
import { Controller, type Snapshot } from '../ui/controller.js';

function fixture() {
  let time = 0;
  const calls: string[] = [];
  const state: Snapshot = { hub_session: '00000000-0000-0000-0000-000000000001', state_revision: 1,
    environment: 'demo', motor_connected: true, mqtt_connected: true,
    capabilities: { physical_motors: false, external_udp: false, ota: false, screen_blank: false },
    devices: [], configuration: { version: 1, revision: 0, language: 'CHN', theme: 'dark', roles: {} },
    simulated_output: {}, last_screen_command: null, mqtt_rejections: 0, last_mqtt_rejection: null,
    motor: { environment: 'demo', driver: 'simulated', motor_session: 'motor', hub_session: 'hub', link_id: 'link',
      state_revision: 1, mode_epoch: 1, control_generation: 1, ship: 0, active_groups: ['rudder'],
      control_mode: 'MANUAL', lease_id: null, lease_remaining_ms: 0, challenge: 'challenge', reason: null,
      axes: { rudder: { actual_deg: 0, target_deg: null, fault: false, quality: 'simulated', settled: false } } } };
  const controller = new Controller(async (route, method, body: any) => {
    if (route.endsWith('/state')) return structuredClone(state);
    calls.push(body.type);
    if (body.type === 'control.arm') {
      state.motor!.control_generation++;
      state.motor!.control_mode = 'ARMING';
      state.motor!.lease_id = 'lease';
    } else if (body.type === 'target.set') state.motor!.control_mode = 'AUTO';
    else if (body.type === 'control.release') {
      state.motor!.control_mode = 'MANUAL';
      state.motor!.lease_id = null;
      state.motor!.control_generation++;
    }
    state.state_revision++;
    state.motor!.state_revision++;
    return { status: 'applied' };
  }, () => {}, () => {}, () => time);
  return { controller, state, calls, advance: (amount: number) => { time += amount; } };
}

test('UI only renews its own lease and never adopts another client AUTO', async () => {
  const { controller, state, calls } = fixture();
  await controller.poll();
  await controller.follow([{ axis_id: 'rudder', target_deg: 10 }]);
  await controller.poll();
  assert.deepEqual(calls, ['control.arm', 'target.set', 'lease.renew']);
  state.motor!.control_generation++;
  state.motor!.lease_id = 'another-client';
  state.state_revision++;
  await controller.poll();
  await controller.poll();
  await controller.suspend();
  assert.equal(controller.owned, null);
  assert.equal(calls.length, 3);
});

test('UI backgrounding releases owned control and does not rearm on return', async () => {
  const { controller, calls } = fixture();
  await controller.poll();
  await controller.follow([{ axis_id: 'rudder', target_deg: 10 }]);
  await controller.poll(false);
  await controller.poll(true);
  assert.deepEqual(calls, ['control.arm', 'target.set', 'control.release']);
  assert.equal(controller.owned, null);
});

test('UI refuses stale feedback even while HTTP polling succeeds', async () => {
  const { controller, advance, calls } = fixture();
  await controller.poll();
  advance(700);
  await controller.poll();
  assert.equal(controller.fresh, false);
  await assert.rejects(controller.follow([{ axis_id: 'rudder', target_deg: 10 }]), /NOT_READY/);
  assert.deepEqual(calls, []);
});

test('UI focus loss during arming cannot send a delayed target', async () => {
  const { controller, calls } = fixture();
  await controller.poll();
  const following = controller.follow([{ axis_id: 'rudder', target_deg: 10 }]);
  await controller.suspend();
  await assert.rejects(following, /CONTROL_REVOKED/);
  assert.deepEqual(calls, ['control.arm', 'control.release']);
});