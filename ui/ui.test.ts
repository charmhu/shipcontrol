import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium, _electron, expect, type Page } from '@playwright/test';
import { connectAsync } from 'mqtt';
import { Hub } from '../service/hub.js';
import { startDemoBroker } from '../service/demo-broker.js';

const snapshots = path.resolve('runtime/ui-snapshots');

async function fixture() {
  const directory = await mkdtemp(path.join(tmpdir(), 'bridge-ui-'));
  const apiToken = randomBytes(32).toString('hex');
  const hubPassword = randomBytes(24).toString('hex');
  const screenPassword = randomBytes(24).toString('hex');
  const broker = await startDemoBroker({ hubPassword, screenPassword });
  const hub = new Hub({ root: process.cwd(), dataDirectory: directory, apiToken,
    mqttUrl: broker.url, mqttUsername: 'hub', mqttPassword: hubPassword });
  try {
    await hub.start();
    const url = `http://127.0.0.1:${hub.port}`;
    await writeFile(path.join(directory, 'connection.json'), JSON.stringify({ url, environment: 'demo' }));
    await writeFile(path.join(directory, 'api-token'), apiToken);
    await mkdir(snapshots, { recursive: true });
    return { hub, broker, screenPassword, apiToken, directory, url, close: async () => {
      await hub.close(); await broker.close(); await rm(directory, { recursive: true, force: true });
    } };
  } catch (error) {
    await hub.close(); await broker.close(); await rm(directory, { recursive: true, force: true }); throw error;
  }
}

async function confirm(page: Page) {
  await expect(page.locator('#confirm')).toBeVisible();
  await page.locator('#accept').click();
}

async function layoutFits(page: Page) {
  assert.deepEqual(await page.evaluate(() => {
    const problems: string[] = [];
    if (document.documentElement.scrollWidth > innerWidth + 1) problems.push('horizontal overflow');
    const main = document.querySelector('main')!.getBoundingClientRect();
    const footer = document.querySelector('footer')!.getBoundingClientRect();
    if (main.bottom > footer.top + 1) problems.push('footer overlaps content');
    if (footer.bottom > innerHeight + 1) problems.push('footer outside viewport');
    for (const element of document.querySelectorAll<HTMLElement>('button, h1, h2, h3, .readings strong, .device-info, .header-clock')) {
      const bounds = element.getBoundingClientRect();
      if (bounds.width && (element.scrollWidth > element.clientWidth + 2 || bounds.left < -1 || bounds.right > innerWidth + 1)) {
        problems.push(element.id || element.textContent!.trim());
      }
    }
    return problems;
  }), []);
}

test('header clock: local time, midnight, navigation, responsive layout and offline ticking', { timeout: 45_000 }, async () => {
  const demo = await fixture();
  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
  try {
    browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL ?? (process.platform === 'win32' ? 'msedge' : undefined) });
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, timezoneId: 'Asia/Shanghai' });
    await page.clock.setFixedTime(new Date('2026-11-05T23:59:59+08:00'));
    await page.goto(demo.url);
    await page.locator('#token').fill(demo.apiToken);
    await page.locator('#login button').click();
    await expect(page.locator('#header-clock')).toHaveText('23:59:59');
    await page.clock.setFixedTime(new Date('2026-11-06T00:00:00+08:00'));
    await expect(page.locator('#header-clock')).toHaveText('00:00:00');
    await expect(page.locator('#header-clock')).toHaveAttribute('datetime', '2026-11-05T16:00:00.000Z');
    await page.screenshot({ path: path.join(snapshots, 'clock-dark-1280.png') });
    await page.locator('[data-tab="settings"]').click();
    await expect(page.locator('#header-clock')).toHaveText('00:00:00');
    await page.locator('#language').selectOption('Eng');
    await page.locator('#theme').selectOption('light');
    await page.locator('#appearance button').click();
    await expect(page.locator('#header-clock')).toHaveAttribute('aria-label', 'Local Time');
    for (const width of [1280, 1024, 850, 620, 390, 360]) {
      await page.setViewportSize({ width, height: 800 });
      await layoutFits(page);
      assert.equal(await page.evaluate(() => {
        const clock = document.querySelector('#header-clock')!.getBoundingClientRect();
        const header = document.querySelector('header')!.getBoundingClientRect();
        return clock.right <= header.right && clock.left > innerWidth / 2 &&
          ['.brand', '.header-state', '.links'].every(selector => {
            const bounds = document.querySelector(selector)!.getBoundingClientRect();
            return clock.left >= bounds.right || clock.right <= bounds.left || clock.top >= bounds.bottom || clock.bottom <= bounds.top;
          });
      }), true, `clock overlaps header at ${width}px`);
      if ([1024, 390].includes(width)) await page.screenshot({ path: path.join(snapshots, `clock-light-${width}.png`) });
    }
    await demo.hub.close();
    await expect(page.locator('#mode')).toHaveText('Offline');
    await page.clock.setFixedTime(new Date('2026-11-06T00:00:01+08:00'));
    await expect(page.locator('#header-clock')).toHaveText('00:00:01');
  } finally { await browser?.close(); await demo.close(); }
});

