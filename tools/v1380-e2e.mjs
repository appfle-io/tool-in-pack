#!/usr/bin/env node
/**
 * TIP v1.38.0 — 노치 인라인 모듈 실행 · 원형 퀵 런처 분류 등록/2단 가지치기 E2E.
 *
 *   node tools/v1380-e2e.mjs
 *   TIP_PLAYWRIGHT=/path/to/node_modules/playwright TIP_CHROME=/path/to/chrome node tools/v1380-e2e.mjs
 *
 * 확인하는 것
 *  A. 설정 > 메뉴·노치 > 원형 퀵 런처
 *     A1. 선택기에 분류 7개가 모듈 뒤에 붙고, 고르면 'cat:<id>' 로 저장된다.
 *     A2. 그 칸은 옅은 틴트(.is-cat)와 '›' 로 표시된다.
 *  B. radial.html (640×640)
 *     B1. 분류 칸에 올리면 바깥 동심원에 그 분류의 켜 둔 모듈이 2단으로 펼쳐진다(칸 수 = 모듈 수).
 *        Rust 에도 radial_submenu {open:true} 를 알린다.
 *     B2. 하위 칸을 누르면 hide_radial 뒤 open_tool 로 그 모듈이 열린다.
 *     B3. 모듈 칸 클릭은 그대로 open_tool — 회귀 없음.
 *     B4. 2단이 펼쳐진 동안 바깥 반지름(314)까지는 닫히지 않고, 넘어가면 hide_radial.
 *     B5. 키보드: 방향키로 분류를 고르면 펼쳐지고 → 로 하위에 들어가 Enter 로 실행된다.
 *  C. notch.html (640×560)
 *     C1. 반원에서 모듈을 고르면 별도 창(open_tool) 대신 노치 안 iframe(?embed=notch)으로 열린다.
 *        notch_resize 560 · notch_hover_hold true 로 접힘을 잠근다.
 *     C2. ESC(부모) → 알약으로 접히고 iframe 이 내려간다(notch_collapse).
 *     C3. iframe 의 ESC(postMessage) → 같은 결과.
 *     C4. [팝업으로 빼기] → open_tool 로 독립 창을 열고 노치를 접는다.
 *     C5. 인라인을 닫은 뒤 다시 열면 시작 화면 설정과 상관없이 반원(.is-simple)부터.
 *  F. 인라인 모듈 — 다른 앱 클릭 시 종료 (v1.38.1)
 *     F1. 인라인을 열면 Rust 에 notch_inline_hold {hold:true} 를 알린다(다른 앱 클릭 감시 시작).
 *     F2. 커서만 노치 밖으로 나간 것(tip://notch-hover-leave)으로는 닫히지 않는다.
 *     F3. iframe 내부 클릭(부모 문서 blur)으로도 닫히지 않는다.
 *     F4. 다른 앱 클릭(tip://notch-external-click)이면 인라인이 내려가고 알약으로 접히며
 *         Rust 에 hold:false 를 알린다.
 *     F5. 그렇게 닫은 뒤 다시 열면 시작 화면 설정(전체 보기)과 상관없이 반원부터.
 *  D. index.html?module=doc-reader&embed=notch — 상단 바·모듈 제목줄을 숨기고 모듈 화면만 그린다.
 *  E. 콘솔 오류 0건 · 404 없음. 화면은 browser/ 에 남긴다.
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
    const noSw = () => { const p = Promise.reject(new Error('test: no sw')); p.catch(() => {}); return p; };
    Object.defineProperty(navigator, 'serviceWorker', {
      value: { register: () => noSw(), ready: () => noSw(), controller: null, addEventListener() {}, removeEventListener() {} },
      configurable: true,
    });
  } catch { /* 그냥 둔다 */ }
  window.__TAURI__ = {
    core: {
      invoke(command, args) {
        const a = args || {};
        calls.push({ command, args: a });
        if (command === 'get_autostart') return Promise.resolve(false);
        if (command === 'check_app_update') return Promise.resolve({ available: false, current: '1.38.1', message: '최신 버전입니다' });
        if (command === 'accessibility_trusted') return Promise.resolve(true);
        if (command === 'notch_cursor_inside') return Promise.resolve(true);
        if (command === 'notch_metrics') {
          return Promise.resolve({ hasNotch: true, notchWidth: 180, notchHeight: 32, screenWidth: 1440, screenHeight: 900 });
        }
        if (command === 'privacy_status') return Promise.resolve({ automation: 'granted', calendars: 'granted', camera: 'granted' });
        if (command === 'voice_mic_status') return Promise.resolve({ status: 'authorized', label: '마이크 허용됨' });
        if (command === 'calendar_list') return Promise.resolve([{ id: 'cal-1', title: '기본', color: '#2E5E4E' }]);
        if (command === 'calendar_events' || command === 'calendar_today') return Promise.resolve([]);
        if (command === 'clipboard_list') return Promise.resolve([]);
        if (command === 'shelf_list' || command === 'menubar_refresh' || command === 'voice_list') return Promise.resolve([]);
        if (command === 'media_state') return Promise.resolve({ playing: false, title: null, artist: null, duration: 0, position: 0 });
        return Promise.resolve(null);
      },
      convertFileSrc(path) { return String(path); },
    },
    event: {
      listen(name, handler) { (listeners[name] = listeners[name] || []).push(handler); return Promise.resolve(() => {}); },
      emit(name, payload) { dispatch(name, payload); return Promise.resolve(); },
      emitTo(name, event, payload) { dispatch(event, payload); return Promise.resolve(); },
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
const badResponses = [];

async function newPage(viewport, { tauri = true } = {}) {
  const context = await browser.newContext({ viewport, locale: 'ko-KR', colorScheme: 'light', deviceScaleFactor: 1 });
  if (tauri) await context.addInitScript(MOCK);
  const page = await context.newPage();
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    if (/favicon\.ico$/.test(message.location()?.url || '')) return;
    consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => consoleErrors.push(`pageerror: ${String(error)}`));
  page.on('response', (response) => {
    if (response.status() >= 400 && !/favicon\.ico$/.test(response.url())) {
      badResponses.push({ status: response.status(), url: response.url() });
    }
  });
  return { context, page };
}

const calls = (page) => page.evaluate(() => window.__TIP_CALLS__ || []);
const callsOf = async (page, command) => (await calls(page)).filter((entry) => entry.command === command);

/* ------------------------------ A. 설정 화면 ------------------------------ */

{
  const { context, page } = await newPage({ width: 1180, height: 860 });
  await page.goto(`${BASE}/index.html`);
  await page.evaluate(() => localStorage.removeItem('tip.radialFavorites.v1'));
  await page.reload();
  await page.waitForTimeout(400);
  await page.evaluate(() => { location.hash = '#/'; });
  await page.waitForTimeout(200);
  await page.click('#settings-btn');
  await page.waitForTimeout(300);
  await page.click('.sheet-tab[data-tab="menunotch"]');
  await page.waitForTimeout(300);

  await page.click('.radial-slot[data-slot="1"]');
  await page.waitForTimeout(250);
  const catPicks = await page.locator('.radial-picker .radial-pick[data-pick^="cat:"]').count();
  const modPicks = await page.locator('.radial-picker .radial-pick:not([data-pick^="cat:"])').count();
  check('A1 — 선택기에 분류 7개가 있다', catPicks === 7, `${catPicks} (모듈 ${modPicks})`);
  const headerText = await page.locator('.radial-pick-head').innerText();
  check('A1 — 분류 묶음 머리글', /분류/.test(headerText), headerText);

  await page.locator('.radial-picker .radial-pick[data-pick="cat:media"]').click();
  await page.waitForTimeout(350);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('tip.radialFavorites.v1') || '[]'));
  check('A1 — 분류가 cat:media 로 저장된다', saved[1] === 'cat:media', JSON.stringify(saved.slice(0, 3)));
  const slot = page.locator('.radial-slot[data-slot="1"]');
  const slotName = await slot.locator('.radial-slot-name').innerText();
  const slotClass = await slot.getAttribute('class');
  check('A2 — 칸이 분류 표시(틴트 + ›)', /is-cat/.test(slotClass) && slotName.includes('›'), `${slotClass} / ${slotName}`);
  await page.screenshot({ path: join(SHOTS, 'v1380-settings-radial.png') });

  // 무효한 분류 값은 무시하고, 예전 모듈 id 배열은 그대로 읽힌다(하위 호환).
  await page.evaluate(() => localStorage.setItem('tip.radialFavorites.v1', JSON.stringify(
    ['doc-reader', 'cat:nope', null, null, null, null, null, null])));
  await page.reload();
  await page.waitForTimeout(300);
  const legacy = await page.evaluate(() => document.querySelectorAll('.radial-slot.is-cat').length);
  check('A3 — 예전 모듈 id 배열은 그대로(모르는 분류는 빈 칸)', legacy === 0, String(legacy));
  await context.close();
}

