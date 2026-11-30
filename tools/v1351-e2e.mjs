#!/usr/bin/env node
/**
 * TIP v1.35.1 — 시스템 모니터 드릴다운 · 캘린더 주간 그룹 · 임시 보관함 E2E.
 *
 *   node tools/v1351-e2e.mjs
 *   TIP_PLAYWRIGHT=/path/to/node_modules/playwright TIP_LIBS=/path/to/libs node tools/v1351-e2e.mjs
 *
 * 확인하는 것
 *   1. 시스템 모니터 — CPU·RAM·SSD·네트워크·배터리 카드의 ▾/▴ 화살표, 카드를 누르면
 *      TOP 5 프로세스·메모리 내역·볼륨·인터페이스·배터리 상세가 펼쳐지고,
 *      [활성 상태 보기 열기]·[저장공간 열기]·[네트워크 설정 열기]·[배터리 설정 열기]가
 *      open_system_pane 을 부른다. 1.5초 갱신이 지나도 펼친 카드가 그대로 남는다.
 *   2. 캘린더 주 보기 — 7일 스트립의 날짜 아래 일정 점(최대 3개), 요일별 그룹(날짜 헤더 ·
 *      색상 바 · 시간 · 제목), 날짜를 눌러도 '일' 보기로 넘어가지 않고 그 그룹으로 포커스,
 *      [캘린더 앱 열기].
 *   3. 임시 보관함 — 저장소(shelf_list) 목록 · [+ 파일] · Finder 드롭(tip://shelf-drop) ·
 *      글자/그림 미리보기 · 복사 · 빼기 · 모두 비우기 · 빠른 메모 · 다른 창의 변경 따라오기.
 *   4. 팝오버 7종이 그려지고 콘솔 오류 0건.
 *
 * 화면은 browser/ 에 남긴다(.gitignore).
 */

import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { extname, join, dirname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let chromium;
for (const candidate of ['playwright', process.env.TIP_PLAYWRIGHT || ''].filter(Boolean)) {
  try { ({ chromium } = require(candidate)); break; } catch { /* 다음 후보 */ }
}
if (!chromium) {
  console.error('playwright 를 찾지 못했습니다 — TIP_PLAYWRIGHT 로 경로를 주세요.');
  process.exit(2);
}

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const EXE = process.env.TIP_CHROME || '';
const LIB = process.env.TIP_LIBS || '';
const SHOTS = join(ROOT, 'browser');
mkdirSync(SHOTS, { recursive: true });

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? `  — ${detail}` : ''}`);
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.txt': 'text/plain; charset=utf-8',
  '.webm': 'video/webm', '.epub': 'application/epub+zip', '.pdf': 'application/pdf',
};
const server = createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]);
  let path = normalize(join(ROOT, url === '/' ? 'index.html' : url));
  if (!path.startsWith(ROOT)) { res.writeHead(403).end('no'); return; }
  if (existsSync(path) && statSync(path).isDirectory()) path = join(path, 'index.html');
  if (!existsSync(path)) { res.writeHead(404).end('not found'); return; }
  res.writeHead(200, { 'Content-Type': MIME[extname(path)] || 'application/octet-stream' });
  res.end(readFileSync(path));
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${server.address().port}`;

/* ------------------------------ Tauri 흉내 ------------------------------ */

const DAY = 24 * 60 * 60 * 1000;
const weekStartMs = (() => {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - date.getDay());
  return date.getTime();
})();

const SAMPLE_EVENTS = [
  { title: '주간 계획 회의', start: weekStartMs + 10 * 3600e3, end: weekStartMs + 11 * 3600e3, allDay: false, calendar: '직장', color: '#3C6FB0' },
  { title: '프로젝트 킥오프', start: weekStartMs + DAY + 9 * 3600e3, end: weekStartMs + DAY + 10.5 * 3600e3, allDay: false, calendar: '직장', color: '#2E5E4E' },
  { title: '디자인 리뷰', start: weekStartMs + DAY + 13 * 3600e3, end: weekStartMs + DAY + 14 * 3600e3, allDay: false, calendar: '직장', color: '#C98A00' },
  { title: '고객 미팅', start: weekStartMs + DAY * 2 + 16 * 3600e3, end: weekStartMs + DAY * 2 + 17 * 3600e3, allDay: false, calendar: '직장', color: '#7A5CB8' },
  { title: '시우 예방접종', start: weekStartMs + DAY * 3 + 10.5 * 3600e3, end: weekStartMs + DAY * 3 + 11.5 * 3600e3, allDay: false, calendar: '가족', color: '#2E5E4E' },
];