test('browser UI: real control, MQTT devices, faults, themes, mobile and disconnect', { timeout: 90_000 }, async () => {
  const demo = await fixture();
  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
  let screen: Awaited<ReturnType<typeof connectAsync>> | undefined;
  try {
    browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL ?? (process.platform === 'win32' ? 'msedge' : undefined) });
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(demo.url);
    await page.locator('#token').fill(demo.apiToken);
    await page.locator('#login button').click();
    await expect(page.locator('[data-ship="0"]')).toBeEnabled();
    await page.locator('[data-ship="0"]').click();
    await expect(page.locator('#mode')).toHaveText('手动');
    await expect(page.locator('#rudder-dial')).toBeVisible();
    assert.ok(await page.locator('#rudder-dial').evaluate((element: HTMLCanvasElement) => {
      const pixels = element.getContext('2d')!.getImageData(0, 0, element.width, element.height).data;
      let drawn = 0;
      for (let index = 3; index < pixels.length; index += 4) if (pixels[index]! > 0) drawn++;
      return drawn > 2000;
    }));
    assert.equal(await page.locator('.brand img').evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth > 0), true);
    await layoutFits(page);
    await page.screenshot({ path: path.join(snapshots, 'overview-dark-1280.png'), fullPage: true });

    await page.locator('[data-tab="automatic"]').click();
    await page.locator('input[name="rudder"]').fill('10');
    await page.locator('#follow').click(); await confirm(page);
    await expect(page.locator('#mode')).toHaveText('自动');
    await expect(page.locator('input[name="rudder"]')).toBeDisabled();
    await expect(page.locator('[data-target="rudder"]')).toHaveText('10.0°');
    await expect.poll(() => demo.hub.motor.state?.axes.rudder?.actual_deg).toBeGreaterThan(5);
    await expect.poll(() => demo.hub.motor.state?.axes.rudder?.settled).toBe(true);
    await page.locator('#takeover').click();
    await expect(page.locator('#mode')).toHaveText('手动');
    assert.equal(demo.hub.motor.state!.axes.rudder!.target_deg, null);
    await expect(page.locator('#control-reason')).toContainText('人工接管');

    await page.locator('#follow').click(); await confirm(page);
    await expect(page.locator('#mode')).toHaveText('自动');
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await expect(page.locator('#mode')).toHaveText('手动');
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    assert.equal(demo.hub.motor.state!.axes.rudder!.target_deg, null);

    await expect(page.locator('[data-ship]')).toHaveCount(2);
    await page.locator('[data-ship="1"]').click(); await confirm(page);
    await expect(page.locator('input[name="azimuth_1.horizontal"]')).toBeVisible();
    await expect(page.locator('input[name="thruster.axis_a"]')).toBeVisible();
    await expect(page.locator('input[name="telegraph.left"]')).toHaveCount(0);
    await expect(page.locator('input[name="rudder"]')).toHaveCount(0);
    await expect(page.locator('.device[data-active="true"]')).toHaveCount(3);
    await expect(page.locator('[data-device="azimuth_2"]')).toHaveAttribute('data-active', 'true');
    await expect(page.locator('[data-device="rudder"]')).toHaveAttribute('data-active', 'false');
    assert.equal(await page.locator('[data-device="azimuth_1"] img').evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth > 0), true);
    await page.locator('[data-ship="0"]').click(); await confirm(page);
    await expect(page.locator('input[name="telegraph.left"]')).toBeVisible();
    await expect(page.locator('input[name="azimuth_1.horizontal"]')).toHaveCount(0);
    await expect(page.locator('[data-device="telegraph"]')).toHaveAttribute('data-active', 'true');
    await expect(page.locator('[data-device="azimuth_1"]')).toHaveAttribute('data-active', 'false');

    await page.locator('[data-tab="screens"]').click();
    await expect(page.locator('#role-T10 option[value="rudder"]')).toHaveCount(0);
    await expect(page.locator('#role-R4 option[value="rudder"]')).toHaveCount(1);
    await page.locator('#device-id-T10').click();
    await expect(page.locator('[data-device-key="confirm"]')).toBeDisabled();
    for (const key of 'ABCDEF') await page.locator(`[data-device-key="${key}"]`).click();
    await page.locator('[data-device-key="backspace"]').click();
    await expect(page.locator('#device-keyboard-value')).toHaveText('T10-ABCDE');
    await page.locator('[data-device-key="0"]').click();
    await page.locator('[data-device-key="confirm"]').click();
    await expect(page.locator('#device-id-T10')).toHaveValue('T10-ABCDE0');
    await page.locator('#device-id-T10').click();
    await page.locator('[data-device-key="clear"]').click();
    await expect(page.locator('#device-keyboard-value')).toHaveText('T10-');
    await page.locator('[data-device-key="cancel"]').click();
    await expect(page.locator('#device-id-T10')).toHaveValue('T10-ABCDE0');
    await page.locator('#device-id-R4').click();
    await expect(page.locator('#device-keyboard')).toBeVisible();
    for (const key of '000001') await page.locator(`[data-device-key="${key}"]`).click();
    await page.locator('[data-device-key="confirm"]').click();
    await expect(page.locator('#device-id-R4')).toHaveValue('R4-000001');
    await page.locator('#role-R4').selectOption('rudder');
    await page.locator('[data-assign-kind="R4"] button').click();
    await expect(page.locator('.device-state')).toHaveText('待确认');
    screen = await connectAsync(demo.broker.url, { username: 'R4-000001', clientId: 'R4-000001',
      password: demo.screenPassword, protocolVersion: 4, reconnectPeriod: 0 });
    await screen.subscribeAsync('screen/R4-000001/identify');
    await screen.publishAsync('screen/R4-000001/status', JSON.stringify({ online: true, size: '4', role: 'rudder',
      ready: true, setup: false, step: 5, fw: 'ui-test', ip: '127.0.0.1' }), { qos: 1, retain: true });
    await expect(page.locator('.device-state')).toHaveText('就绪');
    const identified = new Promise<string>(resolve => screen!.once('message', topic => resolve(topic)));
    await page.locator('[data-identify="R4-000001"]').click();
    assert.equal(await identified, 'screen/R4-000001/identify');
    await page.screenshot({ path: path.join(snapshots, 'screens-dark-1280.png'), fullPage: true });

    await page.locator('[data-tab="settings"]').click();
    await page.locator('[data-action="inject"]').click(); await confirm(page);
    await expect(page.locator('#mode')).toHaveText('故障锁存');
    await expect(page.locator('#notice')).toContainText('反馈故障');
    await expect(page.locator('#notice')).toContainText('舵轮');
    await expect(page.locator('#reset')).toBeDisabled();
    await page.locator('[data-action="clear"]').click();
    await expect(page.locator('#reset')).toBeEnabled();
    await page.locator('#reset').click();
    await expect(page.locator('#mode')).toHaveText('手动');
    await page.locator('#language').selectOption('Eng');
    await page.locator('#theme').selectOption('light');
    await page.locator('#appearance button').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(page.locator('[data-tab="settings"]')).toHaveText('Settings');
    await page.locator('[data-tab="overview"]').click();
    await layoutFits(page);
    await page.screenshot({ path: path.join(snapshots, 'overview-light-1280.png'), fullPage: true });
    await page.setViewportSize({ width: 1920, height: 1080 });
    await layoutFits(page);
    await page.screenshot({ path: path.join(snapshots, 'overview-light-1920x1080.png'), fullPage: true });
    await page.setViewportSize({ width: 1024, height: 600 });
    await layoutFits(page);
    await page.screenshot({ path: path.join(snapshots, 'overview-light-1024.png'), fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    for (const tab of ['overview', 'automatic', 'screens', 'settings']) {
      await page.locator(`[data-tab="${tab}"]`).click();
      await layoutFits(page);
      await page.screenshot({ path: path.join(snapshots, `${tab}-light-mobile.png`), fullPage: true });
    }
    await page.locator('[data-tab="automatic"]').click();
    await demo.hub.close();
    await expect(page.locator('#mode')).toHaveText('Offline');
    await expect(page.locator('#follow')).toBeDisabled();
    assert.deepEqual(errors, []);
  } finally { await screen?.endAsync(true); await browser?.close(); await demo.close(); }
});