/* ------------------------------ B. 원형 퀵 런처 ------------------------------ */

const RADIAL_CENTER = 320;
const polar = (r, deg) => {
  const rad = (deg * Math.PI) / 180;
  return { x: RADIAL_CENTER + r * Math.cos(rad), y: RADIAL_CENTER + r * Math.sin(rad) };
};

{
  const { context, page } = await newPage({ width: 640, height: 640 });
  await page.goto(`${BASE}/index.html`);
  await page.evaluate(() => localStorage.setItem('tip.radialFavorites.v1', JSON.stringify(
    ['cat:media', 'cat:docs', 'doc-reader', 'currency-calc', 'cat:dev', 'cat:mac', 'clipboard-history', null])));
  await page.goto(`${BASE}/radial.html`);
  await page.waitForTimeout(400);

  const sectors = await page.locator('.radial-sector').count();
  const cats = await page.locator('.radial-sector.is-cat').count();
  check('B1 — 8칸 중 분류 칸 4개', sectors === 8 && cats === 4, `${sectors}/${cats}`);
  const catName = await page.locator('.radial-item.is-cat .radial-item-name').first().innerText();
  check('B1 — 분류 칸 이름에 ›', catName.includes('›'), catName);

  // 1번 칸(12시) = cat:media — 가운데를 올린다
  const first = polar(125, -67.5);
  await page.mouse.move(first.x, first.y);
  await page.waitForTimeout(320);
  const subs = await page.locator('.radial-sub').count();
  const subItems = await page.locator('.radial-sub-item').count();
  const openCalls = await callsOf(page, 'radial_submenu');
  check('B1 — 분류에 올리면 하위 칸이 펼쳐진다(사진·영상 6개)', subs === 6 && subItems === 6, `${subs}/${subItems}`);
  check('B1 — Rust 에 2단 펼침을 알린다', openCalls.some((entry) => entry.args.open === true), JSON.stringify(openCalls.slice(-1)));
  await page.screenshot({ path: join(SHOTS, 'v1380-radial-branch.png') });

  // 하위 칸 클릭 → open_tool
  const subBox = await page.locator('.radial-sub-group path').first().boundingBox();
  await page.mouse.click(subBox.x + subBox.width / 2, subBox.y + subBox.height / 2);
  await page.waitForTimeout(250);
  const toolCalls = await callsOf(page, 'open_tool');
  check('B2 — 하위 칸을 누르면 open_tool 로 실행', toolCalls.length === 1 && typeof toolCalls[0].args.id === 'string',
    JSON.stringify(toolCalls.map((entry) => entry.args.id)));
  check('B2 — 실행하며 hide_radial', (await callsOf(page, 'hide_radial')).length >= 1);

  // 모듈 칸 클릭은 그대로 open_tool (회귀)
  await page.reload();
  await page.waitForTimeout(350);
  const modPoint = polar(125, 22.5);   // 3번 칸(0부터 세어 2) = doc-reader
  await page.mouse.click(modPoint.x, modPoint.y);
  await page.waitForTimeout(250);
  const toolCalls2 = await callsOf(page, 'open_tool');
  check('B3 — 모듈 칸 클릭은 그대로 open_tool', toolCalls2.length === 1 && toolCalls2[0].args.id === 'doc-reader',
    JSON.stringify(toolCalls2.map((entry) => entry.args.id)));

  // 2단 펼침 중 닫힘 반지름
  await page.reload();
  await page.waitForTimeout(350);
  await page.mouse.move(first.x, first.y);
  await page.waitForTimeout(300);
  const before = (await callsOf(page, 'hide_radial')).length;
  const far = polar(280, -30);
  await page.mouse.move(far.x, far.y);
  await page.waitForTimeout(220);
  const mid = (await callsOf(page, 'hide_radial')).length;
  const beyond = polar(330, -30);
  await page.mouse.move(beyond.x, beyond.y);
  await page.waitForTimeout(220);
  const after = (await callsOf(page, 'hide_radial')).length;
  check('B4 — 2단이 열린 동안 314 안쪽은 닫히지 않는다', mid === before, `${before}→${mid}`);
  check('B4 — 314 를 넘으면 닫힌다', after > mid, `${mid}→${after}`);
  const closed = await callsOf(page, 'radial_submenu');
  check('B4 — 닫을 때 2단 표시도 내린다', closed.some((entry) => entry.args.open === false), String(closed.length));

  // 키보드
  await page.reload();
  await page.waitForTimeout(350);
  await page.keyboard.press('ArrowDown');       // 1번 칸(분류) 선택
  await page.waitForTimeout(250);
  const kbSubs = await page.locator('.radial-sub').count();
  await page.keyboard.press('ArrowDown');       // 하위 첫 칸
  await page.waitForTimeout(150);
  const kbHot = await page.locator('.radial-sub.is-hot').count();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(250);
  const kbTools = await callsOf(page, 'open_tool');
  check('B5 — 방향키로 분류를 고르면 펼쳐지고 → 로 하위 선택', kbSubs > 0 && kbHot === 1, `${kbSubs}/${kbHot}`);
  check('B5 — Enter 로 하위 모듈 실행', kbTools.length === 1 && typeof kbTools[0].args.id === 'string',
    JSON.stringify(kbTools.map((entry) => entry.args.id)));

  await context.close();
}