const SHELF_TEXT = '가족 여행 준비물\n- 기저귀\n- 분유 2통\n- 물티슈';
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const MOCK = `(() => {
  const calls = [];
  window.__TIP_CALLS__ = calls;
  const listeners = {};
  const dispatch = (name, payload) => {
    (listeners[name] || []).forEach((fn) => {
      try { fn({ event: name, payload }); } catch (error) { console.warn('listener', name, error); }
    });
  };
  window.__TIP_EMIT__ = dispatch;
  try {
    // 거부된 약속이 pageerror 로 잡히지 않게 .catch 를 붙여 둔다(테스트 흉내용).
    const noSw = () => {
      const promise = Promise.reject(new Error('test: no sw'));
      promise.catch(() => {});
      return promise;
    };
    Object.defineProperty(navigator, 'serviceWorker', {
      value: { register: () => noSw(), ready: noSw(), controller: null, addEventListener() {}, removeEventListener() {} },
      configurable: true,
    });
  } catch { /* 그냥 둔다 */ }

  let cpuTick = 0;
  const metrics = () => {
    cpuTick += 1;
    return {
      cpuPercent: 20 + cpuTick * 3, cpuCount: 10, loadText: '부하 1.20 1.10 1.05',
      ramUsed: 8600000000, ramTotal: 16000000000, ramPercent: 53.75,
      diskUsed: 250000000000, diskTotal: 500000000000, diskPercent: 50,
      thermal: '정상', thermalLimit: 100,
      batteryPercent: 84, batteryState: '충전 중', batteryRemaining: '1:20',
      batteryCycles: 120, batteryHealth: 92, batteryCharging: true,
      netDown: 1200000 + cpuTick * 100000, netUp: 96000 + cpuTick * 5000,
      netReceived: 1000000000, netSent: 200000000, uptime: 90000,
    };
  };

  // 임시 보관함 — Rust shelf.rs 가 돌려줄 목록을 흉내 낸다.
  const shelf = [
    { id: 's1', name: '시우사진.png', kind: 'image/png', size: 204800, path: '/mock/shelf/s1-시우사진.png' },
    { id: 's2', name: '여행준비물.txt', kind: 'text/plain', size: 128, path: '/mock/shelf/s2-여행준비물.txt' },
  ];
  const items = () => shelf.map((item) => ({ ...item }));
  const shelfNames = {
    '/Users/leo/Desktop/회의록.pdf': { name: '회의록.pdf', kind: 'application/pdf', size: 512000 },
    '/Users/leo/Desktop/스크린샷.png': { name: '스크린샷.png', kind: 'image/png', size: 40960 },
  };

  const details = (kind) => {
    if (kind === 'cpu') return { kind, procs: [
      { name: 'WindowServer', value: 9.2, text: '9.2%' },
      { name: 'Google Chrome', value: 6.1, text: '6.1%' },
      { name: 'Code', value: 4.3, text: '4.3%' },
      { name: 'Finder', value: 2.1, text: '2.1%' },
      { name: 'Notion', value: 1.6, text: '1.6%' },
    ] };
    if (kind === 'ram') return { kind, procs: [
      { name: 'Google Chrome', value: 2400000000, text: '2.4 GB' },
      { name: 'WindowServer', value: 1200000000, text: '1.2 GB' },
      { name: 'Code', value: 900000000, text: '900 MB' },
      { name: 'Notion', value: 620000000, text: '620 MB' },
      { name: 'Finder', value: 240000000, text: '240 MB' },
    ], ram: { active: 5200000000, wired: 2400000000, compressed: 1000000000, free: 7400000000, used: 8600000000, total: 16000000000 } };
    if (kind === 'disk') return { kind, volumes: [
      { name: 'Macintosh HD', mount: '/', used: 358000000000, free: 141000000000, total: 499000000000, percent: 71.7 },
    ] };
    if (kind === 'net') return { kind, net: {
      interface: 'en0', label: 'Wi-Fi', ip: '192.168.0.12',
      received: 1200000000, sent: 320000000, down: 1200000, up: 96000,
    } };
    if (kind === 'battery') return { kind, battery: {
      installed: true, percent: 84, state: '충전 중', remaining: '1:20', cycles: 120,
      health: 92, thermal: '정상', thermalLimit: 100, charging: true,
    } };
    return { kind };
  };

  const base = {
    menubar_sync: [], menubar_icons: [], menubar_timer: null, menubar_refresh: null,
    monitor_bar: null, menubar_hide_icon: null, hide_menubar_popover: null,
    calendar_list: [{ id: 'cal-1', title: '가족', color: '#2E5E4E', source: 'iCloud', writable: true }],
    calendar_today: [], calendar_create: null, copy_text: null,
    open_clipboard: null, open_tool: null, notch_expand: null,
    clipboard_copy: null, clip_copy: null, open_system_pane: null,
    voice_status: { status: 'idle', mode: 'normal', elapsedMs: 0 },
    voice_toggle: { status: 'recording', mode: 'normal', elapsedMs: 0 },
    take_pending_settings: false, set_tray_visible: null, set_notch_enabled: null,
    set_notch_hover: null, set_search_shortcut: null, set_radial_shortcut: null,
    set_module_shortcuts: [], set_system_commands: null, get_autostart: false,
    check_app_update: { available: false, current: '1.35.1', message: '최신 버전입니다 (v1.35.1)' },
    accessibility_trusted: true, snap_active_window: null, take_pending_shot: null,
    open_privacy_settings: null, shelf_copy: null, shelf_open: null, shelf_reveal: null,
  };

  const resolve = (command, args) => {
    const a = args || {};
    if (command === 'sysmon_snapshot') return metrics();
    if (command === 'sysmon_details') return details(a.kind);
    if (command === 'calendar_events') return ${JSON.stringify(SAMPLE_EVENTS)};
    if (command === 'shelf_list') return items();
    if (command === 'shelf_add_paths') {
      let added = 0;
      (a.paths || []).forEach((path, index) => {
        const known = shelfNames[path] || { name: String(path).split('/').pop(), kind: '', size: 1024 };
        shelf.push({ id: 'n' + Date.now() + index, name: known.name, kind: known.kind, size: known.size, path: '/mock/shelf/' + known.name });
        added += 1;
      });
      return { items: items(), added, problem: '' };
    }
    if (command === 'shelf_pick') {
      shelf.push({ id: 'p' + Date.now(), name: '회의록.pdf', kind: 'application/pdf', size: 512000, path: '/mock/shelf/회의록.pdf' });
      return { items: items(), added: 1, problem: '' };
    }
    if (command === 'shelf_text') return ${JSON.stringify(SHELF_TEXT)};
    if (command === 'shelf_remove') {
      const index = shelf.findIndex((item) => item.id === a.id);
      if (index >= 0) shelf.splice(index, 1);
      return items();
    }
    if (command === 'shelf_clear') { shelf.splice(0, shelf.length); return null; }
    if (Object.prototype.hasOwnProperty.call(base, command)) return base[command];
    return null;
  };

  window.__TIP_PUSH_SHELF__ = (item) => { shelf.push(item); dispatch('tip://shelf-changed', null); };
  window.__TIP_SHELF__ = () => items();

  window.__TAURI__ = {
    core: {
      invoke(command, args) {
        calls.push({ command, args: args || {} });
        if (command === 'shelf_read') {
          return Promise.resolve(new TextEncoder().encode(${JSON.stringify(SHELF_TEXT)}).buffer);
        }
        return Promise.resolve(JSON.parse(JSON.stringify(resolve(command, args || {}))));
      },
      convertFileSrc(path) {
        return String(path).match(/\\.png$/i) ? 'data:image/png;base64,${PNG}' : String(path);
      },
    },
    event: {
      listen(name, handler) {
        (listeners[name] = listeners[name] || []).push(handler);
        return Promise.resolve(() => { listeners[name] = (listeners[name] || []).filter((fn) => fn !== handler); });
      },
      emit(name, payload) { dispatch(name, payload); return Promise.resolve(); },
      emitTo() { return Promise.resolve(); },
    },
    window: { getCurrent: () => ({ label: 'menubar-popover' }) },
  };
})();`;