test('Electron uses isolated preload, rejects arbitrary IPC and closes without stopping hub', { timeout: 45_000 }, async () => {
  const demo = await fixture();
  let desktop: Awaited<ReturnType<typeof _electron.launch>> | undefined;
  try {
    const environment = Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined));
    delete environment.ELECTRON_RUN_AS_NODE;
    environment.HUB_DATA_DIR = demo.directory;
    desktop = await _electron.launch({ args: [path.resolve('ui/electron.cjs')], env: environment });
    const page = await desktop.firstWindow();
    await expect(page.locator('[data-ship="0"]')).toBeEnabled();
    assert.equal(await page.evaluate(() => typeof (window as any).require), 'undefined');
    assert.equal(await page.evaluate(() => typeof (window as any).process), 'undefined');
    assert.equal(await page.evaluate(() => typeof window.bridge?.request), 'function');
    assert.equal(await page.evaluate(async () => {
      try { await window.bridge!.request('/health'); return false; } catch { return true; }
    }), true);
    await page.locator('[data-ship="0"]').click();
    await expect(page.locator('#mode')).toHaveText('手动');
    await page.locator('[data-tab="automatic"]').click();
    await page.locator('input[name="rudder"]').fill('5');
    await page.locator('#follow').click(); await confirm(page);
    await expect(page.locator('#mode')).toHaveText('自动');
    await page.screenshot({ path: path.join(snapshots, 'electron-auto.png') });
    await desktop.close(); desktop = undefined;
    await expect.poll(() => demo.hub.motor.state?.lease_id).toBe(null);
    assert.equal((await fetch(demo.url + '/health')).status, 200);
    assert.equal(demo.hub.motor.state!.axes.rudder!.target_deg, null);
  } finally { await desktop?.close(); await demo.close(); }
});