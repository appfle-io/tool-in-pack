#!/usr/bin/env node
/**
 * TIP v1.34.0 — 버그 9건 회귀 + 신규 모듈 2종(네트워크 · 도메인, 시스템 모니터) E2E.
 *
 *   node tools/v1340-e2e.mjs
 *   TIP_PLAYWRIGHT=/path/to/node_modules/playwright TIP_LIBS=/path/to/libs node tools/v1340-e2e.mjs
 *
 * 확인하는 것
 *   1. 영상 편집 — 첫 가져오기에서 6초 영상은 6.0초, 3초 영상은 3.0초 클립(예전에는 둘 다 4.0초).
 *   2. 서류 스캔 — 사진 1장 드롭이 저장해 둔 페이지를 지우지 않는다(1장 → 드롭 → 2장).
 *   3. 서류 스캔 — 썸네일을 누르면 그 페이지가 열리고, 다시 저장해도 다른 페이지가 그대로다.
 *   4. 서류 스캔 — [＋ 페이지]로 3장을 한 번에 골라도 모두 페이지가 된다.
 *   5. QR — 한글 `안녕` QR 과 `HU` QR 이 서로 다른 픽셀(예전에는 완전히 같았다).
 *   6. 이미지 편집 — 콜라주 사진을 지우고 되돌리면 3장이 그대로 돌아온다(빈칸 없음).
 *   7. EPUB — 그림을 상대경로로 먼저 요청하지 않아 404·콘솔 오류가 없다.
 *   8. 녹음 메뉴 — ✓ 가 실제 녹음 모드(대면 회의)에 붙는다.
 *   9. 네트워크 · 도메인 — 공인 IP, Mac 어댑터 상세, DNS A 레코드, RDAP 등록기관.
 *  10. 시스템 모니터 — CPU·RAM·SSD·배터리 카드와 메뉴 막대 표시 항목 토글(monitor_bar).
 *  11. 390px(모바일) 두 화면 가로 넘침 0.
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

const SAMPLE_METRICS = {
  cpuPercent: 42.5,
  cpuCount: 10,
  loadText: '부하 1.20 1.10 1.05',
  ramUsed: 8600000000,
  ramTotal: 16000000000,
  ramPercent: 53.75,
  diskUsed: 250000000000,
  diskTotal: 500000000000,
  diskPercent: 50,
  thermal: '정상',
  thermalLimit: 100,
  batteryPercent: 84,
  batteryState: '충전 중',
  batteryRemaining: '1:20',
  batteryCycles: 120,
  batteryHealth: 92,
  batteryCharging: true,
  netDown: 1200000,
  netUp: 96000,
  netReceived: 1000000000,
  netSent: 200000000,
  uptime: 90000,
};

const SAMPLE_NET = {
  hostname: 'Leo-MacBook',
  adapters: [
    {
      name: 'en0', label: 'Wi-Fi', mac: 'a4:83:e7:00:11:22', status: 'active',
      ipv4: ['192.168.0.12'], netmasks: ['255.255.255.0'], ipv6: ['2400:4050:1234::8'],
    },
  ],
  gateway: ['192.168.0.1'],
  dns: ['192.168.0.1', '1.1.1.1'],
};

const SAMPLE_RDAP = {
  status: 200,
  url: 'https://rdap.verisign.com/com/v1/domain/example.com',
  body: JSON.stringify({
    ldhName: 'EXAMPLE.COM',
    status: ['client transfer prohibited'],
    events: [
      { eventAction: 'registration', eventDate: '1995-08-14T04:00:00Z' },
      { eventAction: 'expiration', eventDate: '2030-08-13T04:00:00Z' },
      { eventAction: 'last changed', eventDate: '2025-08-14T07:01:00Z' },
    ],
    entities: [
      { roles: ['registrar'], handle: '376', vcardArray: ['vcard', [['fn', {}, 'text', 'RESERVED-Internet Assigned Numbers Authority']]] },
    ],
    nameservers: [{ ldhName: 'A.IANA-SERVERS.NET' }, { ldhName: 'B.IANA-SERVERS.NET' }],
  }),
};

const SW_STUB = `(() => {
  try {
    Object.defineProperty(navigator, 'serviceWorker', {
      value: { register: () => Promise.reject(new Error('test: no sw')), ready: Promise.reject(new Error('test: no sw')), controller: null, addEventListener() {}, removeEventListener() {} },
      configurable: true,
    });
  } catch { /* 그냥 둔다 */ }
})();`;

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
  const answers = ${JSON.stringify({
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
    notch_expand: null,
    check_app_update: { available: false, current: '1.34.0', message: '최신 버전입니다 (v1.34.0)' },
    calendar_today: [],
    calendar_list: [],
    clipboard_list: [],
    clipboard_copy: null,
    menubar_sync: [],
    menubar_icons: [],
    menubar_timer: null,
    menubar_refresh: null,
    monitor_bar: null,
    net_info: SAMPLE_NET,
    rdap_lookup: SAMPLE_RDAP,
    sysmon_snapshot: SAMPLE_METRICS,
    take_pending_shot: null,
    voice_status: { status: 'idle', mode: 'normal' },
    voice_toggle: { status: 'recording', mode: 'inperson' },
    voice_mic_status: { status: 'authorized', label: '허용됨' },
    media_state: { app: 'Music', playing: false, title: '', artist: '', position: 0, duration: 0 },
  })};
  window.__TAURI__ = {
    core: {
      invoke(command, args) {
        calls.push({ command, args: args || {} });
        const value = Object.prototype.hasOwnProperty.call(answers, command) ? answers[command] : null;
        return Promise.resolve(typeof value === 'function' ? value(args || {}) : JSON.parse(JSON.stringify(value)));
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
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'],
});

const consoleErrors = [];
const badResponses = [];
async function newPage(viewport, { mock = true } = {}) {
  const context = await browser.newContext({ viewport, locale: 'ko-KR', colorScheme: 'light' });
  try { await context.grantPermissions(['clipboard-read', 'clipboard-write']); } catch { /* 권한 없으면 복사 확인만 */ }
  await context.addInitScript(SW_STUB);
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

async function boot(page) {
  await page.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
}

async function openModule(page, id, selector) {
  await page.evaluate((moduleId) => { location.hash = `#/${moduleId}`; }, id);
  await page.waitForSelector(selector, { timeout: 8000 });
  await page.waitForTimeout(250);
}

