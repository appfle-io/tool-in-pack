#!/usr/bin/env node
/**
 * TIP v1.36.1 — 노치 반원 그림자 · 원형 런처 개편 · 클립보드 Enter 붙여넣기 · 한글 자소 복구/ZIP E2E.
 *
 *   node tools/v1361-e2e.mjs
 *   TIP_PLAYWRIGHT=/path/to/node_modules/playwright TIP_CHROME=/path/to/chrome TIP_LIBS=/path node tools/v1361-e2e.mjs
 *
 * 확인하는 것
 *   1. 노치 — 간단히 보기(반원)에서 .notch-sheet 그림자가 꺼지고, 전체 보기에서는 남는다.
 *   2. 원형 런처 — 8조각이 여백으로 나뉜 둥근 부채꼴(Q 곡선)이고, 칸마다 아이콘과 이름이 있으며,
 *      호버한 칸이 딥그린(#2E5E4E)이 되고 가운데 허브가 이름과 `Enter 열기 · Esc 닫기`를 보여 준다.
 *      라이트 테마에서도 같은 규칙이 적용된다.
 *   3. 클립보드 패널 — Enter 가 clipboard_paste 를 부르고, 권한이 없으면(copied)
 *      "복사됨 (손쉬운 사용 권한을 켜면 바로 붙여넣기 됩니다)" 안내와 설정 바로가기를 보여 준다.
 *   4. 한글 자소 복구 — 자소 분리 글이 붙여넣는 즉시 NFC 로 합쳐지고, 파일 이름 목록이
 *      자소 분리를 진단하며, 안깨짐 ZIP 의 모든 엔트리 이름이 NFC 이고 UTF-8 플래그(bit 11)가 서 있다.
 *   5. Mac 쪽 — nfc_zip 이 만든 경로를 안내하고 [Finder에서 보기]가 뜬다.
 *   6. 콘솔 오류 0건 · 404 없음.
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
  const listeners = {};
  const dispatch = (name, payload) => {
    (listeners[name] || []).forEach((fn) => {
      try { fn({ event: name, payload }); } catch (error) { console.warn('listener', name, error); }
    });
  };
  window.__TIP_EMIT__ = dispatch;

  try {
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

  window.__TAURI__ = {
    core: {
      invoke(command, args) {
        const a = args || {};
        calls.push({ command, args: a });
        if (command === 'clipboard_list') return Promise.resolve(${JSON.stringify(CLIP_ITEMS)});
        if (command === 'clipboard_paste') {
          return Promise.resolve(options.pasteResult || 'pasted');
        }
        if (command === 'clipboard_copy' || command === 'hide_clipboard' || command === 'copy_text') return Promise.resolve(null);
        if (command === 'nfc_rename') {
          return Promise.resolve({ checked: 3, broken: 2, renamed: 2, items: [
            { from: '사진 (자소분리)', to: '사진', ok: true },
          ], failed: [] });
        }
        if (command === 'nfc_zip') {
          return Promise.resolve({ path: '/Users/leo/Downloads/TIP_NFC_20261130.zip', files: 2, bytes: 1234, fixedNames: 2, skipped: [] });
        }
        if (command === 'nfc_pick') return Promise.resolve(options.pickPaths || []);
        if (command === 'accessibility_trusted') return Promise.resolve(!!options.trusted);
        if (command === 'get_autostart') return Promise.resolve(false);
        if (command === 'check_app_update') return Promise.resolve({ available: false, current: '1.36.1', message: '최신 버전입니다' });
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
    window: { getCurrent: () => ({ label: 'main' }) },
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
  const context = await browser.newContext({ viewport, locale: 'ko-KR', colorScheme: theme, acceptDownloads: true });
  if (tauri) await context.addInitScript(mockScript(tauri));
  const page = await context.newPage();
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => consoleErrors.push(`pageerror: ${String(error)}`));
  page.on('response', (response) => {
    // 브라우저가 스스로 찾는 /favicon.ico 404 는 제품 오류가 아니다.
    if (response.status() >= 400 && !/\/favicon\.ico$/.test(response.url())) {
      badResponses.push({ status: response.status(), url: response.url() });
    }
  });
  return { context, page };
}

const calls = (page, command) => page.evaluate((cmd) => window.__TIP_CALLS__.filter((call) => call.command === cmd), command);

// 실제 맥 파일 이름·복사본이 쓰는 형태(NFD, conjoining jamo)로 만든다.
const NFC_TEXT = '한글 자소';
const NFD_TEXT = NFC_TEXT.normalize('NFD');
const NFD_FILE = '사진'.normalize('NFD');
const NFD_PATH = `/Users/leo/Desktop/${NFD_FILE}`;

/* ========================= 1. 노치 반원 그림자 ========================= */

