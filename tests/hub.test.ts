import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { connectAsync } from 'mqtt';
import { WebSocket } from 'ws';
import { Hub } from '../service/hub.js';
import { startDemoBroker } from '../service/demo-broker.js';

test('authenticated API + Python + MQTT: full demo loop and persisted settings', async () => {
  const hubPassword = randomBytes(24).toString('hex');
  const screenPassword = randomBytes(24).toString('hex');
  const apiToken = randomBytes(32).toString('hex');
  const directory = await mkdtemp(path.join(tmpdir(), 'bridge-test-'));
  const broker = await startDemoBroker({ hubPassword, screenPassword });
  const hub = new Hub({ root: process.cwd(), dataDirectory: directory, apiToken,
    mqttUrl: broker.url, mqttUsername: 'hub', mqttPassword: hubPassword, startupTimeoutMs: 200 });
  let screen: Awaited<ReturnType<typeof connectAsync>> | undefined;
  let stream: WebSocket | undefined;
  try {
    await hub.start();
    const base = `http://127.0.0.1:${hub.port}`;
    const headers = { authorization: `Bearer ${apiToken}`, 'content-type': 'application/json' };
    const api = async (route: string, method = 'GET', body?: unknown) => {
      const response = await fetch(base + route, { headers, method, body: body === undefined ? undefined : JSON.stringify(body) });
      return { status: response.status, value: await response.json() as any };
    };
    const envelope = (type: string, payload = {}) => ({ command_id: randomUUID(), hub_session: hub.motor.session,
      mode_epoch: hub.motor.state!.mode_epoch, control_generation: hub.motor.state!.control_generation, type, payload });
    const page = await fetch(base + '/');
    assert.equal(page.status, 200);
    assert.match(await page.text(), /id="app"/);
    assert.match(page.headers.get('content-security-policy')!, /frame-ancestors 'none'/);
    assert.equal((await fetch(base + '/ui/%2e%2e/service/main.ts')).status, 401);
    assert.equal((await fetch(base + '/', { headers: { origin: 'https://untrusted.invalid' } })).status, 401);
    assert.equal((await fetch(base + '/api/v1/state')).status, 401);
    assert.equal((await fetch(base + '/api/v1/state', { headers: { ...headers, origin: 'https://untrusted.invalid' } })).status, 401);
    assert.equal((await api('/api/v1/commands', 'POST', envelope('mode.apply', { ship: 0 }))).status, 200);
    const arm = envelope('control.arm');
    assert.equal((await api('/api/v1/commands', 'POST', arm)).value.status, 'applied');
    const generation = hub.motor.state!.control_generation;
    assert.equal((await api('/api/v1/commands', 'POST', arm)).value.status, 'applied');
    assert.equal(hub.motor.state!.control_generation, generation);
    const reordered = Object.fromEntries(Object.entries(arm).reverse());
    assert.equal((await api('/api/v1/commands', 'POST', reordered)).value.status, 'applied');
    const target = envelope('target.set', { targets: [{ axis_id: 'rudder', target_deg: 15 }] });
    assert.equal((await api('/api/v1/commands', 'POST', target)).status, 200);
    assert.equal(hub.motor.state!.control_mode, 'AUTO');
    assert.equal((await api('/api/v1/commands', 'POST', envelope('demo.takeover'))).status, 200);
    assert.equal((await api('/api/v1/commands', 'POST', { ...target, command_id: randomUUID() })).value.reason, 'STALE_CONTROL_STATE');
    assert.equal((await api('/api/v1/commands', 'POST', { ...arm, payload: { changed: true } })).status, 400);
    assert.equal((await api('/api/v1/commands', 'POST', envelope('mode.apply', { ship: true }))).status, 400);
    assert.equal((await api('/api/v1/commands', 'POST', envelope('screen.assign', { device_id: 'T10-000001', role: 'log_sounder' }))).status, 200);
    const config = (await api('/api/v1/config')).value;
    assert.equal((await api('/api/v1/config', 'PUT', { expected_revision: config.revision, language: 'Eng', theme: 'light' })).status, 200);
    assert.equal((await api('/api/v1/config', 'PUT', { expected_revision: config.revision, language: 'CHN', theme: 'dark' })).status, 409);
    const saved = JSON.parse(await readFile(path.join(directory, 'config.json'), 'utf8'));
    assert.equal(saved.theme, 'light');
    assert.equal(saved.roles['T10-000001'], 'log_sounder');
    stream = new WebSocket(`ws://127.0.0.1:${hub.port}/api/v1/events`, { headers });
    const snapshot = await new Promise<any>((resolve, reject) => {
      stream!.once('message', data => resolve(JSON.parse(data.toString())));
      stream!.once('error', reject);
    });
    assert.equal(snapshot.type, 'snapshot');
    assert.equal(snapshot.state.capabilities.physical_motors, false);
    screen = await connectAsync(broker.url, { username: 'T10-000001', clientId: 'T10-000001', password: screenPassword,
      reconnectPeriod: 0, protocolVersion: 4, clean: true });
    await screen.publishAsync('screen/T10-000001/status', JSON.stringify({ online: true, size: '10.1', role: 'log_sounder',
      ready: true, setup: false, step: 5, fw: 'test', ip: '127.0.0.1' }), { qos: 1, retain: true });
    await api('/api/v1/commands', 'POST', envelope('system.start'));
    await screen.publishAsync('screen/T10-000001/cmd', '{"id":"5","DL":"0,1","ES":"0,-1.80"}', { qos: 1 });
    const deadline = Date.now() + 2000;
    while (!hub.state().simulated_output.DL && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal((await api('/api/v1/state')).value.simulated_output.DL, '0,1');
    assert.equal((await api('/api/v1/commands', 'POST', envelope('mode.apply', { ship: 1 }))).status, 200);
    assert.deepEqual((await api('/api/v1/state')).value.simulated_output, {});
    for (let index = 0; index < 1030; index++) await hub.submit(envelope('system.start'));
    assert.equal((await hub.submit(envelope('control.arm'))).reason, 'COMMAND_LIMIT_RESTART_REQUIRED');
    assert.equal((await hub.submit(envelope('control.release'))).status, 'applied');
  } finally {
    stream?.terminate();
    await screen?.endAsync(true);
    await hub.close();
    await broker.close();
    await rm(directory, { recursive: true, force: true });
  }
});