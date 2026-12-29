import { createIcons, Gauge, SlidersHorizontal, Monitor, Settings, Ship, CircleStop, Play,
  Hand, Crosshair, Save, Unplug, ShieldCheck, RefreshCw, LogIn, Delete } from 'lucide';
import { Controller, type Request, type Snapshot } from './controller.js';

declare global { interface Window { bridge?: { request: Request } } }
type Language = 'CHN' | 'Eng';
const copy: Record<string, [string, string]> = {
  title: ['船桥中枢', 'Bridge Control'], demo: ['本机模拟', 'LOCAL DEMO'], overview: ['概览', 'Overview'],
  localTime: ['本机时间', 'Local Time'],
  automatic: ['自动控制', 'Auto Control'], screens: ['屏幕管理', 'Screens'], settings: ['设置', 'Settings'],
  manual: ['手动', 'MANUAL'], auto: ['自动', 'AUTO'], arming: ['授权中', 'ARMING'], fault: ['故障锁存', 'FAULT'],
  notReady: ['未就绪', 'NOT READY'], offline: ['离线', 'Offline'], unknown: ['待确认', 'Unconfirmed'],
  connected: ['已连接', 'Connected'], online: ['在线', 'Online'], ready: ['就绪', 'Ready'], pending: ['等待就绪', 'Pending'],
  ship: ['船型', 'Vessel'], ship0: ['双车/常规船', 'Twin / Conventional'], ship1: ['全回转船', 'Azimuth'],
  devices: ['工作设备', 'Active Devices'], azimuth_1: ['1 号全回转', 'Azimuth 1'], azimuth_2: ['2 号全回转', 'Azimuth 2'],
  rudder: ['舵轮', 'Rudder'], 'telegraph.left': ['左车钟', 'Port Telegraph'], 'telegraph.right': ['右车钟', 'Stbd Telegraph'],
  'thruster.axis_a': ['侧推 A 轴', 'Thruster A'], 'thruster.axis_b': ['侧推 B 轴', 'Thruster B'],
  'azimuth_1.horizontal': ['1 号全回转方向', 'Azimuth 1 Angle'], 'azimuth_1.lever': ['1 号全回转推力', 'Azimuth 1 Lever'],
  'azimuth_2.horizontal': ['2 号全回转方向', 'Azimuth 2 Angle'], 'azimuth_2.lever': ['2 号全回转推力', 'Azimuth 2 Lever'],
  actual: ['实际', 'Actual'], target: ['目标', 'Target'], settled: ['已到位', 'Reached'], moving: ['跟随中', 'Tracking'],
  sync: ['同步', 'Sync'], direction: ['方向', 'Direction'], gear: ['挡位', 'Gear'],
  standby: ['待命', 'Standby'], stop: ['软件停止', 'Software Stop'], startShort: ['启动', 'Start'], stopShort: ['停止', 'Stop'],
  enable: ['启用模拟跟随', 'Enable Demo Follow'],
  takeover: ['模拟人工接管', 'Simulate Takeover'], reset: ['复位故障', 'Reset Fault'],
  selectShip: ['尚未选择船型', 'No Vessel Selected'], feedback: ['模拟反馈', 'Simulated Feedback'],
  activeAxes: ['活动轴', 'Active Axes'], screenCount: ['已发现屏幕', 'Discovered Screens'],
  quality: ['数据来源', 'Data Source'], simulated: ['模拟电机', 'Simulated Motor'], events: ['会话事件', 'Session Events'],
  noEvents: ['暂无事件', 'No events'], noScreens: ['尚无屏幕上报', 'No Screen Reports'],
  registered: ['已配置', 'Configured'], reported: ['设备上报', 'Reported'], role: ['角色', 'Role'],
  device: ['设备 ID', 'Device ID'], assign: ['保存角色', 'Save Role'], identify: ['识别', 'Identify'],
  screensT10: ['10.1 寸屏', '10.1-inch Screens'], screensR4: ['4 寸屏', '4-inch Screens'],
  erase: ['删除一位', 'Backspace'], clearId: ['清空', 'Clear'],
  identifySent: ['识别请求已发送，等待实屏确认', 'Identify requested; awaiting device confirmation'],
  configSaved: ['配置已保存', 'Configuration saved'], start: ['立即进入运行', 'Start Screen Runtime'],
  startSent: ['运行状态已请求', 'Runtime requested'], display: ['显示', 'Appearance'],
  language: ['语言', 'Language'], theme: ['主题', 'Theme'], dark: ['深色', 'Dark'], light: ['浅色', 'Light'],
  save: ['保存设置', 'Save Settings'], connection: ['连接状态', 'Connections'],
  backend: ['中枢后台', 'Hub'], motor: ['Python 模拟驱动', 'Python Mock Driver'],
  mqtt: ['MQTT 屏幕网关', 'MQTT Gateway'], external: ['现场 UDP / 真实电机', 'Field UDP / Physical Motors'],
  disabled: ['未接入', 'Not Connected'], unavailable: ['无有效反馈', 'Feedback Unavailable'],
  conflict: ['角色不一致', 'Role Mismatch'], maintenance: ['模拟故障', 'Demo Fault'],
  inject: ['注入反馈故障', 'Inject Feedback Fault'], clear: ['清除故障条件', 'Clear Fault Condition'],
  confirm: ['确认', 'Confirm'], cancel: ['取消', 'Cancel'], confirmShip: ['切换船型并撤销当前目标？', 'Change vessel and revoke current targets?'],
  confirmFollow: ['启用以下模拟轴目标？', 'Enable these simulated axis targets?'],
  confirmFault: ['注入模拟反馈故障并撤销控制？', 'Inject simulated feedback fault and revoke control?'],
  localAccess: ['本机访问', 'Local Access'], token: ['访问令牌', 'Access Token'], login: ['连接', 'Connect'],
  accessRequired: ['等待本机认证', 'Authentication Required'], failed: ['请求失败', 'Request Failed'],
  foreign: ['自动会话由其他客户端持有', 'Auto session belongs to another client'],
  reconnect: ['后台连接中断', 'Hub Connection Lost'], state: ['控制状态', 'Control State'],
  firmware: ['固件', 'Firmware'], none: ['未分配', 'Unassigned'], steering: ['操舵', 'Steering'],
  telegraph: ['车钟', 'Telegraph'], anchor: ['锚机', 'Anchor'], log_sounder: ['计程 / 测深', 'Log / Sounder'],
  tug: ['拖轮', 'Tug'], line: ['缆绳', 'Mooring'], thruster: ['侧推', 'Thruster'],
  wind_dir: ['风向', 'Wind Direction'], rpm_l: ['左转速', 'Port RPM'], rpm_r: ['右转速', 'Stbd RPM'],
  speed: ['航速', 'Speed'], wind_speed: ['风速', 'Wind Speed'], rot: ['转向率', 'Rate of Turn'], clock: ['时钟', 'Clock'],
  RELEASED: ['控制已释放', 'Control released'], MANUAL_TAKEOVER: ['人工接管，已退出自动', 'Manual takeover; auto disengaged'],
  MODE_CHANGED: ['船型已切换', 'Vessel changed'], FAULT_RESET: ['故障已复位，保持手动', 'Fault reset; manual mode'],
  LEASE_EXPIRED: ['控制租约超时', 'Control lease expired'], LOOP_OVERRUN: ['控制循环超时', 'Control loop overrun'],
  FEEDBACK_STALE: ['反馈故障', 'Feedback fault'], NEW_SESSION: ['新会话', 'New session'],
  CONTROL_REVOKED: ['授权已撤销', 'Control revoked'], STALE_CONTROL_STATE: ['控制状态已变化', 'Control state changed'],
  CONNECTION_LOST: ['连接中断，自动控制已停止续租', 'Connection lost; auto renewal stopped'],
  UNAUTHORIZED: ['认证失败', 'Authentication failed'], ROLE_OCCUPIED: ['操作角色已被占用', 'Operation role occupied'],
  CONFIG_CONFLICT: ['配置已变化，请重新保存', 'Configuration changed; save again'],
  NOT_READY: ['控制尚未就绪', 'Control not ready'], OUT_OF_RANGE: ['目标超出范围', 'Target out of range'],
  DRIVER_FAULT: ['驱动故障未复位', 'Driver fault not reset'], COMMAND_LIMIT_RESTART_REQUIRED: ['会话记录已满，需要重启后台', 'Session history full; restart hub'],
};
const axes: Record<string, number> = { rudder: 35, 'telegraph.left': 90, 'telegraph.right': 90,
  'thruster.axis_a': 90, 'thruster.axis_b': 90, 'azimuth_1.horizontal': 180, 'azimuth_1.lever': 90,
  'azimuth_2.horizontal': 180, 'azimuth_2.lever': 90 };