{
  const { context, page } = await newPage({ width: 700, height: 340 }, { theme: 'dark' });
  await page.goto(`${BASE}/notch.html`);
  await page.waitForTimeout(400);
  const simple = await page.evaluate(() => {
    const notch = document.getElementById('notch');
    notch.classList.remove('is-collapsed');
    notch.classList.add('is-expanded', 'is-simple');
    const sheet = document.getElementById('sheet');
    return getComputedStyle(sheet).boxShadow;
  });
  check('v1.36.1 — 반원(간단히 보기)에서 판 그림자 없음', simple === 'none', simple);
  const full = await page.evaluate(() => {
    const notch = document.getElementById('notch');
    notch.classList.remove('is-simple');
    notch.classList.add('is-full');
    return getComputedStyle(document.getElementById('sheet')).boxShadow;
  });
  check('v1.36.1 — 전체 보기에서는 판 그림자가 그대로', full !== 'none' && /rgba?\(/.test(full), full.slice(0, 40));
  await page.evaluate(() => {
    const notch = document.getElementById('notch');
    notch.classList.remove('is-full');
    notch.classList.add('is-simple');
  });
  await page.screenshot({ path: join(SHOTS, 'v1361-notch-simple.png') });
  await context.close();
}

/* ========================= 2. 원형 런처 ========================= */

for (const theme of ['dark', 'light']) {
  const { context, page } = await newPage({ width: 380, height: 380 }, { theme });
  await page.addInitScript((value) => localStorage.setItem('tip.theme', value), theme);
  await page.goto(`${BASE}/radial.html`);
  await page.waitForTimeout(500);

  const sectors = await page.locator('.radial-sector').count();
  const items = await page.locator('.radial-item').count();
  check(`v1.36.1 — 원형 런처 ${theme}: 8조각 · 8칸 내용`, sectors === 8 && items === 8, `${sectors}/${items}`);

  const shapes = await page.evaluate(() => Array.from(document.querySelectorAll('.radial-sector path')).map((path) => path.getAttribute('d')));
  check(`v1.36.1 — 원형 런처 ${theme}: 둥근 모서리(Q 곡선)와 여백`,
    shapes.every((d) => d.includes('Q')) && shapes.every((d) => !/\s{2,}/.test(d) && d.startsWith('M ')),
    shapes[0].slice(0, 60));
  const gaps = await page.evaluate(() => {
    const first = document.querySelector('.radial-sector path').getAttribute('d').match(/M ([\d.]+) ([\d.]+)/);
    return first ? { x: Number(first[1]), y: Number(first[2]) } : null;
  });
  check(`v1.36.1 — 원형 런처 ${theme}: 조각 사이 여백`, gaps && gaps.y < 190 && gaps.x > 190, JSON.stringify(gaps));

  const icons = await page.locator('.radial-item-icon svg').count();
  const names = await page.locator('.radial-item-name').allInnerTexts();
  check(`v1.36.1 — 원형 런처 ${theme}: 칸마다 아이콘 + 짧은 이름`, icons === 8 && names.length === 8 && names.every((name) => name.trim().length > 0), names.join(' / '));

  const hint = await page.locator('.radial-center-hint').innerText();
  check(`v1.36.1 — 원형 런처 ${theme}: 허브 안내`, hint === 'Enter 열기 · Esc 닫기', hint);

  const box = await page.locator('.radial-sector').nth(1).boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + 18);
  await page.waitForTimeout(220);
  const hot = await page.evaluate(() => {
    const path = document.querySelector('.radial-sector.is-hot path');
    const item = document.querySelector('.radial-item.is-hot');
    return {
      fill: path ? getComputedStyle(path).fill : '',
      text: item ? getComputedStyle(item).color : '',
      center: document.querySelector('.radial-center-name').textContent,
    };
  });
  check(`v1.36.1 — 원형 런처 ${theme}: 고른 칸이 딥그린(#2E5E4E) + 흰 글자`,
    hot.fill === 'rgb(46, 94, 78)' && hot.text === 'rgb(255, 255, 255)' && hot.center.trim().length > 0,
    `${hot.fill} / ${hot.text} / ${hot.center}`);

  await page.screenshot({ path: join(SHOTS, `v1361-radial-${theme}.png`) });
  await context.close();
}

/* ===================== 3. 클립보드 Enter 붙여넣기 ===================== */