/* ============================ 1. 영상 편집 길이 ============================ */

async function importDuration(page, file) {
  await openModule(page, 'video-editor', '.ve-empty-dz');
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser', { timeout: 8000 }),
    page.click('.ve-empty-dz .primary-btn'),
  ]);
  await chooser.setFiles(join(ROOT, 'samples', file));
  await page.waitForFunction(() => {
    const total = document.querySelector('.ve-time-total');
    return total && total.textContent !== '00:00.0';
  }, { timeout: 12000 });
  await page.waitForTimeout(300);
  return page.evaluate(() => {
    const total = document.querySelector('.ve-time-total');
    const clip = document.querySelector('.ve-clip, .ve-tclip');
    return { total: total ? total.textContent : '', clip: clip ? clip.textContent : '' };
  });
}

{
  const { context, page } = await newPage({ width: 1180, height: 900 }, { mock: false });
  await boot(page);

  const six = await importDuration(page, 'video-6s.webm');
  check('v1.34.0 — 첫 가져오기 6초 영상은 6.0초 클립', six.total === '00:06.0', JSON.stringify(six));
  await page.screenshot({ path: join(SHOTS, 'v134-video-6s.png') });

  await page.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(300);
  const three = await importDuration(page, 'video-3s.webm');
  check('v1.34.0 — 3초 영상은 3.0초 클립', three.total === '00:03.0', JSON.stringify(three));

  await context.close();
}

