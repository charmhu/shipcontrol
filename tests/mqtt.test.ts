import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { connectAsync, type MqttClient } from 'mqtt';
import { startDemoBroker } from '../service/demo-broker.js';
import { Screens } from '../service/screens.js';
import type { MotorState } from '../service/motor-client.js';

async function until(check: () => boolean, timeout = 4000): Promise<void> {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeout) throw new Error('Condition timed out');
    await new Promise(resolve => setTimeout(resolve, 10));
  }
}

test('real MQTT broker: boot, all display fields, commands, role guards and reconnect', async () => {
  const hubPassword = randomBytes(24).toString('hex');
  const screenPassword = randomBytes(24).toString('hex');
  const broker = await startDemoBroker({ hubPassword, screenPassword });
  const clients: MqttClient[] = [];
  let motor = { ship: 0, mode_epoch: 1, active_groups: ['rudder', 'telegraph', 'thruster'],
    axes: { rudder: { actual_deg: 3, fault: false } } } as unknown as MotorState;
  const received: object[] = [];
  const screens = new Screens({ url: broker.url, username: 'hub', password: hubPassword,
    session: 'mqtt-test', config: { language: 'CHN', theme: 'dark',
      roles: { 'T10-000001': 'log_sounder', 'R4-000001': 'rudder' } },
    getMotor: () => motor, command: (_id, value) => received.push(value), save: () => {}, startupTimeoutMs: 2000 });
  try {
    await screens.start();
    await until(() => screens.connected);
    const messages = new Map<string, { text: string; retained: boolean }>();
    for (const [id, size, role] of [['T10-000001', '10.1', 'log_sounder'], ['R4-000001', '4', 'rudder']]) {
      const client = await connectAsync(broker.url, { clientId: id!, username: id!, password: screenPassword,
        protocolVersion: 4, reconnectPeriod: 0, clean: true });
      clients.push(client);
      client.on('message', (topic, body, packet) => messages.set(topic, { text: body.toString(), retained: packet.retain }));
      await client.subscribeAsync(['ship/state', 'ship/lang', 'ship/theme', 'system/state', 'screen/+/config', `screen/${id}/identify`]);
      await client.publishAsync(`screen/${id}/status`, JSON.stringify({ online: true, size, role,
        ip: '127.0.0.1', fw: 'test', step: 5, ready: true, setup: false }), { qos: 1, retain: true });
    }
    await until(() => messages.get('system/state')?.text.includes('running') ?? false);
    assert.equal(messages.get('system/state')?.retained, false);
    assert.equal(messages.get('ship/lang')?.text, 'CHN');
    await until(() => messages.has('ship/state'));
    const state = JSON.parse(messages.get('ship/state')!.text);
    for (const field of ['WD', 'LRPM', 'RPM', 'SPD', 'WS', 'ROT', 'RUD', 'WH', 'DL', 'ES']) assert.ok(field in state);
    await clients[0]!.publishAsync('screen/T10-000001/cmd', '{"id":"5","DL":"0,1","ES":"0,-1.80"}', { qos: 1 });
    await until(() => received.length === 1);
    assert.deepEqual(received[0], { id: '5', DL: '0,1', ES: '0,-1.80' });
    await clients[1]!.publishAsync('screen/R4-000001/cmd', '{"id":"1","D":"FU,0"}', { qos: 1 });
    await until(() => screens.lastRejection === 'DISPLAY_ONLY');
    await clients[0]!.publishAsync('screen/T10-000001/cmd', '{"id":"2","LC":"1","RC":"1"}', { qos: 1 });
    await until(() => screens.lastRejection === 'ROLE_MISMATCH');
    assert.throws(() => screens.assign('T10-000002', 'log_sounder'), /ROLE_OCCUPIED/);
    screens.assign('R4-000002', 'rudder');
    motor = { ...motor, ship: 1 };
    await clients[0]!.publishAsync('screen/T10-000001/cmd', '{"id":"5","DL":"0,1","ES":"0,-1.80"}', { qos: 1 });
    await until(() => screens.lastRejection === 'SCREEN_DISABLED');
    screens.identify('R4-000001');
    await until(() => messages.has('screen/R4-000001/identify'));
    assert.equal(received.length, 1);
    await screens.close();
    const again = new Screens({ ...screens.options, session: 'new-hub-session' });
    try {
      await again.start();
      await until(() => again.devices.size >= 2);
      assert.equal(again.devices.get('T10-000001')?.online, null);
      assert.equal(again.devices.get('T10-000001')?.ready, false);
    } finally { await again.close(); }
  } finally {
    for (const client of clients) await client.endAsync(true);
    await screens.close();
    await broker.close();
  }
});

test('demo refuses a non-loopback broker', async () => {
  const screens = new Screens({ url: 'mqtt://192.168.1.100:1883', username: 'hub', password: 'unused', session: 'test',
    config: { language: 'Eng', theme: 'dark', roles: {} }, getMotor: () => null, command: () => {}, save: () => {} });
  await assert.rejects(() => screens.start(), /LOOPBACK/);
});

test('configuration write failure rolls back role and appearance', () => {
  const screens = new Screens({ url: 'mqtt://127.0.0.1:1883', username: 'hub', password: 'unused', session: 'test',
    config: { language: 'Eng', theme: 'dark', roles: {} }, getMotor: () => null, command: () => {},
    save: () => { throw new Error('DISK_FAILURE'); } });
  assert.throws(() => screens.assign('T10-000001', 'steering'), /DISK_FAILURE/);
  assert.deepEqual(screens.options.config.roles, {});
  assert.throws(() => screens.appearance('CHN', 'light'), /DISK_FAILURE/);
  assert.equal(screens.options.config.language, 'Eng');
  assert.equal(screens.options.config.theme, 'dark');
});

test('broker restart reconnects gateway and screen, then fresh status restores readiness', async () => {
  const hubPassword = randomBytes(24).toString('hex');
  const screenPassword = randomBytes(24).toString('hex');
  let broker = await startDemoBroker({ hubPassword, screenPassword });
  const port = Number(new URL(broker.url).port);
  const screens = new Screens({ url: broker.url, username: 'hub', password: hubPassword, session: 'restart-test',
    config: { language: 'CHN', theme: 'dark', roles: { 'R4-000001': 'rudder' } }, getMotor: () => null,
    command: () => {}, save: () => {} });
  let client: MqttClient | undefined;
  try {
    await screens.start();
    client = await connectAsync(broker.url, { username: 'R4-000001', clientId: 'R4-000001', password: screenPassword,
      reconnectPeriod: 100, connectTimeout: 500, protocolVersion: 4, clean: true });
    client.on('error', () => {});
    const report = () => client!.publishAsync('screen/R4-000001/status', JSON.stringify({ online: true, size: '4',
      role: 'rudder', ready: true, setup: false, step: 5, fw: 'test', ip: '127.0.0.1' }), { qos: 1, retain: true });
    await until(() => screens.connected);
    await report();
    await until(() => screens.devices.get('R4-000001')?.ready === true);
    await broker.close();
    await until(() => !screens.connected);
    assert.equal(screens.devices.get('R4-000001')?.online, null);
    broker = await startDemoBroker({ port, hubPassword, screenPassword });
    await until(() => screens.connected && client!.connected, 6000);
    await report();
    await until(() => screens.devices.get('R4-000001')?.ready === true);
  } finally {
    await client?.endAsync(true);
    await screens.close();
    await broker.close();
  }
});