{
  const { context, page } = await newPage({ width: 640, height: 520 }, { tauri: { pasteResult: 'copied', trusted: false } });
  await page.goto(`${BASE}/clipboard.html`);
  await page.waitForTimeout(500);
  const foot = await page.locator('.clip-foot').innerText();
  check('v1.36.1 — 클립보드 패널 안내가 붙여넣기로', foot.includes('붙여넣기') && foot.includes('클릭 복사'), foot.replace(/\s+/g, ' '));
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  const pasteCall = (await calls(page, 'clipboard_paste')).at(-1);
  const status = await page.locator('#clip-status').innerText();
  const permShown = await page.locator('#clip-perm').isVisible();
  check('v1.36.1 — Enter 가 clipboard_paste 를 부른다', pasteCall && pasteCall.args.id === 'clip-1', JSON.stringify(pasteCall?.args));
  check('v1.36.1 — 권한이 없으면 복사됨 + 손쉬운 사용 안내',
    status === '복사됨 (손쉬운 사용 권한을 켜면 바로 붙여넣기 됩니다)' && permShown, status);
  await page.locator('#clip-perm').click();
  const privacy = (await calls(page, 'open_privacy_settings')).at(-1);
  check('v1.36.1 — 설정 바로가기가 손쉬운 사용 항목을 연다', privacy && privacy.args.kind === 'accessibility', JSON.stringify(privacy?.args));
  await context.close();
}

{
  const { context, page } = await newPage({ width: 640, height: 520 }, { tauri: { pasteResult: 'pasted', trusted: true } });
  await page.goto(`${BASE}/clipboard.html`);
  await page.waitForTimeout(500);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  const status = await page.locator('#clip-status').innerText();
  const permShown = await page.locator('#clip-perm').isVisible();
  check('v1.36.1 — 권한이 있으면 붙여넣고 조용히 닫힌다', status.trim() === '' && !permShown, status);
  await context.close();
}

/* ===================== 4. 한글 자소 복구 (웹) ===================== */

{
  const { context, page } = await newPage({ width: 1180, height: 800 }, { theme: 'light' });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
  await page.goto(`${BASE}/#/hangul-nfc`);
  await page.waitForTimeout(700);

  await page.locator('#hg-text').fill(NFD_TEXT);
  await page.waitForTimeout(200);
  const normalized = await page.locator('#hg-text').inputValue();
  const textStatus = await page.locator('#hg-text-status').innerText();
  check('v1.36.1 — 붙여넣으면 즉시 NFC 로 합친다', normalized === NFC_TEXT, JSON.stringify(normalized));
  check('v1.36.1 — 합친 사실을 알린다', textStatus.includes('자소를 합쳤습니다'), textStatus);

  await page.locator('#hg-copy').click();
  await page.waitForTimeout(300);
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  check('v1.36.1 — [완성형으로 복사]가 NFC 글자를 보낸다', copied === NFC_TEXT, JSON.stringify(copied));

  await page.locator('#hg-file-input').setInputFiles([
    { name: `${NFD_FILE}.txt`, mimeType: 'text/plain', buffer: Buffer.from('a') },
    { name: '한글.txt', mimeType: 'text/plain', buffer: Buffer.from('b') },
  ]);
  await page.waitForTimeout(300);
  const fileCount = await page.locator('#hg-file-count').innerText();
  const rows = await page.locator('#hg-file-list .hg-row').allInnerTexts();
  check('v1.36.1 — 파일 이름 자소 분리를 진단한다', fileCount.includes('자소 분리 1개') && rows.some((row) => row.includes('한글.txt')), `${fileCount} / ${rows.join(' | ')}`);

  await page.locator('#hg-zip-input').setInputFiles([
    { name: `${NFD_FILE}.txt`, mimeType: 'text/plain', buffer: Buffer.from('1') },
    { name: '보고서.txt', mimeType: 'text/plain', buffer: Buffer.from('2') },
  ]);
  await page.waitForTimeout(300);
  const downloadPromise = page.waitForEvent('download', { timeout: 15000 });
  await page.locator('#hg-zip-make').click();
  const download = await downloadPromise;
  const zipPath = join(SHOTS, 'v1361-nfc.zip');
  await download.saveAs(zipPath);
  check('v1.36.1 — 안깨짐 ZIP 파일 이름', /TIP_NFC_\d{8}\.zip/.test(download.suggestedFilename()), download.suggestedFilename());

  const buffer = readFileSync(zipPath);
  const entries = readZipEntries(buffer);
  check('v1.36.1 — ZIP 에 두 파일이 들어 있다', entries.length === 2, entries.map((entry) => entry.name).join(' , '));
  check('v1.36.1 — ZIP 안 이름이 모두 NFC', entries.every((entry) => entry.name === entry.name.normalize('NFC')), entries.map((entry) => entry.name).join(' , '));
  check('v1.36.1 — ZIP 이름에 UTF-8 플래그(bit 11)', entries.every((entry) => entry.utf8), entries.map((entry) => entry.flags).join(','));
  check('v1.36.1 — 자소 분리 이름이 완성형으로', entries.some((entry) => entry.name === '사진.txt'), entries.map((entry) => entry.name).join(' , '));

  await page.screenshot({ path: join(SHOTS, 'v1361-hangul-1180.png') });
  await context.close();
}

/* ===================== 5. 한글 자소 복구 (Mac 흉내) ===================== */

