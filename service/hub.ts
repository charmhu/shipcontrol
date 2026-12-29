import { EventEmitter } from 'node:events';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { Ajv } from 'ajv';
import { WebSocketServer, WebSocket } from 'ws';
import schema from '../contracts/command.schema.json' with { type: 'json' };
import { MotorClient } from './motor-client.js';
import { Screens, roles10, roles4, type ScreenConfig } from './screens.js';
import { serveUi } from './ui-files.js';

const validateCommand = new Ajv({ strict: false }).compile<Command>(schema);

interface Command {
  command_id: string; hub_session: string; type: string;
  mode_epoch?: number; control_generation?: number; payload: Record<string, unknown>;
}
interface Result { command_id: string; status: string; reason: string | null; state_revision: number }
interface SavedConfig extends ScreenConfig { version: 1; revision: number }

export class Hub extends EventEmitter {
  readonly motor: MotorClient;
  readonly screens: Screens;
  readonly config: SavedConfig;
  readonly server = createServer((request, response) => { void this.http(request, response); });
  private readonly sockets = new WebSocketServer({ noServer: true, maxPayload: 16384 });
  private readonly results = new Map<string, { command: Command; result: Promise<Result> }>();
  private readonly renewals = new Map<string, { command: Command; result: Promise<Result> }>();
  private revision = 0;
  private priorShip: number | null = null;
  private output: Record<string, string> = {};
  private lastScreenCommand: { device_id: string; at: string } | null = null;
  private closing = false;
  private configPath: string;
  port = 0;