/* ------------------------------ C. 노치 인라인 ------------------------------ */

{
  const { context, page } = await newPage({ width: 640, height: 560 });
  await page.goto(`${BASE}/notch.html`);
  await page.waitForTimeout(500);

  const center = page.locator('.dial-slot.is-center');
  const centerId = await center.getAttribute('data-module-id');
  await center.click();
  await page.waitForTimeout(450);

  const frame = page.locator('#nm-body iframe');
  const frameCount = await frame.count();
  const src = frameCount ? await frame.getAttribute('src') : '';
  const sizeCalls = await callsOf(page, 'notch_resize');
  const holdCalls = await callsOf(page, 'notch_hover_hold');
  const toolCalls = await callsOf(page, 'open_tool');
  check('C1 — 노치 안 iframe(?embed=notch)으로 열린다', frameCount === 1 && /embed=notch/.test(src || '') && /module=/.test(src || ''), String(src));
  check('C1 — 별도 창(open_tool)을 부르지 않는다', toolCalls.length === 0, JSON.stringify(toolCalls));
  check('C1 — 판 높이 560 을 알린다', sizeCalls.some((entry) => Number(entry.args.height) === 560), JSON.stringify(sizeCalls.slice(-1)));
  check('C1 — 자동 접힘을 hold 로 잠근다', holdCalls.some((entry) => entry.args.hold === true), JSON.stringify(holdCalls.slice(-1)));
  const inlineClass = await page.locator('#notch').getAttribute('class');
  const sheetDisplay = await page.locator('#sheet').evaluate((node) => getComputedStyle(node).display);
  check('C1 — 노치 판은 숨고 인라인 판이 보인다', /is-inline/.test(inlineClass) && sheetDisplay === 'none', `${inlineClass} / ${sheetDisplay}`);
  const title = await page.locator('#nm-name').innerText();
  check('C1 — 머리글에 모듈 이름', title.length > 0 && title !== '모듈', title);
  await page.screenshot({ path: join(SHOTS, 'v1380-notch-inline.png') });

  // ESC (부모)
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  const collapsed = await callsOf(page, 'notch_collapse');
  check('C2 — ESC 로 알약에 접힌다', collapsed.length >= 1);
  check('C2 — iframe 이 내려간다', await page.locator('#nm-body iframe').count() === 0);
  check('C2 — is-inline 이 풀린다', !/is-inline/.test(await page.locator('#notch').getAttribute('class')));

  // 다시 인라인을 열고 iframe ESC(postMessage)
  await page.locator('#pill').click();
  await page.waitForTimeout(400);
  await page.locator('.dial-slot.is-center').click();
  await page.waitForTimeout(400);
  const holdsBefore = (await callsOf(page, 'notch_collapse')).length;
  // iframe 안에서 실제 ESC — js/embed-boot.js 가 postMessage 로 부모에 알린다.
  const frameBody = page.frameLocator('#nm-frame').locator('body');
  await frameBody.click({ position: { x: 30, y: 200 } });
  await page.waitForTimeout(150);
  await frameBody.press('Escape');
  await page.waitForTimeout(450);
  const holdsAfter = (await callsOf(page, 'notch_collapse')).length;
  check('C3 — iframe 의 ESC(postMessage)로도 접힌다', holdsAfter > holdsBefore && await page.locator('#nm-body iframe').count() === 0,
    `${holdsBefore}→${holdsAfter}`);

  // 다시 열고 [팝업으로 빼기]
  await page.locator('#pill').click();
  await page.waitForTimeout(400);
  const target = page.locator('.dial-slot.is-center');
  const targetId = await target.getAttribute('data-module-id');
  await target.click();
  await page.waitForTimeout(400);
  await page.click('#nm-pop');
  await page.waitForTimeout(400);
  const popCalls = await callsOf(page, 'open_tool');
  const popCollapse = (await callsOf(page, 'notch_collapse')).length;
  check('C4 — 팝업으로 빼기는 open_tool 로 독립 창을 연다', popCalls.length === 1 && popCalls[0].args.id === targetId,
    JSON.stringify(popCalls.map((entry) => entry.args.id)));
  check('C4 — 그리고 노치를 접는다', popCollapse > holdsAfter, String(popCollapse));

  // 시작 화면 '전체 보기' 여도 인라인을 닫은 뒤에는 반원부터
  await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('tip.notch.v1') || '{}');
    raw.startView = 'full';
    localStorage.setItem('tip.notch.v1', JSON.stringify(raw));
  });
  await page.locator('#pill').click();
  await page.waitForTimeout(350);
  await page.locator('.dial-slot.is-center').click();
  await page.waitForTimeout(400);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  await page.locator('#pill').click();
  await page.waitForTimeout(400);
  const notchClass = await page.locator('#notch').getAttribute('class');
  const dialVisible = await page.locator('#dial').evaluate((node) => getComputedStyle(node).visibility);
  check('C5 — 인라인을 닫은 뒤 다시 열면 반원부터', /is-simple/.test(notchClass) && dialVisible !== 'hidden', `${notchClass} / ${dialVisible}`);

  await context.close();
}

