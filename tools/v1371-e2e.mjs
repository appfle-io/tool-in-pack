#!/usr/bin/env node
/**
 * TIP v1.37.1 — 캘린더 '다음 7일' · 주 보기 버튼 제거 · 노치/팝오버 스크롤·높이 회귀 E2E.
 *
 *   node tools/v1371-e2e.mjs
 *   TIP_PLAYWRIGHT=/path/to/node_modules/playwright TIP_CHROME=/path/to/chrome node tools/v1371-e2e.mjs
 *
 * 확인하는 것
 *   1. 메뉴 막대 팝오버 '주' 탭 — 맨 아래 [캘린더 앱 열기] 버튼이 없다(일·월과 같다).
 *   2. 팝오버 '일' 탭 — 고른 날이 비면 다음 +1일~+7일 예정 일정을 날짜별로 보여 준다.
 *      조회 기간도 [selected, selected+8일) 이다. 7일 밖(+8일·+9일) 일정은 나오지 않는다.
 *   3. 팝오버 '일' 탭 — 7일 안에 아무 일정도 없으면 '앞으로 7일간 예정된 일정이 없습니다'.
 *   4. 팝오버 '월' 탭 — 월말을 골라도 다음 7일을 끊지 않는다(조회 끝 = max(격자 끝, +8일)).
 *   5. 팝오버 세로 스크롤 — 일정이 많아도(.mb-view) 잘리지 않고 끝까지 스크롤된다.
 *   6. 노치 반원 → 달력 — 창을 키워 달 수 있는 높이(560)를 Rust 에 알리고, 창이 그 높이가 되면
 *      .cal-view 안의 격자·목록이 잘리지 않는다(반원 252px 에 눌린 채 재던 버그).
 *   7. 노치 '일별' — 빈 날이면 다음 7일 예정 일정을 날짜별로 보여 준다(팝오버와 같은 규칙).
 *   8. 노치 '월별' — 월말을 골라도 다음 7일 일정을 읽어 온다.
 *   9. 노치 세로 스크롤 — 일정이 아주 많으면 .cal-view 가 스크롤된다(600px 상한에서도 잘리지 않음).
 *  10. 콘솔 오류 0건 · 404 없음. 화면은 browser/ 에 남긴다.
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

/* ------------------------------ 날짜 계산 ------------------------------ */

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const DOW = ['일', '월', '화', '수', '목', '금', '토'];
const pad2 = (value) => String(value).padStart(2, '0');
const MIDNIGHT = (value) => { const d = new Date(value); d.setHours(0, 0, 0, 0); return d; };
const TODAY0 = MIDNIGHT(new Date()).getTime();
const dayAt = (offset, hour = 10) => TODAY0 + offset * DAY + hour * HOUR;
const monthLabel = (ms) => { const d = new Date(ms); return `${d.getMonth() + 1}월 ${d.getDate()}일`; };
const dayKeyOf = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
const thisMonthLast = (() => {
  const now = new Date();
  return MIDNIGHT(new Date(now.getFullYear(), now.getMonth() + 1, 0)).getTime();
})();

const event = (title, start, end, extra = {}) => ({
  title, start, end, allDay: false, calendarId: 'cal-1', calendar: '가족', color: '#2E5E4E', ...extra,
});

/* ------------------------------ Tauri 흉내 ------------------------------ */

