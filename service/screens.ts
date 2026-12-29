import { EventEmitter } from 'node:events';
import { connect, type MqttClient, type IPublishPacket } from 'mqtt';
import type { MotorState } from './motor-client.js';

export const roles10 = ['steering', 'telegraph', 'anchor', 'log_sounder', 'tug', 'line', 'thruster'];
export const roles4 = ['wind_dir', 'rpm_l', 'rpm_r', 'speed', 'wind_speed', 'rot', 'rudder', 'clock'];
const commands: Record<string, { id: string; fields: string[] }> = {
  steering: { id: '1', fields: ['D'] }, telegraph: { id: '2', fields: ['LC', 'RC'] },
  anchor: { id: '3', fields: ['AC', 'SS'] }, log_sounder: { id: '5', fields: ['DL', 'ES'] },
  tug: { id: '6', fields: ['TUG'] }, line: { id: '7', fields: ['LINE'] },
  thruster: { id: '8', fields: ['CT'] },
};
const devicePattern = /^(T10|R4)-[0-9A-F]{6}$/;

export interface ScreenConfig {
  language: 'Eng' | 'CHN'; theme: 'dark' | 'light'; roles: Record<string, string>;
}
export interface ScreenStatus {
  id: string; size: '10.1' | '4'; role: string; online: boolean | null;
  ready: boolean; setup: boolean; step: number; ip: string; fw: string;
  reported_online: boolean; last_report_at: string; conflict: boolean;
}

export class Screens extends EventEmitter {
  readonly devices = new Map<string, ScreenStatus>();
  connected = false;
  rejectedCommands = 0;
  lastRejection: string | null = null;
  private client?: MqttClient;
  private timer?: NodeJS.Timeout;
  private started = performance.now();
  private running = false;
  private connectionEpoch = 0;
  private heartbeatAt = 0;

  constructor(readonly options: {
    url: string; username: string; password: string; session: string;
    config: ScreenConfig; getMotor: () => MotorState | null;
    command: (device: string, value: Record<string, string>) => void;
    save: () => void; startupTimeoutMs?: number;
  }) { super(); }

  async start(): Promise<void> {
    const url = new URL(this.options.url);
    if (url.protocol !== 'mqtt:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || url.username || url.password) {
      throw new Error('DEMO_REQUIRES_LOOPBACK_BROKER');
    }
    this.client = connect(this.options.url, { username: this.options.username, password: this.options.password,
      clientId: `hub-${this.options.session}`, clean: true, protocolVersion: 4,
      reconnectPeriod: 1000, connectTimeout: 2000, queueQoSZero: false, resubscribe: false });
    this.client.on('message', (topic, body, packet) => this.message(topic, body, packet));
    this.client.on('error', (error) => this.emit('diagnostic', error.message));
    this.client.on('close', () => {
      this.connected = false; this.running = false; this.connectionEpoch++;
      for (const device of this.devices.values()) { device.online = null; device.ready = false; }
      this.emit('change');
    });
    this.client.on('connect', () => { void this.synchronize().catch(error => this.emit('diagnostic', String(error))); });
    this.timer = setInterval(() => this.pump(), 500);
  }

  private async synchronize(): Promise<void> {
    const epoch = ++this.connectionEpoch;
    await this.client!.subscribeAsync(['screen/+/status', 'screen/+/config', 'screen/+/cmd'], { qos: 1 });
    if (epoch !== this.connectionEpoch || !this.client?.connected) return;
    this.connected = true;
    this.started = performance.now();
    this.heartbeatAt = 0;
    this.publish('ship/lang', this.options.config.language, 1, true);
    this.publish('ship/theme', this.options.config.theme, 1, true);
    for (const [id, role] of Object.entries(this.options.config.roles)) {
      this.publish(`screen/${id}/config`, { role }, 1, true);
    }
    this.pump();
    this.emit('change');
  }

  private publish(topic: string, value: unknown, qos: 0 | 1, retain: boolean): void {
    if (!this.connected || !this.client?.connected) return;
    this.client.publish(topic, typeof value === 'string' ? value : JSON.stringify(value), { qos, retain }, error => {
      if (error) this.emit('diagnostic', error.message);
    });
  }