/* ---------------- F. 인라인 모듈 — 다른 앱 클릭 시 종료 (v1.38.1) ---------------- */

{
  const { context, page } = await newPage({ width: 640, height: 560 });
  await page.goto(`${BASE}/notch.html`);
  // 시작 화면을 '전체 보기'로 두고 시작한다 — 인라인을 닫은 뒤 반원 복귀를 가르기 위해서다.
  await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('tip.notch.v1') || '{}');
    raw.startView = 'full';
    localStorage.setItem('tip.notch.v1', JSON.stringify(raw));
  });
  await page.waitForTimeout(600);
  await page.locator('.dial-slot.is-center').click();
  await page.waitForTimeout(450);

  const seenInline = async () => page.locator('#nm-body iframe').count();
  const holdCalls = await callsOf(page, 'notch_inline_hold');
  check('F1 — 인라인을 열면 Rust 에 hold:true(다른 앱 클릭 감시)', holdCalls.some((entry) => entry.args.hold === true),
    JSON.stringify(holdCalls.slice(-1)));
  check('F1 — 인라인 판이 열려 있다', (await seenInline()) === 1);

  // F2. 커서만 노치 밖으로 나간 경우 — Rust 는 hold 로 접지 않고, 화면도 이 이벤트로는 접지 않는다.
  const collapseBefore = (await callsOf(page, 'notch_collapse')).length;
  await page.evaluate(() => window.__TIP_EMIT__('tip://notch-hover-leave'));
  await page.waitForTimeout(300);
  check('F2 — 커서 이탈(hover-leave)만으로는 인라인이 유지된다',
    (await seenInline()) === 1 && (await callsOf(page, 'notch_collapse')).length === collapseBefore,
    `${await seenInline()} / ${(await callsOf(page, 'notch_collapse')).length}`);

  // F3. iframe 내부 클릭 — 부모 문서 blur 가 와도 닫히지 않는다(다른 앱 클릭과 혼동 금지).
  const frameBody = page.frameLocator('#nm-frame').locator('body');
  await frameBody.click({ position: { x: 30, y: 200 } });
  await page.waitForTimeout(400);
  check('F3 — iframe 내부 클릭(부모 blur)으로는 닫히지 않는다',
    (await seenInline()) === 1 && /is-inline/.test(await page.locator('#notch').getAttribute('class')),
    `${await seenInline()} / ${await page.locator('#notch').getAttribute('class')}`);

  // F4. 다른 앱 클릭 — Rust 커서 감시가 보내는 tip://notch-external-click
  await page.evaluate(() => window.__TIP_EMIT__('tip://notch-external-click'));
  await page.waitForTimeout(450);
  const collapsedAfter = (await callsOf(page, 'notch_collapse')).length;
  const holdOff = await callsOf(page, 'notch_inline_hold');
  check('F4 — 다른 앱 클릭이면 iframe 이 내려간다', (await seenInline()) === 0);
  check('F4 — 그리고 알약으로 접힌다', collapsedAfter > collapseBefore, `${collapseBefore}→${collapsedAfter}`);
  check('F4 — Rust 의 감시도 함께 푼다(hold:false)', holdOff.some((entry) => entry.args.hold === false),
    JSON.stringify(holdOff.slice(-1)));

  // F5. 그렇게 닫은 뒤 다시 열면 — 시작 화면 설정(전체 보기)과 상관없이 반원부터.
  await page.locator('#pill').click();
  await page.waitForTimeout(450);
  const againClass = await page.locator('#notch').getAttribute('class');
  check('F5 — 다른 앱 클릭으로 닫은 뒤 다시 열면 반원부터', /is-simple/.test(againClass) && /is-expanded/.test(againClass), againClass);
  await page.screenshot({ path: join(SHOTS, 'v1381-external-click.png') });

  await context.close();
}