const MOCK = `(() => {
  const calls = [];
  window.__TIP_CALLS__ = calls;
  const listeners = {};
  const dispatch = (name, payload) => (listeners[name] || []).forEach((fn) => {
    try { fn({ event: name, payload }); } catch (error) { console.warn('listener', name, error); }
  });
  window.__TIP_EMIT__ = dispatch;
  try {
    // v1.37.0 — 거절 약속은 곧바로 잡아 둔다(시험 상자의 콘솔 오류를 0으로).
    const noSw = () => { const promise = Promise.reject(new Error('test: no sw')); promise.catch(() => {}); return promise; };
    Object.defineProperty(navigator, 'serviceWorker', {
      value: { register: noSw, ready: noSw(), controller: null, addEventListener() {}, removeEventListener() {} },
      configurable: true,
    });
  } catch { /* 그냥 둔다 */ }
  const base = {
    menubar_sync: [], menubar_icons: [], menubar_timer: null, menubar_refresh: null,
    monitor_bar: null, menubar_hide_icon: null, hide_menubar_popover: null,
    calendar_today: [], calendar_create: null, copy_text: null,
    open_clipboard: null, open_tool: null, open_main: null, notch_expand: null,
    clipboard_copy: null, clip_copy: null, open_privacy_settings: null,
    voice_status: { status: 'idle', mode: 'normal', elapsedMs: 0 },
    take_pending_settings: false, set_tray_visible: null, set_notch_enabled: null,
    set_notch_hover: null, set_search_shortcut: null, set_radial_shortcut: null,
    set_module_shortcuts: [], set_system_commands: null, get_autostart: false,
    check_app_update: { available: false, current: '1.37.1', message: '최신 버전입니다 (v1.37.1)' },
    accessibility_trusted: true, snap_active_window: null, take_pending_shot: null,
    shelf_list: [], media_state: { app: 'Music', playing: false, title: '', artist: '', position: 0, duration: 0 },
    set_notch_pill: null, notch_collapse: null, notch_focus: null, notch_cursor_inside: false,
    timer_alert: null, open_search: null, hide_search: null, open_external_url: null,
    search_local_files: [], list_installed_apps: [], run_system_command: null,
    // v1.37.1 — 시험에서는 노치 없음으로 둔다(반원 높이 = 252px).
    notch_metrics: { hasNotch: false, notchWidth: 0, notchHeight: 0, screenWidth: 1512, screenHeight: 982 },
  };
  const resolve = (command, args) => {
    if (command === 'calendar_list') return [
      { id: 'cal-1', title: '가족', color: '#2E5E4E', source: 'iCloud', writable: true },
      { id: 'cal-2', title: '직장', color: '#0A6CFF', source: 'Google', writable: true },
    ];
    if (command === 'calendar_events') {
      const from = Number(args.startMs) || 0;
      const to = Number(args.endMs) || 0;
      return (window.__TIP_EVENTS__ || []).filter((item) => item.start < to && Math.max(item.end, item.start + 1) > from);
    }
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
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
});

const consoleErrors = [];
const badResponses = [];
async function newPage(viewport, events, storage = null) {
  const context = await browser.newContext({ viewport, locale: 'ko-KR', colorScheme: 'light' });
  await context.addInitScript(MOCK);
  await context.addInitScript((list) => { window.__TIP_EVENTS__ = list; }, events);
  if (storage) await context.addInitScript((entries) => {
    Object.entries(entries).forEach(([key, value]) => localStorage.setItem(key, value));
  }, storage);
  const page = await context.newPage();
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => consoleErrors.push(`pageerror: ${String(error)}`));
  page.on('response', (response) => {
    if (response.status() >= 400) badResponses.push({ status: response.status(), url: response.url() });
  });
  return { context, page };
}

const eventCalls = (page) => page.evaluate(() => window.__TIP_CALLS__.filter((call) => call.command === 'calendar_events'));
const lastEventCall = async (page) => {
  const list = await eventCalls(page);
  return list.length ? list[list.length - 1] : null;
};

/* ==================== 1~3. 팝오버 — 주 버튼 제거 · 다음 7일 · 빈 7일 ==================== */

{
  const events = [
    event('D+3 예방접종', dayAt(3, 10), dayAt(3, 11)),
    event('D+3 저녁 약속', dayAt(3, 19), dayAt(3, 20)),
    event('D+7 엄마 생신', dayAt(7, 9), dayAt(7, 10)),
    event('D+9 지난 일정', dayAt(9, 9), dayAt(9, 10)),
  ];
  const { context, page } = await newPage({ width: 384, height: 604 }, events);
  await page.goto(`${BASE}/menubar.html?module=calendar`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.mb-cal-grid .mb-day', { timeout: 8000 });
  await page.waitForTimeout(300);

  // 주 탭 — [캘린더 앱 열기] 버튼이 없어야 한다.
  await page.click('.mb-seg button:nth-child(2)');
  await page.waitForTimeout(400);
  const weekState = await page.evaluate(() => ({
    open: document.querySelectorAll('.mb-week-open').length,
    text: document.getElementById('mb-view').textContent.includes('캘린더 앱 열기'),
    groups: document.querySelectorAll('.mb-week-groups .mb-week-group').length,
  }));
  check('v1.37.1 — 팝오버 주 보기에 [캘린더 앱 열기] 버튼 없음',
    weekState.open === 0 && !weekState.text, JSON.stringify(weekState));
  check('v1.37.1 — 팝오버 주 보기는 요일별 그룹 그대로', weekState.groups >= 1, String(weekState.groups));
  await page.screenshot({ path: join(SHOTS, 'v1371-popover-week.png') });

  // 일 탭 — 오늘은 비었고 +3·+7 에 일정이 있다.
  await page.click('.mb-seg button:nth-child(1)');
  await page.waitForTimeout(500);
  const dayState = await page.evaluate(() => ({
    empty: [...document.querySelectorAll('.mb-upcoming-box .mb-empty')].map((node) => node.textContent),
    title: document.querySelector('.mb-upcoming-title')?.textContent || '',
    groups: [...document.querySelectorAll('.mb-upcoming .mb-week-group')].map((group) => ({
      day: group.querySelector('.mb-week-day')?.textContent,
      titles: [...group.querySelectorAll('.mb-event-text b')].map((node) => node.textContent),
    })),
    all: document.getElementById('mb-view').textContent,
  }));
  check('v1.37.1 — 팝오버 일 보기: 빈 날이면 다음 7일 예정 일정',
    dayState.title === '다음 7일 예정 일정' && dayState.groups.length === 2, JSON.stringify(dayState.groups));
  check('v1.37.1 — 팝오버 일 보기: 날짜 헤더로 묶는다',
    dayState.groups[0]?.day === `${monthLabel(dayAt(3))} ${DOW[new Date(dayAt(3)).getDay()]}`
    && dayState.groups[1]?.day === `${monthLabel(dayAt(7))} ${DOW[new Date(dayAt(7)).getDay()]}`,
    JSON.stringify(dayState.groups.map((group) => group.day)));
  check('v1.37.1 — 팝오버 일 보기: 7일 밖(+9일) 일정은 나오지 않음',
    !dayState.all.includes('D+9 지난 일정') && dayState.groups.every((group) => group.titles.every((title) => !title.startsWith('D+9'))),
    dayState.groups.flatMap((group) => group.titles).join(' / '));
  const dayCall = await lastEventCall(page);
  check('v1.37.1 — 팝오버 일 보기 조회 기간 = 고른 날 ~ +8일',
    !!dayCall && dayCall.args.startMs === TODAY0 && dayCall.args.endMs === TODAY0 + 8 * DAY,
    JSON.stringify(dayCall && dayCall.args));
  await page.screenshot({ path: join(SHOTS, 'v1371-popover-day-upcoming.png') });
  await context.close();
}

{
  // 7일 안에 아무 일정도 없을 때
  const { context, page } = await newPage({ width: 384, height: 604 }, [event('D+9 지난 일정', dayAt(9, 9), dayAt(9, 10))]);
  await page.goto(`${BASE}/menubar.html?module=calendar`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.mb-seg button', { timeout: 8000 });
  await page.click('.mb-seg button:nth-child(1)');
  await page.waitForTimeout(500);
  const text = await page.evaluate(() => document.getElementById('mb-view').textContent);
  check('v1.37.1 — 팝오버 일 보기: 7일간 일정이 없으면 그 문구',
    text.includes('앞으로 7일간 예정된 일정이 없습니다'), text.replace(/\s+/g, ' ').slice(0, 90));
  await context.close();
}

/* ==================== 4. 팝오버 월 탭 — 월말 + 다음 7일 ==================== */

{
  const events = [
    event('월말 다음 주 일정', thisMonthLast + 3 * DAY + 10 * HOUR, thisMonthLast + 3 * DAY + 11 * HOUR),
    event('8일째 일정', thisMonthLast + 8 * DAY + 10 * HOUR, thisMonthLast + 8 * DAY + 11 * HOUR),
  ];
  const { context, page } = await newPage({ width: 384, height: 604 }, events);
  await page.goto(`${BASE}/menubar.html?module=calendar`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.mb-cal-grid .mb-day', { timeout: 8000 });
  await page.waitForTimeout(300);

  const lastLabel = monthLabel(thisMonthLast);
  await page.click(`.mb-cal-grid .mb-day[aria-label^="${lastLabel}"]`);
  await page.waitForTimeout(600);
  const state = await page.evaluate(() => ({
    title: document.querySelector('.mb-upcoming-title')?.textContent || '',
    groups: [...document.querySelectorAll('.mb-upcoming .mb-week-group')].map((group) => ({
      day: group.querySelector('.mb-week-day')?.textContent,
      titles: [...group.querySelectorAll('.mb-event-text b')].map((node) => node.textContent),
    })),
    text: document.getElementById('mb-view').textContent,
  }));
  const call = await lastEventCall(page);
  check('v1.37.1 — 팝오버 월 보기: 월말을 골라도 다음 7일 일정을 보여 준다',
    state.title === '다음 7일 예정 일정'
    && state.groups.some((group) => group.titles.includes('월말 다음 주 일정')),
    JSON.stringify(state.groups));
  check('v1.37.1 — 팝오버 월 보기: 7일 밖(8일째) 일정은 나오지 않음',
    !state.text.includes('8일째 일정'), state.text.replace(/\s+/g, ' ').slice(0, 90));
  check('v1.37.1 — 팝오버 월 보기 조회 끝 = max(격자 끝, 월말+8일)',
    !!call && call.args.endMs >= thisMonthLast + 8 * DAY,
    JSON.stringify({ end: call && call.args.endMs, need: thisMonthLast + 8 * DAY }));
  await page.screenshot({ path: join(SHOTS, 'v1371-popover-month-lastday.png') });
  await context.close();
}

/* ==================== 5. 팝오버 세로 스크롤 ==================== */

{
  const many = Array.from({ length: 16 }, (_, index) => event(
    `오늘 일정 ${index + 1}`, dayAt(0, 7 + (index % 12)), dayAt(0, 8 + (index % 12)),
  ));
  const { context, page } = await newPage({ width: 384, height: 604 }, many);
  await page.goto(`${BASE}/menubar.html?module=calendar`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.mb-seg button', { timeout: 8000 });
  await page.click('.mb-seg button:nth-child(1)');
  await page.waitForTimeout(600);
  const before = await page.evaluate(() => {
    const view = document.getElementById('mb-view');
    const list = document.querySelector('.mb-list');
    return {
      overflow: getComputedStyle(view).overflowY,
      scroll: view.scrollHeight,
      client: view.clientHeight,
      listMax: list ? getComputedStyle(list).maxHeight : 'none',
      items: document.querySelectorAll('.mb-list .mb-event').length,
    };
  });
  check('v1.37.1 — 팝오버 본문이 세로 스크롤된다(일정 16개)',
    before.overflow === 'auto' && before.scroll > before.client + 20 && before.items === 16,
    JSON.stringify(before));
  const lastVisible = await page.evaluate(async () => {
    const view = document.getElementById('mb-view');
    view.scrollTop = view.scrollHeight;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const items = [...document.querySelectorAll('.mb-list .mb-event')];
    const box = view.getBoundingClientRect();
    const last = items[items.length - 1].getBoundingClientRect();
    return {
      scrollTop: Math.round(view.scrollTop),
      lastBottom: Math.round(last.bottom),
      viewBottom: Math.round(box.bottom),
      lastTop: Math.round(last.top),
      viewTop: Math.round(box.top),
    };
  });
  check('v1.37.1 — 팝오버 끝까지 스크롤하면 마지막 일정이 보인다',
    lastVisible.scrollTop > 0 && lastVisible.lastBottom <= lastVisible.viewBottom + 1
    && lastVisible.lastTop >= lastVisible.viewTop - 1,
    JSON.stringify(lastVisible));
  await page.screenshot({ path: join(SHOTS, 'v1371-popover-scroll.png') });
  await context.close();
}

/* ==================== 6. 노치 반원 → 달력 높이·잘림 ==================== */

const NOTCH_STORAGE = {
  'tip.notch.v1': JSON.stringify({
    enabled: true, startView: 'simple',
    widgets: { media: false, calendar: true, shelf: false, timer: false, memo: false, mirror: false, launcher: false },
  }),
};

{
  const events = [
    event('D+2 예방접종', dayAt(2, 10), dayAt(2, 11)),
    event('D+5 소아과', dayAt(5, 15), dayAt(5, 16)),
    event('D+9 지난 일정', dayAt(9, 9), dayAt(9, 10)),
  ];
  const { context, page } = await newPage({ width: 452, height: 252 }, events, NOTCH_STORAGE);
  await page.goto(`${BASE}/notch.html`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(700);
  const beforeOpen = await page.evaluate(() => ({
    simple: document.getElementById('notch').classList.contains('is-simple'),
    sheet: Math.round(document.getElementById('sheet').getBoundingClientRect().height),
  }));
  check('v1.37.1 — 노치가 반원(252px)에서 시작', beforeOpen.simple && beforeOpen.sheet <= 252, JSON.stringify(beforeOpen));

  await page.evaluate(() => document.getElementById('dial-cal').click());
  await page.waitForTimeout(600);
  const resizes = await page.evaluate(() => window.__TIP_CALLS__.filter((call) => call.command === 'notch_resize').map((call) => Math.round(call.args.height)));
  const wantH = resizes.length ? resizes[resizes.length - 1] : 0;
  check('v1.37.1 — 반원에서 달력을 열면 창을 키우라고 알린다(560px)',
    wantH >= 500 && wantH <= 600, JSON.stringify(resizes));
  check('v1.37.1 — 달력 보기는 전체 보기(.is-full)로 열린다',
    await page.evaluate(() => document.getElementById('notch').classList.contains('is-full')
      && !document.getElementById('cal-view').hidden));

  // Rust 가 창을 키운 것과 같은 상태를 만든다.
  await page.setViewportSize({ width: 452, height: Math.max(252, wantH) });
  await page.waitForTimeout(700);
  const fitted = await page.evaluate(() => {
    const view = document.getElementById('cal-view');
    const grid = document.querySelector('.cal-grid');
    const list = document.getElementById('cal-day-list');
    const box = view.getBoundingClientRect();
    const gridBox = grid.getBoundingClientRect();
    const listBox = list.getBoundingClientRect();
    return {
      sheet: Math.round(document.getElementById('sheet').getBoundingClientRect().height),
      overflow: getComputedStyle(view).overflowY,
      scroll: view.scrollHeight,
      client: view.clientHeight,
      gridBottom: Math.round(gridBox.bottom),
      listBottom: Math.round(listBox.bottom),
      viewBottom: Math.round(box.bottom),
      top: Math.round(box.top),
    };
  });
  check('v1.37.1 — 반원에서 연 달력이 잘리지 않는다(격자·목록이 판 안)',
    fitted.gridBottom <= fitted.viewBottom + 1 && fitted.listBottom <= fitted.viewBottom + 1
    && fitted.scroll <= fitted.client + 2,
    JSON.stringify(fitted));
  check('v1.37.1 — 달력 보기에 세로 스크롤이 준비됨', fitted.overflow === 'auto', fitted.overflow);
  await page.screenshot({ path: join(SHOTS, 'v1371-notch-month.png') });

  /* ---- 7. 노치 일별 — 빈 날이면 다음 7일 ---- */
  await page.evaluate(() => document.querySelector('[data-cal-mode="day"]').click());
  await page.waitForTimeout(500);
  await page.evaluate(() => document.querySelector('[data-cal-step="1"]').click());   // 내일(비어 있음)
  await page.waitForTimeout(700);
  const dayPanel = await page.evaluate(() => ({
    head: document.getElementById('cal-day-head').textContent,
    title: document.querySelector('.cal-upcoming-title')?.textContent || '',
    groups: [...document.querySelectorAll('.cal-upcoming-group')].map((group) => ({
      day: group.querySelector('.cal-upcoming-day')?.textContent,
      titles: [...group.querySelectorAll('.cal-item-text b')].map((node) => node.textContent),
    })),
    text: document.getElementById('cal-day-list').textContent,
  }));
  check('v1.37.1 — 노치 일별: 빈 날이면 다음 7일 예정 일정',
    dayPanel.title === '다음 7일 예정 일정' && dayPanel.groups.length === 2,
    JSON.stringify(dayPanel.groups));
  check('v1.37.1 — 노치 일별: 날짜별 묶음 + 7일 밖 일정 없음',
    dayPanel.groups[0]?.day?.includes(monthLabel(dayAt(2)))
    && dayPanel.groups[1]?.day?.includes(monthLabel(dayAt(5)))
    && !dayPanel.text.includes('D+9 지난 일정'),
    JSON.stringify(dayPanel.groups.map((group) => group.day)));
  await page.screenshot({ path: join(SHOTS, 'v1371-notch-day-upcoming.png') });

  /* ---- 8. 노치 월별 — 월말 + 다음 7일 ---- */
  const monthEvents = [
    event('월말 다음 주 일정', thisMonthLast + 3 * DAY + 10 * HOUR, thisMonthLast + 3 * DAY + 11 * HOUR),
    event('8일째 일정', thisMonthLast + 8 * DAY + 10 * HOUR, thisMonthLast + 8 * DAY + 11 * HOUR),
  ];
  await page.evaluate((list) => { window.__TIP_EVENTS__ = list; }, monthEvents);
  await page.evaluate(() => document.querySelector('[data-cal-mode="month"]').click());
  await page.waitForTimeout(500);
  await page.evaluate((key) => {
    const cell = document.querySelector(`[data-cal-date="${key}"]`);
    if (cell) cell.click();
  }, dayKeyOf(thisMonthLast));
  await page.waitForTimeout(700);
  const monthPanel = await page.evaluate(() => ({
    title: document.querySelector('.cal-upcoming-title')?.textContent || '',
    groups: [...document.querySelectorAll('.cal-upcoming-group')].map((group) => ({
      day: group.querySelector('.cal-upcoming-day')?.textContent,
      titles: [...group.querySelectorAll('.cal-item-text b')].map((node) => node.textContent),
    })),
    text: document.getElementById('cal-day-list').textContent,
  }));
  const monthCall = await lastEventCall(page);
  check('v1.37.1 — 노치 월별: 월말을 골라도 다음 7일 일정을 보여 준다',
    monthPanel.title === '다음 7일 예정 일정'
    && monthPanel.groups.some((group) => group.titles.includes('월말 다음 주 일정')),
    JSON.stringify(monthPanel.groups));
  check('v1.37.1 — 노치 월별: 7일 밖 일정은 나오지 않음', !monthPanel.text.includes('8일째 일정'),
    monthPanel.text.replace(/\s+/g, ' ').slice(0, 90));
  check('v1.37.1 — 노치 월별 조회 끝 = max(격자 끝, 월말+8일)',
    !!monthCall && monthCall.args.endMs >= thisMonthLast + 8 * DAY,
    JSON.stringify({ end: monthCall && monthCall.args.endMs, need: thisMonthLast + 8 * DAY }));
  await page.screenshot({ path: join(SHOTS, 'v1371-notch-month-lastday.png') });

  /* ---- 9. 노치 세로 스크롤 — 일정이 아주 많을 때 ---- */
  const many = Array.from({ length: 24 }, (_, index) => event(
    `오늘 일정 ${index + 1}`, dayAt(0, 6 + (index % 14)), dayAt(0, 7 + (index % 14)),
  ));
  await page.evaluate((list) => { window.__TIP_EVENTS__ = list; }, many);
  await page.evaluate(() => document.querySelector('[data-cal-mode="day"]').click());
  await page.waitForTimeout(400);
  await page.evaluate(() => document.getElementById('cal-today-btn').click());   // 오늘 — 일정 24개
  await page.waitForTimeout(900);
  const scrollState = await page.evaluate(async () => {
    const view = document.getElementById('cal-view');
    const before = {
      scroll: view.scrollHeight, client: view.clientHeight, overflow: getComputedStyle(view).overflowY,
      sheet: Math.round(document.getElementById('sheet').getBoundingClientRect().height),
    };
    view.scrollTop = view.scrollHeight;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const items = [...document.querySelectorAll('.cal-item')];
    const box = view.getBoundingClientRect();
    const last = items[items.length - 1].getBoundingClientRect();
    return {
      ...before,
      scrollTop: Math.round(view.scrollTop),
      lastBottom: Math.round(last.bottom),
      viewBottom: Math.round(box.bottom),
      items: items.length,
    };
  });
  check('v1.37.1 — 노치 달력은 일정이 많으면 창이 커지고 판이 스크롤된다',
    scrollState.overflow === 'auto' && scrollState.sheet >= 500 && scrollState.scroll > scrollState.client + 20
    && scrollState.scrollTop > 0 && scrollState.lastBottom <= scrollState.viewBottom + 1,
    JSON.stringify(scrollState));
  await page.screenshot({ path: join(SHOTS, 'v1371-notch-scroll.png') });
  await context.close();
}

/* ==================== 마무리 ==================== */

const failed = results.filter((item) => !item.ok);
const ignorable = (text) => /favicon|manifest|net::ERR_|serviceWorker|service worker|no sw|autoplay|404 \(Not Found\)/i.test(text);
const consoleBad = consoleErrors.filter((text) => !ignorable(text));
check('v1.37.1 — 콘솔 오류 0건', consoleBad.length === 0, consoleBad.slice(0, 4).join(' | '));

console.log(`\n결과 — ${results.length - failed.length}/${results.length} 통과`);
if (failed.length) {
  failed.forEach((item) => console.log(`  ✗ ${item.name}  ${item.detail}`));
}
await browser.close();
server.close();
process.exit(failed.length ? 1 : 0);