/* ============================ 2~4. 서류 스캔 ============================ */

async function pdfBoxes(page, tag) {
  const downloadPromise = page.waitForEvent('download', { timeout: 25000 });
  await page.click('#ds-save-pdf');
  const download = await downloadPromise;
  const target = join(SHOTS, `v134-scan-${tag}.pdf`);
  await download.saveAs(target);
  await page.waitForTimeout(250);
  const base64 = readFileSync(target).toString('base64');
  const boxes = await page.evaluate(async (data) => {
    const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
    const doc = await window.PDFLib.PDFDocument.load(bytes);
    return doc.getPages().map((item) => [Math.round(item.getWidth()), Math.round(item.getHeight())]);
  }, base64);
  const status = await page.locator('#ds-status').textContent();
  return { boxes, status: status || '' };
}

async function dropImage(page, file) {
  const base64 = readFileSync(join(ROOT, 'samples', file)).toString('base64');
  await page.evaluate(async ({ data, name }) => {
    const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
    const item = new File([bytes], name, { type: 'image/png' });
    const transfer = new DataTransfer();
    transfer.items.add(item);
    const root = document.querySelector('.module-screen');
    root.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }));
  }, { data: base64, name: file });
}

{
  const { context, page } = await newPage({ width: 1180, height: 900 }, { mock: false });
  await boot(page);
  await openModule(page, 'doc-scanner', '#ds-input');

  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser', { timeout: 8000 }),
    page.click('#ds-pick'),
  ]);
  await chooser.setFiles(join(ROOT, 'samples', 'test-landscape.png'));
  await page.waitForSelector('#ds-main:not([hidden])', { timeout: 10000 });
  await page.waitForTimeout(400);

  const first = await pdfBoxes(page, 'one');
  check('v1.34.0 — 서류 스캔: 첫 사진이 1페이지 PDF', first.boxes.length === 1 && /1페이지/.test(first.status),
    `${JSON.stringify(first.boxes)} / ${first.status}`);

  // ② 한 장 드롭 → 지워지지 않고 2장
  await dropImage(page, 'test-portrait.png');
  await page.waitForFunction(() => (document.querySelector('#ds-pages-count') || {}).textContent === '2장', { timeout: 12000 });
  const afterDrop = await page.locator('#ds-pages-count').textContent();
  check('v1.34.0 — 사진 1장 드롭이 기존 페이지를 지우지 않음', afterDrop === '2장', String(afterDrop));

  const two = await pdfBoxes(page, 'two');
  const landFirst = two.boxes[0] && two.boxes[0][0] > two.boxes[0][1];
  const portSecond = two.boxes[1] && two.boxes[1][1] > two.boxes[1][0];
  check('v1.34.0 — 드롭 뒤 PDF 2페이지(가로 + 세로)', two.boxes.length === 2 && landFirst && portSecond,
    JSON.stringify(two.boxes));

  // ③ 썸네일 1번을 눌러 그 페이지를 연다 — 지금 화면은 세로(2페이지)다.
  const before = await page.evaluate(() => {
    const canvas = document.querySelector('#ds-canvas');
    return { w: canvas.width, h: canvas.height };
  });
  await page.click('#ds-page-list .ds-page:nth-child(1)');
  await page.waitForTimeout(600);
  const after = await page.evaluate(() => {
    const canvas = document.querySelector('#ds-canvas');
    return { w: canvas.width, h: canvas.height };
  });
  check('v1.34.0 — 썸네일 클릭으로 그 페이지가 열린다(가로 사진으로 바뀜)',
    before.h > before.w && after.w > after.h, `${JSON.stringify(before)} → ${JSON.stringify(after)}`);

  const again = await pdfBoxes(page, 'thumb');
  check('v1.34.0 — 썸네일 클릭으로 그 페이지가 열리고 저장해도 유지',
    again.boxes.length === 2 && again.boxes[0][0] > again.boxes[0][1] && again.boxes[1][1] > again.boxes[1][0],
    JSON.stringify(again.boxes));
  await page.screenshot({ path: join(SHOTS, 'v134-scan-pages.png') });

  // ④ [＋ 페이지]로 3장을 한 번에 (2장 위에 3장 → 5장)
  const [multiChooser] = await Promise.all([
    page.waitForEvent('filechooser', { timeout: 8000 }),
    page.click('#ds-add-page'),
  ]);
  await multiChooser.setFiles([
    join(ROOT, 'samples', 'test-square.png'),
    join(ROOT, 'samples', 'test-landscape.png'),
    join(ROOT, 'samples', 'test-portrait.png'),
  ]);
  await page.waitForFunction(() => (document.querySelector('#ds-pages-count') || {}).textContent === '5장', { timeout: 20000 });
  const five = await pdfBoxes(page, 'multi');
  check('v1.34.0 — 다중 선택 3장이 모두 페이지로', five.boxes.length === 5, `${JSON.stringify(five.boxes)} / ${five.status}`);

  await context.close();
}