  assign(id: string, role: string): void {
    if (!devicePattern.test(id)) throw new Error('INVALID_DEVICE');
    const roles = id.startsWith('T10-') ? roles10 : roles4;
    if (role !== 'none' && !roles.includes(role)) throw new Error('INVALID_ROLE');
    if (!Object.hasOwn(this.options.config.roles, id) && Object.keys(this.options.config.roles).length >= 64) {
      throw new Error('DEVICE_LIMIT');
    }
    if (id.startsWith('T10-') && role !== 'none' && Object.entries(this.options.config.roles)
      .some(([other, assigned]) => other !== id && other.startsWith('T10-') && assigned === role)) {
      throw new Error('ROLE_OCCUPIED');
    }
    if (this.options.config.roles[id] === role) return;
    const previous = this.options.config.roles[id];
    this.options.config.roles[id] = role;
    try { this.options.save(); }
    catch (error) {
      if (previous === undefined) delete this.options.config.roles[id];
      else this.options.config.roles[id] = previous;
      throw error;
    }
    this.publish(`screen/${id}/config`, { role }, 1, true);
    this.emit('change');
  }

  appearance(language: ScreenConfig['language'], theme: ScreenConfig['theme']): void {
    if (!['Eng', 'CHN'].includes(language) || !['dark', 'light'].includes(theme)) throw new Error('INVALID_CONFIG');
    const previous = { language: this.options.config.language, theme: this.options.config.theme };
    this.options.config.language = language; this.options.config.theme = theme;
    try { this.options.save(); }
    catch (error) { Object.assign(this.options.config, previous); throw error; }
    this.publish('ship/lang', language, 1, true);
    this.publish('ship/theme', theme, 1, true);
  }

  identify(id: string): void {
    if (!devicePattern.test(id) || !this.devices.has(id)) throw new Error('INVALID_DEVICE');
    this.publish(`screen/${id}/identify`, {}, 0, false);
  }

  startImmediately(): void {
    if (this.running) return;
    this.running = true;
    this.heartbeatAt = 0;
    this.pump();
  }

  private reject(reason: string): void {
    this.rejectedCommands++;
    this.lastRejection = reason;
    this.emit('rejected', reason);
  }

  private message(topic: string, body: Buffer, packet: IPublishPacket): void {
    const match = /^screen\/((?:T10|R4)-[0-9A-F]{6})\/(status|config|cmd)$/.exec(topic);
    if (!match || body.length > 4096) { this.reject('INVALID_MESSAGE'); return; }
    const id = match[1]!;
    const type = match[2]!;
    try {
      const value = JSON.parse(body.toString('utf8'));
      if (!value || Array.isArray(value) || typeof value !== 'object') throw new Error('INVALID_MESSAGE');
      if (type === 'config') {
        this.assign(id, value.role);
      } else if (type === 'status') {
        if (typeof value.online !== 'boolean') throw new Error('INVALID_STATUS');
        const previous = this.devices.get(id);
        const size = id.startsWith('T10-') ? '10.1' : '4';
        if (!previous && this.devices.size >= 64) throw new Error('DEVICE_LIMIT');
        if (value.online && (value.size !== size || typeof value.role !== 'string' ||
            !['none', ...(size === '4' ? roles4 : roles10)].includes(value.role) ||
            typeof value.ready !== 'boolean' || typeof value.setup !== 'boolean' ||
            !Number.isInteger(value.step) || value.step < 0 || value.step > 5 ||
            typeof value.ip !== 'string' || typeof value.fw !== 'string')) throw new Error('INVALID_STATUS');
        const role = value.role ?? previous?.role ?? 'none';
        const conflict = this.options.config.roles[id] !== undefined && this.options.config.roles[id] !== role;
        const device: ScreenStatus = { id, size, role,
          online: !value.online ? false : packet.retain ? null : true,
          reported_online: value.online, ready: value.online && !packet.retain && value.ready && !value.setup && !conflict,
          setup: value.setup ?? previous?.setup ?? false, step: value.step ?? previous?.step ?? 0,
          ip: value.ip ?? previous?.ip ?? '', fw: value.fw ?? previous?.fw ?? '',
          last_report_at: new Date().toISOString(), conflict };
        this.devices.set(id, device);
        this.emit('change');
      } else {
        const device = this.devices.get(id);
        const role = this.options.config.roles[id];
        const rule = role ? commands[role] : undefined;
        if (id.startsWith('R4-')) throw new Error('DISPLAY_ONLY');
        if (packet.retain) throw new Error('RETAINED_COMMAND');
        if (!device || device.online !== true || !device.ready || device.setup || device.conflict) throw new Error('SCREEN_NOT_READY');
        if (!this.running || this.options.getMotor()?.ship !== 0) throw new Error('SCREEN_DISABLED');
        if (!rule || device.role !== role || value.id !== rule.id) throw new Error('ROLE_MISMATCH');
        if (Object.keys(value).some(key => !['id', ...rule.fields, ...(role === 'steering' ? ['showText'] : [])].includes(key)) ||
            rule.fields.some(field => typeof value[field] !== 'string' || value[field].length > 256)) throw new Error('INVALID_COMMAND');
        if ('showText' in value && !['Eng', 'CHN'].includes(value.showText)) throw new Error('INVALID_COMMAND');
        this.options.command(id, value);
      }
    } catch (error) { this.reject(error instanceof Error ? error.message : 'INVALID_MESSAGE'); }
  }

