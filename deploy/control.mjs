import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const directory = path.resolve(process.env.HUB_DATA_DIR ?? fileURLToPath(new URL('../runtime/', import.meta.url)));
const token = process.env.HUB_API_TOKEN ?? (await readFile(path.join(directory, 'api-token'), 'utf8')).trim();
const connection = JSON.parse(await readFile(path.join(directory, 'connection.json'), 'utf8'));
const base = connection.url;
const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };

async function request(route, body) {
  const response = await fetch(base + route, { headers, method: body === undefined ? 'GET' : 'POST',
    body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(2000) });
  const value = await response.json();
  if (!response.ok) throw new Error(value.reason ?? value.error ?? `HTTP ${response.status}`);
  return value;
}

async function command(type, payload = {}) {
  const state = await request('/api/v1/state');
  if (state.environment !== 'demo') throw new Error('This client supports demo only');
  return request('/api/v1/commands', { command_id: randomUUID(), hub_session: state.hub_session,
    mode_epoch: state.motor?.mode_epoch ?? -1, control_generation: state.motor?.control_generation ?? 0, type, payload });
}

const [action = 'state', first, second] = process.argv.slice(2);
if (action === 'follow') {
  const angle = Number(second);
  if (!first || second === undefined || !Number.isFinite(angle)) throw new Error('Usage: follow AXIS ANGLE');
  await command('control.arm');
  try { await command('target.set', { targets: [{ axis_id: first, target_deg: angle }] }); }
  catch (error) { await command('control.release'); throw error; }
  console.log('SIMULATED motion only. Ctrl+C releases control. Another terminal can run takeover.');
  let busy = false;
  let stopping = false;
  let displayAt = 0;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    clearInterval(timer);
    try { await command('control.release'); } catch { process.exitCode = 1; }
  };
  const timer = setInterval(async () => {
    if (busy || stopping) return;
    busy = true;
    try {
      const state = await request('/api/v1/state');
      if (state.motor?.control_mode !== 'AUTO') {
        console.log(`Control ended: ${state.motor?.reason ?? 'MOTOR_OFFLINE'}`);
        stopping = true;
        clearInterval(timer);
        return;
      }
      await request('/api/v1/commands', { command_id: randomUUID(), hub_session: state.hub_session,
        mode_epoch: state.motor.mode_epoch, control_generation: state.motor.control_generation,
        type: 'lease.renew', payload: { challenge: state.motor.challenge } });
      if (Date.now() - displayAt > 1000) {
        console.log(JSON.stringify({ axis: first, ...state.motor.axes[first] }));
        displayAt = Date.now();
      }
    } catch (error) { console.error(error.message); await stop(); }
    finally { busy = false; }
  }, 100);
  process.on('SIGINT', () => { void stop(); });
  process.on('SIGTERM', () => { void stop(); });
} else {
  let value;
  if (action === 'state') value = await request('/api/v1/state');
  else if (action === 'ship') value = await command('mode.apply', { ship: first });
  else if (action === 'assign') value = await command('screen.assign', { device_id: first, role: second });
  else if (action === 'identify') value = await command('screen.identify', { device_id: first });
  else if (action === 'start') value = await command('system.start');
  else if (action === 'release') value = await command('control.release');
  else if (action === 'takeover') value = await command('demo.takeover');
  else if (action === 'reset') value = await command('fault.reset');
  else if (action === 'fault' && ['on', 'off'].includes(second)) value = await command('demo.fault', { axis_id: first, enabled: second === 'on' });
  else throw new Error('Commands: state, ship 0|1|2, assign ID ROLE, identify ID, start, follow AXIS ANGLE, release, takeover, fault AXIS on|off, reset');
  console.log(JSON.stringify(value, null, 2));
}