/* ================================ 5. QR 한글 ================================ */

{
  const { context, page } = await newPage({ width: 1180, height: 900 }, { mock: false });
  await boot(page);
  await openModule(page, 'qr-gen', '.qr');

  const digest = () => page.evaluate(() => {
    const canvas = document.querySelector('#qr-canvas');
    const context2d = canvas.getContext('2d');
    const data = context2d.getImageData(0, 0, canvas.width, canvas.height).data;
    let hash = 2166136261;
    for (let i = 0; i < data.length; i += 4) {
      hash ^= data[i] + data[i + 1] * 3 + data[i + 2] * 7;
      hash = Math.imul(hash, 16777619) >>> 0;
    }
    return { hash, modules: canvas.dataset.modules || '' };
  });

  await page.click('#qr-types [data-type="text"]');
  await page.fill('#qr-text', '안녕');
  await page.waitForTimeout(250);
  const korean = await digest();
  await page.fill('#qr-text', 'HU');
  await page.waitForTimeout(250);
  const latin = await digest();
  check('v1.34.0 — QR 한글 UTF-8이 HU와 다른 QR',
    korean.hash !== latin.hash && korean.modules !== '', JSON.stringify({ korean, latin }));

  await page.fill('#qr-text', '안녕');
  await page.waitForTimeout(200);
  await page.screenshot({ path: join(SHOTS, 'v134-qr-korean.png') });
  await context.close();
}

/* ============================ 6. 이미지 편집 되돌리기 ============================ */

{
  const { context, page } = await newPage({ width: 1180, height: 900 }, { mock: false });
  await boot(page);
  await openModule(page, 'image-editor', '#ie-browse-multi');

  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser', { timeout: 8000 }),
    page.click('#ie-browse-multi'),
  ]);
  await chooser.setFiles([
    join(ROOT, 'samples', 'test-landscape.png'),
    join(ROOT, 'samples', 'test-portrait.png'),
    join(ROOT, 'samples', 'test-square.png'),
  ]);
  await page.waitForSelector('#ie-main:not([hidden])', { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1200);
  await page.click('.ie-tab[data-tab="collage"]');
  await page.waitForTimeout(300);

  const cellsBefore = await page.locator('.ie-cell').count();
  await page.click('#ie-remove');
  await page.waitForTimeout(500);
  const cellsAfterRemove = await page.locator('.ie-cell').count();
  const removeText = await page.locator('.ie-cell-list').textContent();
  await page.click('#ie-undo');
  await page.waitForTimeout(600);
  const cellsAfterUndo = await page.locator('.ie-cell').count();
  const undoText = await page.locator('.ie-cell-list').textContent();

  check('v1.34.0 — 콜라주 사진 삭제 후 되돌리면 3장',
    cellsBefore === 3 && cellsAfterRemove === 2 && cellsAfterUndo === 3 && !/빈칸/.test(undoText || ''),
    `${cellsBefore} → ${cellsAfterRemove} → ${cellsAfterUndo} / ${(undoText || '').slice(0, 40)}`);
  check('v1.34.0 — 삭제 직후 3번 칸이 사라진다', cellsAfterRemove === 2 && !/3·빈칸/.test(removeText || ''), (removeText || '').slice(0, 40));
  await page.screenshot({ path: join(SHOTS, 'v134-ie-undo.png') });
  await context.close();
}