{
  const { context, page } = await newPage({ width: 1180, height: 800 }, { tauri: { pickPaths: [NFD_PATH] } });
  await page.goto(`${BASE}/#/hangul-nfc`);
  await page.waitForTimeout(700);
  await page.locator('#hg-file-browse').click();
  await page.waitForTimeout(400);
  const pickCall = (await calls(page, 'nfc_pick')).at(-1);
  const paths = await page.locator('#hg-file-list .hg-name').allInnerTexts();
  check('v1.36.1 — Mac: [파일 선택]이 nfc_pick 을 부른다', !!pickCall, JSON.stringify(pickCall?.args));
  check('v1.36.1 — Mac: 고른 경로가 목록에 들어온다', paths.includes(NFD_FILE), paths.join(' | '));

  await page.locator('#hg-file-apply').click();
  await page.waitForTimeout(400);
  const confirmOk = page.locator('.confirm-ok, [data-confirm-ok]').first();
  if (await confirmOk.count()) await confirmOk.click();
  await page.waitForTimeout(400);
  const renameCall = (await calls(page, 'nfc_rename')).at(-1);
  check('v1.36.1 — Mac: [이름 복구]가 nfc_rename 을 부른다', renameCall && Array.isArray(renameCall.args.paths) && renameCall.args.paths.length === 1,
    JSON.stringify(renameCall?.args));

  await page.evaluate(() => {
    const zipDrop = document.getElementById('hg-zip-drop');
    const event = new Event('drop', { bubbles: true, cancelable: true });
    zipDrop.dispatchEvent(event);
  });
  // Mac 은 네이티브 드롭 이벤트로 경로를 받는다.
  await page.evaluate((path) => window.__TIP_EMIT__('tip://files-drop', [path]), NFD_PATH);
  await page.waitForTimeout(300);
  const zipRows = await page.locator('#hg-zip-list .hg-name').allInnerTexts();
  check('v1.36.1 — Mac: 드롭한 경로가 ZIP 목록에 들어온다', zipRows.some((row) => row.includes(NFD_FILE)), zipRows.join(' | '));

  await page.locator('#hg-zip-make').click();
  await page.waitForTimeout(500);
  const zipCall = (await calls(page, 'nfc_zip')).at(-1);
  const zipStatus = await page.locator('#hg-zip-status').innerText();
  const revealShown = await page.locator('#hg-zip-reveal').isVisible();
  check('v1.36.1 — Mac: 안깨짐 ZIP 이 nfc_zip 을 부른다', zipCall && zipCall.args.paths.length >= 1 && /^TIP_NFC_\d{8}\.zip$/.test(zipCall.args.name),
    JSON.stringify(zipCall?.args));
  check('v1.36.1 — Mac: 저장 경로 안내와 [Finder에서 보기]', zipStatus.includes('/Users/leo/Downloads/TIP_NFC_20261130.zip') && revealShown, zipStatus);
  await context.close();
}

/* ===================== 6. 모바일 홈 (390×844) ===================== */

{
  const { context, page } = await newPage({ width: 390, height: 844 }, { theme: 'light' });
  await page.goto(`${BASE}/`);
  await page.waitForTimeout(700);
  const card = page.locator('.module-card').filter({ hasText: '한글 자소 복구' });
  check('v1.36.1 — 홈 카드에 한글 자소 복구', (await card.count()) === 1, String(await card.count()));
  await card.first().scrollIntoViewIfNeeded();
  await page.screenshot({ path: join(SHOTS, 'v1361-home-390.png'), fullPage: false });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check('v1.36.1 — 390px 홈에 가로 넘침 없음', overflow <= 1, `${overflow}px`);
  await context.close();
}

/* ============================ 결과 ============================ */

await browser.close();
server.close();

const failures = results.filter((result) => !result.ok);
console.log('');
console.log(`TIP v1.36.1 E2E — 통과 ${results.length - failures.length} / 실패 ${failures.length}`);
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

/** ZIP 로컬 파일 헤더를 훑어 이름·플래그를 읽는다(압축 방식과 무관하게 크기만큼 건너뛴다). */
function readZipEntries(buffer) {
  const entries = [];
  let offset = 0;
  while (offset + 30 <= buffer.length && buffer.readUInt32LE(offset) === 0x04034b50) {
    const flags = buffer.readUInt16LE(offset + 6);
    const compressed = buffer.readUInt32LE(offset + 18);
    const nameLength = buffer.readUInt16LE(offset + 26);
    const extraLength = buffer.readUInt16LE(offset + 28);
    const name = buffer.subarray(offset + 30, offset + 30 + nameLength).toString('utf8');
    entries.push({ name, flags, utf8: (flags & 0x0800) !== 0 });
    offset += 30 + nameLength + extraLength + compressed;
  }
  return entries;
}