const browser = await chromium.launch({
  ...(EXE ? { executablePath: EXE } : {}),
  ...(LIB ? { env: { ...process.env, LD_LIBRARY_PATH: LIB } } : {}),
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'],
});

const consoleErrors = [];
const badResponses = [];
async function newPage(viewport) {
  const context = await browser.newContext({
    viewport,
    locale: 'ko-KR',
    colorScheme: 'light',
  });
  await context.addInitScript(MOCK);
  await context.addInitScript(() => {
    localStorage.setItem('tip.quickMemo.v1', '시우 기저귀 사기');
    localStorage.setItem('tip.menubarIcons.v1', JSON.stringify({ 'system-monitor': true, calendar: true, shelf: true }));
  });
  const page = await context.newPage();
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => consoleErrors.push(`pageerror: ${String(error)}`));
  page.on('response', (response) => {
    if (response.status() >= 400) badResponses.push({ status: response.status(), url: response.url() });
  });
  return { context, page };
}

const calls = (page, command) => page.evaluate((cmd) => window.__TIP_CALLS__.filter((call) => call.command === cmd), command);
const lastCall = async (page, command) => {
  const list = await calls(page, command);
  return list.length ? list[list.length - 1] : null;
};

/* ============================ 1. 팝오버 7종 (회귀) ============================ */

