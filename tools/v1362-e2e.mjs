#!/usr/bin/env node
/**
 * TIP v1.36.2 — 패널 편집 단축키(⌘A·⌘C·⌘V·⌘X·⌘Z) 복구 · 영상 편집 타임라인 회귀 E2E.
 *
 *   node tools/v1362-e2e.mjs
 *   TIP_PLAYWRIGHT=/path/to/node_modules/playwright TIP_CHROME=/path/to/chrome TIP_LIBS=/path node tools/v1362-e2e.mjs
 *
 * 확인하는 것
 *   1. 빠른 메모(sticky.html) — 입력칸에서 ⌘A 전체 선택 · ⌘C 복사 · ⌘V 붙여넣기(+자동 저장 input 이벤트) ·
 *      ⌘X 잘라내기 · ⌘Z/⌘⇧Z 되돌리기·다시 실행, 그리고 navigator.clipboard 가 없을 때 Rust(copy_text) 폴백.
 *   2. 빠른 실행 검색(search.html) — 검색어 칸에서 같은 다섯 키. 붙여넣은 검색어로 결과가 다시 그려진다.
 *   3. 노치(notch.html) — 빠른 메모 칸에서 같은 키. 붙여넣은 글이 localStorage 에 저장된다.
 *   4. 메뉴 막대 팝오버(menubar.html?module=shelf) — 빠른 메모 칸에서 같은 키.
 *   5. 클립보드 패널(clipboard.html) — 찾기 칸에서 같은 키. 붙여넣은 글로 목록이 걸러진다.
 *   6. 글자가 아닌 곳(본문·버튼)의 ⌘A 를 가로채지 않는다(이벤트가 preventDefault 되지 않음).
 *   7. 영상 편집(video-editor) 타임라인 회귀 — 클립을 고르고 ⌘C·⌘V 가 지금처럼 복사·붙여넣기로 동작하고,
 *      메인 창에는 패널 핸들러가 붙지 않는다(__TIP_PANEL_EDIT__ 없음).
 *   8. 콘솔 오류 0건 · 404 없음.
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
  '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.webp': 'image/webp',
  '.txt': 'text/plain; charset=utf-8', '.wasm': 'application/wasm',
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

const CLIP_ITEMS = [
  { id: 'clip-1', kind: 'text', text: '가장 최근에 복사한 글', pinned: false, created: Date.now() - 2000 },
  { id: 'clip-2', kind: 'text', text: '두 번째로 복사한 글', pinned: false, created: Date.now() - 90000 },
];

function mockScript(options = {}) {
  return `(() => {
  const options = ${JSON.stringify(options)};
  const calls = [];
  window.__TIP_CALLS__ = calls;
  window.__TIP_CLIP__ = options.clipboardText || '';
  window.__INSIDE__ = true;
  const listeners = {};
  const dispatch = (name, payload) => {
    (listeners[name] || []).forEach((fn) => {
      try { fn({ event: name, payload }); } catch (error) { console.warn('listener', name, error); }
    });
  };
  window.__TIP_EMIT__ = dispatch;

  try {
    const noSw = () => { const p = Promise.reject(new Error('test: no sw')); p.catch(() => {}); return p; };
    Object.defineProperty(navigator, 'serviceWorker', {
      value: { register: () => noSw(), ready: noSw(), controller: null, addEventListener() {}, removeEventListener() {} },
      configurable: true,
    });
  } catch { /* 그냥 둔다 */ }

  window.__TAURI__ = {
    core: {
      invoke(command, args) {
        const a = args || {};
        calls.push({ command, args: a });
        if (command === 'read_clipboard_text') return Promise.resolve(window.__TIP_CLIP__);
        if (command === 'sticky_get') {
          return Promise.resolve(options.note || { id: 'note-1', text: '스티커 첫 글', color: 'green', pinned: false });
        }
        if (command === 'clipboard_list') return Promise.resolve(${JSON.stringify(CLIP_ITEMS)});
        if (command === 'shelf_list' || command === 'menubar_refresh') return Promise.resolve([]);
        if (command === 'notch_cursor_inside') return Promise.resolve(window.__INSIDE__ !== false);
        if (command === 'accessibility_trusted') return Promise.resolve(false);
        return Promise.resolve(null);
      },
      convertFileSrc(path) { return String(path); },
    },
    event: {
      listen(name, handler) {
        (listeners[name] = listeners[name] || []).push(handler);
        return Promise.resolve(() => {});
      },
      emit(name, payload) { dispatch(name, payload); return Promise.resolve(); },
      emitTo() { return Promise.resolve(); },
    },
    window: { getCurrent: () => ({ label: options.label || 'panel' }) },
  };
})();`;
}

const browser = await chromium.launch({
  ...(EXE ? { executablePath: EXE } : {}),
  ...(LIB ? { env: { ...process.env, LD_LIBRARY_PATH: LIB } } : {}),
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
});

const consoleErrors = [];
const badResponses = [];
async function newPage(viewport, { tauri = null, theme = 'dark' } = {}) {
  const context = await browser.newContext({
    viewport, locale: 'ko-KR', colorScheme: theme, acceptDownloads: true,
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  if (tauri) await context.addInitScript(mockScript(tauri));
  const page = await context.newPage();
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const where = message.location && message.location().url ? message.location().url : '';
    if (/favicon\.ico$/.test(where)) return;      // 브라우저가 스스로 찾는 아이콘 404 는 제품 오류가 아니다
    consoleErrors.push(`${message.text()} ${where}`.trim());
  });
  page.on('pageerror', (error) => consoleErrors.push(`pageerror: ${String(error)}`));
  page.on('response', (response) => {
    if (response.status() >= 400 && !/\/favicon\.ico$/.test(response.url())) {
      badResponses.push({ status: response.status(), url: response.url() });
    }
  });
  return { context, page };
}

const calls = (page, command) => page.evaluate((cmd) => window.__TIP_CALLS__.filter((call) => call.command === cmd), command);
const clipboardText = (page) => page.evaluate(() => navigator.clipboard.readText());
const setClipboard = (page, text) => page.evaluate((value) => navigator.clipboard.writeText(value), text);
const fieldValue = (page, selector) => page.evaluate((sel) => document.querySelector(sel).value, selector);
const selectionOf = (page, selector) => page.evaluate((sel) => {
  const el = document.querySelector(sel);
  return el ? { start: el.selectionStart, end: el.selectionEnd, length: el.value.length } : null;
}, selector);

/**
 * 한 입력칸에서 다섯 키를 실제로 눌러 본다.
 * 글자를 채우고 → ⌘A → ⌘C → ⌘V → ⌘Z → ⌘⇧Z → ⌘X 순서.
 */
async function editKeyRun(page, { label, selector, pasteText, typeText = '가나다라', onPasted = null }) {
  const out = {};

  await page.locator(selector).click();
  await page.keyboard.press('Meta+a');
  await page.keyboard.press('Delete');
  await page.keyboard.type(typeText);
  await page.waitForTimeout(120);
  out.typed = await fieldValue(page, selector);

  await page.keyboard.press('Meta+a');
  await page.waitForTimeout(80);
  out.selected = await selectionOf(page, selector);
  check(`${label} — ⌘A 로 입력칸 전체 선택`,
    out.selected && out.selected.start === 0 && out.selected.end === out.typed.length && out.selected.length === out.typed.length,
    JSON.stringify(out.selected));

  await page.keyboard.press('Meta+c');
  await page.waitForTimeout(200);
  out.copied = await clipboardText(page).catch((error) => `read 실패: ${error.message}`);
  check(`${label} — ⌘C 로 고른 글자를 클립보드에`, out.copied === out.typed, JSON.stringify(out.copied));

  await setClipboard(page, pasteText).catch(() => {});
  await page.evaluate((value) => { window.__TIP_CLIP__ = value; }, pasteText);
  await page.keyboard.press('Meta+a');
  await page.keyboard.press('Meta+v');
  await page.waitForTimeout(200);
  out.pasted = await fieldValue(page, selector);
  check(`${label} — ⌘V 로 클립보드 글자를 커서 자리에`, out.pasted.includes(pasteText), JSON.stringify(out.pasted));
  if (onPasted) await onPasted(out);

  await page.keyboard.press('Meta+z');
  await page.waitForTimeout(200);
  out.undone = await fieldValue(page, selector);
  check(`${label} — ⌘Z 로 붙여넣기 전으로`, out.undone === out.typed, JSON.stringify(out.undone));

  await page.keyboard.press('Meta+Shift+z');
  await page.waitForTimeout(200);
  out.redone = await fieldValue(page, selector);
  check(`${label} — ⌘⇧Z 로 다시 붙여넣은 상태로`, out.redone === out.pasted, JSON.stringify(out.redone));

  await page.keyboard.press('Meta+a');
  await page.keyboard.press('Meta+x');
  await page.waitForTimeout(220);
  out.afterCut = await fieldValue(page, selector);
  out.cutClip = await clipboardText(page).catch(() => '');
  check(`${label} — ⌘X 로 잘라내기(칸은 비고 클립보드에 남음)`,
    out.afterCut === '' && out.cutClip === out.pasted, `${JSON.stringify(out.afterCut)} / ${JSON.stringify(out.cutClip)}`);

  return out;
}

/* ========================= 1. 빠른 메모(스티커) ========================= */

{
  const { context, page } = await newPage({ width: 360, height: 300 }, { tauri: { label: 'sticky-note-1' } });
  await page.goto(`${BASE}/sticky.html?id=note-1`);
  await page.waitForTimeout(600);

  check('v1.36.2 — 빠른 메모: 패널 핸들러가 붙는다', await page.evaluate(() => window.__TIP_PANEL_EDIT__ === true));
  check('v1.36.2 — 빠른 메모: 불러온 글이 그대로', (await fieldValue(page, '#sticky-text')) === '스티커 첫 글',
    JSON.stringify(await fieldValue(page, '#sticky-text')));

  const run = await editKeyRun(page, { label: 'v1.36.2 — 빠른 메모', selector: '#sticky-text', pasteText: '붙여넣은 메모' });

  // ⌘V 가 만든 변경이 input 이벤트로 이어져 400ms 뒤 자동 저장까지 간다.
  await page.locator('#sticky-text').click();
  await page.keyboard.press('Meta+a');
  await page.keyboard.press('Meta+v');
  await page.waitForTimeout(900);
  const saved = (await calls(page, 'sticky_update')).at(-1);
  check('v1.36.2 — 빠른 메모: 붙여넣은 글이 input 이벤트를 거쳐 자동 저장된다',
    saved && saved.args.text === run.pasted && saved.args.id === 'note-1', JSON.stringify(saved && saved.args));

  // 한글 입력 상태에서는 ⌘C 의 event.key 가 'ㅊ' 로 온다 — 자리(event.code)로 되짚는지 본다.
  const ime = await page.evaluate(async () => {
    const el = document.getElementById('sticky-text');
    el.focus();
    el.value = '한글자모';
    el.setSelectionRange(0, 2);
    const event = new KeyboardEvent('keydown', { key: 'ㅊ', code: 'KeyC', metaKey: true, bubbles: true, cancelable: true });
    el.dispatchEvent(event);
    const taken = event.defaultPrevented;
    await new Promise((resolve) => setTimeout(resolve, 250));
    return { taken, clip: await navigator.clipboard.readText().catch(() => '') };
  });
  check('v1.36.2 — 한글 입력 상태(ㅊ)여도 ⌘C 로 복사된다', ime.taken && ime.clip === '한글', JSON.stringify(ime));

  // navigator.clipboard 가 막힌 곳(웹뷰 권한 없음)에서는 Rust copy_text 로 내려간다.
  await page.evaluate(() => {
    try { Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true }); } catch { /* 이미 없으면 그대로 */ }
  });
  await page.locator('#sticky-text').click();
  await page.keyboard.type('폴백');
  await page.keyboard.press('Meta+a');
  const fallbackText = await fieldValue(page, '#sticky-text');
  await page.keyboard.press('Meta+c');
  await page.waitForTimeout(300);
  const copyCall = (await calls(page, 'copy_text')).at(-1);
  check('v1.36.2 — 빠른 메모: 웹 클립보드가 없으면 Rust(copy_text)로 복사',
    copyCall && copyCall.args.text === fallbackText, JSON.stringify(copyCall && copyCall.args));

  await page.screenshot({ path: join(SHOTS, 'v1362-sticky.png') });
  await context.close();
}

/* ====================== 2. 글자가 아닌 곳은 그대로 ====================== */

{
  const { context, page } = await newPage({ width: 360, height: 300 }, { tauri: { label: 'sticky-note-2' } });
  await page.goto(`${BASE}/sticky.html?id=note-2`);
  await page.waitForTimeout(500);
  const notTaken = await page.evaluate(() => {
    const event = new KeyboardEvent('keydown', { key: 'a', metaKey: true, bubbles: true, cancelable: true });
    document.body.dispatchEvent(event);
    return event.defaultPrevented;
  });
  check('v1.36.2 — 글자가 아닌 곳(본문)의 ⌘A 는 가로채지 않는다', notTaken === false, String(notTaken));
  const inButton = await page.evaluate(() => {
    const button = document.getElementById('new-btn');
    const event = new KeyboardEvent('keydown', { key: 'v', metaKey: true, bubbles: true, cancelable: true });
    button.dispatchEvent(event);
    return event.defaultPrevented;
  });
  check('v1.36.2 — 버튼에 포커스가 있을 때의 ⌘V 도 가로채지 않는다', inButton === false, String(inButton));
  await context.close();
}

/* ========================= 3. 빠른 실행 검색 ========================= */

{
  const { context, page } = await newPage({ width: 720, height: 520 });
  await page.goto(`${BASE}/search.html`);
  await page.waitForTimeout(700);
  check('v1.36.2 — 빠른 실행 검색: 패널 핸들러가 붙는다', await page.evaluate(() => window.__TIP_PANEL_EDIT__ === true));

  let rows = 0;
  let rowText = '';
  const run = await editKeyRun(page, {
    label: 'v1.36.2 — 빠른 실행 검색', selector: '#palette-input', pasteText: '타이머',
    onPasted: async () => {
      rows = await page.locator('.palette-row').count();
      rowText = rows ? await page.locator('.palette-row').first().innerText() : '';
    },
  });
  check('v1.36.2 — 빠른 실행 검색: 붙여넣은 검색어로 결과가 다시 그려진다',
    rows > 0 && /타이머/.test(rowText), `${rows}행 / ${rowText.replace(/\s+/g, ' ').slice(0, 40)}`);

  // ⌘Z 로 검색어를 되돌리면 목록도 그 검색어로 다시 그려진다.
  await page.keyboard.press('Meta+z');
  await page.waitForTimeout(250);
  check('v1.36.2 — 빠른 실행 검색: ⌘Z 뒤 입력칸 값', (await fieldValue(page, '#palette-input')) === run.pasted,
    JSON.stringify(await fieldValue(page, '#palette-input')));
  await page.screenshot({ path: join(SHOTS, 'v1362-search.png') });
  await context.close();
}

/* ============================== 4. 노치 ============================== */

{
  const { context, page } = await newPage({ width: 700, height: 620 }, { tauri: { label: 'notch' } });
  await context.addInitScript(() => localStorage.setItem('tip.notch.v1', JSON.stringify({ startView: 'full' })));
  await page.goto(`${BASE}/notch.html`);
  await page.waitForTimeout(800);
  check('v1.36.2 — 노치: 빠른 메모 칸이 보인다', await page.locator('#memo-input').isVisible().catch(() => false));
  check('v1.36.2 — 노치: 패널 핸들러가 붙는다', await page.evaluate(() => window.__TIP_PANEL_EDIT__ === true));

  const run = await editKeyRun(page, { label: 'v1.36.2 — 노치 빠른 메모', selector: '#memo-input', pasteText: '노치에 붙인 글' });

  await page.locator('#memo-input').click();
  await page.keyboard.press('Meta+a');
  await page.keyboard.press('Meta+v');
  await page.waitForTimeout(700);
  const savedMemo = await page.evaluate(() => localStorage.getItem('tip.quickMemo.v1'));
  check('v1.36.2 — 노치: 붙여넣은 글이 350ms 뒤 localStorage 에 저장된다', savedMemo === run.pasted, JSON.stringify(savedMemo));
  await page.screenshot({ path: join(SHOTS, 'v1362-notch.png') });
  await context.close();
}

/* ========================== 5. 메뉴 막대 팝오버 ========================== */

{
  const { context, page } = await newPage({ width: 400, height: 640 }, { tauri: { label: 'menubar-popover' } });
  await page.goto(`${BASE}/menubar.html?module=shelf`);
  await page.waitForTimeout(900);
  const visible = await page.locator('.mb-memo').isVisible().catch(() => false);
  check('v1.36.2 — 팝오버: 임시 보관함의 빠른 메모 칸이 보인다', visible);
  check('v1.36.2 — 팝오버: 패널 핸들러가 붙는다', await page.evaluate(() => window.__TIP_PANEL_EDIT__ === true));

  const run = await editKeyRun(page, { label: 'v1.36.2 — 팝오버 빠른 메모', selector: '.mb-memo', pasteText: '팝오버에 붙인 글' });
  await page.locator('.mb-memo').click();
  await page.keyboard.press('Meta+a');
  await page.keyboard.press('Meta+v');
  await page.waitForTimeout(700);
  const stored = await page.evaluate(() => localStorage.getItem('tip.quickMemo.v1'));
  check('v1.36.2 — 팝오버: 붙여넣은 글이 350ms 뒤 localStorage 에 저장된다', stored === run.pasted, JSON.stringify(stored));
  await page.screenshot({ path: join(SHOTS, 'v1362-menubar.png') });
  await context.close();
}

/* ========================== 6. 클립보드 패널 ========================== */

{
  const { context, page } = await newPage({ width: 640, height: 520 }, { tauri: { label: 'clip' } });
  await page.goto(`${BASE}/clipboard.html`);
  await page.waitForTimeout(600);
  check('v1.36.2 — 클립보드 패널: 패널 핸들러가 붙는다', await page.evaluate(() => window.__TIP_PANEL_EDIT__ === true));

  let filtered = 0;
  let filteredTexts = [];
  const run = await editKeyRun(page, {
    label: 'v1.36.2 — 클립보드 찾기', selector: '#clip-search', pasteText: '두 번째', typeText: '가장',
    onPasted: async () => {
      filtered = await page.locator('.clip-row').count();
      filteredTexts = filtered ? await page.locator('.clip-row').allInnerTexts() : [];
    },
  });
  check('v1.36.2 — 클립보드 패널: 붙여넣은 검색어로 목록이 걸러진다',
    filtered === 1 && /두 번째/.test(filteredTexts.join(' ')), `${filtered}행 / ${filteredTexts.join(' | ').slice(0, 60)}`);
  check('v1.36.2 — 클립보드 패널: ⌘X 뒤 찾기 칸이 비어 목록이 모두 보인다',
    run.afterCut === '' && (await page.locator('.clip-row').count()) === 2,
    String(await page.locator('.clip-row').count()));
  await page.screenshot({ path: join(SHOTS, 'v1362-clipboard.png') });
  await context.close();
}

/* ====================== 7. 영상 편집 타임라인 회귀 ====================== */

{
  const { context, page } = await newPage({ width: 1180, height: 800 }, { theme: 'light' });
  await page.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(400);

  check('v1.36.2 — 메인 창에는 패널 핸들러가 붙지 않는다(영상 편집 보호)',
    await page.evaluate(() => window.__TIP_PANEL_EDIT__ === undefined));

  await page.evaluate(() => { location.hash = '#/video-editor'; });
  await page.waitForSelector('.ve-empty-dz', { timeout: 8000 });
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser', { timeout: 8000 }),
    page.click('.ve-empty-dz .primary-btn'),
  ]);
  await chooser.setFiles([join(ROOT, 'samples', 'video-6s.webm'), join(ROOT, 'samples', 'video-3s.webm')]);
  await page.waitForFunction(() => {
    const total = document.querySelector('.ve-time-total');
    return total && total.textContent !== '00:00.0';
  }, { timeout: 15000 });
  await page.waitForTimeout(500);

  const clipCount = () => page.locator('.ve-clip').count();
  const before = await clipCount();
  check('v1.36.2 — 영상 편집: 클립 두 개가 타임라인에', before === 2, String(before));

  await page.locator('.ve-clip').first().click();
  await page.waitForTimeout(200);
  await page.keyboard.press('Meta+c');
  await page.waitForTimeout(250);
  const copyToast = await page.locator('#toast').innerText().catch(() => '');
  check('v1.36.2 — 영상 편집: 타임라인 ⌘C 가 클립을 복사한다', /복사했습니다/.test(copyToast), copyToast);

  await page.keyboard.press('Meta+v');
  await page.waitForTimeout(300);
  const pasted = await clipCount();
  const pasteToast = await page.locator('#toast').innerText().catch(() => '');
  check('v1.36.2 — 영상 편집: 타임라인 ⌘V 가 클립을 붙여넣는다', pasted === before + 1 && /붙여넣었습니다/.test(pasteToast),
    `${before} → ${pasted} / ${pasteToast}`);

  await page.keyboard.press('Meta+z');
  await page.waitForTimeout(300);
  const undone = await clipCount();
  check('v1.36.2 — 영상 편집: 타임라인 ⌘Z 되돌리기도 그대로', undone === before, `${pasted} → ${undone}`);

  await page.screenshot({ path: join(SHOTS, 'v1362-video-editor-1180.png') });
  await context.close();
}

/* ============================== 8. 모바일 ============================== */

{
  const { context, page } = await newPage({ width: 390, height: 844 }, { theme: 'light' });
  await page.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(700);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check('v1.36.2 — 390px 홈에 가로 넘침 없음', overflow <= 1, `${overflow}px`);
  await context.close();
}

/* ============================ 결과 ============================ */

await browser.close();
server.close();

const failures = results.filter((result) => !result.ok);
console.log('');
console.log(`TIP v1.36.2 E2E — 통과 ${results.length - failures.length} / 실패 ${failures.length}`);
if (consoleErrors.length) {
  console.log(`콘솔 오류 ${consoleErrors.length}건`);
  consoleErrors.slice(0, 6).forEach((line) => console.log(`  · ${line}`));
}
if (badResponses.length) {
  console.log(`404/오류 응답 ${badResponses.length}건`);
  badResponses.slice(0, 6).forEach((line) => console.log(`  · ${line.status} ${line.url}`));
}
if (failures.length || consoleErrors.length || badResponses.length) process.exit(1);
console.log('  ✓ 전부 통과');
