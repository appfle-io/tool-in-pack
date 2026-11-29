#!/usr/bin/env node
/**
 * TIP v1.33.0 — Rectangle 식 창 분할 23가지 + 창 분할 전용 단축키 + 메뉴 막대 아이콘 7종 E2E.
 *
 *   node tools/v133-e2e.mjs
 *   TIP_PLAYWRIGHT=/path/to/node_modules/playwright TIP_CHROME=/path/to/chrome node tools/v133-e2e.mjs
 *   TIP_LIBS=/path/to/libs        # 크로미움 실행에 필요한 라이브러리 경로(리눅스 시험 상자)
 *
 * 하는 일
 *   · 저장소를 로컬 HTTP 로 띄우고 1180×800(데스크톱) · 390×844(모바일)에서 실제로 눌러 본다.
 *   · 창 분할 화면 — 카드 23장(= 2분할 4 · 3분할 3 · 2:1 2 · 1:2 2 · 모서리 4 · 최대·가운데 3 ·
 *     모니터 2 · 크기·되돌리기 3)이 다 있고, 카드를 누르면 그 이름 그대로 Rust(snap_active_window)로
 *     가는지 23개를 하나씩 누른다.
 *   · 창 분할 단축키 — 기본 조합(⌃⌥)과 23개 기본 키, 키 바꾸기(누른 키가 저장·등록되는지),
 *     겹치는 키 거부, 해제, 조합 바꾸기, 기본값 복원을 실제 키 입력으로 확인한다.
 *   · 메뉴 막대 아이콘 — 설정 7종 토글이 menubar_sync 의 icons/menus 로 그대로 나가는지,
 *     스니펫·클립보드·타이머 메뉴가 그 모듈 데이터로 채워지는지, 메뉴를 눌렀을 때 오는
 *     tip://menubar 신호로 실제 일(복사·타이머 시작·녹음)이 일어나는지 본다.
 *   · 모바일 390px — 창 분할 화면·설정 두 화면의 가로 넘침이 0인지 잰다.
 *   · 실화면 스크린샷을 browser/ 에 남긴다(창 분할 · 설정 단축키 · 메뉴 막대 아이콘 · 모바일).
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
  const answers = {
    accessibility_trusted: true,
    snap_active_window: null,
    set_module_shortcuts: [],
    set_search_shortcut: null,
    set_radial_shortcut: null,
    set_tray_visible: null,
    set_notch_enabled: null,
    set_notch_hover: null,
    set_system_commands: null,
    set_clipboard_exclude_secret: null,
    get_autostart: false,
    take_pending_settings: false,
    open_privacy_settings: null,
    open_tool: null,
    open_clipboard: null,
    notch_expand: null,
    check_app_update: { available: false, current: '1.33.0', message: '최신 버전입니다 (v1.33.0)' },
    calendar_today: [
      { title: '시우 예방접종', start: Date.now() + 3600000, end: Date.now() + 7200000, all_day: false, calendar: '개인' },
      { title: '저녁 산책', start: Date.now() + 9000000, end: Date.now() + 10800000, all_day: false, calendar: '개인' },
    ],
    calendar_list: [{ id: 'cal-1', title: '개인', color: '#2E5E4E', source: 'iCloud', writable: true }],
    clipboard_list: [
      { id: 'clip-1', kind: 'text', text: '가장 최근에 복사한 글', created: 3 },
      { id: 'clip-2', kind: 'text', text: '두 번째로 복사한 글', created: 2 },
      { id: 'clip-3', kind: 'image', width: 100, height: 80, w: 100, h: 80, created: 1 },
    ],
    clipboard_copy: null,
    menubar_sync: [],
    menubar_icons: [],
    menubar_timer: null,
    menubar_refresh: null,
    voice_status: { status: 'idle', mode: 'normal' },
    voice_toggle: { status: 'recording', mode: 'normal' },
    voice_mic_status: { status: 'authorized', label: '허용됨' },
    media_state: { app: 'Music', playing: false, title: '', artist: '', position: 0, duration: 0 },
  };
  window.__TAURI__ = {
    core: {
      invoke(command, args) {
        calls.push({ command, args: args || {} });
        const value = Object.prototype.hasOwnProperty.call(answers, command) ? answers[command] : null;
        return Promise.resolve(typeof value === 'function' ? value(args || {}) : value);
      },
    },
    event: {
      listen(name, handler) {
        (listeners[name] = listeners[name] || []).push(handler);
        return Promise.resolve(() => {
          listeners[name] = (listeners[name] || []).filter((fn) => fn !== handler);
        });
      },
      emit(name, payload) { dispatch(name, payload); return Promise.resolve(); },
      emitTo() { return Promise.resolve(); },
    },
    window: { getCurrent: () => ({ label: 'main' }) },
  };
})();`;

const browser = await chromium.launch({
  ...(EXE ? { executablePath: EXE } : {}),
  ...(LIB ? { env: { ...process.env, LD_LIBRARY_PATH: LIB } } : {}),
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
});

const consoleErrors = [];
async function newPage(viewport, options = {}) {
  const context = await browser.newContext({ viewport, locale: 'ko-KR', colorScheme: 'light', ...options });
  try { await context.grantPermissions(['clipboard-read', 'clipboard-write']); } catch { /* 권한을 못 주면 복사 확인만 건너뛴다 */ }
  await context.addInitScript(MOCK);
  const page = await context.newPage();
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => consoleErrors.push(`pageerror: ${String(error)}`));
  return { context, page };
}

