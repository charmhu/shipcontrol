import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Hub } from './hub.js';

const candidate = fileURLToPath(new URL('../', import.meta.url));
const root = existsSync(path.join(candidate, 'motor-service')) ? candidate : path.dirname(candidate);
const embedded = process.argv.includes('--demo-broker');
const allowed = new Set(['--demo-broker']);
if (process.argv.slice(2).some(argument => !allowed.has(argument)) ||
    (process.env.HUB_ENV && process.env.HUB_ENV !== 'demo')) {
  throw new Error('This release supports demo only. No physical motors or field UDP.');
}
const port = Number(process.env.HUB_PORT ?? '8787');
if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Invalid HUB_PORT');
const dataDirectory = path.resolve(process.env.HUB_DATA_DIR ?? path.join(root, 'runtime'));
mkdirSync(dataDirectory, { recursive: true, mode: 0o700 });
const apiToken = process.env.HUB_API_TOKEN ?? randomBytes(32).toString('hex');
let broker: { url: string; close: () => Promise<void> } | undefined;
let mqttPassword = process.env.HUB_MQTT_PASSWORD ?? '';
let mqttUrl = process.env.HUB_MQTT_URL ?? 'mqtt://127.0.0.1:1883';
if (embedded) {
  const { startDemoBroker } = await import('./demo-broker.js');
  mqttPassword = randomBytes(24).toString('hex');
  broker = await startDemoBroker({ hubPassword: mqttPassword, screenPassword: randomBytes(24).toString('hex') });
  mqttUrl = broker.url;
} else if (!mqttPassword) throw new Error('Set HUB_MQTT_PASSWORD or use npm run demo');
let hub: Hub | undefined;
try {
  hub = new Hub({ root, dataDirectory, apiToken, port, mqttUrl, mqttUsername: 'hub', mqttPassword });
  hub.on('diagnostic', detail => console.error(`[hub] ${detail}`));
  await hub.start();
  writeFileSync(path.join(dataDirectory, 'api-token'), apiToken, { mode: 0o600 });
  writeFileSync(path.join(dataDirectory, 'connection.json'), JSON.stringify({
    url: `http://127.0.0.1:${hub.port}`, mqtt_url: mqttUrl, environment: 'demo',
  }), { mode: 0o600 });
  console.log(`DEMO ONLY: API http://127.0.0.1:${hub.port}; MQTT ${mqttUrl}`);
  console.log(`API token file: ${path.join(dataDirectory, 'api-token')} (not printed)`);
  console.log('No real motor driver, field UDP, OTA or screen-blackout firmware support in this release.');
} catch (error) { await hub?.close(); await broker?.close(); throw error; }
let closing = false;
async function shutdown() {
  if (closing) return;
  closing = true;
  await hub?.close();
  await broker?.close();
  if (process.connected) process.disconnect();
}
process.on('SIGINT', () => { void shutdown(); });
process.on('SIGTERM', () => { void shutdown(); });
if (process.send) process.on('message', message => { if (message === 'shutdown') void shutdown(); });