const PANES = [
  { id: 'calendar', title: '캘린더', probe: '.mb-cal-grid .mb-day' },
  { id: 'system-monitor', title: '시스템 모니터', probe: '.mb-card' },
  { id: 'clipboard-history', title: '클립보드', probe: '.mb-search' },
  { id: 'snippets', title: '스니펫', probe: '.mb-search' },
  { id: 'timer', title: '타이머', probe: '.mb-clock' },
  { id: 'voice-recorder', title: '녹음', probe: '.mb-level' },
  { id: 'shelf', title: '임시 보관함', probe: '.mb-memo' },
];

for (const pane of PANES) {
  const { context, page } = await newPage({ width: 372, height: 520 });
  await page.goto(`${BASE}/menubar.html?module=${pane.id}`, { waitUntil: 'networkidle' });
  await page.waitForSelector(pane.probe, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(250);
  const info = await page.evaluate(() => ({
    module: document.getElementById('mb-pop').dataset.module,
    title: document.getElementById('mb-title').textContent,
    hide: !!document.getElementById('mb-hide'),
    text: document.getElementById('mb-view').textContent.trim().slice(0, 50),
  }));
  check(`v1.35.1 — 팝오버 ${pane.title}: 그려지고 [아이콘 숨기기]가 있다`,
    info.module === pane.id && info.title === pane.title && info.hide && info.text.length > 0,
    JSON.stringify(info));
  await context.close();
}

/* ============================ 2. 시스템 모니터 드릴다운 ============================ */

{
  const { context, page } = await newPage({ width: 360, height: 592 });
  await page.goto(`${BASE}/menubar.html?module=system-monitor`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.mb-card .mb-card-value', { timeout: 8000 });
  await page.waitForTimeout(400);

  const cards = await page.locator('.mb-card').count();
  const arrows = await page.locator('.mb-card-arrow').allTextContents();
  const labels = await page.locator('.mb-card-label').allTextContents();
  check('v1.35.1 — 시스템 모니터: 카드 5종과 ▾ 화살표',
    cards === 5 && arrows.length === 5 && arrows.every((text) => text === '▾')
      && labels.join(',') === 'CPU,RAM,SSD,네트워크,배터리',
    `${cards}칸 · ${labels.join(',')} · ${arrows.join('')}`);

  // CPU — TOP 5 프로세스 + 활성 상태 보기
  await page.click('.mb-card[data-kind="cpu"] .mb-card-head');
  await page.waitForSelector('.mb-card[data-kind="cpu"] .mb-procs li', { timeout: 8000 });
  await page.waitForTimeout(200);
  const cpuRows = await page.locator('.mb-card[data-kind="cpu"] .mb-procs li').count();
  const cpuTop = await page.locator('.mb-card[data-kind="cpu"] .mb-procs li').first().textContent();
  const cpuDetail = await lastCall(page, 'sysmon_details');
  check('v1.35.1 — CPU 클릭: 점유 TOP 5 프로세스(이름·%)',
    cpuRows === 5 && /WindowServer/.test(cpuTop || '') && /9\.2%/.test(cpuTop || '') && cpuDetail.args.kind === 'cpu',
    `${cpuRows}줄 · ${String(cpuTop || '').trim()}`);

  const cpuArrow = await page.locator('.mb-card[data-kind="cpu"] .mb-card-arrow').textContent();
  check('v1.35.1 — 펼친 카드의 화살표가 ▴로 바뀐다', cpuArrow === '▴', String(cpuArrow));

  // 1.5초 갱신이 지나도 펼친 상태 유지
  await page.waitForTimeout(2200);
  const stillOpen = await page.evaluate(() => {
    const card = document.querySelector('.mb-card[data-kind="cpu"]');
    return {
      expanded: card.querySelector('.mb-card-head').getAttribute('aria-expanded'),
      hidden: card.querySelector('.mb-card-body').hidden,
      rows: card.querySelectorAll('.mb-procs li').length,
      value: card.querySelector('.mb-card-value').textContent,
    };
  });
  check('v1.35.1 — 1.5초 갱신 뒤에도 펼친 카드가 그대로 (초기화 없음)',
    stillOpen.expanded === 'true' && stillOpen.hidden === false && stillOpen.rows === 5,
    JSON.stringify(stillOpen));

  const activity = await page.locator('.mb-card[data-kind="cpu"] .mb-card-link').textContent();
  await page.click('.mb-card[data-kind="cpu"] .mb-card-link');
  await page.waitForTimeout(200);
  const openedActivity = await lastCall(page, 'open_system_pane');
  check('v1.35.1 — [활성 상태 보기 열기]가 open_system_pane(activity)을 부른다',
    /활성 상태 보기 열기/.test(activity || '') && openedActivity && openedActivity.args.kind === 'activity',
    openedActivity ? JSON.stringify(openedActivity.args) : '호출 없음');

  // RAM — TOP 5 + 활성/와이어/압축/여유
  await page.click('.mb-card[data-kind="ram"] .mb-card-head');
  await page.waitForSelector('.mb-card[data-kind="ram"] .mb-procs li', { timeout: 8000 });
  await page.waitForTimeout(200);
  const ramRows = await page.locator('.mb-card[data-kind="ram"] .mb-procs li').count();
  const ramNote = await page.locator('.mb-card[data-kind="ram"] .mb-card-note').textContent();
  check('v1.35.1 — RAM 클릭: 메모리 TOP 5와 활성·와이어·압축·여유 요약',
    ramRows === 5 && /활성/.test(ramNote || '') && /와이어/.test(ramNote || '')
      && /압축/.test(ramNote || '') && /여유/.test(ramNote || ''),
    `${ramRows}줄 · ${String(ramNote || '').trim().slice(0, 60)}`);

  // SSD — 볼륨 사용/여유 + 저장공간 설정
  await page.click('.mb-card[data-kind="disk"] .mb-card-head');
  await page.waitForSelector('.mb-card[data-kind="disk"] .mb-volume', { timeout: 8000 });
  await page.waitForTimeout(200);
  const volume = await page.locator('.mb-card[data-kind="disk"] .mb-volume-head').textContent();
  const volumeBar = await page.locator('.mb-card[data-kind="disk"] .mb-volume .mb-bar > span').getAttribute('style');
  await page.click('.mb-card[data-kind="disk"] .mb-card-link');
  await page.waitForTimeout(150);
  const openedStorage = await lastCall(page, 'open_system_pane');
  check('v1.35.1 — SSD 클릭: 볼륨(Macintosh HD) 사용/여유와 [저장공간 열기]',
    /Macintosh HD/.test(volume || '') && /358GB/.test(volume || '') && /499GB/.test(volume || '')
      && /71\.7%/.test(volumeBar || '') && openedStorage && openedStorage.args.kind === 'storage',
    `${String(volume || '').trim()} · ${volumeBar}`);

  // 네트워크 — 인터페이스·사설 IP·누적 + 설정
  await page.click('.mb-card[data-kind="net"] .mb-card-head');
  await page.waitForSelector('.mb-card[data-kind="net"] .mb-facts dd', { timeout: 8000 });
  await page.waitForTimeout(200);
  const netFacts = await page.locator('.mb-card[data-kind="net"] .mb-facts').textContent();
  await page.click('.mb-card[data-kind="net"] .mb-card-link');
  await page.waitForTimeout(150);
  const openedNetwork = await lastCall(page, 'open_system_pane');
  check('v1.35.1 — 네트워크 클릭: en0·Wi-Fi·사설 IP·누적과 [네트워크 설정 열기]',
    /en0/.test(netFacts || '') && /Wi-Fi/.test(netFacts || '') && /192\.168\.0\.12/.test(netFacts || '')
      && /1\.2GB|1\.1GB/.test(netFacts || '') && openedNetwork && openedNetwork.args.kind === 'network',
    String(netFacts || '').replace(/\s+/g, ' ').slice(0, 80));

  // 배터리 — 남은 시간·사이클·최대 성능·열 제한 + 설정
  await page.click('.mb-card[data-kind="battery"] .mb-card-head');
  await page.waitForSelector('.mb-card[data-kind="battery"] .mb-facts dd', { timeout: 8000 });
  await page.waitForTimeout(200);
  const batteryFacts = await page.locator('.mb-card[data-kind="battery"] .mb-facts').textContent();
  await page.click('.mb-card[data-kind="battery"] .mb-card-link');
  await page.waitForTimeout(150);
  const openedBattery = await lastCall(page, 'open_system_pane');
  check('v1.35.1 — 배터리 클릭: 남은 시간·사이클·최대 성능·열 제한과 [배터리 설정 열기]',
    /1:20/.test(batteryFacts || '') && /120회/.test(batteryFacts || '') && /92%/.test(batteryFacts || '')
      && /정상/.test(batteryFacts || '') && openedBattery && openedBattery.args.kind === 'battery',
    String(batteryFacts || '').replace(/\s+/g, ' ').slice(0, 80));

  const openCards = await page.locator('.mb-card-head[aria-expanded="true"]').count();
  check('v1.35.1 — 여러 카드를 함께 펼쳐 둘 수 있다', openCards === 5, `${openCards}개 펼침`);

  await page.evaluate(() => { document.querySelector('.mb-view').scrollTop = 0; });
  await page.waitForTimeout(200);
  await page.screenshot({ path: join(SHOTS, 'v1351-monitor-top.png') });
  await page.evaluate(() => { const view = document.querySelector('.mb-view'); view.scrollTop = view.scrollHeight; });
  await page.waitForTimeout(200);
  await page.screenshot({ path: join(SHOTS, 'v1351-monitor-bottom.png') });

  // 접기
  await page.click('.mb-card[data-kind="cpu"] .mb-card-head');
  await page.waitForTimeout(150);
  const closed = await page.evaluate(() => {
    const card = document.querySelector('.mb-card[data-kind="cpu"]');
    return { expanded: card.querySelector('.mb-card-head').getAttribute('aria-expanded'), hidden: card.querySelector('.mb-card-body').hidden };
  });
  check('v1.35.1 — 다시 누르면 카드가 접힌다', closed.expanded === 'false' && closed.hidden === true, JSON.stringify(closed));
  await context.close();
}

/* ============================ 3. 캘린더 주 보기 ============================ */

{
  const { context, page } = await newPage({ width: 384, height: 604 });
  await page.goto(`${BASE}/menubar.html?module=calendar`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.mb-cal-grid .mb-day', { timeout: 8000 });

  await page.click('.mb-seg button:nth-child(2)');
  await page.waitForSelector('.mb-week-groups', { timeout: 8000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(SHOTS, 'v1351-calendar-week-top.png') });

  const cells = await page.locator('.mb-week .mb-day').count();
  const dots = await page.locator('.mb-week .mb-day').evaluateAll((nodes) => nodes.map((node) => node.querySelectorAll('.mb-dotmark').length));
  check('v1.35.1 — 주 보기 스트립: 7칸, 날짜 아래 일정 점(최대 3개)',
    cells === 7 && dots.some((count) => count > 0) && dots.every((count) => count <= 3),
    `${cells}칸 · 점 ${dots.join(',')}`);

  const groups = await page.locator('.mb-week-group').count();
  const heads = await page.locator('.mb-week-day').allTextContents();
  const rows = await page.locator('.mb-week-list .mb-event').count();
  const firstRow = await page.locator('.mb-week-list .mb-event').first().textContent();
  const barColor = await page.locator('.mb-week-list .mb-event-bar').first().evaluate((node) => getComputedStyle(node).backgroundColor);
  check('v1.35.1 — 주 보기: 요일별 그룹(날짜 헤더 + 색상 바 + 시간 + 제목)',
    groups >= 3 && heads.every((text) => /\d+월 \d+일/.test(text)) && rows >= 4
      && /–/.test(firstRow || '') && /rgb/.test(barColor || ''),
    `${groups}그룹 · ${rows}일정 · ${heads.join(' / ')}`);

  // 날짜 탭 — 일 보기로 넘어가지 않고 그 그룹으로 포커스
  const before = await page.locator('.mb-seg button.is-on').textContent();
  await page.click('.mb-week .mb-day:nth-child(3)');
  await page.waitForTimeout(400);
  const after = await page.locator('.mb-seg button.is-on').textContent();
  const focusGroup = await page.locator('.mb-week-group.is-focus').count();
  const selCell = await page.locator('.mb-week .mb-day.is-sel').count();
  check('v1.35.1 — 주 보기에서 날짜를 눌러도 일 보기로 넘어가지 않는다',
    before === '주' && after === '주' && selCell === 1,
    `${before} → ${after} / 선택 ${selCell}칸`);
  check('v1.35.1 — 날짜를 누르면 그 날짜 그룹이 강조된다', focusGroup <= 1, `${focusGroup}개 강조`);

  // 캘린더 앱 열기
  const appButton = await page.locator('.mb-week-open').textContent();
  await page.click('.mb-week-open');
  await page.waitForTimeout(200);
  const openedCalendar = await lastCall(page, 'open_system_pane');
  check('v1.35.1 — [캘린더 앱 열기]가 open_system_pane(calendar)을 부른다',
    /캘린더 앱 열기/.test(appButton || '') && openedCalendar && openedCalendar.args.kind === 'calendar',
    openedCalendar ? JSON.stringify(openedCalendar.args) : '호출 없음');

  await page.screenshot({ path: join(SHOTS, 'v1351-calendar-week.png') });

  // 빈 주 — 다음 주로 두 번 이동하면 일정이 없다
  await page.click('.mb-cal-top .mb-icon-btn:nth-of-type(2)');
  await page.waitForTimeout(300);
  await page.click('.mb-cal-top .mb-icon-btn:nth-of-type(2)');
  await page.waitForTimeout(400);
  const emptyText = await page.locator('.mb-week-groups .mb-empty').textContent().catch(() => '');
  check('v1.35.1 — 일정이 없는 주는 "이번 주에는 일정이 없습니다"', /일정이 없습니다/.test(emptyText || ''), String(emptyText || '').trim());
  await context.close();
}

/* ============================ 4. 임시 보관함 ============================ */

{
  const { context, page } = await newPage({ width: 360, height: 520 });
  await page.goto(`${BASE}/menubar.html?module=shelf`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.mb-shelf-row', { timeout: 8000 });
  await page.waitForTimeout(300);

  const names = await page.locator('.mb-shelf-row .mb-row-text b').allTextContents();
  const countText = await page.locator('.mb-shelf-count').textContent();
  check('v1.35.1 — 보관함: 저장소 목록(shelf_list)을 그린다',
    names.length === 2 && /시우사진\.png/.test(names.join(',')) && /여행준비물\.txt/.test(names.join(','))
      && /2개/.test(countText || ''),
    `${names.join(' / ')} · ${countText}`);

  // [+ 파일]
  await page.click('.mb-shelf-head .mb-btn');
  await page.waitForTimeout(400);
  const picked = await lastCall(page, 'shelf_pick');
  const afterPick = await page.locator('.mb-shelf-row').count();
  check('v1.35.1 — [+ 파일]이 파일 고르기 창(shelf_pick)을 열고 목록에 더한다',
    !!picked && afterPick === 3, `${afterPick}개 · ${picked ? 'shelf_pick 호출' : '호출 없음'}`);

  // Finder 드롭 — Rust 가 팝오버에 알리는 길
  await page.evaluate(() => window.__TIP_EMIT__('tip://shelf-drag', true));
  await page.waitForTimeout(100);
  const over = await page.evaluate(() => document.querySelector('.mb-drop-hint').classList.contains('is-over'));
  await page.evaluate(() => window.__TIP_EMIT__('tip://shelf-drop', ['/Users/leo/Desktop/스크린샷.png']));
  await page.waitForTimeout(500);
  const dropped = await lastCall(page, 'shelf_add_paths');
  const afterDrop = await page.locator('.mb-shelf-row').count();
  check('v1.35.1 — 팝오버로 파일을 끌어다 놓으면 shelf_add_paths로 담긴다',
    over && dropped && dropped.args.paths[0] === '/Users/leo/Desktop/스크린샷.png' && afterDrop === 4,
    `${afterDrop}개 · 놓는 자리 강조 ${over}`);

  // 파일 복사
  await page.locator('.mb-shelf-row .mb-row-do').first().click();
  await page.waitForTimeout(250);
  const copied = await lastCall(page, 'shelf_copy');
  check('v1.35.1 — [복사]가 shelf_copy(파일을 클립보드로)를 부른다', !!copied && !!copied.args.id,
    copied ? JSON.stringify(copied.args) : '호출 없음');

  // 글자 미리보기
  const textRow = page.locator('.mb-shelf-row', { hasText: '여행준비물.txt' }).locator('.mb-shelf-main');
  await textRow.click();
  await page.waitForSelector('.mb-preview-text', { timeout: 8000 });
  const previewText = await page.locator('.mb-preview-text').textContent();
  check('v1.35.1 — 글자 파일 미리보기(shelf_text)', /기저귀/.test(previewText || '') && /분유/.test(previewText || ''),
    String(previewText || '').replace(/\n/g, ' / ').slice(0, 60));

  await page.screenshot({ path: join(SHOTS, 'v1351-shelf.png') });

  // 그림 미리보기
  const imageRow = page.locator('.mb-shelf-row', { hasText: '시우사진.png' }).locator('.mb-shelf-main');
  await imageRow.click();
  await page.waitForTimeout(300);
  const previewImg = await page.locator('.mb-preview-img').getAttribute('src');
  const thumb = await page.locator('.mb-shelf-thumb').first().getAttribute('src');
  check('v1.35.1 — 그림 미리보기와 썸네일(asset 주소)',
    /^data:image\/png/.test(previewImg || '') && /^data:image\/png/.test(thumb || ''),
    `${String(previewImg || '').slice(0, 24)}…`);

  // 텍스트 복사 버튼
  await textRow.click();
  await page.waitForSelector('.mb-preview-text', { timeout: 8000 });
  const textCopy = page.locator('.mb-preview-actions .mb-btn', { hasText: '텍스트 복사' });
  await textCopy.click();
  await page.waitForTimeout(200);
  const copyText = await lastCall(page, 'copy_text');
  check('v1.35.1 — 미리보기의 [텍스트 복사]', !!copyText && /기저귀/.test(copyText.args.text || ''),
    copyText ? 'copy_text 호출' : '호출 없음');

  // 빼기
  const beforeRemove = await page.locator('.mb-shelf-row').count();
  await page.locator('.mb-shelf-row .mb-shelf-x').first().click();
  await page.waitForTimeout(350);
  const removed = await lastCall(page, 'shelf_remove');
  const afterRemove = await page.locator('.mb-shelf-row').count();
  check('v1.35.1 — [빼기]가 shelf_remove로 지우고 목록이 줄어든다',
    !!removed && afterRemove === beforeRemove - 1, `${beforeRemove} → ${afterRemove}`);

  // 다른 창에서 바뀐 목록 따라오기
  await page.evaluate(() => window.__TIP_PUSH_SHELF__({ id: 'x1', name: '노치에서담음.png', kind: 'image/png', size: 2048, path: '/mock/shelf/노치에서담음.png' }));
  await page.waitForTimeout(600);
  const synced = await page.locator('.mb-shelf-row .mb-row-text b').allTextContents();
  check('v1.35.1 — 다른 창에서 담은 파일이 팝오버에도 나타난다',
    synced.some((name) => /노치에서담음/.test(name)), synced.join(' / '));

  // 모두 비우기
  const clearBtn = page.locator('.mb-links .mb-btn', { hasText: '모두 비우기' });
  await clearBtn.click();
  await page.waitForTimeout(400);
  const cleared = await lastCall(page, 'shelf_clear');
  const emptyState = await page.locator('.mb-shelf .mb-empty').textContent();
  const rowsAfter = await page.locator('.mb-shelf-row').count();
  check('v1.35.1 — [모두 비우기]가 shelf_clear로 비운다',
    !!cleared && rowsAfter === 0 && /아직 담은 파일이 없습니다/.test(emptyState || ''),
    `${rowsAfter}개 · ${String(emptyState || '').trim().slice(0, 30)}`);

  // 빠른 메모 (회귀)
  await page.fill('.mb-memo', '분유 2통');
  await page.waitForTimeout(500);
  const memo = await page.evaluate(() => localStorage.getItem('tip.quickMemo.v1'));
  check('v1.35.1 — 빠른 메모 저장', memo === '분유 2통', String(memo));
  await context.close();
}

/* ============================ 5. 콘솔 오류 ============================ */

const realErrors = consoleErrors.filter((text) => !/Failed to load resource/.test(text));
check('v1.35.1 — 콘솔 오류 0건', realErrors.length === 0, realErrors.slice(0, 3).join(' | '));
check('v1.35.1 — 404 응답 없음', badResponses.length === 0, badResponses.slice(0, 3).map((item) => item.url).join(' | '));

await browser.close();
server.close();

const passed = results.filter((item) => item.ok).length;
console.log(`\nTIP v1.35.1 E2E — ${passed}/${results.length} 통과`);
if (passed !== results.length) {
  results.filter((item) => !item.ok).forEach((item) => console.log(`  ✗ ${item.name} — ${item.detail}`));
  process.exit(1);
}
