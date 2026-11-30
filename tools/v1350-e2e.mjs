#!/usr/bin/env node
/**
 * TIP v1.35.0 — 메뉴 막대 팝오버 7종 · PWA 영상편집 터치 조작 · 홈 스크롤 위치 E2E.
 *
 *   node tools/v1350-e2e.mjs
 *   TIP_PLAYWRIGHT=/path/to/node_modules/playwright TIP_LIBS=/path/to/libs node tools/v1350-e2e.mjs
 *
 * 확인하는 것
 *   1. 메뉴 막대 팝오버 7종 — 캘린더(일·주·월 전환·이전/다음·오늘·일정 목록·+ 새 일정),
 *      시스템 모니터(실시간 갱신·스파크라인·진행 막대·항목 토글), 클립보드, 스니펫, 타이머,
 *      녹음, 임시 보관함이 그려지고, 모든 팝오버의 [아이콘 숨기기]가 저장 + menubar_hide_icon 을 부른다.
 *   2. 영상 편집 — 플레이헤드 손잡이 끌기(툴팁·이동), 두 손가락 핀치 확대(0.5×~4.0×), 선택 시에만
 *      보이는 트림 핸들, touch-action: none, 끝단 자동 스크롤, 콘솔 오류 0건.
 *   3. 홈 스크롤 위치 — 홈을 내린 뒤 모듈/설정에 들어갔다 돌아오면 그 자리로 돌아온다.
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

const NOW = Date.now();
const DAY = 24 * 60 * 60 * 1000;
const today0 = (() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); })();

const SAMPLE_EVENTS = [
  { title: '시우 예방접종', start: today0 + 10.5 * 3600e3, end: today0 + 11.5 * 3600e3, allDay: false, calendar: '가족', color: '#2E5E4E' },
  { title: '팀 주간 회의', start: today0 + 14 * 3600e3, end: today0 + 15 * 3600e3, allDay: false, calendar: '직장', color: '#3C6FB0' },
  { title: '어린이집 휴원', start: today0, end: today0 + DAY, allDay: true, calendar: '가족', color: '#C98A00' },
];

const SAMPLE_CLIPBOARD = [
  { id: 'c1', kind: 'text', text: '주문번호 2026-1130-0042', pinned: false },
  { id: 'c2', kind: 'text', text: 'https://appfle-io.github.io/tool-in-pack/', pinned: true },
  { id: 'c3', kind: 'image', w: 1280, h: 720, png: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==' },
];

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
    Object.defineProperty(navigator, 'serviceWorker', {
      value: { register: () => Promise.reject(new Error('test: no sw')), ready: Promise.reject(new Error('test: no sw')), controller: null, addEventListener() {}, removeEventListener() {} },
      configurable: true,
    });
  } catch { /* 그냥 둔다 */ }
  // 시스템 모니터는 부를 때마다 CPU 가 오르는 값 — 실시간 갱신을 눈으로 확인한다.
  let cpuTick = 0;
  const metrics = () => {
    cpuTick += 1;
    return {
      cpuPercent: 20 + cpuTick * 6, cpuCount: 10, loadText: '부하 1.20 1.10 1.05',
      ramUsed: 8600000000, ramTotal: 16000000000, ramPercent: 53.75,
      diskUsed: 250000000000, diskTotal: 500000000000, diskPercent: 50,
      thermal: '정상', thermalLimit: 100,
      batteryPercent: 84, batteryState: '충전 중', batteryRemaining: '1:20',
      batteryCycles: 120, batteryHealth: 92, batteryCharging: true,
      netDown: 1200000 + cpuTick * 100000, netUp: 96000 + cpuTick * 5000,
      netReceived: 1000000000, netSent: 200000000, uptime: 90000,
    };
  };
  // v1.35.1 — 임시 보관함 목록은 Rust 저장소가 준다(테스트에서는 이 배열이 그 자리).
  const shelfList = [];
  window.__TIP_SHELF_PUSH__ = (item) => { shelfList.push(item); };
  window.__TIP_SHELF_CLEAR__ = () => { shelfList.splice(0, shelfList.length); };

  const base = {
    menubar_sync: [], menubar_icons: [], menubar_timer: null, menubar_refresh: null,
    monitor_bar: null, menubar_hide_icon: null, hide_menubar_popover: null,
    calendar_today: [], calendar_create: null, copy_text: null,
    open_clipboard: null, open_tool: null, notch_expand: null,
    clipboard_copy: null, clip_copy: null,
    voice_status: { status: 'idle', mode: 'normal', elapsedMs: 0 },
    voice_toggle: { status: 'recording', mode: 'normal', elapsedMs: 0 },
    take_pending_settings: false, set_tray_visible: null, set_notch_enabled: null,
    set_notch_hover: null, set_search_shortcut: null, set_radial_shortcut: null,
    set_module_shortcuts: [], set_system_commands: null, get_autostart: false,
    check_app_update: { available: false, current: '1.35.0', message: '최신 버전입니다 (v1.35.0)' },
    accessibility_trusted: true, snap_active_window: null, take_pending_shot: null,
    open_privacy_settings: null,
  };
  const resolve = (command, args) => {
    if (command === 'sysmon_snapshot') return metrics();
    if (command === 'shelf_list') return shelfList.map((item) => ({ ...item }));
    if (command === 'shelf_clear') { shelfList.splice(0, shelfList.length); return null; }
    if (command === 'calendar_list') return [{ id: 'cal-1', title: '가족', color: '#2E5E4E', source: 'iCloud', writable: true }];
    if (command === 'calendar_events') return ${JSON.stringify(SAMPLE_EVENTS)};
    if (command === 'clipboard_list') return ${JSON.stringify(SAMPLE_CLIPBOARD)};
    if (Object.prototype.hasOwnProperty.call(base, command)) return base[command];
    return null;
  };
  window.__TAURI__ = {
    core: {
      invoke(command, args) {
        calls.push({ command, args: args || {} });
        return Promise.resolve(JSON.parse(JSON.stringify(resolve(command, args || {}))));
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
async function newPage(viewport, { mock = true, touch = false } = {}) {
  const context = await browser.newContext({
    viewport,
    locale: 'ko-KR',
    colorScheme: 'light',
    hasTouch: touch,
    isMobile: touch,
  });
  try { await context.grantPermissions(['clipboard-read', 'clipboard-write']); } catch { /* 권한 없으면 복사 확인만 */ }
  if (mock) await context.addInitScript(MOCK);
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

/* ============================ 1. 팝오버 7종 ============================ */

const PANES = [
  { id: 'calendar', title: '캘린더', probe: '.mb-cal-grid .mb-day' },
  { id: 'system-monitor', title: '시스템 모니터', probe: '.mb-spark' },
  { id: 'clipboard-history', title: '클립보드', probe: '.mb-row' },
  { id: 'snippets', title: '스니펫', probe: '.mb-search' },
  { id: 'timer', title: '타이머', probe: '.mb-clock' },
  { id: 'voice-recorder', title: '녹음', probe: '.mb-level' },
  { id: 'shelf', title: '임시 보관함', probe: '.mb-memo' },
];

for (const pane of PANES) {
  const { context, page } = await newPage({ width: 372, height: 480 });
  await page.addInitScript(() => {
    localStorage.setItem('tip.snippets.v1', JSON.stringify([
      { id: 's1', label: '집 주소', alias: '/집', body: '경기도 용인시 기흥구 ...' },
      { id: 's2', label: '메일 서명', alias: '/서명', body: '유동규 · appfle.io@gmail.com' },
    ]));
    localStorage.setItem('tip.shelf.summary.v1', JSON.stringify([{ name: '시우사진.png', kind: 'image/png', size: 204800 }]));
    localStorage.setItem('tip.quickMemo.v1', '시우 기저귀 사기');
  });
  await page.goto(`${BASE}/menubar.html?module=${pane.id}`, { waitUntil: 'networkidle' });
  await page.waitForSelector(pane.probe, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(300);

  const info = await page.evaluate(() => ({
    module: document.getElementById('mb-pop').dataset.module,
    title: document.getElementById('mb-title').textContent,
    hide: !!document.getElementById('mb-hide'),
    text: document.getElementById('mb-view').textContent.trim().slice(0, 60),
  }));
  check(`v1.35.0 — 팝오버 ${pane.title}: 그려지고 [아이콘 숨기기]가 있다`,
    info.module === pane.id && info.title === pane.title && info.hide && info.text.length > 0,
    JSON.stringify(info));
  await page.screenshot({ path: join(SHOTS, `v135-popover-${pane.id}.png`) });
  await context.close();
}

/* ---- 캘린더: 일·주·월 전환 · 이전/다음 · 오늘 · 일정 목록 · + 새 일정 ---- */
{
  const { context, page } = await newPage({ width: 372, height: 480 });
  await page.goto(`${BASE}/menubar.html?module=calendar`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.mb-cal-grid .mb-day', { timeout: 8000 });

  const monthCells = await page.locator('.mb-cal-grid .mb-day').count();
  const listCount = await page.locator('.mb-event').count();
  check('v1.35.0 — 캘린더 월 보기: 6주 격자(42칸)와 그 날 일정 목록', monthCells === 42 && listCount >= 2,
    `${monthCells}칸 / 일정 ${listCount}개`);

  const segs = await page.locator('.mb-seg button').allTextContents();
  check('v1.35.0 — 캘린더 상단 일·주·월 세그먼트', segs.join(',') === '일,주,월', segs.join(','));

  await page.click('.mb-seg button:nth-child(2)');
  await page.waitForTimeout(400);
  const weekCells = await page.locator('.mb-week .mb-day').count();
  const weekTitle = await page.locator('.mb-cal-title').textContent();
  check('v1.35.0 — 캘린더 주 보기: 7칸', weekCells === 7, `${weekCells}칸 / ${weekTitle}`);

  await page.click('.mb-seg button:nth-child(1)');
  await page.waitForTimeout(400);
  const dayGrid = await page.locator('.mb-cal-grid').count();
  const dayTitle = await page.locator('.mb-cal-title').textContent();
  check('v1.35.0 — 캘린더 일 보기: 격자 없이 그날 목록', dayGrid === 0 && /월 \d+일/.test(dayTitle), dayTitle);

  // 이전/다음 + 오늘
  const before = await page.locator('.mb-cal-title').textContent();
  await page.click('.mb-cal-top .mb-icon-btn:nth-of-type(2)');
  await page.waitForTimeout(350);
  const nextTitle = await page.locator('.mb-cal-title').textContent();
  await page.click('.mb-cal-top .mb-btn');
  await page.waitForTimeout(350);
  const todayTitle = await page.locator('.mb-cal-title').textContent();
  check('v1.35.0 — 캘린더 이전·다음·오늘 이동', nextTitle !== before && todayTitle === before,
    `${before} → ${nextTitle} → ${todayTitle}`);

  // + 새 일정 → 제목 → 저장
  await page.click('.mb-cal-top .mb-btn-add');
  await page.waitForSelector('.mb-form input');
  await page.fill('.mb-form-title', '시우 이유식 준비');
  await page.click('.mb-form-actions .mb-btn-primary');
  await page.waitForTimeout(500);
  const created = await lastCall(page, 'calendar_create');
  check('v1.35.0 — + 새 일정: calendar_create 호출', !!created && created.args.title === '시우 이유식 준비',
    created ? JSON.stringify(created.args) : '호출 없음');

  // 아이콘 숨기기
  const saveBefore = await calls(page, 'menubar_hide_icon');
  await page.click('#mb-hide');
  await page.waitForTimeout(300);
  const hidden = await lastCall(page, 'menubar_hide_icon');
  const icons = await page.evaluate(() => JSON.parse(localStorage.getItem('tip.menubarIcons.v1') || '{}'));
  check('v1.35.0 — [아이콘 숨기기]: 저장 OFF + menubar_hide_icon', saveBefore.length === 0
    && hidden && hidden.args.module === 'calendar' && icons.calendar === false, JSON.stringify(icons));

  await page.screenshot({ path: join(SHOTS, 'v135-popover-calendar-day.png') });
  await context.close();
}

/* ---- 시스템 모니터: 실시간 갱신 ---- */
{
  const { context, page } = await newPage({ width: 372, height: 512 });
  await page.goto(`${BASE}/menubar.html?module=system-monitor`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.mb-card', { timeout: 8000 });
  const first = await page.locator('.mb-card-value').first().textContent();
  await page.waitForTimeout(2200);
  const second = await page.locator('.mb-card-value').first().textContent();
  const polls = await calls(page, 'sysmon_snapshot');
  check('v1.35.0 — 시스템 모니터 1~2초 실시간 갱신', polls.length >= 2 && first !== second, `${first} → ${second} (${polls.length}회)`);

  const cards = await page.locator('.mb-card').count();
  const lines = await page.locator('.mb-spark polyline').count();
  check('v1.35.0 — CPU·RAM·SSD·네트워크·배터리 5칸과 스파크라인', cards === 5 && lines >= 2, `${cards}칸 / 그래프 ${lines}`);

  const toggles = await page.locator('.mb-toggle-row input').count();
  check('v1.35.0 — 메뉴 막대 표시 항목 5종 토글', toggles === 5, String(toggles));
  await page.click('.mb-toggle-row input');
  await page.waitForTimeout(200);
  const bar = await lastCall(page, 'monitor_bar');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('tip.monitorBar.v1') || '{}'));
  check('v1.35.0 — 항목 토글이 monitor_bar·저장값에 반영', !!bar && Array.isArray(bar.args.items) && saved.cpu === true,
    JSON.stringify({ items: bar && bar.args.items, saved }));
  await page.screenshot({ path: join(SHOTS, 'v135-popover-monitor.png') });
  await context.close();
}

/* ---- 클립보드·스니펫·타이머·녹음·보관함 동작 ---- */
{
  const { context, page } = await newPage({ width: 372, height: 460 });
  await page.goto(`${BASE}/menubar.html?module=clipboard-history`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.mb-row', { timeout: 8000 });
  const rows = await page.locator('.mb-row').count();
  const thumbs = await page.locator('.mb-row-thumb').count();
  await page.fill('.mb-search', '주문');
  await page.waitForTimeout(250);
  const filtered = await page.locator('.mb-row').count();
  check('v1.35.0 — 클립보드: 목록·이미지 썸네일·검색', rows === 3 && thumbs === 1 && filtered === 1,
    `${rows}개(썸네일 ${thumbs}) → 검색 ${filtered}개`);
  await page.click('.mb-row');
  await page.click('.mb-links .mb-btn-primary');
  await page.waitForTimeout(300);
  const copy = await lastCall(page, 'clipboard_copy');
  check('v1.35.0 — 클립보드 붙여넣기: clipboard_copy + 닫기', !!copy && !!copy.args.id,
    JSON.stringify(copy && copy.args));
  await context.close();
}

{
  const { context, page } = await newPage({ width: 340, height: 430 });
  await page.addInitScript(() => {
    localStorage.setItem('tip.snippets.v1', JSON.stringify([
      { id: 's1', label: '집 주소', alias: '/집', body: '경기도 용인시 기흥구 ...' },
      { id: 's2', label: '메일 서명', alias: '/서명', body: '유동규 · appfle.io@gmail.com' },
    ]));
  });
  await page.goto(`${BASE}/menubar.html?module=snippets`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.mb-row', { timeout: 8000 });
  const tags = (await page.locator('.mb-tag').allTextContents()).sort();
  const copyButtons = await page.locator('.mb-row-do').count();
  check('v1.35.0 — 스니펫: 단축키 태그와 복사 버튼', tags.join(',') === '/서명,/집' && copyButtons === 2,
    `${tags.join(',')} / 복사 ${copyButtons}`);
  const row = page.locator('.mb-row', { hasText: '집 주소' });
  await row.locator('.mb-row-do').click();
  await page.waitForTimeout(300);
  const copied = await lastCall(page, 'copy_text');
  check('v1.35.0 — 스니펫 복사: copy_text', !!copied && String(copied.args.text).includes('용인'), JSON.stringify(copied && copied.args));
  await context.close();
}

{
  const { context, page } = await newPage({ width: 300, height: 322 });
  await page.goto(`${BASE}/menubar.html?module=timer`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.mb-clock', { timeout: 8000 });
  const presets = await page.locator('.mb-presets .mb-btn').allTextContents();
  check('v1.35.0 — 타이머 프리셋 5·10·25분', presets.join(',') === '5분,10분,25분', presets.join(','));
  await page.locator('.mb-presets .mb-btn').first().click();
  await page.waitForTimeout(1200);
  const clock = await page.locator('.mb-clock').textContent();
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('tip.timer.v1') || '{}'));
  check('v1.35.0 — 타이머 시작: 카운트다운과 저장', stored.status === 'running' && /^0?4:/.test(clock.trim()),
    `${clock} / ${stored.status}`);
  const font = await page.evaluate(() => getComputedStyle(document.querySelector('.mb-clock')).fontVariantNumeric);
  check('v1.35.0 — 타이머 큰 숫자 tabular-nums', font.includes('tabular-nums'), font);
  await page.locator('.mb-timer-actions .mb-btn').first().click();
  await page.waitForTimeout(200);
  const paused = await page.evaluate(() => JSON.parse(localStorage.getItem('tip.timer.v1') || '{}').status);
  check('v1.35.0 — 타이머 일시정지', paused === 'paused', paused);
  await page.screenshot({ path: join(SHOTS, 'v135-popover-timer.png') });
  await context.close();
}

{
  const { context, page } = await newPage({ width: 340, height: 384 });
  await page.goto(`${BASE}/menubar.html?module=voice-recorder`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.mb-rec-toggle', { timeout: 8000 });
  const modes = await page.locator('.mb-modes button').allTextContents();
  check('v1.35.0 — 녹음 모드 탭 일반·대면·화상', modes.join(',') === '일반,대면,화상', modes.join(','));
  await page.click('.mb-modes button:nth-child(2)');
  await page.click('.mb-rec-toggle');
  await page.waitForTimeout(400);
  const toggled = await lastCall(page, 'voice_toggle');
  check('v1.35.0 — 녹음 시작: 고른 모드로 voice_toggle', !!toggled && toggled.args.mode === 'inperson',
    JSON.stringify(toggled && toggled.args));
  await page.evaluate(() => window.__TIP_EMIT__('tip://voice-level', 0.72));
  await page.waitForTimeout(200);
  const width = await page.evaluate(() => document.querySelector('.mb-level-fill').style.width);
  check('v1.35.0 — 녹음 레벨 미터가 tip://voice-level 을 따라온다', width === '72%', width);
  await context.close();
}

{
  const { context, page } = await newPage({ width: 352, height: 400 });
  await page.goto(`${BASE}/menubar.html?module=shelf`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.mb-memo', { timeout: 8000 });
  await page.fill('.mb-memo', '분유 2통');
  await page.waitForTimeout(600);
  const memo = await page.evaluate(() => localStorage.getItem('tip.quickMemo.v1'));
  check('v1.35.0 — 임시보관함 빠른 메모 저장', memo === '분유 2통', String(memo));

  // v1.35.1 — 보관함 목록은 저장소(shelf_list)가 준다. 저장소에 한 개를 넣고 알린다.
  await page.evaluate(() => {
    window.__TIP_SHELF_PUSH__({ id: 'r1', name: '시우사진.png', kind: 'image/png', size: 204800, path: '/mock/r1.png' });
    window.__TIP_EMIT__('tip://shelf-changed', null);
  });
  await page.waitForTimeout(900);
  const item = await page.locator('.mb-shelf-row .mb-row-text b').first().textContent().catch(() => '');
  const size = await page.locator('.mb-shelf-row .mb-row-text span').first().textContent().catch(() => '');
  check('v1.35.0 — 임시보관함 보관 항목(이름·크기)', item === '시우사진.png' && /200 KB/.test(size), `${item} ${size}`);

  // 다른 창(노치)이 파일을 빼면 저장소가 줄고 tip://shelf-changed 가 온다 — 그 흐름을 흉내낸다.
  await page.evaluate(() => {
    window.__TIP_SHELF_CLEAR__();
    window.__TIP_EMIT__('tip://shelf-changed', null);
  });
  await page.waitForTimeout(900);
  const removed = await page.locator('.mb-shelf-row').count();
  check('v1.35.0 — 임시보관함 항목 삭제', removed === 0, String(removed));
  await context.close();
}

/* ======================= 2. 영상 편집 터치 조작 ======================= */

async function importVideo(page, files = 'video-6s.webm') {
  await page.evaluate(() => { location.hash = '#/video-editor'; });
  await page.waitForSelector('.ve-empty-dz', { timeout: 8000 });
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser', { timeout: 8000 }),
    page.click('.ve-empty-dz .primary-btn'),
  ]);
  await chooser.setFiles([].concat(files).map((name) => join(ROOT, 'samples', name)));
  await page.waitForFunction(() => {
    const total = document.querySelector('.ve-time-total');
    return total && total.textContent !== '00:00.0';
  }, { timeout: 12000 });
  await page.waitForTimeout(400);
}

{
  const { context, page } = await newPage({ width: 390, height: 844 }, { mock: false, touch: true });
  await page.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  await importVideo(page, ['video-6s.webm', 'video-3s.webm']);

  // --- 플레이헤드 손잡이 ---
  const touchActions = await page.evaluate(() => {
    const style = (selector) => {
      const node = document.querySelector(selector);
      return node ? getComputedStyle(node).touchAction : 'missing';
    };
    return {
      grip: style('.ve-ph-grip'),
      canvas: style('.ve-canvas'),
      playhead: style('.ve-playhead'),
    };
  });
  check('v1.35.0 — 플레이헤드 손잡이·프리뷰 캔버스에 touch-action: none',
    touchActions.grip === 'none' && touchActions.canvas === 'none' && touchActions.playhead === 'none',
    JSON.stringify(touchActions));

  const gripBox = await page.locator('.ve-ph-grip').boundingBox();
  check('v1.35.0 — 플레이헤드 손잡이가 44px 터치 영역', !!gripBox && gripBox.width >= 44 && gripBox.height >= 44,
    JSON.stringify(gripBox));

  // --- 트림 핸들은 고른 클립에만 보인다(맨 먼저 잰다) ---
  const trims = await page.evaluate(() => [...document.querySelectorAll('.ve-clip')].map((clip) => {
    const style = getComputedStyle(clip.querySelector('.ve-trim'));
    return { on: clip.classList.contains('is-on'), opacity: style.opacity, width: parseFloat(style.width) || 0, touch: style.touchAction };
  }));
  const hiddenTrim = trims.find((item) => !item.on);
  check('v1.35.0 — 고르지 않은 클립의 트림 핸들은 숨김·touch-action: none',
    trims.length >= 2 && !!hiddenTrim && hiddenTrim.opacity === '0' && hiddenTrim.width === 0 && hiddenTrim.touch === 'none',
    JSON.stringify(trims));

  const secondsOf = () => page.evaluate(() => Number(document.querySelector('.ve-playhead').dataset.seconds));
  const before = await secondsOf();
  await page.mouse.move(gripBox.x + gripBox.width / 2, gripBox.y + gripBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(gripBox.x + gripBox.width / 2 + 90, gripBox.y + gripBox.height / 2, { steps: 6 });
  await page.waitForTimeout(150);
  const during = await page.evaluate(() => {
    const tip = document.querySelector('.ve-ph-tip');
    return { hidden: !tip || tip.hidden, text: tip ? tip.textContent : '' };
  });
  const moved = await secondsOf();
  await page.mouse.up();
  await page.waitForTimeout(120);
  const after = await page.evaluate(() => {
    const tip = document.querySelector('.ve-ph-tip');
    return { hidden: !tip || tip.hidden };
  });
  check('v1.35.0 — 손잡이를 끌면 플레이헤드가 따라오고 시간 툴팁(00:04.25 꼴)이 뜬다',
    moved > before + 0.3 && !during.hidden && /^\d{2}:\d{2}\.\d{2}$/.test(during.text) && after.hidden,
    `${before} → ${moved} / "${during.text}"`);

  // --- 두 손가락 핀치 ---
  const zoomBefore = await page.evaluate(() => Number(document.querySelector('.ve-tl-scroll').dataset.zoom || 1));
  const pinched = await page.evaluate(async () => {
    const scroller = document.querySelector('.ve-tl-scroll');
    const rect = scroller.getBoundingClientRect();
    const cy = rect.top + rect.height / 2;
    const cx = rect.left + rect.width / 2;
    const fire = (type, id, x, y) => {
      scroller.dispatchEvent(new PointerEvent(type, {
        pointerId: id, pointerType: 'touch', isPrimary: id === 1,
        clientX: x, clientY: y, bubbles: true, cancelable: true,
      }));
    };
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    fire('pointerdown', 1, cx - 40, cy);
    fire('pointerdown', 2, cx + 40, cy);
    await wait(30);
    for (let step = 1; step <= 6; step += 1) {
      fire('pointermove', 1, cx - 40 - step * 15, cy);
      fire('pointermove', 2, cx + 40 + step * 15, cy);
      await wait(20);
    }
    const zoom = Number(document.querySelector('.ve-tl-scroll').dataset.zoom || 0);
    const label = document.querySelector('.ve-zoom') ? document.querySelector('.ve-zoom').textContent : '';
    fire('pointerup', 1, cx - 130, cy);
    fire('pointerup', 2, cx + 130, cy);
    await wait(60);
    return { zoom, label, final: Number(document.querySelector('.ve-tl-scroll').dataset.zoom || 0) };
  });
  check('v1.35.0 — 두 손가락 핀치로 배율이 바뀐다(확대)', pinched.zoom > zoomBefore && /×/.test(pinched.label),
    `zoom ${zoomBefore} → ${pinched.zoom} / "${pinched.label}"`);

  const pinchOut = await page.evaluate(async () => {
    const scroller = document.querySelector('.ve-tl-scroll');
    const rect = scroller.getBoundingClientRect();
    const cy = rect.top + rect.height / 2;
    const cx = rect.left + rect.width / 2;
    const fire = (type, id, x, y) => {
      scroller.dispatchEvent(new PointerEvent(type, {
        pointerId: id, pointerType: 'touch', isPrimary: id === 1,
        clientX: x, clientY: y, bubbles: true, cancelable: true,
      }));
    };
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const before = Number(document.querySelector('.ve-tl-scroll').dataset.zoom || 0);
    fire('pointerdown', 3, cx - 120, cy);
    fire('pointerdown', 4, cx + 120, cy);
    await wait(30);
    for (let step = 1; step <= 5; step += 1) {
      fire('pointermove', 3, cx - 120 + step * 18, cy);
      fire('pointermove', 4, cx + 120 - step * 18, cy);
      await wait(20);
    }
    const after = Number(document.querySelector('.ve-tl-scroll').dataset.zoom || 0);
    fire('pointerup', 3, cx - 30, cy);
    fire('pointerup', 4, cx + 30, cy);
    await wait(60);
    return { before, after };
  });
  check('v1.35.0 — 두 손가락 오므리면 축소', pinchOut.after < pinchOut.before,
    `${pinchOut.before} → ${pinchOut.after}`);

  // --- 선택하면 트림 핸들이 나타난다 ---
  const clipBox = await page.locator('.ve-clip').first().boundingBox();
  await page.mouse.click(clipBox.x + clipBox.width / 2, clipBox.y + clipBox.height / 2);
  await page.waitForTimeout(250);
  const trimAfter = await page.evaluate(() => {
    const clip = document.querySelector('.ve-clip.is-on');
    const trim = clip ? clip.querySelector('.ve-trim') : null;
    if (!trim) return { selected: false };
    const style = getComputedStyle(trim);
    return { selected: true, opacity: style.opacity, width: parseFloat(style.width), touch: style.touchAction };
  });
  check('v1.35.0 — 고른 클립에 트림 핸들이 보인다(16px·touch-action: none)',
    trimAfter.selected && trimAfter.opacity === '1' && trimAfter.width >= 16 && trimAfter.touch === 'none',
    JSON.stringify(trimAfter));

  // --- 끝단 자동 스크롤(포인터 이벤트로 모의) ---
  const edge = await page.evaluate(async () => {
    const zoomIn = document.querySelector('[aria-label="타임라인 확대"]');
    for (let i = 0; i < 3; i += 1) zoomIn.click();
    await new Promise((resolve) => setTimeout(resolve, 150));
    const scroller = document.querySelector('.ve-tl-scroll');
    scroller.scrollLeft = 0;
    const grip = document.querySelector('.ve-ph-grip');
    const gripRect = grip.getBoundingClientRect();
    const box = scroller.getBoundingClientRect();
    const cy = gripRect.top + gripRect.height / 2;
    const fire = (type, x, y, target) => (target || grip).dispatchEvent(new PointerEvent(type, {
      pointerId: 31, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, bubbles: true, cancelable: true,
    }));
    fire('pointerdown', gripRect.left + gripRect.width / 2, cy);
    const before = { scrollLeft: scroller.scrollLeft, width: scroller.scrollWidth, client: scroller.clientWidth };
    fire('pointermove', box.right - 10, cy, window);
    await new Promise((resolve) => setTimeout(resolve, 500));
    const after = scroller.scrollLeft;
    fire('pointerup', box.right - 10, cy, window);
    return { before, after };   // before.width > client 이어야 스크롤할 것이 있다
  });
  check('v1.35.0 — 끝으로 끌면 타임라인이 따라 스크롤된다',
    edge.before.width > edge.before.client && edge.after > 8,
    `폭 ${edge.before.width}/${edge.before.client} · scrollLeft ${edge.before.scrollLeft} → ${Math.round(edge.after)}`);

  await page.screenshot({ path: join(SHOTS, 'v135-video-390.png') });
  await page.evaluate(() => document.querySelector('.ve-tl-scroll').scrollLeft = 0);
  const timelineShot = await page.locator('.ve-timeline').boundingBox();
  await page.screenshot({
    path: join(SHOTS, 'v135-video-timeline-390.png'),
    clip: { x: timelineShot.x, y: timelineShot.y, width: timelineShot.width, height: timelineShot.height },
  });
  await context.close();
}

/* ---- 데스크톱에서도 같은 동작(마우스·휠) ---- */
{
  const { context, page } = await newPage({ width: 1180, height: 900 }, { mock: false });
  await page.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  await importVideo(page);
  const grip = await page.locator('.ve-ph-grip').boundingBox();
  const before = await page.evaluate(() => Number(document.querySelector('.ve-playhead').dataset.seconds));
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + grip.width / 2 + 150, grip.y + grip.height / 2, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(150);
  const after = await page.evaluate(() => Number(document.querySelector('.ve-playhead').dataset.seconds));
  check('v1.35.0 — 데스크톱에서도 손잡이 끌기', after > before + 0.5, `${before} → ${after}`);
  await page.screenshot({ path: join(SHOTS, 'v135-video-1180.png') });
  await context.close();
}

/* ========================= 3. 홈 스크롤 위치 ========================= */

{
  const { context, page } = await newPage({ width: 390, height: 844 }, { mock: false, touch: true });
  await page.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
  await page.evaluate(() => { localStorage.clear(); });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(500);

  await page.evaluate(() => window.scrollTo(0, 640));
  await page.waitForTimeout(250);
  const saved = await page.evaluate(() => window.scrollY);
  check('home-precondition', saved > 400, String(saved));

  await page.evaluate(() => {
    const cards = [...document.querySelectorAll('.module-card')];
    const card = cards.find((node) => node.getBoundingClientRect().height > 0) || cards[0];
    card.click();
  });
  await page.waitForSelector('.module-screen', { timeout: 8000 });
  await page.waitForTimeout(300);
  const inModule = await page.evaluate(() => window.scrollY);
  check('v1.35.0 — 모듈로 들어가면 맨 위에서 시작', inModule === 0, String(inModule));

  await page.evaluate(() => { location.hash = '#/'; });
  await page.waitForSelector('.module-card', { timeout: 8000 });
  await page.waitForTimeout(400);
  const back = await page.evaluate(() => window.scrollY);
  check('v1.35.0 — 뒤로 오면 홈 스크롤 위치가 그대로', Math.abs(back - saved) <= 4, `${saved} → ${back}`);

  // 설정 시트를 열었다 닫아도 그 자리
  await page.evaluate(() => window.scrollTo(0, 520));
  await page.waitForTimeout(200);
  const beforeSheet = await page.evaluate(() => window.scrollY);
  await page.click('#settings-btn');
  await page.waitForSelector('.sheet', { timeout: 5000 });
  await page.waitForTimeout(250);
  // 모바일 시트는 화면 아래를 덮으므로 위쪽 배경(백드롭)을 눌러 닫는다.
  await page.mouse.click(12, 56);
  await page.waitForTimeout(500);
  const afterSheet = await page.evaluate(() => window.scrollY);
  check('v1.35.0 — 설정을 닫아도 홈 스크롤이 맨 위로 튀지 않는다', Math.abs(afterSheet - beforeSheet) <= 4,
    `${beforeSheet} → ${afterSheet}`);
  await page.screenshot({ path: join(SHOTS, 'v135-home-scroll.png') });
  await context.close();
}

/* ============================== 결과 ============================== */

const ignorable = (text) => /favicon|manifest|net::ERR_|serviceWorker|service worker|no sw|autoplay|404 \(Not Found\)/i.test(text);
const consoleBad = consoleErrors.filter((text) => !ignorable(text));
check('v1.35.0 — 콘솔 오류 0건', consoleBad.length === 0, consoleBad.slice(0, 4).join(' | '));
check('v1.35.0 — 404 응답 없음', badResponses.length === 0,
  badResponses.slice(0, 4).map((item) => `${item.status} ${item.url.replace(BASE, '')}`).join(' | '));

await browser.close();
server.close();

const failed = results.filter((item) => !item.ok);
console.log(`\nTIP v1.35.0 E2E — ${results.length - failed.length}/${results.length} 통과`);
if (failed.length) {
  failed.forEach((item, index) => console.log(`  ${index + 1}. ✗ ${item.name}${item.detail ? ` — ${item.detail}` : ''}`));
  process.exit(1);
}