/* ------------------------------ D. embed 화면 ------------------------------ */

{
  const { context, page } = await newPage({ width: 616, height: 522 });
  await page.goto(`${BASE}/index.html?module=doc-reader&embed=notch`);
  await page.waitForTimeout(600);
  const embed = await page.evaluate(() => document.documentElement.getAttribute('data-embed'));
  const topbar = await page.locator('.topbar').evaluate((node) => getComputedStyle(node).display);
  const screenBar = await page.locator('.screen-bar').count();
  const moduleScreen = await page.locator('.module-screen').count();
  check('D — embed 표시가 붙는다', embed === 'notch', String(embed));
  check('D — 상단 바를 숨긴다', topbar === 'none', topbar);
  check('D — 모듈 제목줄을 숨긴다', screenBar === 0 || await page.locator('.screen-bar').evaluate((node) => getComputedStyle(node).display) === 'none');
  check('D — 모듈 화면은 그린다', moduleScreen === 1, String(moduleScreen));
  await page.screenshot({ path: join(SHOTS, 'v1380-embed-doc-reader.png') });
  await context.close();
}

check('E — 콘솔 오류 0건', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));
check('E — 404 없음', badResponses.length === 0, badResponses.slice(0, 3).map((entry) => entry.url).join(' | '));

await browser.close();
server.close();

const failed = results.filter((entry) => !entry.ok);
console.log(`\nTIP v1.38.1 E2E — 통과 ${results.length - failed.length} / 실패 ${failed.length}`);
if (failed.length) {
  failed.forEach((entry) => console.log(`  ✗ ${entry.name} ${entry.detail || ''}`));
  process.exit(1);
}
