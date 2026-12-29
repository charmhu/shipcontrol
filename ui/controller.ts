import type { Hub } from '../service/hub.js';

export type Snapshot = ReturnType<Hub['state']>;
export type Request = (route: string, method?: string, body?: unknown) => Promise<any>;
type Ownership = { session: string; motorSession: string; generation: number; epoch: number; lease: string };

export class Controller {
  state: Snapshot | null = null;
  connected = false;
  busy = false;
  owned: Ownership | null = null;
  private attempt = 0;
  private polling = false;
  private receivedAt = 0;
  private motorAt = 0;

  constructor(readonly request: Request, readonly changed: () => void,
    readonly notice: (message: string) => void, readonly now = () => performance.now()) {}

  get fresh(): boolean {
    return this.connected && this.now() - this.receivedAt < 1200 && this.now() - this.motorAt < 600;
  }

  private accept(state: Snapshot): void {
    if (this.state?.hub_session === state.hub_session && this.state.state_revision > state.state_revision) return;
    if (this.state?.motor?.motor_session !== state.motor?.motor_session ||
        this.state?.motor?.state_revision !== state.motor?.state_revision) this.motorAt = this.now();
    this.state = state;
    this.connected = true;
    this.receivedAt = this.now();
    if (this.owned && !this.matches(state)) this.owned = null;
    this.changed();
  }

  private matches(state: Snapshot): boolean {
    const motor = state.motor;
    return !!this.owned && state.hub_session === this.owned.session &&
      motor?.motor_session === this.owned.motorSession && motor.control_generation === this.owned.generation &&
      motor.mode_epoch === this.owned.epoch && motor.lease_id === this.owned.lease;
  }

  private async send(type: string, payload: object, state: Snapshot): Promise<void> {
    const result = await this.request('/api/v1/commands', 'POST', {
      command_id: crypto.randomUUID(), hub_session: state.hub_session,
      mode_epoch: state.motor?.mode_epoch ?? -1, control_generation: state.motor?.control_generation ?? 0,
      type, payload,
    });
    if (result.status !== 'applied') throw new Error(result.reason ?? 'COMMAND_FAILED');
  }

  async poll(active = true): Promise<void> {
    if (this.polling) return;
    this.polling = true;
    try {
      const state: Snapshot = await this.request('/api/v1/state');
      this.accept(state);
      if (this.owned && !this.busy) {
        if (!active || !this.fresh) await this.suspend();
        else if (this.matches(state) && state.motor?.control_mode === 'AUTO') {
          await this.send('lease.renew', { challenge: state.motor.challenge }, state);
        }
      }
    } catch (error) {
      this.connected = false;
      this.owned = null;
      this.attempt++;
      this.notice(error instanceof Error ? error.message : 'CONNECTION_LOST');
      this.changed();
    } finally { this.polling = false; }
  }

  async follow(targets: { axis_id: string; target_deg: number }[]): Promise<void> {
    const initial = this.state;
    if (this.busy || !this.fresh || !initial?.motor_connected || initial.motor?.control_mode !== 'MANUAL') {
      throw new Error('NOT_READY');
    }
    this.busy = true;
    const attempt = ++this.attempt;
    this.changed();
    try {
      await this.send('control.arm', {}, initial);
      const armed: Snapshot = await this.request('/api/v1/state');
      this.accept(armed);
      const motor = armed.motor;
      if (armed.hub_session !== initial.hub_session || motor?.motor_session !== initial.motor.motor_session ||
          motor?.mode_epoch !== initial.motor.mode_epoch || motor?.control_generation !== initial.motor.control_generation + 1 ||
          motor.control_mode !== 'ARMING' || !motor.lease_id) throw new Error('CONTROL_REVOKED');
      this.owned = { session: armed.hub_session, motorSession: motor.motor_session,
        generation: motor.control_generation, epoch: motor.mode_epoch, lease: motor.lease_id };
      if (attempt !== this.attempt) throw new Error('CONTROL_REVOKED');
      await this.send('target.set', { targets }, armed);
      this.accept(await this.request('/api/v1/state'));
    } catch (error) {
      await this.suspend();
      throw error;
    } finally { this.busy = false; this.changed(); }
  }

  async command(type: string, payload: object = {}): Promise<void> {
    if (!this.state || !this.connected || (!this.fresh && type !== 'control.release')) throw new Error('CONNECTION_LOST');
    if (type === 'control.release') { this.attempt++; this.owned = null; }
    await this.send(type, payload, this.state);
    this.accept(await this.request('/api/v1/state'));
  }

  async appearance(language: 'CHN' | 'Eng', theme: 'dark' | 'light'): Promise<void> {
    if (!this.state || !this.connected) throw new Error('CONNECTION_LOST');
    await this.request('/api/v1/config', 'PUT', {
      expected_revision: this.state.configuration.revision, language, theme,
    });
    this.accept(await this.request('/api/v1/state'));
  }

  async suspend(): Promise<void> {
    this.attempt++;
    const state = this.state;
    const owned = state && this.matches(state);
    this.owned = null;
    if (state && owned) {
      try { await this.send('control.release', {}, state); }
      catch { this.notice('CONNECTION_LOST'); }
    }
    this.changed();
  }
}