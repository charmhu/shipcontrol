import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { once } from 'node:events';

test('compiled entry and CLI: follow, takeover, clean shutdown', { timeout: 15000 }, async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'bridge-launch-'));
  const env = { ...process.env, HUB_PORT: '0', HUB_DATA_DIR: directory };
  const child = spawn(process.execPath, ['dist/service/main.js', '--demo-broker'],
    { env, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
  let follower: ChildProcess | undefined;
  let errors = '';
  child.stderr!.on('data', data => { errors += data.toString(); });
  const cli = async (...args: string[]) => {
    const process = spawn(globalThis.process.execPath, ['deploy/control.mjs', ...args], { env });
    let output = '';
    let error = '';
    process.stdout!.on('data', data => { output += data.toString(); });
    process.stderr!.on('data', data => { error += data.toString(); });
    const [code] = await once(process, 'exit');
    assert.equal(code, 0, error);
    return JSON.parse(output);
  };
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Entry startup timeout: ' + errors)), 8000);
      child.stdout!.on('data', data => {
        if (data.toString().includes('DEMO ONLY:')) { clearTimeout(timer); resolve(); }
      });
      child.once('exit', () => { clearTimeout(timer); reject(new Error('Entry exited: ' + errors)); });
      child.once('error', reject);
    });
    assert.equal((await cli('state')).environment, 'demo');
    assert.equal((await cli('ship', '0')).status, 'applied');
    follower = spawn(process.execPath, ['deploy/control.mjs', 'follow', 'rudder', '10'], { env });
    let followError = '';
    follower.stderr!.on('data', data => { followError += data.toString(); });
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Follow timeout: ' + followError)), 4000);
      follower!.stdout!.on('data', data => {
        if (data.toString().includes('actual_deg')) { clearTimeout(timer); resolve(); }
      });
      follower!.once('exit', () => { clearTimeout(timer); reject(new Error(followError)); });
    });
    assert.equal((await cli('state')).motor.control_mode, 'AUTO');
    const ended = once(follower, 'exit');
    assert.equal((await cli('takeover')).status, 'applied');
    await ended;
    assert.equal((await cli('state')).motor.control_mode, 'MANUAL');
    const config = JSON.parse(await readFile(path.join(directory, 'connection.json'), 'utf8'));
    const stopped = once(child, 'exit');
    child.send('shutdown');
    const [exitCode] = await stopped;
    assert.equal(exitCode, 0, errors);
    await assert.rejects(() => fetch(config.url + '/health'));
  } finally {
    follower?.kill();
    if (child.exitCode === null && child.signalCode === null) {
      const ended = once(child, 'exit');
      child.kill();
      await ended;
    }
    await rm(directory, { recursive: true, force: true });
  }
});