const devices = [['thruster', 'thruster'], ['telegraph', 'telegraph'], ['azimuth_1', 'azimuth-1'],
  ['azimuth_2', 'azimuth-2'], ['rudder', 'rudder']] as const;
const roles = { T10: ['none', 'steering', 'telegraph', 'anchor', 'log_sounder', 'tug', 'line', 'thruster'],
  R4: ['none', 'wind_dir', 'rpm_l', 'rpm_r', 'speed', 'wind_speed', 'rot', 'rudder', 'clock'] };
const app = document.querySelector<HTMLDivElement>('#app')!;
let language: Language = 'CHN';
let tab = 'overview';
let layout = '';
let deviceLayout = '';
let keyboardTarget: HTMLInputElement | null = null;
let keyboardDigits = '';
let token = '';
let loggedIn = !!window.bridge;
let pending = false;
let notice = '';
let observedMode = '';
let active = !document.hidden;
const startedAt = performance.now();
const drafts: Record<string, string> = {};
const events: { at: string; key: string }[] = [];
const clockFormat = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});
const translate = (key: string) => copy[key]?.[language === 'CHN' ? 0 : 1] ?? key;
const escape = (value: unknown) => String(value ?? '').replace(/[&<>"']/g,
  character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);
const icon = (name: string) => `<i data-lucide="${name}" aria-hidden="true"></i>`;
const text = (key: string) => escape(translate(key));
const option = (value: string, selected: string) => `<option value="${escape(value)}" ${value === selected ? 'selected' : ''}>${text(value)}</option>`;
const activeAxes = () => Object.keys(axes).filter(axis => controller.state?.motor?.active_groups.includes(axis.split('.')[0]!));
const mode = () => !controller.connected ? 'offline' : !controller.fresh ? 'unavailable' :
  ({ MANUAL: 'manual', AUTO: 'auto', ARMING: 'arming', FAULT: 'fault' }[controller.state?.motor?.control_mode ?? ''] ?? 'notReady');
const request: Request = async (route, method = 'GET', body) => {
  if (window.bridge) return window.bridge.request(route, method, body);
  const response = await fetch(route, { method, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(1500), cache: 'no-store', redirect: 'error' });
  const value = await response.json();
  if (!response.ok) throw new Error(value.reason ?? value.error ?? `HTTP_${response.status}`);
  return value;
};
const controller = new Controller(request, render, message => { notice = message; log(message); });

function statusClass(axisIds: string[]) {
  if (!controller.fresh || !controller.state?.motor_connected) return 'warning';
  return axisIds.some(axisId => controller.state?.motor?.axes[axisId]?.fault) ? 'warning' : 'good';
}

function log(key: string) {
  events.unshift({ at: new Date().toLocaleTimeString('en-GB'), key });
  events.splice(12);
}

function icons() { createIcons({ icons: { Gauge, SlidersHorizontal, Monitor, Settings, Ship, CircleStop,
  Play, Hand, Crosshair, Save, Unplug, ShieldCheck, RefreshCw, LogIn, Delete } }); }

function updateClock() {
  const clock = document.querySelector<HTMLTimeElement>('#header-clock');
  if (!clock) return;
  const now = new Date();
  clock.textContent = clockFormat.format(now);
  clock.dateTime = now.toISOString();
}

setInterval(updateClock, 1000);

function shell() {
  app.innerHTML = `<header><div class="brand"><img src="/ui/logo.png" alt="HJH" width="44" height="44">
    <div><h1>${text('title')}</h1><span class="brand-sub">BRIDGE CONTROL</span></div></div>
    <div class="header-state"><span class="demo">${text('demo')}</span><strong id="mode" role="status"></strong></div>
    <div class="header-end"><div class="links"><span id="python-link">PYTHON</span><span id="mqtt-link">MQTT</span></div>
      <time id="header-clock" class="header-clock" aria-label="${text('localTime')}" title="${text('localTime')}"></time></div></header>
    <main><div id="notice" role="status" hidden></div><div id="view"></div></main>
    <footer><nav aria-label="${text('title')}">${[['overview', 'gauge'], ['automatic', 'sliders-horizontal'], ['screens', 'monitor'], ['settings', 'settings']]
      .map(([name, glyph]) => `<button data-tab="${name}" aria-current="${tab === name ? 'page' : 'false'}">${icon(glyph!)}<span>${text(name!)}</span></button>`).join('')}</nav>
      <button id="stop" class="danger" data-action="stop">${icon('circle-stop')}<span>${text('stop')}</span></button></footer>
    <dialog id="confirm"><h2 id="confirm-title"></h2><p id="confirm-detail"></p><div class="dialog-actions">
      <button id="cancel">${text('cancel')}</button><button id="accept" class="primary">${text('confirm')}</button></div></dialog>`;
  app.removeAttribute('aria-busy');
  updateClock();
}

function heading() {
  return `<div class="section-heading"><h2>${text(tab)}</h2>${tab === 'overview' ? '' : `<span class="caption">${text('feedback')}</span>`}</div>`;
}

function vesselPanel() {
  const ship = controller.state?.motor?.ship;
  const groups = controller.state?.motor?.active_groups ?? [];
  return `<aside class="vessel-panel"><div class="vessel-selector" role="group" aria-label="${text('ship')}">${[0, 1].map(value =>
      `<button class="mutating" data-ship="${value}" aria-pressed="${ship === value}">${icon('ship')}<span>${text(`ship${value}`)}</span></button>`).join('')}</div>
    <div class="device-board" role="list" aria-label="${text('devices')}">${devices.map(([group, file]) =>
      `<figure class="device" role="listitem" data-device="${group}" data-active="${groups.includes(group)}">
        <img src="/ui/devices/${file}.png" alt="" width="120" height="120"><figcaption>${text(group)}</figcaption></figure>`).join('')}</div></aside>`;
}

function instruments() {
  if (!activeAxes().length) return `<div class="empty">${icon('ship')}<h3>${text('selectShip')}</h3></div>`;
  return `<div class="instruments">${activeAxes().map(axis => `<section class="instrument ${axis === 'rudder' ? 'rudder' : ''}">
    <div class="instrument-heading"><h3>${text(axis)}</h3><span data-axis-state="${axis}" class="caption"></span></div>
    ${axis === 'rudder' ? '<canvas id="rudder-dial" width="640" height="340" aria-label="Rudder angle"></canvas>' : ''}
    <div class="readings"><div><span class="caption">${text('actual')}</span><strong data-actual="${axis}">--</strong></div>
    <div class="target"><span class="caption">${text('target')}</span><strong data-target="${axis}">--</strong></div></div>
    ${axis === 'rudder' ? '' : `<div class="position-track"><div class="port"></div><div class="stbd"></div><span data-marker="${axis}"></span></div>
    <div class="scale"><span>-${axes[axis]}°</span><span>0</span><span>+${axes[axis]}°</span></div>`}</section>`).join('')}</div>`;
}

function thrusterPanel() {
  return `<section class="ops-top panel">
    <div class="ops-head">
      <div class="button-stack"><button disabled>${text('startShort')}</button><button disabled>${text('stopShort')}</button></div>
      <div class="lights"><span class="status-dot ${statusClass(['thruster.axis_a'])}"></span><span class="status-dot ${statusClass(['thruster.axis_b'])}"></span></div>
    </div>
    <div class="ops-bars">
      <div class="ops-bar"><span class="ops-value" data-actual="thruster.axis_a">--</span>
        <div class="position-track"><div class="port"></div><div class="stbd"></div><span data-marker="thruster.axis_a"></span></div>
        <span class="ops-value" data-target="thruster.axis_a">--</span></div>
      <div class="ops-bar"><span class="ops-value" data-actual="thruster.axis_b">--</span>
        <div class="position-track"><div class="port"></div><div class="stbd"></div><span data-marker="thruster.axis_b"></span></div>
        <span class="ops-value" data-target="thruster.axis_b">--</span></div>
    </div>
    <button class="sync-tag" disabled>${text('sync')}</button>
  </section>`;
}

function conventionalPanel() {
  const telegraphCard = (axis: 'telegraph.left' | 'telegraph.right', mirrored: boolean) => `<section class="side-column panel ${mirrored ? 'mirrored' : ''}">
      <div class="telegraph-grid">
        <div class="side-head">${mirrored
          ? `<div class="light-stack"><span class="status-dot ${statusClass([axis])}"></span><span class="status-dot ${statusClass([axis])}"></span></div><div class="button-stack"><button disabled>${text('startShort')}</button><button disabled>${text('stopShort')}</button></div>`
          : `<div class="button-stack"><button disabled>${text('startShort')}</button><button disabled>${text('stopShort')}</button></div><div class="light-stack"><span class="status-dot ${statusClass([axis])}"></span><span class="status-dot ${statusClass([axis])}"></span></div>`}</div>
        <div class="telegraph-angle-box"><strong class="ops-number" data-actual="${axis}">--</strong></div>
        <div class="telegraph-sync-box"><button class="sync-mini" disabled>${text('sync')}</button></div>
        <div class="telegraph-track-shell"><div class="position-track vertical"><div class="port"></div><div class="stbd"></div><span data-vertical-marker="${axis}"></span></div></div>
      </div>
    </section>`;
  return `<div class="ops-main mode-conventional">
    ${telegraphCard('telegraph.left', false)}
    <section class="center-column panel">
      <canvas id="rudder-dial" width="820" height="620" aria-label="Rudder angle"></canvas>
      <strong class="rudder-center-value" data-actual="rudder">--</strong>
    </section>
    ${telegraphCard('telegraph.right', true)}
  </div>`;
}

function azimuthDial(id: 1 | 2) {
  const prefix = `azimuth_${id}`;
  return `<section class="azimuth-dial panel">
    <div class="azimuth-arc" aria-hidden="true"></div>
    <div class="azimuth-body">
      <div class="side-head"><div class="button-stack"><button disabled>${text('startShort')}</button><button disabled>${text('stopShort')}</button></div>
      <div class="light-stack"><span class="status-dot ${statusClass([`${prefix}.horizontal`])}"></span><span class="status-dot ${statusClass([`${prefix}.lever`])}"></span></div></div>
      <div class="position-track vertical"><div class="port"></div><div class="stbd"></div><span data-vertical-marker="${prefix}.lever"></span></div>
      <div class="azimuth-values"><span class="caption">${text('direction')}</span><strong data-actual="${prefix}.horizontal">--</strong>
        <span class="caption">${text('gear')}</span><strong data-actual="${prefix}.lever">--</strong></div>
    </div>
  </section>`;
}

function azimuthPanel() {
  return `<div class="ops-main mode-azimuth">${azimuthDial(1)}<button class="sync-wide" disabled>${text('sync')}</button>${azimuthDial(2)}</div>`;
}

function overviewFooter() {
  if (!controller.state) return '';
  const state = controller.state;
  const rows = [
    { label: text('backend'), value: controller.connected ? text('connected') : text('offline'), good: controller.connected },
    { label: text('motor'), value: state.motor_connected ? text('connected') : text('offline'), good: !!state.motor_connected },
    { label: text('mqtt'), value: state.mqtt_connected ? text('connected') : text('offline'), good: !!state.mqtt_connected },
    { label: text('state'), value: text(mode()), good: mode() === 'auto' || mode() === 'manual' },
  ];
  const recent = events.slice(0, 6);
  return `<section class="panel overview-footer">
    <div>
      <h3>${text('connection')}</h3>
      <div class="overview-kv">${rows.map(row => `<div class="overview-item"><span class="caption">${row.label}</span>
        <strong class="${row.good ? 'good' : 'warning'}">${row.value}</strong></div>`).join('')}</div>
    </div>
    <div>
      <h3>${text('events')}</h3>
      <ul class="overview-events">${recent.length
        ? recent.map(event => `<li><time>${escape(event.at)}</time><span>${text(event.key)}</span></li>`).join('')
        : `<li class="caption">${text('noEvents')}</li>`}</ul>
    </div>
  </section>`;
}

function overviewBoard() {
  if (!activeAxes().length) return `<div class="empty">${icon('ship')}<h3>${text('selectShip')}</h3></div>`;
  return `<div class="ops-layout">${thrusterPanel()}${controller.state?.motor?.ship === 1 ? azimuthPanel() : conventionalPanel()}</div>`;
}

function view() {
  if (tab === 'overview') return `${heading()}<div class="split">${vesselPanel()}<div class="split-main">${overviewBoard()}</div></div>`;
  if (tab === 'automatic') return `${heading()}<div class="split">${vesselPanel()}<div class="split-main"><form id="targets"><div class="target-grid">${activeAxes().map(axis =>
    `<label class="target-control"><span>${text(axis)}</span><span class="caption"><span>${text('actual')} <b data-actual="${axis}">--</b></span><span>${text('target')} <b data-target="${axis}">--</b></span></span>
      <input aria-label="${text(axis)}" name="${axis}" type="number" inputmode="decimal" min="${-axes[axis]!}" max="${axes[axis]}" step="0.5" required value="${escape(drafts[axis] ?? '0')}">
      <input aria-label="${text(axis)} ${text('target')}" data-slider="${axis}" type="range" min="${-axes[axis]!}" max="${axes[axis]}" step="0.5" value="${escape(drafts[axis] ?? '0')}">
      <span class="scale"><span>-${axes[axis]}°</span><span>+${axes[axis]}°</span></span></label>`).join('')}</div></form>
    <div class="action-row"><button class="primary" id="follow" data-action="follow">${icon('play')}${text('enable')}</button>
    <button id="takeover" data-action="takeover">${icon('hand')}${text('takeover')}</button>
    <button id="reset" data-action="reset">${icon('refresh-cw')}${text('reset')}</button></div><p id="control-reason" class="caption"></p></div></div>`;
  if (tab === 'screens') return `<div class="section-heading"><h2>${text('screens')}</h2><button class="mutating" data-action="start">${icon('play')}${text('start')}</button></div>
    <div class="screen-groups">${(['T10', 'R4'] as const).map(kind => `<section class="screen-group" data-screen-kind="${kind}">
      <h3>${text(kind === 'T10' ? 'screensT10' : 'screensR4')}</h3><div id="device-list-${kind}"></div>
      <form class="assignment" data-assign-kind="${kind}"><label for="device-id-${kind}">${text('device')}
      <input id="device-id-${kind}" name="device_id" data-device-kind="${kind}" placeholder="${kind}-000001" pattern="${kind}-[0-9A-F]{6}" maxlength="${kind.length + 7}" required autocapitalize="characters" autocomplete="off" spellcheck="false" aria-haspopup="dialog"></label>
      <label for="role-${kind}">${text('role')}<select id="role-${kind}" name="role">${roles[kind].map(value => option(value, 'none')).join('')}</select></label>
      <button class="primary mutating" type="submit">${icon('save')}${text('assign')}</button></form></section>`).join('')}</div>
    <dialog id="device-keyboard" class="device-keyboard" aria-labelledby="device-keyboard-title">
      <h3 id="device-keyboard-title">${text('device')}</h3><output id="device-keyboard-value" aria-live="polite"></output>
      <div class="device-keyboard-keys">${'0123456789ABCDEF'.split('').map(key => `<button type="button" data-device-key="${key}">${key}</button>`).join('')}</div>
      <div class="device-keyboard-actions"><button type="button" data-device-key="backspace" aria-label="${text('erase')}" title="${text('erase')}">${icon('delete')}</button>
      <button type="button" data-device-key="clear">${text('clearId')}</button><button type="button" data-device-key="cancel">${text('cancel')}</button>
      <button type="button" class="primary" data-device-key="confirm" disabled>${text('confirm')}</button></div></dialog>`;
  const config = controller.state!.configuration;
  return `<div class="section-heading"><h2>${text('settings')}</h2><span class="caption">${text('demo')}</span></div>
    <section class="settings-section"><h3>${text('display')}</h3><form id="appearance" class="appearance">
    <label>${text('language')}<select id="language"><option value="CHN" ${config.language === 'CHN' ? 'selected' : ''}>中文</option><option value="Eng" ${config.language === 'Eng' ? 'selected' : ''}>English</option></select></label>
    <label>${text('theme')}<select id="theme">${['dark', 'light'].map(value => option(value, config.theme)).join('')}</select></label>
    <button class="primary mutating" type="submit">${icon('save')}${text('save')}</button></form></section>
    <section class="settings-section"><h3>${text('connection')}</h3><dl class="connection-list">
    <div><dt>${text('backend')}</dt><dd id="hub-status"></dd></div><div><dt>${text('motor')}</dt><dd id="motor-status"></dd></div>
    <div><dt>${text('mqtt')}</dt><dd id="mqtt-status"></dd></div><div><dt>${text('external')}</dt><dd>${text('disabled')}</dd></div></dl></section>
    <section class="settings-section"><h3>${text('maintenance')}</h3><div class="action-row"><label>${text('device')}
    <select id="fault-axis">${Object.keys(axes).map(axis => option(axis, 'rudder')).join('')}</select></label>
    <button class="mutating" data-action="inject">${text('inject')}</button><button class="mutating" data-action="clear">${text('clear')}</button>
    <button id="reset" data-action="reset">${icon('refresh-cw')}${text('reset')}</button></div></section>`;
}

function updateDevices(state: Snapshot) {
  if (!document.querySelector('#device-list-T10')) return;
  const fingerprint = JSON.stringify([state.devices, state.configuration.roles, language, controller.connected, state.mqtt_connected]);
  if (fingerprint === deviceLayout) return;
  deviceLayout = fingerprint;
  const ids = [...new Set([...Object.keys(state.configuration.roles), ...state.devices.map(device => device.id)])].sort();
  for (const kind of ['T10', 'R4'] as const) {
  const element = document.querySelector(`#device-list-${kind}`)!;
  const matchingIds = ids.filter(id => id.startsWith(`${kind}-`));
  element.innerHTML = matchingIds.length ? matchingIds.map(id => {
    const device = state.devices.find(value => value.id === id);
    const status = !controller.connected || !state.mqtt_connected || device?.online == null ? 'unknown' :
      device.online ? device.conflict ? 'conflict' : device.ready ? 'ready' : 'pending' : 'offline';
    return `<article class="device-row"><div class="device-symbol">${icon('monitor')}<small>${id.startsWith('R4') ? '4"' : '10.1"'}</small></div>
    <div class="device-info"><h3>${escape(id)}</h3><p>${text('registered')}: ${text(state.configuration.roles[id] ?? 'none')} · ${text('reported')}: ${text(device?.role ?? 'none')}</p>
    <span class="caption">${escape(device?.ip || '--')} · ${text('firmware')} ${escape(device?.fw || '--')}</span></div>
    <span class="device-state ${status === 'ready' ? 'good' : 'warning'}">${text(status)}</span>
    <button data-identify="${escape(id)}" title="${text('identify')}" aria-label="${text('identify')} ${escape(id)}" ${status === 'unknown' || status === 'offline' ? 'disabled' : ''}>${icon('crosshair')}</button></article>`;
  }).join('') : `<div class="screen-empty caption">${text('noScreens')}</div>`;
  }
  icons();
}

function updateDeviceKeyboard() {
  setText('#device-keyboard-value', `${keyboardTarget?.dataset.deviceKind ?? ''}-${keyboardDigits}`);
  disable('[data-device-key="confirm"]', keyboardDigits.length !== 6);
}

function openDeviceKeyboard(input: HTMLInputElement) {
  const dialog = document.querySelector<HTMLDialogElement>('#device-keyboard');
  if (!dialog || dialog.open) return;
  keyboardTarget = input;
  keyboardDigits = input.value.replace(/^(T10|R4)-/i, '').toUpperCase().replace(/[^0-9A-F]/g, '').slice(0, 6);
  updateDeviceKeyboard();
  dialog.showModal();
}

function drawRudder() {
  const canvas = document.querySelector<HTMLCanvasElement>('#rudder-dial');
  const context = canvas?.getContext('2d');
  if (!canvas || !context) return;
  const style = getComputedStyle(document.documentElement);
  const color = (name: string) => style.getPropertyValue(name).trim();
  const bounds = canvas.getBoundingClientRect();
  const displayScale = Math.min(bounds.width / canvas.width, bounds.height / canvas.height);
  if (displayScale <= 0) return;
  const arcThickness = (parseFloat(style.getPropertyValue('--progress-thickness')) || 30) / displayScale;
  context.clearRect(0, 0, canvas.width, canvas.height);
  const centerX = canvas.width / 2;
  const centerY = canvas.height - 38;
  const radius = Math.min(canvas.width * 0.44, canvas.height * 0.80) * 1.1;
  const angleAt = (value: number) => (-90 + value * 1.7) * Math.PI / 180;
  context.lineCap = 'round';

  // Back ring so dense ticks/arcs read like a mechanical dial.
  context.strokeStyle = '#243447';
  context.globalAlpha = 0.75;
  context.lineWidth = 16;
  context.beginPath();
  context.arc(centerX, centerY, radius, angleAt(-45), angleAt(45));
  context.stroke();
  context.globalAlpha = 1;

  // Segmented blue arc (left deep blue, right cyan blue) with tiny gaps.
  for (const [minimum, maximum, stroke] of [[-45, 0, '#2f7fbe'], [0, 45, '#39c4ff']] as const) {
    for (let degree = minimum; degree < maximum; degree += 1) {
      context.strokeStyle = stroke;
      context.lineWidth = arcThickness;
      context.beginPath();
      context.arc(centerX, centerY, radius, angleAt(degree + 0.08), angleAt(degree + 0.82));
      context.stroke();
    }
  }

  context.textAlign = 'center';
  context.textBaseline = 'middle';

  // Three-level tick system: 1 deg micro ticks, 5 deg medium, 10 deg major.
  for (let degree = -45; degree <= 45; degree += 1) {
    const angle = angleAt(degree);
    const major = degree % 10 === 0;
    const medium = !major && degree % 5 === 0;
    // Ticks point inward (toward center) to match mechanical rudder dials.
    const outer = radius - 2;
    const inner = radius - (major ? 24 : medium ? 16 : 10);
    context.strokeStyle = '#d5e6fb';
    context.globalAlpha = major ? 0.94 : medium ? 0.68 : 0.42;
    context.lineWidth = major ? 3.8 : medium ? 2.5 : 1.6;
    context.beginPath();
    context.moveTo(centerX + Math.cos(angle) * inner, centerY + Math.sin(angle) * inner);
    context.lineTo(centerX + Math.cos(angle) * outer, centerY + Math.sin(angle) * outer);
    context.stroke();
  }
  context.globalAlpha = 1;

  // Numeric labels, closer to real rudder dials.
  context.fillStyle = color('--text');
  context.font = '700 34px Montserrat';
  context.fillText('0', centerX, centerY - (radius - 44));
  context.font = '700 28px Montserrat';
  for (const value of [10, 20, 30, 40]) {
    for (const side of [-1, 1] as const) {
      const angle = angleAt(value * side);
      context.fillStyle = '#c2d4ea';
      context.fillText(String(value), centerX + Math.cos(angle) * (radius - 46), centerY + Math.sin(angle) * (radius - 46));
    }
  }
  for (const side of [-1, 1] as const) {
    const angle = angleAt(45 * side);
    context.fillStyle = '#9fb4cc';
    context.fillText('45', centerX + Math.cos(angle) * (radius - 42), centerY + Math.sin(angle) * (radius - 42));
  }

  // Port / starboard labels.
  context.font = '700 22px Montserrat';
  context.fillStyle = '#9fb4cc';
  context.fillText('PORT', centerX + Math.cos(angleAt(-45)) * (radius - 74), centerY + Math.sin(angleAt(-45)) * (radius - 74) + 18);
  context.fillText('STBD', centerX + Math.cos(angleAt(45)) * (radius - 74), centerY + Math.sin(angleAt(45)) * (radius - 74) + 18);
  context.font = '700 24px Montserrat';
  context.fillStyle = '#b9cde3';
  context.fillText('RUDDER ANGLE', centerX, centerY - (radius - 170));

  const axis = controller.state?.motor?.axes.rudder;
  const value = controller.fresh && axis && !axis.fault ? axis.actual_deg : 0;
  const clamped = Math.max(-45, Math.min(45, value));
  const angle = angleAt(clamped);
  const ux = Math.cos(angle), uy = Math.sin(angle);
  const px = -uy, py = ux;

  const drawArrowNeedle = (offset: number, fill: string) => {
    const tipLen = radius - 28 + offset;
    const headBack = radius - 70 + offset;
    const tailLen = 34;
    const halfTail = 6;
    const halfHead = 14;
    context.fillStyle = fill;
    context.beginPath();
    context.moveTo(centerX - ux * tailLen + px * halfTail, centerY - uy * tailLen + py * halfTail);
    context.lineTo(centerX + ux * headBack + px * halfHead, centerY + uy * headBack + py * halfHead);
    context.lineTo(centerX + ux * tipLen, centerY + uy * tipLen);
    context.lineTo(centerX + ux * headBack - px * halfHead, centerY + uy * headBack - py * halfHead);
    context.lineTo(centerX - ux * tailLen - px * halfTail, centerY - uy * tailLen - py * halfTail);
    context.closePath();
    context.fill();
  };

  drawArrowNeedle(2, '#24455f');
  drawArrowNeedle(0, '#eef6ff');

  // Bow icon at pivot center.
  context.strokeStyle = '#d5e7fb';
  context.lineWidth = 3.4;
  context.beginPath();
  context.moveTo(centerX, centerY - 70);
  context.quadraticCurveTo(centerX + 26, centerY - 38, centerX + 36, centerY + 14);
  context.lineTo(centerX + 18, centerY + 62);
  context.lineTo(centerX - 18, centerY + 62);
  context.lineTo(centerX - 36, centerY + 14);
  context.quadraticCurveTo(centerX - 26, centerY - 38, centerX, centerY - 70);
  context.stroke();
  context.beginPath();
  context.moveTo(centerX, centerY - 34);
  context.lineTo(centerX, centerY + 44);
  context.stroke();

  context.fillStyle = '#1a2a3b';
  context.beginPath();
  context.arc(centerX, centerY, 24, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = '#eef6ff';
  context.beginPath();
  context.arc(centerX, centerY, 13, 0, Math.PI * 2);
  context.fill();
}

function render() {
  if (!loggedIn) return;
  if (!controller.state) {
    app.innerHTML = `<div class="empty" role="status">Connecting...
      <span class="caption">${escape(translate(notice || 'reconnect'))}</span>
      ${performance.now() - startedAt > 2500 ? '<button id="retry-connect" class="primary">Retry</button>' : ''}
    </div>`;
    const retry = document.querySelector<HTMLButtonElement>('#retry-connect');
    if (retry) retry.onclick = () => { notice = ''; void controller.poll(true); };
    return;
  }
  const state = controller.state;
  language = state.configuration.language;
  document.documentElement.lang = language === 'CHN' ? 'zh-CN' : 'en';
  document.documentElement.dataset.theme = state.configuration.theme;
  document.title = translate('title');
  const key = `${tab}:${language}:${state.motor?.ship}:${state.hub_session}`;
  if (key !== layout) {
    if (layout && layout.split(':')[2] !== String(state.motor?.ship)) Object.keys(drafts).forEach(axis => delete drafts[axis]);
    layout = key; deviceLayout = ''; shell();
    document.querySelector('#view')!.innerHTML = view(); icons();
  }
  const observed = `${state.hub_session}:${state.motor?.control_mode}:${state.motor?.reason}`;
  if (observed !== observedMode) { observedMode = observed; log(state.motor?.reason ?? mode()); }
  setText('#mode', translate(mode()));
  document.querySelector('#mode')!.className = mode() === 'auto' ? 'good' : ['fault', 'offline', 'unavailable'].includes(mode()) ? 'warning' : '';
  for (const [selector, online] of [['#python-link', controller.fresh && state.motor_connected], ['#mqtt-link', controller.connected && state.mqtt_connected]] as const) {
    document.querySelector(selector)!.className = online ? 'good' : 'warning';
  }
  const banner = document.querySelector<HTMLElement>('#notice')!;
  const fault = state.motor?.control_mode === 'FAULT';
  const bannerText = !controller.connected ? 'reconnect' : !controller.fresh ? 'unavailable' : fault ? state.motor?.reason ?? 'fault' : notice;
  banner.hidden = !bannerText;
  banner.textContent = translate(bannerText) + (fault ? ' · ' + Object.entries(state.motor!.axes)
    .filter(([, axis]) => axis.fault).map(([axis]) => translate(axis)).join(' / ') : '');
  for (const element of document.querySelectorAll<HTMLElement>('[data-actual], [data-target], [data-axis-state]')) {
    const axis = state.motor?.axes[element.dataset.actual ?? element.dataset.target ?? element.dataset.axisState ?? ''];
    const valid = controller.fresh && state.motor_connected && axis && !axis.fault;
    element.textContent = element.dataset.axisState ? translate(!valid ? 'unavailable' : axis.target_deg === null ? 'standby' : axis.settled ? 'settled' : 'moving') :
      !valid ? '--' : (element.dataset.actual ? axis.actual_deg.toFixed(1) : axis.target_deg?.toFixed(1) ?? '--') + '°';
  }
  for (const marker of document.querySelectorAll<HTMLElement>('[data-marker]')) {
    const name = marker.dataset.marker!;
    marker.hidden = !controller.fresh || !!state.motor?.axes[name]?.fault;
    marker.style.left = `${50 + (state.motor?.axes[name]?.actual_deg ?? 0) / axes[name]! * 50}%`;
  }
  for (const marker of document.querySelectorAll<HTMLElement>('[data-vertical-marker]')) {
    const name = marker.dataset.verticalMarker!;
    marker.hidden = !controller.fresh || !!state.motor?.axes[name]?.fault;
    marker.style.bottom = `${50 + (state.motor?.axes[name]?.actual_deg ?? 0) / axes[name]! * 50}%`;
  }
  setText('#screen-count', state.devices.length.toString().padStart(2, '0'));
  const list = document.querySelector('#events');
  if (list) list.innerHTML = events.slice(0, 4).map(event => `<li><time>${escape(event.at)}</time><span>${text(event.key)}</span></li>`).join('');
  const blocked = pending || controller.busy || !controller.fresh;
  for (const input of document.querySelectorAll<HTMLInputElement>('#targets input')) {
    input.disabled = blocked || state.motor?.control_mode !== 'MANUAL';
  }
  for (const button of document.querySelectorAll<HTMLButtonElement>('.mutating')) button.disabled = blocked;
  disable('#stop', !controller.connected);
  disable('#follow', blocked || !state.motor_connected || state.motor?.control_mode !== 'MANUAL' || !activeAxes().length);
  disable('#takeover', blocked || state.motor?.control_mode !== 'AUTO');
  disable('#reset', blocked || state.motor?.control_mode !== 'FAULT' || Object.values(state.motor.axes).some(axis => axis.fault));
  setText('#control-reason', state.motor?.control_mode === 'AUTO' && !controller.owned ? translate('foreign') : translate(state.motor?.reason ?? ''));
  setText('#hub-status', translate(controller.connected ? 'connected' : 'offline'));
  setText('#motor-status', translate(controller.fresh && state.motor_connected ? 'connected' : 'unavailable'));
  setText('#mqtt-status', translate(controller.connected && state.mqtt_connected ? 'connected' : 'offline'));
  updateDevices(state); drawRudder();
}

function setText(selector: string, value: string) { const element = document.querySelector(selector); if (element) element.textContent = value; }
function disable(selector: string, value: boolean) { const element = document.querySelector<HTMLButtonElement>(selector); if (element) element.disabled = value; }
async function perform(action: () => Promise<void>, success = '') {
  if (pending) return;
  pending = true; notice = ''; render();
  try { await action(); notice = success; if (success) log(success); }
  catch (error) {
    const message = error instanceof Error ? error.message : 'failed';
    notice = Object.keys(copy).find(key => message.includes(key)) ?? message;
    log(notice);
  } finally { pending = false; render(); }
}

function confirmAction(title: string, detail = ''): Promise<boolean> {
  const dialog = document.querySelector<HTMLDialogElement>('#confirm')!;
  setText('#confirm-title', translate(title)); setText('#confirm-detail', detail);
  dialog.showModal();
  return new Promise(resolve => {
    const accept = dialog.querySelector<HTMLButtonElement>('#accept')!;
    const cancel = dialog.querySelector<HTMLButtonElement>('#cancel')!;
    accept.onclick = () => dialog.close('yes');
    cancel.onclick = () => dialog.close('no');
    dialog.addEventListener('close', () => {
      const accepted = dialog.returnValue === 'yes';
      dialog.returnValue = ''; accept.onclick = null; cancel.onclick = null; resolve(accepted);
    }, { once: true });
  });
}

app.addEventListener('click', async event => {
  const input = (event.target as Element).closest<HTMLInputElement>('input[data-device-kind]');
  if (input) { openDeviceKeyboard(input); return; }
  const button = (event.target as Element).closest<HTMLButtonElement>('button');
  if (!button || button.disabled) return;
  const key = button.dataset.deviceKey;
  if (key) {
    const dialog = document.querySelector<HTMLDialogElement>('#device-keyboard')!;
    if (key === 'cancel' || key === 'confirm') {
      if (key === 'confirm' && keyboardTarget && keyboardDigits.length === 6) {
        keyboardTarget.value = `${keyboardTarget.dataset.deviceKind}-${keyboardDigits}`;
        keyboardTarget.dispatchEvent(new Event('input', { bubbles: true }));
      }
      dialog.close(); keyboardTarget = null; return;
    }
    if (key === 'backspace') keyboardDigits = keyboardDigits.slice(0, -1);
    else if (key === 'clear') keyboardDigits = '';
    else if (/^[0-9A-F]$/.test(key) && keyboardDigits.length < 6) keyboardDigits += key;
    updateDeviceKeyboard(); return;
  }
  if (button.dataset.tab) { tab = button.dataset.tab; render(); return; }
  if (button.dataset.action === 'stop') {
    try { await controller.command('control.release'); } catch { notice = 'CONNECTION_LOST'; render(); } return;
  }
  if (pending) return;
  if (button.dataset.ship !== undefined) {
    const ship = Number(button.dataset.ship);
    if (ship === controller.state?.motor?.ship) return;
    if (controller.state?.motor?.ship != null && !await confirmAction('confirmShip')) return;
    await perform(() => controller.command('mode.apply', { ship })); return;
  }
  if (button.dataset.identify) { await perform(() => controller.command('screen.identify', { device_id: button.dataset.identify }), 'identifySent'); return; }
  const action = button.dataset.action;
  if (action === 'follow') {
    if (!document.querySelector<HTMLFormElement>('#targets')!.reportValidity()) return;
    const targets = activeAxes().map(axis => ({ axis_id: axis, target_deg: Number(drafts[axis] ?? 0) }));
    if (!await confirmAction('confirmFollow', targets.map(target => `${translate(target.axis_id)} ${target.target_deg}°`).join(' / '))) return;
    await perform(() => controller.follow(targets));
  } else if (action === 'takeover') await perform(() => controller.command('demo.takeover'));
  else if (action === 'reset') await perform(() => controller.command('fault.reset'));
  else if (action === 'start') await perform(() => controller.command('system.start'), 'startSent');
  else if (action === 'inject' || action === 'clear') {
    const axis = document.querySelector<HTMLSelectElement>('#fault-axis')!.value;
    if (action === 'inject' && !await confirmAction('confirmFault')) return;
    await perform(() => controller.command('demo.fault', { axis_id: axis, enabled: action === 'inject' }));
  }
});

app.addEventListener('input', event => {
  const input = event.target as HTMLInputElement;
  const axis = input.name || input.dataset.slider;
  if (axis && axis in axes) {
    drafts[axis] = input.value;
    for (const other of document.querySelectorAll<HTMLInputElement>('#targets input')) {
      if (other !== input && (other.name === axis || other.dataset.slider === axis)) other.value = input.value;
    }
  }
  if (input.dataset.deviceKind) {
    input.value = input.value.toUpperCase();
  }
});

app.addEventListener('submit', event => {
  event.preventDefault();
  const form = event.target as HTMLFormElement;
  if (form.dataset.assignKind && form.reportValidity()) void perform(() => controller.command('screen.assign', {
    device_id: (form.elements.namedItem('device_id') as HTMLInputElement).value,
    role: (form.elements.namedItem('role') as HTMLSelectElement).value,
  }), 'configSaved');
  if (form.id === 'appearance') void perform(() => controller.appearance(
    document.querySelector<HTMLSelectElement>('#language')!.value as Language,
    document.querySelector<HTMLSelectElement>('#theme')!.value as 'dark' | 'light'), 'configSaved');
});

function login() {
  app.innerHTML = `<div class="login"><img src="/ui/logo.png" width="64" height="64" alt="HJH"><h1>${text('title')}</h1>
    <span class="demo">${text('demo')}</span><form id="login"><label>${text('token')}<input id="token" type="password" required autocomplete="off" spellcheck="false"></label>
    <button class="primary" type="submit">${icon('log-in')}${text('login')}</button><p id="login-status" role="status">${text('accessRequired')}</p></form></div>`;
  icons();
  document.querySelector('#login')!.addEventListener('submit', async event => {
    event.preventDefault(); token = document.querySelector<HTMLInputElement>('#token')!.value.trim();
    loggedIn = true; await controller.poll();
    if (!controller.connected) { loggedIn = false; token = ''; setText('#login-status', translate('UNAUTHORIZED')); }
  });
}

document.addEventListener('visibilitychange', () => {
  active = !document.hidden;
  if (!active) void controller.suspend();
});
window.addEventListener('blur', () => { active = false; void controller.suspend(); });
window.addEventListener('focus', () => { active = !document.hidden; });
window.addEventListener('pagehide', () => { active = false; void controller.suspend(); });
window.addEventListener('resize', drawRudder);
if (loggedIn) { app.innerHTML = '<div class="empty" role="status">Connecting...</div>'; void controller.poll(); }
else login();
setInterval(() => { if (loggedIn) { render(); void controller.poll(active); } }, 100);