  private pump(): void {
    if (!this.connected) return;
    const now = performance.now();
    const required = Object.entries(this.options.config.roles).filter(([, role]) => role !== 'none');
    const ready = required.filter(([id]) => this.devices.get(id)?.ready).length;
    if (!this.running && ((required.length > 0 && ready === required.length) ||
        now - this.started >= (this.options.startupTimeoutMs ?? 60_000))) this.running = true;
    if (now - this.heartbeatAt >= 1000 || this.heartbeatAt === 0) {
      this.publish('system/state', this.running ? { state: 'running' } :
        { state: 'starting', ready, total: required.length }, 0, false);
      this.heartbeatAt = now;
    }
    const motor = this.options.getMotor();
    const elapsed = now / 1000;
    const heading = (87 + 20 * Math.sin(elapsed / 30) + 360) % 360;
    const rudder = motor?.axes.rudder?.actual_deg ?? 0;
    const frame = {
      WD: String(180 + 150 * Math.sin(elapsed / 20)), WS: String(12 + 8 * Math.sin(elapsed / 10)), WH: '9',
      RPM: String(1800 + 500 * Math.sin(elapsed / 7)), LRPM: String(1700 + 500 * Math.sin(elapsed / 6)),
      SPD: (12 + 4 * Math.sin(elapsed / 9)).toFixed(2), XSPD: '0.2', ROT: String(20 * Math.sin(elapsed / 8)),
      RUD: rudder.toFixed(2), CRS: heading.toFixed(2), HEAD: heading.toFixed(2), MAG: (heading - 3).toFixed(2),
      D: '0.50,0.50,5.00,20.00,10.00,0.00,1000.00,1000.00',
      LC: '2,55,50,60,1', RC: '2,48,50,58,1', AC: 'P,2,180,12,3,S,0,0,0,0', SS: '',
      DL: `2,0.60,0,12.00,2,0.40,${(elapsed * 6).toFixed(2)}`, ES: `${(14 + 5 * Math.sin(elapsed / 13)).toFixed(2)},0`,
      Tug: '0,20', LINE: '0,8,30', CT: 'B,0,S,0', LG: '0', SF: 'FALSE', RF: 'FALSE',
      WDF: 'FALSE', SSF: 'FALSE', RAF: motor?.axes.rudder?.fault ? 'TRUE' : 'FALSE',
      RPMF: 'FALSE', APF: 'FALSE', MEF: 'FALSE',
    };
    this.publish('ship/state', frame, 0, true);
    this.publish('ship/serial', { D: (rudder * 12).toFixed(0), LCHE: '0', RCHE: '0', FrontT: '0', BackT: '0' }, 0, false);
    this.publish('ship/quality', { source: 'simulated', valid: !!motor, hub_session: this.options.session }, 1, true);
    this.publish('hub/mode', { ship: motor?.ship ?? null, mode_epoch: motor?.mode_epoch ?? -1,
      hub_session: this.options.session, active_groups: motor?.active_groups ?? [] }, 1, true);
  }

  async close(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.connected = false;
    await this.client?.endAsync(true);
  }
}