  constructor(readonly options: {
    root: string; dataDirectory: string; apiToken: string; python?: string;
    mqttUrl: string; mqttUsername: string; mqttPassword: string; port?: number;
    startupTimeoutMs?: number;
  }) {
    super();
    if (options.apiToken.length < 32) throw new Error('API token must contain at least 32 characters');
    mkdirSync(options.dataDirectory, { recursive: true, mode: 0o700 });
    this.configPath = path.join(options.dataDirectory, 'config.json');
    this.config = this.loadConfig();
    this.motor = new MotorClient({ root: options.root, python: options.python });
    this.screens = new Screens({ url: options.mqttUrl, username: options.mqttUsername,
      password: options.mqttPassword, session: this.motor.session, config: this.config,
      getMotor: () => this.motor.state, startupTimeoutMs: options.startupTimeoutMs,
      save: () => this.saveConfig(), command: (device, value) => {
        if (['1', '2', '8'].includes(value.id!) && this.motor.state?.control_mode !== 'MANUAL') {
          throw new Error('CONTROL_NOT_OWNED');
        }
        for (const [field, data] of Object.entries(value)) {
          if (field !== 'id' && field !== 'showText') this.output[field] = data;
        }
        this.lastScreenCommand = { device_id: device, at: new Date().toISOString() };
        this.changed();
      } });
    this.motor.on('state', () => {
      if (this.priorShip !== this.motor.state?.ship) {
        this.output = {};
        this.lastScreenCommand = null;
        this.priorShip = this.motor.state?.ship ?? null;
      }
      this.changed();
    });
    this.motor.on('offline', () => { this.output = {}; this.changed(); });
    for (const source of [this.motor, this.screens]) {
      source.on('diagnostic', (detail: string) => this.emit('diagnostic', detail));
    }
    this.screens.on('change', () => this.changed());
    this.screens.on('rejected', () => this.changed());
    this.server.requestTimeout = 5000;
    this.server.headersTimeout = 5000;
    this.server.on('upgrade', (request, socket, head) => {
      if (request.url !== '/api/v1/events' || !this.authorized(request) || this.sockets.clients.size >= 16) {
        socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); return;
      }
      this.sockets.handleUpgrade(request, socket, head, client => {
        client.on('error', () => client.terminate());
        client.send(JSON.stringify({ type: 'snapshot', state: this.state() }));
        client.on('message', () => client.close(1008, 'Read-only stream'));
      });
    });
  }

  private loadConfig(): SavedConfig {
    if (!existsSync(this.configPath)) return { version: 1, revision: 0, language: 'CHN', theme: 'dark', roles: {} };
    const config = JSON.parse(readFileSync(this.configPath, 'utf8')) as SavedConfig;
    if (!config || config.version !== 1 || !Number.isSafeInteger(config.revision) || config.revision < 0 ||
        !['Eng', 'CHN'].includes(config.language) || !['dark', 'light'].includes(config.theme) ||
        !config.roles || typeof config.roles !== 'object' || Array.isArray(config.roles) || Object.keys(config.roles).length > 64) {
      throw new Error('Invalid saved configuration; refusing to reset it silently');
    }
    const occupied = new Set<string>();
    for (const [id, role] of Object.entries(config.roles)) {
      const roles = id.startsWith('T10-') ? roles10 : roles4;
      if (!/^(T10|R4)-[0-9A-F]{6}$/.test(id) || !['none', ...roles].includes(role)) throw new Error('Invalid saved device role');
      if (id.startsWith('T10-') && role !== 'none') {
        if (occupied.has(role)) throw new Error('Duplicate saved operation role');
        occupied.add(role);
      }
    }
    return config;
  }

  private saveConfig(): void {
    const next = { ...this.config, revision: this.config.revision + 1 };
    writeFileSync(this.configPath + '.tmp', JSON.stringify(next, null, 2), { mode: 0o600 });
    renameSync(this.configPath + '.tmp', this.configPath);
    this.config.revision = next.revision;
    this.changed();
  }

  async start(): Promise<void> {
    try {
      await this.motor.start();
      await this.screens.start();
      await new Promise<void>((resolve, reject) => {
        this.server.once('error', reject);
        this.server.listen(this.options.port ?? 0, '127.0.0.1', resolve);
      });
      const address = this.server.address();
      if (!address || typeof address === 'string') throw new Error('API address unavailable');
      this.port = address.port;
    } catch (error) { await this.close(); throw error; }
  }

  state() {
    return { hub_session: this.motor.session, state_revision: this.revision, environment: 'demo',
      capabilities: { physical_motors: false, external_udp: false, ota: false, screen_blank: false },
      motor_connected: this.motor.connected, mqtt_connected: this.screens.connected,
      motor: this.motor.state, devices: [...this.screens.devices.values()],
      configuration: this.config, simulated_output: this.output, last_screen_command: this.lastScreenCommand,
      mqtt_rejections: this.screens.rejectedCommands, last_mqtt_rejection: this.screens.lastRejection };
  }

  private changed(): void {
    this.revision++;
    if (this.closing) return;
    const message = JSON.stringify({ type: 'snapshot', state: this.state() });
    for (const client of this.sockets.clients) {
      if (client.bufferedAmount > 65536) client.terminate();
      else if (client.readyState === WebSocket.OPEN) client.send(message);
    }
  }

  private trustedOrigin(request: IncomingMessage): boolean {
    const hosts = [`127.0.0.1:${this.port}`, `localhost:${this.port}`];
    if (!hosts.includes(request.headers.host ?? '')) return false;
    if (request.headers.origin && !hosts.map(host => `http://${host}`).includes(request.headers.origin)) return false;
    return true;
  }

  private authorized(request: IncomingMessage): boolean {
    if (!this.trustedOrigin(request)) return false;
    const actual = Buffer.from(request.headers.authorization ?? '');
    const wanted = Buffer.from(`Bearer ${this.options.apiToken}`);
    return actual.length === wanted.length && timingSafeEqual(actual, wanted);
  }

  private async body(request: IncomingMessage): Promise<unknown> {
    if (request.headers['content-type']?.split(';')[0] !== 'application/json') throw new Error('JSON_REQUIRED');
    let size = 0;
    const chunks: Buffer[] = [];
    for await (const chunk of request) {
      size += chunk.length;
      if (size > 16384) throw new Error('FRAME_TOO_LARGE');
      chunks.push(chunk);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  }

  private reply(response: ServerResponse, code: number, value: unknown): void {
    response.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff', 'Connection': 'close' });
    response.end(JSON.stringify(value));
  }

  private async execute(command: Command): Promise<Result> {
    const result = (status: string, reason: string | null = null): Result =>
      ({ command_id: command.command_id, status, reason, state_revision: this.revision });
    try {
      if (command.hub_session !== this.motor.session) return result('rejected', 'SESSION_MISMATCH');
      const payload = command.payload;
      if (command.type === 'screen.assign') this.screens.assign(payload.device_id as string, payload.role as string);
      else if (command.type === 'screen.identify') this.screens.identify(payload.device_id as string);
      else if (command.type === 'system.start') this.screens.startImmediately();
      else {
        const state = this.motor.state;
        if (!state || !this.motor.connected) throw new Error('MOTOR_OFFLINE');
        if (command.type !== 'control.release' &&
            (command.mode_epoch !== state.mode_epoch || command.control_generation !== state.control_generation)) {
          return result('rejected', 'STALE_CONTROL_STATE');
        }
        const expected = { mode_epoch: command.type === 'mode.apply' ? state.mode_epoch + 1 : state.mode_epoch,
          control_generation: state.control_generation };
        const ack = await this.motor.command(command.type,
          command.type === 'mode.apply' ? { ship: Number(payload.ship) } : payload, expected);
        return result(ack.status, ack.reason);
      }
      return result('applied');
    } catch (error) { return result('rejected', error instanceof Error ? error.message : 'COMMAND_FAILED'); }
  }

  async submit(value: unknown): Promise<Result> {
    if (!validateCommand(value)) throw new Error('INVALID_COMMAND');
    const command = value;
    if (command.hub_session !== this.motor.session) {
      return { command_id: command.command_id, status: 'rejected', reason: 'SESSION_MISMATCH', state_revision: this.revision };
    }
    const cached = this.results.get(command.command_id) ?? this.renewals.get(command.command_id);
    if (cached) {
      if (!isDeepStrictEqual(command, cached.command)) return { command_id: command.command_id, status: 'rejected',
        reason: 'DUPLICATE_CONFLICT', state_revision: this.revision };
      return cached.result;
    }
    const renewal = command.type === 'lease.renew';
    if (!renewal && this.results.size >= 1024) {
      if (command.type === 'control.release') return this.execute(command);
      return { command_id: command.command_id, status: 'rejected',
        reason: 'COMMAND_LIMIT_RESTART_REQUIRED', state_revision: this.revision };
    }
    const result = this.execute(command);
    const collection = renewal ? this.renewals : this.results;
    collection.set(command.command_id, { command: structuredClone(command), result });
    if (renewal && collection.size > 64) collection.delete(collection.keys().next().value!);
    return result;
  }

  private async http(request: IncomingMessage, response: ServerResponse): Promise<void> {
    try {
      if (request.method === 'GET' && this.trustedOrigin(request) &&
          await serveUi(this.options.root, request.url ?? '', response)) return;
      if (request.url === '/health' && request.method === 'GET') {
        this.reply(response, this.motor.connected && this.screens.connected ? 200 : 503,
          { environment: 'demo', motor: this.motor.connected, mqtt: this.screens.connected }); return;
      }
      if (!this.authorized(request)) { this.reply(response, 401, { error: 'UNAUTHORIZED' }); return; }
      if (request.method === 'GET' && request.url === '/api/v1/state') this.reply(response, 200, this.state());
      else if (request.method === 'GET' && request.url === '/api/v1/devices') this.reply(response, 200, [...this.screens.devices.values()]);
      else if (request.method === 'GET' && request.url === '/api/v1/config') this.reply(response, 200, this.config);
      else if (request.method === 'POST' && request.url === '/api/v1/commands') {
        const result = await this.submit(await this.body(request));
        this.reply(response, result.status === 'rejected' ? 409 : 200, result);
      } else if (request.method === 'GET' && request.url?.startsWith('/api/v1/commands/')) {
        const id = decodeURIComponent(request.url.slice('/api/v1/commands/'.length));
        const cached = this.results.get(id) ?? this.renewals.get(id);
        this.reply(response, cached ? 200 : 404, cached ? await cached.result : { error: 'UNKNOWN_COMMAND' });
      } else if (request.method === 'PUT' && request.url === '/api/v1/config') {
        const value = await this.body(request) as Record<string, unknown>;
        if (!value || Array.isArray(value) || typeof value !== 'object' ||
            Object.keys(value).some(key => !['expected_revision', 'language', 'theme'].includes(key)) ||
            !['Eng', 'CHN'].includes(value.language as string) || !['dark', 'light'].includes(value.theme as string)) {
          throw new Error('INVALID_CONFIG');
        }
        if (value.expected_revision !== this.config.revision) { this.reply(response, 409, { error: 'CONFIG_CONFLICT' }); return; }
        this.screens.appearance(value.language as ScreenConfig['language'], value.theme as ScreenConfig['theme']);
        this.reply(response, 200, this.config);
      } else this.reply(response, 404, { error: 'NOT_FOUND' });
    } catch (error) { this.reply(response, 400, { error: error instanceof Error ? error.message : 'BAD_REQUEST' }); }
  }

  async close(): Promise<void> {
    if (this.closing) return;
    this.closing = true;
    for (const client of this.sockets.clients) client.terminate();
    this.sockets.close();
    this.server.closeAllConnections();
    await new Promise<void>(resolve => this.server.close(() => resolve()));
    await this.screens.close();
    await this.motor.close();
  }
}