/* ================================ 7. EPUB 그림 ================================ */

{
  const before = badResponses.length;
  const errorsBefore = consoleErrors.length;
  const { context, page } = await newPage({ width: 1180, height: 900 }, { mock: false });
  await boot(page);
  await openModule(page, 'doc-reader', '#dr-input');
  await page.setInputFiles('#dr-input', join(ROOT, 'samples', 'doc-reader', 'book.epub'));
  await page.waitForTimeout(2500);

  const image = await page.evaluate(() => {
    const node = document.querySelector('.dr-epub img, #dr-result img, .dr-stage img');
    return node ? String(node.getAttribute('src') || '') : '';
  });
  const newBad = badResponses.slice(before);
  const newErrors = consoleErrors.slice(errorsBefore).filter((text) => /Failed to load resource|404/i.test(text));
  check('v1.34.0 — EPUB 그림이 상대경로 404 없이 blob', image.startsWith('blob:') && newBad.length === 0 && newErrors.length === 0,
    `${image.slice(0, 24)} / 4xx ${newBad.length} / 콘솔 ${newErrors.length}`);
  await page.screenshot({ path: join(SHOTS, 'v134-epub.png') });
  await context.close();
}

/* ================================ 8. 녹음 ✓ ================================ */

{
  const { context, page } = await newPage({ width: 1180, height: 900 });
  await boot(page);
  await page.evaluate(() => localStorage.setItem('tip.menubarIcons.v1', JSON.stringify({ 'voice-recorder': true })));
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(800);

  await page.evaluate(() => window.__TIP_EMIT__('tip://voice-state', { status: 'recording', mode: 'inperson' }));
  await page.waitForTimeout(900);

  const state = await lastCall(page, 'menubar_sync');
  const menu = state && (state.args.state.menus || []).find((item) => item.module === 'voice-recorder');
  const entries = menu ? menu.entries.filter((entry) => !entry.separator) : [];
  const checked = entries.filter((entry) => entry.checked).map((entry) => entry.id);
  check('v1.34.0 — 녹음 메뉴 ✓가 대면 회의 항목에', checked.length === 1 && checked[0] === 'toggle:inperson',
    JSON.stringify(checked));
  check('v1.34.0 — 녹음 메뉴: 일반 녹음에는 ✓가 없다', !checked.includes('toggle:normal'), JSON.stringify(checked));

  await page.evaluate(() => window.__TIP_EMIT__('tip://voice-state', { status: 'idle', mode: 'normal' }));
  await page.waitForTimeout(900);
  const idleState = await lastCall(page, 'menubar_sync');
  const idleMenu = idleState && (idleState.args.state.menus || []).find((item) => item.module === 'voice-recorder');
  const idleChecked = idleMenu ? idleMenu.entries.filter((entry) => entry.checked) : [];
  check('v1.34.0 — 녹음이 끝나면 ✓가 모두 꺼진다', idleChecked.length === 0, String(idleChecked.length));

  await context.close();
}

/* ========================= 9. 네트워크 · 도메인 ========================= */

const DNS_ANSWER = {
  Status: 0,
  Answer: [
    { name: 'example.com', type: 1, TTL: 300, data: '104.20.23.154' },
    { name: 'example.com', type: 1, TTL: 300, data: '172.66.147.243' },
  ],
};

