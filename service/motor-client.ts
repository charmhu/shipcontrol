import { EventEmitter } from 'node:events';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { createConnection, type Socket } from 'node:net';

export interface MotorState {
  environment: 'demo';
  driver: 'simulated';
  motor_session: string;
  hub_session: string;
  link_id: string;
  state_revision: number;
  ship: number | null;
  mode_epoch: number;
  control_generation: number;
  control_mode: string;
  reason: string | null;
  active_groups: string[];
  lease_id: string | null;
  lease_remaining_ms: number;
  challenge: string | null;
  axes: Record<string, { actual_deg: number; target_deg: number | null;
    fault: boolean; quality: string; settled: boolean }>;
}

export interface MotorAck {
  type: 'ack';
  command_id: string;
  status: 'applied' | 'rejected';
  reason: string | null;
  state: MotorState;
}

export class MotorClient extends EventEmitter {
  readonly session = randomUUID();
  state: MotorState | null = null;
  connected = false;
  private child?: ChildProcessWithoutNullStreams;
  private socket?: Socket;
  private directory?: string;
  private sequence = 0;
  private buffer = Buffer.alloc(0);
  private queue = Promise.resolve();
  private queued = 0;
  private pending = new Map<string, { resolve: (ack: MotorAck) => void;
    reject: (error: Error) => void; timer: NodeJS.Timeout }>();

  constructor(private options: { root: string; python?: string }) { super(); }

  async start(): Promise<void> {
    if (this.child) throw new Error('Motor process already started');
    this.directory = await mkdtemp(path.join(tmpdir(), 'bridge-motor-'));
    const token = randomBytes(32).toString('hex');
    const args = [path.join(this.options.root, 'motor-service', 'worker.py')];
    if (process.platform !== 'win32') args.push('--socket', path.join(this.directory, 'motor.sock'));
    this.child = spawn(this.options.python ?? process.env.PYTHON_EXEC ??
      (process.platform === 'win32' ? 'python' : 'python3'), args,
    { env: { ...process.env, HUB_MOTOR_TOKEN: token }, stdio: 'pipe', windowsHide: true });
    this.child.stderr.on('data', (data: Buffer) => this.emit('diagnostic', data.toString()));
    this.child.on('exit', () => { this.socket?.destroy(); this.lost(); });
    this.child.on('error', () => this.lost());
    const lines = createInterface({ input: this.child.stdout });
    try {
      const ready = await new Promise<{ port?: number; socket?: string }>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Motor startup timeout')), 10_000);
        const cleanup = () => { clearTimeout(timer); lines.removeAllListeners('line'); };
        lines.on('line', (line: string) => {
          try {
            const value = JSON.parse(line);
            if (value.event === 'ready') { cleanup(); resolve(value); }
          } catch { cleanup(); reject(new Error('Invalid motor startup response')); }
        });
        this.child!.once('error', (error) => { cleanup(); reject(error); });
        this.child!.once('exit', () => { cleanup(); reject(new Error('Motor process exited')); });
      });
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Motor handshake timeout')), 3000);
        const onReady = () => { clearTimeout(timer); resolve(); };
        this.once('ready', onReady);
        this.socket = ready.socket ? createConnection(ready.socket) :
          createConnection({ host: '127.0.0.1', port: ready.port! });
        this.socket.on('connect', () => this.write({ type: 'hello', protocol_version: 1,
          hub_session: this.session, environment: 'demo', auth_token: token }));
        this.socket.on('data', (chunk) => this.receive(chunk));
        this.socket.on('error', (error) => { clearTimeout(timer); reject(error); });
        this.socket.on('close', () => {
          clearTimeout(timer);
          this.removeListener('ready', onReady);
          this.lost();
          reject(new Error('Motor connection closed'));
        });
      });
    } catch (error) { await this.close(); throw error; }
    finally { lines.close(); }
  }

  private receive(chunk: Buffer): void {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    let newline: number;
    while ((newline = this.buffer.indexOf(10)) >= 0) {
      if (newline > 16384) { this.socket?.destroy(); return; }
      const frame = this.buffer.subarray(0, newline);
      this.buffer = this.buffer.subarray(newline + 1);
      try {
        const value = JSON.parse(frame.toString('utf8'));
        if (value.state?.environment !== 'demo' || value.state?.driver !== 'simulated' ||
            value.state?.hub_session !== this.session) throw new Error('Invalid motor state');
        if (!this.state || value.state.motor_session !== this.state.motor_session ||
            value.state.state_revision >= this.state.state_revision) {
          this.state = value.state as MotorState;
          this.emit('state', this.state);
        }
        if (value.type === 'hello_ack' && value.protocol_version === 1) {
          this.connected = true;
          this.emit('ready');
        } else if (value.type === 'ack') {
          const waiting = this.pending.get(value.command_id);
          if (waiting) { clearTimeout(waiting.timer); this.pending.delete(value.command_id); waiting.resolve(value); }
        }
      } catch { this.socket?.destroy(); return; }
    }
    if (this.buffer.length > 16384) this.socket?.destroy();
  }

  private write(message: object): void {
    const frame = JSON.stringify(message) + '\n';
    if (!this.socket || this.socket.destroyed || Buffer.byteLength(frame) > 16384) {
      throw new Error('Motor unavailable or frame too large');
    }
    this.socket.write(frame);
  }

  command(type: string, payload: Record<string, unknown> = {},
    expected?: { mode_epoch: number; control_generation: number }): Promise<MotorAck> {
    if (!this.connected || !this.state) return Promise.reject(new Error('MOTOR_OFFLINE'));
    const urgent = type === 'control.release';
    if (!urgent && this.queued >= 32) return Promise.reject(new Error('QUEUE_FULL'));
    const received = performance.now();
    const captured = expected ?? { mode_epoch: this.state.mode_epoch,
      control_generation: this.state.control_generation };
    this.queued++;
    const dispatch = async () => {
      if (!urgent && performance.now() - received > 250) throw new Error('STALE_COMMAND');
      const state = this.state;
      if (!this.connected || !state) throw new Error('MOTOR_OFFLINE');
      const commandId = randomUUID();
      return new Promise<MotorAck>((resolve, reject) => {
        const timer = setTimeout(() => {
          this.pending.delete(commandId);
          reject(new Error('MOTOR_TIMEOUT'));
          this.socket?.destroy();
        }, 1000);
        this.pending.set(commandId, { resolve, reject, timer });
        try {
          this.write({ protocol_version: 1, type, command_id: commandId, seq: ++this.sequence,
            hub_session: this.session, motor_session: state.motor_session, link_id: state.link_id,
            ...captured, lease_id: state.lease_id, valid_for_ms: 100, payload });
        } catch (error) {
          clearTimeout(timer); this.pending.delete(commandId); reject(error);
        }
      });
    };
    const result = urgent ? dispatch() : this.queue.then(dispatch);
    if (!urgent) this.queue = result.then(() => undefined, () => undefined);
    return result.finally(() => { this.queued--; });
  }

  private lost(): void {
    this.connected = false;
    this.state = null;
    for (const waiting of this.pending.values()) {
      clearTimeout(waiting.timer); waiting.reject(new Error('MOTOR_OFFLINE'));
    }
    this.pending.clear();
    this.emit('offline');
  }

  async close(): Promise<void> {
    this.socket?.destroy();
    this.lost();
    const child = this.child;
    this.child = undefined;
    if (child?.pid && child.exitCode === null && child.signalCode === null) {
      await new Promise<void>((resolve) => {
        child.once('exit', () => resolve());
        child.kill();
      });
    }
    if (this.directory) await rm(this.directory, { recursive: true, force: true });
  }
}