const calls = (page, command) => page.evaluate((cmd) => window.__TIP_CALLS__.filter((call) => call.command === cmd), command);
const lastCall = async (page, command) => {
  const list = await calls(page, command);
  return list.length ? list[list.length - 1] : null;
};
const stored = (page, key) => page.evaluate((k) => {
  try { return JSON.parse(localStorage.getItem(k)); } catch { return null; }
}, key);
const toastText = (page) => page.evaluate(() => {
  const box = document.getElementById('toast');
  return box && box.classList.contains('show') ? box.textContent : '';
});

async function boot(page) {
  await page.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
}

async function openSnapModule(page) {
  await page.goto(`${BASE}/index.html#/window-snap`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.snap-board', { timeout: 5000 });
  await page.waitForTimeout(300);
}

async function openSettingsTab(page, tab) {
  if (!(await page.evaluate(() => !!document.querySelector('.sheet.show')))) {
    await page.click('#settings-btn');
  }
  await page.waitForSelector('.sheet .sheet-tabs', { timeout: 4000 });
  await page.click(`.sheet-tab[data-tab="${tab}"]`);
  await page.waitForTimeout(350);
}

async function openSnapSettings(page) {
  await openSettingsTab(page, 'shortcuts');
  const row = page.locator('.sheet-module-row', { hasText: '창 분할' }).first();
  await row.click();
  await page.waitForSelector('.snap-set-section', { timeout: 4000 });
  await page.waitForTimeout(250);
}

/* ============================ ① 창 분할 화면 ============================ */

{
  const { context, page } = await newPage({ width: 1180, height: 800 });
  await boot(page);
  await openSnapModule(page);

  const groups = await page.locator('.snap-board-group').count();
  check('v1.33.0 — 창 분할 묶음 8개(2분할·3분할·2:1·1:2·모서리·최대/가운데·모니터·크기)', groups === 8, String(groups));

  const expected = {
    halves: ['left', 'right', 'top', 'bottom'],
    thirds: ['first-third', 'center-third', 'last-third'],
    'two-one': ['left-two-thirds', 'right-third'],
    'one-two': ['left-third', 'right-two-thirds'],
    corners: ['corner-top-left', 'corner-top-right', 'corner-bottom-left', 'corner-bottom-right'],
    size: ['max', 'center', 'center-keep'],
    monitor: ['next-monitor', 'prev-monitor'],
    tune: ['wider', 'narrower', 'restore'],
  };
  const ids = await page.locator('.snap-card').evaluateAll((nodes) => nodes.map((node) => node.dataset.preset));
  const flat = Object.values(expected).flat();
  check('v1.33.0 — 배치 카드 23장이 모두 있고 빠진 것·중복이 없음', ids.length === 23 && flat.every((id) => ids.includes(id)) && new Set(ids).size === 23, `${ids.length}장`);
  check('v1.33.0 — 2분할·3분할·2:1·1:2·모서리 순서', ids.slice(0, 15).join(',') === flat.slice(0, 15).join(','), ids.slice(0, 15).join(','));
  check('v1.33.0 — 카드마다 미리보기 도형', await page.locator('.snap-card .snap-mini').count() === 23);
  const hints = await page.locator('.snap-card-key').evaluateAll((nodes) => nodes.map((node) => node.textContent.trim()));
  check('v1.33.0 — 카드마다 지금 단축키(⌃⌥ + 키)', hints.every((text) => text.startsWith('⌃⌥')) && hints.includes('⌃⌥←') && hints.includes('⌃⌥⌫'), hints.slice(0, 6).join(' / '));

  // 23장을 하나씩 눌러 그 이름 그대로 Rust 로 가는지 본다.
  for (const id of flat) {
    const before = (await calls(page, 'snap_active_window')).length;
    await page.click(`.snap-card[data-preset="${id}"]`);
    await page.waitForTimeout(60);
    const list = await calls(page, 'snap_active_window');
    const ok = list.length === before + 1 && list[list.length - 1].args.preset === id;
    if (!ok) check(`v1.33.0 — 카드 ${id} 눌렀을 때 snap_active_window`, false, JSON.stringify(list.slice(-1)));
  }
  const sent = (await calls(page, 'snap_active_window')).map((call) => call.args.preset);
  check('v1.33.0 — 카드 23장을 누르면 23가지 배치가 그대로 전달', sent.length === 23 && new Set(sent).size === 23, sent.join(','));
  check('v1.33.0 — 누른 뒤 결과 안내가 뜬다', (await page.locator('#snap-status').textContent() || '').length > 0);

  await page.screenshot({ path: join(SHOTS, 'v133-snap-desktop.png') });

  // 도형·글자 확인용으로 카드 한 장의 그림도 남긴다.
  await page.locator('.snap-board').screenshot({ path: join(SHOTS, 'v133-snap-board.png') }).catch(() => {});

  await context.close();
}

/* ======================= ② 창 분할 단축키 설정 ======================= */

{
  const { context, page } = await newPage({ width: 1180, height: 800 });
  await boot(page);
  await openSnapSettings(page);

  const rows = await page.locator('.snap-set-row').count();
  check('v1.33.0 — 단축키 표 23줄', rows === 23, String(rows));
  check('v1.33.0 — 전용 조합 기본값 ⌃⌥', (await page.locator('.snap-prefix-select').inputValue()) === 'Control+Alt');
  const defaults = await stored(page, 'tip.snapShortcuts.v1');
  check('v1.33.0 — 기본 키 23개가 저장됨', defaults && Object.keys(defaults.keys || {}).length === 23, `${Object.keys((defaults && defaults.keys) || {}).length}개`);
  check('v1.33.0 — 기본 키 값(Rectangle 식)', defaults && defaults.keys.left === 'ArrowLeft'
    && defaults.keys.first === undefined && defaults.keys['first-third'] === 'KeyQ'
    && defaults.keys['left-two-thirds'] === 'KeyA' && defaults.keys['corner-top-left'] === 'KeyR'
    && defaults.keys.max === 'Enter' && defaults.keys.center === 'KeyC' && defaults.keys['center-keep'] === 'KeyV'
    && defaults.keys['next-monitor'] === 'KeyD' && defaults.keys.wider === 'Equal' && defaults.keys.restore === 'Backspace');
  check('v1.33.0 — 표의 첫 줄이 ⌃⌥←', (await page.locator('.snap-set-row[data-snap="left"] .snap-set-key').textContent()).trim() === '⌃⌥←');

  // 키 바꾸기 — 'left' 를 7 로.
  await page.click('.snap-set-row[data-snap="left"] .snap-set-key');
  check('v1.33.0 — 키 칸을 누르면 입력 대기', (await page.locator('.snap-set-row[data-snap="left"] .snap-set-key').textContent()).includes('키를 누르'));
  await page.keyboard.press('Digit7');
  await page.waitForTimeout(250);
  const afterChange = await stored(page, 'tip.snapShortcuts.v1');
  check('v1.33.0 — 누른 키가 저장됨(left → Digit7)', afterChange.keys.left === 'Digit7', JSON.stringify(afterChange.keys.left));
  check('v1.33.0 — 바뀐 키가 화면에 ⌃⌥7', (await page.locator('.snap-set-row[data-snap="left"] .snap-set-key').textContent()).trim() === '⌃⌥7');
  const registered = await lastCall(page, 'set_module_shortcuts');
  const registeredLeft = registered && (registered.args.items || []).find(([key]) => key === 'snap:left');
  check('v1.33.0 — Rust 에 snap:left = Control+Alt+Digit7 로 등록', !!registeredLeft && registeredLeft[1] === 'Control+Alt+Digit7', JSON.stringify(registeredLeft));
  const registeredAll = (registered && registered.args.items) || [];
  const snapItems = registeredAll.filter(([key]) => key.startsWith('snap:'));
  check('v1.33.0 — 등록 목록에 창 분할 23개가 함께', snapItems.length === 23, String(snapItems.length));

  // 겹치는 키 — 'right' 에 7 을 넣으면 거부.
  await page.click('.snap-set-row[data-snap="right"] .snap-set-key');
  await page.keyboard.press('Digit7');
  await page.waitForTimeout(250);
  const afterDup = await stored(page, 'tip.snapShortcuts.v1');
  check('v1.33.0 — 겹치는 키는 저장되지 않음', afterDup.keys.right === 'ArrowRight', JSON.stringify(afterDup.keys.right));
  check('v1.33.0 — 겹침 안내가 뜬다', (await toastText(page)).includes('쓰고 있습니다'), await toastText(page));

  // Esc 로 취소.
  await page.click('.snap-set-row[data-snap="top"] .snap-set-key');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  check('v1.33.0 — Esc 로 키 입력 취소', (await page.locator('.snap-set-row[data-snap="top"] .snap-set-key').textContent()).trim() === '⌃⌥↑');

  // 해제.
  await page.click('.snap-set-row[data-snap="restore"] .snap-set-clear');
  await page.waitForTimeout(250);
  const afterClear = await stored(page, 'tip.snapShortcuts.v1');
  check('v1.33.0 — 해제하면 저장에서 빠진다', !('restore' in afterClear.keys));
  check('v1.33.0 — 해제한 줄은 꺼짐으로 보인다', (await page.locator('.snap-set-row[data-snap="restore"] .snap-set-key').textContent()).trim() === '없음');

  // 전용 조합 바꾸기.
  await page.selectOption('.snap-prefix-select', 'Control+Alt+Command');
  await page.waitForTimeout(300);
  const afterPrefix = await stored(page, 'tip.snapShortcuts.v1');
  const reg2 = await lastCall(page, 'set_module_shortcuts');
  const left2 = reg2 && (reg2.args.items || []).find(([key]) => key === 'snap:left');
  check('v1.33.0 — 전용 조합을 ⌃⌥⌘ 로 바꾸면 저장', afterPrefix.prefix === 'Control+Alt+Command', afterPrefix.prefix);
  check('v1.33.0 — 바뀐 조합으로 다시 등록', !!left2 && left2[1] === 'Control+Alt+Command+Digit7', JSON.stringify(left2));
  check('v1.33.0 — 모듈 단축키(공통 조합)는 그대로', afterPrefix.prefix !== (await stored(page, 'tip.shortcutPrefix.v1') || 'Control+Shift'));

  // 기본값 복원.
  await page.click('.snap-reset');
  await page.waitForTimeout(350);
  const afterReset = await stored(page, 'tip.snapShortcuts.v1');
  check('v1.33.0 — 기본값 복원은 ⌃⌥ + 키 23개', afterReset.prefix === 'Control+Alt' && Object.keys(afterReset.keys).length === 23 && afterReset.keys.restore === 'Backspace');
  check('v1.33.0 — 복원 뒤 화면도 ⌃⌥←', (await page.locator('.snap-set-row[data-snap="left"] .snap-set-key').textContent()).trim() === '⌃⌥←');
  check('v1.33.0 — 복원도 Rust 에 등록', ((await lastCall(page, 'set_module_shortcuts')).args.items || []).length >= 23);

  await page.screenshot({ path: join(SHOTS, 'v133-snap-settings.png') });
  await page.locator('.snap-set-section').screenshot({ path: join(SHOTS, 'v133-snap-keys.png') }).catch(() => {});
  await context.close();
}

/* ======================= ③ 메뉴 막대 아이콘 8종 ======================= */

{
  const { context, page } = await newPage({ width: 1180, height: 800 });
  await boot(page);
  await openSettingsTab(page, 'menunotch');

  const rows = await page.locator('.menubar-row').count();
  check('v1.33.0 — 메뉴 막대 아이콘 8종 토글', rows === 8, String(rows));
  const labels = await page.locator('.menubar-row b').evaluateAll((nodes) => nodes.map((node) => node.textContent.trim()));
  check('v1.33.0 — 순서(화면 분할·시스템 모니터·캘린더·클립보드·스니펫·타이머·녹음·임시 보관함)',
    labels.join(',') === '화면 분할,시스템 모니터,캘린더,클립보드,스니펫,타이머,녹음,임시 보관함', labels.join(','));
  const initial = await lastCall(page, 'menubar_sync');
  check('v1.33.0 — 기본은 모두 꺼짐', !!initial && Array.isArray(initial.args.state.icons) && initial.args.state.icons.length === 0,
    JSON.stringify(initial && initial.args.state.icons));

  // 하나씩 켠다.
  const rowFor = (label) => page.locator('.menubar-row', { hasText: label }).first().locator('.switch');
  await rowFor('화면 분할').click();
  await page.waitForTimeout(400);
  const afterSnap = await lastCall(page, 'menubar_sync');
  const snapState = afterSnap && afterSnap.args.state;
  check('v1.33.0 — 화면 분할 아이콘을 켜면 icons 에 들어간다', !!snapState && snapState.icons.includes('window-snap'), JSON.stringify(snapState && snapState.icons));
  const snapMenu = snapState && (snapState.menus || []).find((menu) => menu.module === 'window-snap');
  const layoutEntries = snapMenu ? snapMenu.entries.filter((entry) => !entry.separator) : [];
  check('v1.33.0 — 화면 분할 메뉴에 배치 23개 + 단축키 설정', layoutEntries.length === 24
    && layoutEntries[0].label === '왼쪽 절반' && layoutEntries[0].hint === '⌃⌥←'
    && layoutEntries[layoutEntries.length - 1].label === '단축키 설정…', `${layoutEntries.length}개`);

  await rowFor('시스템 모니터').click();
  await rowFor('캘린더').click();
  await rowFor('클립보드').click();
  await rowFor('스니펫').click();
  await rowFor('타이머').click();
  await rowFor('녹음').click();
  await rowFor('임시 보관함').click();
  await page.waitForTimeout(700);
  const allState = (await lastCall(page, 'menubar_sync')) && (await lastCall(page, 'menubar_sync')).args.state;
  check('v1.33.0 — 8종을 모두 켜면 icons 8개', !!allState && allState.icons.length === 8, JSON.stringify(allState && allState.icons));
  check('v1.33.0 — 켠 모듈마다 메뉴가 하나씩', !!allState && (allState.menus || []).length === 8, String((allState && allState.menus || []).length));

  const menuOf = (id) => (allState.menus || []).find((menu) => menu.module === id);
  const calMenu = menuOf('calendar');
  check('v1.33.0 — 캘린더 메뉴에 오늘 일정 요약 + 캘린더 열기',
    !!calMenu && calMenu.entries.some((entry) => String(entry.label).includes('시우 예방접종'))
    && calMenu.entries.some((entry) => entry.id === 'open' && entry.label === '캘린더 열기'),
    calMenu ? calMenu.entries.map((entry) => entry.label).join(' / ') : '');
  const clipMenu = menuOf('clipboard-history');
  check('v1.33.0 — 클립보드 메뉴에 최근 항목(최대 12) + 전체 보기',
    !!clipMenu && clipMenu.entries.filter((entry) => /^copy:/.test(entry.id)).length === 3
    && clipMenu.entries.some((entry) => entry.id === 'open' && entry.label === '전체 보기'),
    clipMenu ? String(clipMenu.entries.length) : '');
  check('v1.33.0 — 이미지 항목은 크기로 표시', !!clipMenu && clipMenu.entries.some((entry) => entry.label.includes('이미지 100×80')));
  const snippetMenu = menuOf('snippets');
  check('v1.33.0 — 스니펫 메뉴는 저장한 문구 + 스니펫 관리',
    !!snippetMenu && snippetMenu.entries.some((entry) => entry.id === 'open' && entry.label === '스니펫 관리'));
  const timerMenu = menuOf('timer');
  const timerLabels = timerMenu ? timerMenu.entries.filter((entry) => !entry.separator).map((entry) => entry.label) : [];
  check('v1.33.0 — 타이머 메뉴(시작·초기화·5/15/25분)', ['초기화', '5분', '15분', '25분'].every((label) => timerLabels.includes(label)), timerLabels.join(','));
  const voiceMenu = menuOf('voice-recorder');
  const voiceLabels = voiceMenu ? voiceMenu.entries.map((entry) => entry.label) : [];
  check('v1.33.0 — 녹음 메뉴(일반·대면·화상)', ['일반 녹음 시작 / 중지', '대면 회의 녹음 시작 / 중지', '화상 회의 녹음 시작 / 중지'].every((label) => voiceLabels.includes(label)), voiceLabels.join(','));
  const shelfMenu = menuOf('shelf');
  check('v1.33.0 — 임시 보관함 메뉴(비었을 때 안내 + 열기)',
    !!shelfMenu && shelfMenu.entries.some((entry) => entry.label === '임시 보관함 열기'), shelfMenu ? shelfMenu.entries.map((entry) => entry.label).join(',') : '');

  // 켜 둔 상태의 실화면을 남긴다(모두 끄기 전).
  await page.locator('.menubar-icons-section').scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  await page.screenshot({ path: join(SHOTS, 'v133-menubar-icons.png') });

  // 메뉴를 눌렀을 때 오는 신호로 실제 동작.
  await page.evaluate(() => window.__TIP_EMIT__('tip://menubar', { module: 'clipboard-history', action: 'copy:clip-2' }));
  await page.waitForTimeout(250);
  const clipCopy = await lastCall(page, 'clipboard_copy');
  check('v1.33.0 — 클립보드 항목을 누르면 clipboard_copy', !!clipCopy && clipCopy.args.id === 'clip-2', JSON.stringify(clipCopy && clipCopy.args));

  await page.evaluate(() => window.__TIP_EMIT__('tip://menubar', { module: 'timer', action: 'start:900' }));
  await page.waitForTimeout(350);
  const timer = await stored(page, 'tip.timer.v1');
  check('v1.33.0 — 타이머 15분을 누르면 실제로 시작', !!timer && timer.status === 'running' && Math.abs(timer.duration - 900) < 2, JSON.stringify(timer && timer.status));
  const timerPush = await lastCall(page, 'menubar_timer');
  check('v1.33.0 — 타이머 상태를 Rust 에 밀어 남은 시간 표시', !!timerPush && timerPush.args.status === 'running' && timerPush.args.endsAt > 0, JSON.stringify(timerPush && timerPush.args && timerPush.args.status));
  await page.evaluate(() => window.__TIP_EMIT__('tip://menubar', { module: 'timer', action: 'pause' }));
  await page.waitForTimeout(300);
  check('v1.33.0 — 일시정지가 실제로 먹는다', (await stored(page, 'tip.timer.v1')).status === 'paused');
  await page.evaluate(() => window.__TIP_EMIT__('tip://menubar', { module: 'timer', action: 'reset' }));
  await page.waitForTimeout(200);
  check('v1.33.0 — 초기화가 실제로 먹는다', (await stored(page, 'tip.timer.v1')) === null || (await page.evaluate(() => localStorage.getItem('tip.timer.v1'))) === null);

  await page.evaluate(() => window.__TIP_EMIT__('tip://menubar', { module: 'voice-recorder', action: 'toggle:inperson' }));
  await page.waitForTimeout(250);
  const voiceCall = await lastCall(page, 'voice_toggle');
  check('v1.33.0 — 대면 회의 녹음을 누르면 voice_toggle(inperson)', !!voiceCall && voiceCall.args.mode === 'inperson', JSON.stringify(voiceCall && voiceCall.args));

  await page.evaluate(() => window.__TIP_EMIT__('tip://menubar', { module: 'calendar', action: 'open' }));
  await page.waitForTimeout(200);
  check('v1.33.0 — 캘린더 열기는 노치를 펼친다', (await calls(page, 'notch_expand')).length === 1);
  await page.evaluate(() => window.__TIP_EMIT__('tip://menubar', { module: 'window-snap', action: 'settings' }));
  await page.waitForTimeout(400);
  check('v1.33.0 — 단축키 설정… 은 창 분할 설정 화면을 연다', await page.evaluate(() => !!document.querySelector('.snap-set-section')));

  // 모두 끄기.
  await page.evaluate(() => {
    const sheet = document.querySelector('.sheet');
    if (sheet) document.querySelector('.sheet-close, .icon-btn[aria-label="닫기"]')?.click();
  });
  await page.waitForTimeout(200);
  await openSettingsTab(page, 'menunotch');
  for (const label of ['화면 분할', '시스템 모니터', '캘린더', '클립보드', '스니펫', '타이머', '녹음', '임시 보관함']) {
    await page.locator('.menubar-row', { hasText: label }).first().locator('.switch').click();
  }
  await page.waitForTimeout(600);
  const offState = (await lastCall(page, 'menubar_sync')) && (await lastCall(page, 'menubar_sync')).args.state;
  check('v1.33.0 — 모두 끄면 icons 0 (아이콘 제거)', !!offState && offState.icons.length === 0, JSON.stringify(offState && offState.icons));
  check('v1.33.0 — 아이콘 설정이 저장된다', (await stored(page, 'tip.menubarIcons.v1')) !== null);

  await context.close();
}

/* ============================ ④ 모바일 390px ============================ */

{
  const { context, page } = await newPage({ width: 390, height: 844 }, { isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await boot(page);
  await openSnapModule(page);
  const overflowModule = await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth));
  check('v1.33.0 — 390px 창 분할 화면 가로 넘침 0', overflowModule <= 0, `${overflowModule}px`);
  const cardWidth = await page.locator('.snap-card').first().evaluate((node) => node.getBoundingClientRect().width);
  check('v1.33.0 — 390px 카드가 두 칸 이상으로 들어간다', cardWidth >= 100 && cardWidth < 250, `${Math.round(cardWidth)}px`);
  await page.screenshot({ path: join(SHOTS, 'v133-snap-mobile.png') });

  await openSnapSettings(page);
  const overflowKeys = await page.evaluate(() => Math.max(0, document.querySelector('.sheet')?.scrollWidth - document.querySelector('.sheet')?.clientWidth || 0));
  check('v1.33.0 — 390px 단축키 표 가로 넘침 0', overflowKeys <= 0, `${overflowKeys}px`);
  await page.screenshot({ path: join(SHOTS, 'v133-snap-keys-mobile.png') });

  await page.evaluate(() => { document.querySelector('.sheet-back, .icon-btn[aria-label="닫기"]')?.click(); });
  await page.waitForTimeout(300);
  await openSettingsTab(page, 'menunotch');
  await page.locator('.menubar-icons-section').scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  const overflowIcons = await page.evaluate(() => Math.max(0, document.querySelector('.sheet')?.scrollWidth - document.querySelector('.sheet')?.clientWidth || 0));
  check('v1.33.0 — 390px 메뉴 막대 아이콘 설정 넘침 0', overflowIcons <= 0, `${overflowIcons}px`);
  await page.screenshot({ path: join(SHOTS, 'v133-menubar-mobile.png') });
  await context.close();
}

/* ============================== 결과 ============================== */

const realErrors = consoleErrors.filter((text) => !/test: no sw|Failed to load resource|sw\.js/i.test(text));
check('콘솔 오류 없음', realErrors.length === 0, realErrors.slice(0, 2).join(' | '));

await browser.close();
server.close();

const failed = results.filter((item) => !item.ok);
console.log(`\nTIP v1.33.0 E2E — 통과 ${results.length - failed.length} / 실패 ${failed.length}`);
if (failed.length) {
  failed.forEach((item, index) => console.log(`  ${index + 1}. ✗ ${item.name}${item.detail ? ` — ${item.detail}` : ''}`));
  process.exit(1);
}
console.log('  ✓ 전부 통과');