{
  const { context, page } = await newPage({ width: 1180, height: 900 });
  await page.route('https://api.ipify.org/**', (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify({ ip: '203.0.113.9' }),
  }));
  await page.route('https://api64.ipify.org/**', (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify({ ip: '203.0.113.9' }),
  }));
  await page.route('https://cloudflare-dns.com/**', (route) => route.fulfill({
    status: 200, contentType: 'application/dns-json', body: JSON.stringify(DNS_ANSWER),
  }));

  await boot(page);
  await openModule(page, 'network-domain', '#nd-ip');
  await page.waitForFunction(() => (document.querySelector('#nd-ip') || {}).textContent === '203.0.113.9', { timeout: 8000 })
    .catch(() => {});
  const ip = await page.locator('#nd-ip').textContent();
  const adapters = await page.locator('#nd-adapters').textContent();
  check('v1.34.0 — 네트워크 · 도메인: 공인 IP 카드', ip === '203.0.113.9', String(ip));
  check('v1.34.0 — 네트워크 · 도메인: Mac 어댑터 상세(이름·IP·서브넷·MAC)',
    /Wi-Fi/.test(adapters || '') && /192\.168\.0\.12/.test(adapters || '') && /255\.255\.255\.0/.test(adapters || '')
      && /a4:83:e7:00:11:22/.test(adapters || '') && /192\.168\.0\.1/.test(adapters || ''),
    (adapters || '').replace(/\s+/g, ' ').slice(0, 90));

  await page.click('#nd-tabs [data-tab="dns"]');
  await page.fill('#nd-dns-name', 'example.com');
  await page.click('#nd-dns-run');
  await page.waitForSelector('#nd-dns-result .nd-table tbody tr', { timeout: 8000 });
  const dnsRows = await page.locator('#nd-dns-result .nd-table tbody tr').count();
  const dnsText = await page.locator('#nd-dns-result').textContent();
  const dnsStatus = await page.locator('#nd-dns-status').textContent();
  check('v1.34.0 — DNS 조회 A 레코드 표', dnsRows === 2 && /104\.20\.23\.154/.test(dnsText || '') && /172\.66\.147\.243/.test(dnsText || ''),
    `${dnsRows}행 / ${dnsStatus}`);
  await page.screenshot({ path: join(SHOTS, 'v134-network-dns.png') });

  await page.click('#nd-tabs [data-tab="domain"]');
  await page.fill('#nd-domain-name', 'example.com');
  await page.click('#nd-domain-run');
  await page.waitForSelector('#nd-domain-result .nd-domain-list', { timeout: 8000 });
  const domainText = await page.locator('#nd-domain-result').textContent();
  check('v1.34.0 — 도메인 정보 RDAP 등록기관', /RESERVED/.test(domainText || '') && /2030-08-1/.test(domainText || '')
    && /A\.IANA-SERVERS\.NET/i.test(domainText || '') && /만료까지/.test(domainText || ''),
    (domainText || '').replace(/\s+/g, ' ').slice(0, 120));
  await page.screenshot({ path: join(SHOTS, 'v134-network-domain.png') });

  await context.close();
}

/* ========================== 10. 시스템 모니터 ========================== */

{
  const { context, page } = await newPage({ width: 1180, height: 900 });
  await boot(page);
  await openModule(page, 'system-monitor', '#sm-cpu');
  await page.waitForFunction(() => (document.querySelector('#sm-cpu') || {}).textContent === '43%', { timeout: 8000 })
    .catch(() => {});
  const card = await page.evaluate(() => ({
    cpu: (document.querySelector('#sm-cpu') || {}).textContent,
    ram: (document.querySelector('#sm-ram') || {}).textContent,
    disk: (document.querySelector('#sm-disk') || {}).textContent,
    batt: (document.querySelector('#sm-batt') || {}).textContent,
    battSub: (document.querySelector('#sm-batt-sub') || {}).textContent,
    thermal: (document.querySelector('#sm-thermal') || {}).textContent,
    netDown: (document.querySelector('#sm-net-down') || {}).textContent,
  }));
  check('v1.34.0 — 시스템 모니터: CPU·RAM·SSD 카드', card.cpu === '43%' && card.ram === '54%' && card.disk === '50%',
    JSON.stringify(card));
  check('v1.34.0 — 시스템 모니터: 배터리·열·네트워크', card.batt === '84% ⚡' && /사이클 120회/.test(card.battSub || '')
    && card.thermal === '정상' && /1\.1 MB\/s|1\.2 MB\/s/.test(card.netDown || ''), JSON.stringify(card));

  // 메뉴 막대 표시 항목 — CPU 를 켠다.
  await page.click('.sm-toggle-row .switch');
  await page.waitForTimeout(500);
  const bar = await lastCall(page, 'monitor_bar');
  const stored = await page.evaluate(() => localStorage.getItem('tip.monitorBar.v1'));
  check('v1.34.0 — 시스템 모니터: 메뉴 막대 토글이 monitor_bar 로',
    !!bar && JSON.stringify(bar.args.items) === JSON.stringify(['cpu']), JSON.stringify(bar && bar.args.items));
  check('v1.34.0 — 시스템 모니터: 표시 항목이 저장된다', /"cpu":true/.test(stored || ''), String(stored));
  await page.screenshot({ path: join(SHOTS, 'v134-monitor.png') });

  await context.close();
}

/* ======================== 11. 390px 가로 넘침·스크린샷 ======================== */

{
  const { context, page } = await newPage({ width: 390, height: 844 });
  await page.route('https://api.ipify.org/**', (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify({ ip: '203.0.113.9' }),
  }));
  await page.route('https://cloudflare-dns.com/**', (route) => route.fulfill({
    status: 200, contentType: 'application/dns-json', body: JSON.stringify(DNS_ANSWER),
  }));
  await boot(page);

  await openModule(page, 'network-domain', '#nd-ip');
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(SHOTS, 'v134-network-mobile.png') });
  const networkOverflow = await page.evaluate(() => {
    const doc = document.documentElement;
    const pane = document.querySelector('.nd');
    return {
      page: doc.scrollWidth - doc.clientWidth,
      pane: pane ? pane.scrollWidth - pane.clientWidth : 0,
    };
  });
  check('v1.34.0 — 390px 넘침 0 (네트워크 · 도메인)', networkOverflow.page <= 1 && networkOverflow.pane <= 1,
    JSON.stringify(networkOverflow));

  await openModule(page, 'system-monitor', '#sm-cpu');
  await page.waitForTimeout(800);
  await page.screenshot({ path: join(SHOTS, 'v134-monitor-mobile.png') });
  const monitorOverflow = await page.evaluate(() => {
    const doc = document.documentElement;
    const pane = document.querySelector('.sm');
    return {
      page: doc.scrollWidth - doc.clientWidth,
      pane: pane ? pane.scrollWidth - pane.clientWidth : 0,
    };
  });
  check('v1.34.0 — 390px 넘침 0 (시스템 모니터)', monitorOverflow.page <= 1 && monitorOverflow.pane <= 1,
    JSON.stringify(monitorOverflow));

  await context.close();
}

/* ------------------------------- 콘솔 오류 ------------------------------- */

const ignorable = (text) => /favicon|manifest|net::ERR_|serviceWorker|no sw|autoplay/i.test(text);
const realErrors = consoleErrors.filter((text) => !ignorable(text));
check('v1.34.0 — 콘솔 오류 0', realErrors.length === 0, realErrors.slice(0, 3).join(' | '));

await browser.close();
server.close();

const failed = results.filter((item) => !item.ok);
console.log(`\nTIP v1.34.0 E2E — 통과 ${results.length - failed.length} / 실패 ${failed.length}`);
if (failed.length) {
  failed.forEach((item) => console.log(`  ✗ ${item.name}${item.detail ? `  — ${item.detail}` : ''}`));
  process.exit(1);
}
console.log('  ✓ 전부 통과');
