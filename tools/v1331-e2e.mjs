#!/usr/bin/env node
/**
 * TIP v1.33.1 — 전수 버그 헌팅에서 나온 8건 중 화면에서 확인할 수 있는 7건의 회귀 E2E.
 *
 *   node tools/v1331-e2e.mjs
 *   TIP_PLAYWRIGHT=/path/to/node_modules/playwright TIP_LIBS=/path/to/libs node tools/v1331-e2e.mjs
 *
 * 확인하는 것
 *   1. 서류 스캔 PDF — 가로 사진은 가로 A4(841.89×595.28), 세로 사진은 세로 A4(595.28×841.89).
 *      MediaBox 를 오차 1pt 안에서 잰다(예전에는 800×600 픽셀이 그대로 pt 가 됐다).
 *   2. 파일로 시작하기 → 파일 압축 — PDF 는 PDF 탭, ZIP 은 ZIP 탭으로 옮겨 담고,
 *      담지 못한 형식은 안내하며 '불러왔습니다' 토스트가 뜨지 않는다.
 *   3. 백업·복원 — tip.menubarIcons.v1 · tip.snapShortcuts.v1 이 collectBackup 에 들어가고,
 *      applyBackup 뒤 새로 고치면 메뉴 막대(menubar_sync)와 단축키(set_module_shortcuts)로 다시 나간다.
 *   4. 메뉴 막대 '녹음' ✓ — Rust 가 보내는 status 필드를 읽는다(tip://voice-state · voice_toggle).
 *   5. 영상 편집 390px 하단 바 — 도구 스크롤 영역과 '내보내기'가 어떤 스크롤 위치에서도 겹치지 않고,
 *      도구 버튼 가운데를 누르면 그 버튼이 눌린다(elementFromPoint).
 *   6. 날짜 계산기 — 미래 '남은 날', 과거 '지난 날', 당일 'D-day'.
 *   7. 오프라인 주소 창 — sw.js 프리캐시에 ./js/address-frame.js 가 들어가 오프라인 fetch 가 200.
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
    notch_expand: null,
    check_app_update: { available: false, current: '1.33.1', message: '최신 버전입니다 (v1.33.1)' },
    calendar_today: [],
    calendar_list: [],
    clipboard_list: [],
    clipboard_copy: null,
    menubar_sync: [],
    menubar_icons: [],
    menubar_timer: null,
    menubar_refresh: null,
    take_pending_shot: null,
    // v1.33.1 — Rust VoiceState 는 status 로 보낸다.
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
async function newPage(viewport, { mock = true } = {}) {
  const context = await browser.newContext({ viewport, locale: 'ko-KR', colorScheme: 'light' });
  try { await context.grantPermissions(['clipboard-read', 'clipboard-write']); } catch { /* 권한 없으면 복사 확인만 */ }
  if (mock) await context.addInitScript(MOCK);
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

/* ============================== 1. 서류 스캔 PDF ============================== */

const A4W = 595.28;
const A4H = 841.89;

async function scanPdf(page, loader, tag) {
  await page.goto(`${BASE}/index.html#/home`, { waitUntil: 'networkidle' });
  await page.goto(`${BASE}/index.html#/doc-scanner`, { waitUntil: 'networkidle' });
  await page.waitForSelector('#ds-input', { timeout: 6000 });
  await loader();
  await page.waitForSelector('#ds-main:not([hidden])', { timeout: 10000 });
  await page.waitForTimeout(400);
  const downloadPromise = page.waitForEvent('download', { timeout: 20000 });
  await page.click('#ds-save-pdf');
  const download = await downloadPromise;
  const target = join(SHOTS, `v1331-scan-${tag}.pdf`);
  await download.saveAs(target);
  await page.waitForTimeout(300);
  const base64 = readFileSync(target).toString('base64');
  // pdf-lib 은 페이지 트리를 압축해 쓰므로 글자로 찾지 않고, 같은 라이브러리로 실제 페이지 크기를 읽는다.
  const boxes = await page.evaluate(async (data) => {
    const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
    const doc = await window.PDFLib.PDFDocument.load(bytes);
    return doc.getPages().map((item) => [Math.round(item.getWidth() * 100) / 100, Math.round(item.getHeight() * 100) / 100]);
  }, base64);
  return { boxes, status: await page.locator('#ds-status').textContent(), name: download.suggestedFilename() };
}

{
  const { context, page } = await newPage({ width: 1180, height: 900 });
  await boot(page);

  const landscape = await scanPdf(page, async () => {
    await page.setInputFiles('#ds-input', join(ROOT, 'samples', 'sample.jpg'));
  }, 'landscape');
  const landBox = landscape.boxes[0] || [0, 0];
  check('v1.33.1 — 서류 스캔: 가로 사진은 가로 A4(841.89×595.28)',
    landscape.boxes.length === 1
      && Math.abs(landBox[0] - A4H) <= 1 && Math.abs(landBox[1] - A4W) <= 1,
    JSON.stringify(landscape.boxes));
  check('v1.33.1 — 서류 스캔: 저장 안내에 A4 표시', /A4/.test(landscape.status || ''), landscape.status || '');
  await page.screenshot({ path: join(SHOTS, 'v1331-scan-desktop.png') });

  const portrait = await scanPdf(page, async () => {
    await page.evaluate(async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 600;
      canvas.height = 900;
      const context2d = canvas.getContext('2d');
      context2d.fillStyle = '#FFFFFF';
      context2d.fillRect(0, 0, 600, 900);
      context2d.fillStyle = '#222222';
      context2d.fillRect(70, 80, 460, 740);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
      const file = new File([blob], 'portrait.jpg', { type: 'image/jpeg' });
      const transfer = new DataTransfer();
      transfer.items.add(file);
      const input = document.querySelector('#ds-input');
      input.files = transfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }, 'portrait');
  const portBox = portrait.boxes[0] || [0, 0];
  check('v1.33.1 — 서류 스캔: 세로 사진은 세로 A4(595.28×841.89)',
    portrait.boxes.length === 1
      && Math.abs(portBox[0] - A4W) <= 1 && Math.abs(portBox[1] - A4H) <= 1,
    JSON.stringify(portrait.boxes));

  await context.close();
}

/* ============================== 2. 파일로 시작하기 → 파일 압축 ============================== */

{
  const { context, page } = await newPage({ width: 1180, height: 900 });
  await boot(page);

  // PDF — 이미지 탭이 기본인데도 PDF 탭으로 옮겨 담아야 한다.
  const pdfResult = await page.evaluate(async () => {
    const bytes = new TextEncoder().encode('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF');
    const file = new File([bytes], '보고서.pdf', { type: 'application/pdf' });
    window.__tipHandoff = { moduleId: 'file-compress', files: [file] };
    location.hash = '#/file-compress';
    await new Promise((resolve) => setTimeout(resolve, 900));
    const tab = document.querySelector('.fc-tab[data-tab="pdf"]');
    const pane = document.querySelector('.fc-pane[data-pane="pdf"]');
    return {
      selected: tab && tab.getAttribute('aria-selected'),
      paneHidden: pane && pane.hidden,
      name: (document.querySelector('#fc-pdf-name') || {}).textContent || '',
      imageCount: document.querySelectorAll('#fc-img-list .fc-item, #fc-img-list > *').length,
    };
  });
  const pdfToast = await toastText(page);
  check('v1.33.1 — 파일로 시작하기 PDF: PDF 탭으로 전환', pdfResult.selected === 'true' && pdfResult.paneHidden === false,
    JSON.stringify(pdfResult));
  check('v1.33.1 — 파일로 시작하기 PDF: PDF 목록에 담김', pdfResult.name === '보고서.pdf', pdfResult.name);
  check('v1.33.1 — 파일로 시작하기 PDF: 이미지 탭에 섞이지 않음', pdfResult.imageCount === 0, String(pdfResult.imageCount));
  check('v1.33.1 — 파일로 시작하기 PDF: 토스트가 실제 담긴 것과 맞는다',
    !pdfToast || /보고서\.pdf/.test(pdfToast), pdfToast);

  await page.screenshot({ path: join(SHOTS, 'v1331-handoff-pdf.png') });

  // ZIP — ZIP 탭으로 옮겨 담는다.
  await page.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(300);
  const zipResult = await page.evaluate(async () => {
    const bytes = new Uint8Array([0x50, 0x4B, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00]);
    const file = new File([bytes], '묶음.zip', { type: 'application/zip' });
    window.__tipHandoff = { moduleId: 'file-compress', files: [file] };
    location.hash = '#/file-compress';
    await new Promise((resolve) => setTimeout(resolve, 900));
    const tab = document.querySelector('.fc-tab[data-tab="zip"]');
    return {
      selected: tab && tab.getAttribute('aria-selected'),
      rows: document.querySelectorAll('#fc-zip-list > *').length,
      text: (document.querySelector('#fc-zip-list') || {}).textContent || '',
    };
  });
  const zipToast = await toastText(page);
  check('v1.33.1 — 파일로 시작하기 ZIP: ZIP 탭으로 전환', zipResult.selected === 'true', JSON.stringify(zipResult));
  check('v1.33.1 — 파일로 시작하기 ZIP: 목록에 담김',
    zipResult.rows >= 1 && /묶음\.zip/.test(zipResult.text), zipResult.text.slice(0, 60));
  check('v1.33.1 — 파일로 시작하기 ZIP: 토스트가 실제 담긴 것과 맞는다',
    !zipToast || /묶음\.zip/.test(zipToast), zipToast);

  // 지원하지 않는 형식 — 이유를 알리고 성공 토스트를 덮지 않는다.
  await page.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(300);
  const txtToast = await page.evaluate(async () => {
    const file = new File(['메모'], '메모.txt', { type: 'text/plain' });
    window.__tipHandoff = { moduleId: 'file-compress', files: [file] };
    location.hash = '#/file-compress';
    await new Promise((resolve) => setTimeout(resolve, 900));
    const box = document.getElementById('toast');
    return box && box.classList.contains('show') ? box.textContent : '';
  });
  check('v1.33.1 — 지원하지 않는 형식: 무엇이 안 되는지 안내', /이미지·PDF·ZIP/.test(txtToast), txtToast);
  check('v1.33.1 — 지원하지 않는 형식: 성공 토스트로 덮지 않음', !/불러왔습니다/.test(txtToast), txtToast);

  await context.close();
}

/* ============================== 3. 백업·복원 2종 ============================== */

{
  const { context, page } = await newPage({ width: 1180, height: 900 });
  await boot(page);

  const backup = await page.evaluate(async () => {
    const b = await import('/js/backup.js');
    const icons = { timer: true, 'voice-recorder': true, calendar: false, shelf: false };
    const snaps = { prefix: 'Control+Shift', keys: { left: 'KeyQ', right: 'KeyW' } };
    localStorage.setItem('tip.menubarIcons.v1', JSON.stringify(icons));
    localStorage.setItem('tip.snapShortcuts.v1', JSON.stringify(snaps));
    const text = await b.collectBackup({ includeClipboard: false, version: '1.33.1' });
    const parsed = b.readBackup(text);
    const file = JSON.parse(text);
    // 지운 뒤 되돌린다.
    localStorage.removeItem('tip.menubarIcons.v1');
    localStorage.removeItem('tip.snapShortcuts.v1');
    const applied = await b.applyBackup(parsed);
    return {
      keys: b.BACKUP_KEYS,
      inFile: !!(file.settings['tip.menubarIcons.v1'] && file.settings['tip.snapShortcuts.v1']),
      preview: parsed.summary.find((item) => item.label === '설정 항목'),
      appliedOk: applied.ok,
      icons: localStorage.getItem('tip.menubarIcons.v1'),
      snaps: localStorage.getItem('tip.snapShortcuts.v1'),
      desc: b.describeBackup(parsed),
    };
  });
  check('v1.33.1 — BACKUP_KEYS 에 메뉴 막대 아이콘·창 분할 단축키',
    backup.keys.includes('tip.menubarIcons.v1') && backup.keys.includes('tip.snapShortcuts.v1'));
  check('v1.33.1 — 백업 파일 settings 에 두 키가 들어감', backup.inFile === true);
  check('v1.33.1 — 복원으로 두 설정이 되살아남',
    backup.appliedOk && /"timer":true/.test(backup.icons || '') && /Control\+Shift/.test(backup.snaps || ''),
    `${backup.appliedOk}/${backup.icons}/${backup.snaps}`);

  // 새로 고친 뒤 Rust 로 다시 나가는지 — 복원 뒤 앱이 하는 일 그대로.
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  const sync = await lastCall(page, 'menubar_sync');
  const shortcuts = await lastCall(page, 'set_module_shortcuts');
  const iconsOut = sync && sync.args && sync.args.state && Array.isArray(sync.args.state.icons) ? sync.args.state.icons : [];
  const items = shortcuts && shortcuts.args && Array.isArray(shortcuts.args.items) ? shortcuts.args.items : [];
  const snapRegistered = items.some(([key, accelerator]) => /snap:left/.test(String(key)) && /Control\+Shift\+KeyQ/.test(String(accelerator)));
  check('v1.33.1 — 복원한 메뉴 막대 아이콘이 새로 고침 뒤 메뉴 막대로',
    iconsOut.includes('timer') && iconsOut.includes('voice-recorder') && !iconsOut.includes('calendar'),
    JSON.stringify(iconsOut));
  check('v1.33.1 — 복원한 창 분할 단축키가 Rust 등록으로', snapRegistered,
    JSON.stringify(items.filter(([key]) => String(key).includes('snap:')).slice(0, 4)));

  await context.close();
}

/* ============================== 4. 메뉴 막대 녹음 ✓ ============================== */

{
  const { context, page } = await newPage({ width: 1180, height: 900 });
  await boot(page);
  await page.evaluate(() => localStorage.setItem('tip.menubarIcons.v1', JSON.stringify({ 'voice-recorder': true })));
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(900);

  const voiceChecked = async () => {
    const sync = await lastCall(page, 'menubar_sync');
    const menus = (sync && sync.args && sync.args.state && sync.args.state.menus) || [];
    const voice = menus.find((menu) => menu.module === 'voice-recorder');
    const entry = voice && voice.entries.find((item) => item.id === 'toggle:normal');
    return { checked: !!(entry && entry.checked), menus: menus.map((menu) => menu.module) };
  };

  const idle = await voiceChecked();
  check('v1.33.1 — 녹음 메뉴가 메뉴 막대에 있고 쉴 때는 체크 없음',
    idle.menus.includes('voice-recorder') && idle.checked === false, JSON.stringify(idle));

  await page.evaluate(() => window.__TIP_EMIT__('tip://voice-state', { status: 'recording', elapsedMs: 1200 }));
  await page.waitForTimeout(500);
  const rec = await voiceChecked();
  check('v1.33.1 — status: recording 이벤트로 ✓ 표시', rec.checked === true, JSON.stringify(rec));

  await page.evaluate(() => window.__TIP_EMIT__('tip://voice-state', { status: 'idle' }));
  await page.waitForTimeout(500);
  const stopped = await voiceChecked();
  check('v1.33.1 — status: idle 이벤트로 ✓ 해제', stopped.checked === false, JSON.stringify(stopped));

  // 메뉴에서 '일반 녹음 시작'을 눌렀을 때(voice_toggle 이 status 로 답한다)
  await page.evaluate(() => window.__TIP_EMIT__('tip://menubar', { module: 'voice-recorder', action: 'toggle:normal' }));
  await page.waitForTimeout(700);
  const toggled = await voiceChecked();
  check('v1.33.1 — 메뉴에서 녹음을 켜면 ✓ 가 켜진다', toggled.checked === true, JSON.stringify(toggled));

  await context.close();
}

/* ============================== 5. 영상 편집 390px 하단 바 ============================== */

{
  const { context, page } = await newPage({ width: 390, height: 844 });
  await boot(page);
  await page.goto(`${BASE}/index.html#/video-editor`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.ve-mobile-tools', { timeout: 8000 });
  await page.waitForTimeout(600);

  const layout = async () => page.evaluate(() => {
    const bar = document.querySelector('.ve-mobile-tools');
    const scroll = document.querySelector('.ve-mobile-scroll');
    const exportBtn = document.querySelector('.ve-mobile-btn[data-mobile-tool="export"]');
    const tools = [...scroll.querySelectorAll('.ve-mobile-btn')];
    const rect = (element) => {
      const box = element.getBoundingClientRect();
      return { left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: box.width, height: box.height };
    };
    const overlap = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
      * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    // 스크롤 영역 밖으로 나간 부분은 overflow 로 잘려 보이지 않는다 — 보이는 부분만 견준다.
    const scrollRect = rect(scroll);
    const visible = (box) => ({
      left: Math.max(box.left, scrollRect.left), right: Math.min(box.right, scrollRect.right),
      top: Math.max(box.top, scrollRect.top), bottom: Math.min(box.bottom, scrollRect.bottom),
    });
    const exportRect = rect(exportBtn);
    const overlaps = tools.map((tool) => ({ id: tool.dataset.mobileTool, area: overlap(visible(rect(tool)), exportRect) }));
    const hits = tools.map((tool) => {
      const box = tool.getBoundingClientRect();
      const centerX = box.left + box.width / 2;
      const centerY = box.top + box.height / 2;
      const inside = centerX > scrollRect.left + 1 && centerX < scrollRect.right - 1
        && centerY > scrollRect.top && centerY < scrollRect.bottom;
      if (!inside) return { id: tool.dataset.mobileTool, hit: 'offscreen' };
      const hitEl = document.elementFromPoint(centerX, centerY);
      return { id: tool.dataset.mobileTool, hit: hitEl === tool || (hitEl && tool.contains(hitEl)) ? 'self' : (hitEl ? (hitEl.dataset && hitEl.dataset.mobileTool) || hitEl.className : 'none') };
    });
    return {
      exportInScroll: !!scroll.contains(exportBtn),
      scrollScrollWidth: scroll.scrollWidth,
      scrollClientWidth: scroll.clientWidth,
      overlaps,
      hits,
      exportRect,
      barRect: rect(bar),
    };
  });

  const start = await layout();
  check('v1.33.1 — 내보내기는 스크롤 영역 밖 고정 슬롯', start.exportInScroll === false, String(start.exportInScroll));
  check('v1.33.1 — 390px: 스크롤 처음에도 도구와 내보내기 겹침 0',
    start.overlaps.every((item) => item.area === 0), JSON.stringify(start.overlaps.filter((item) => item.area > 0)));
  check('v1.33.1 — 390px: 보이는 도구 가운데를 누르면 그 도구가 잡힌다',
    start.hits.every((item) => item.hit === 'self' || item.hit === 'offscreen'), JSON.stringify(start.hits));
  check('v1.33.1 — 390px: 도구 목록은 가로로 넘칠 만큼 있고 내보내기는 화면 안',
    start.scrollScrollWidth > start.scrollClientWidth
      && start.exportRect.right <= 390 + 0.5 && start.exportRect.left >= 0,
    `${start.scrollClientWidth}/${start.scrollScrollWidth} export ${start.exportRect.left}~${start.exportRect.right}`);
  await page.screenshot({ path: join(SHOTS, 'v1331-ve-mobile-start.png') });

  // 내보내기는 어느 스크롤 위치에서도 제자리에서 눌린다.
  const exportHit = await page.evaluate(() => {
    const button = document.querySelector('.ve-mobile-btn[data-mobile-tool="export"]');
    const box = button.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return { ok: hit === button || (hit && button.contains(hit)), hit: hit ? (hit.dataset && hit.dataset.mobileTool) || hit.className : 'none' };
  });
  check('v1.33.1 — 390px: 내보내기 가운데를 누르면 내보내기가 잡힌다', exportHit.ok === true, JSON.stringify(exportHit));

  // 끝까지 스크롤한 상태 — 모자이크·GIF·오디오 위에 내보내기가 올라오지 않아야 한다.
  await page.evaluate(() => { document.querySelector('.ve-mobile-scroll').scrollLeft = 9999; });
  await page.waitForTimeout(300);
  const end = await layout();
  check('v1.33.1 — 390px: 끝까지 스크롤해도 겹침 0',
    end.overlaps.every((item) => item.area === 0), JSON.stringify(end.overlaps.filter((item) => item.area > 0)));
  check('v1.33.1 — 390px: 끝까지 스크롤해도 도구 가운데가 그 도구를 잡는다',
    end.hits.every((item) => item.hit === 'self' || item.hit === 'offscreen'), JSON.stringify(end.hits));
  await page.screenshot({ path: join(SHOTS, 'v1331-ve-mobile-end.png') });

  // 실제로 모자이크 도구를 누른다 — 내보내기가 클릭을 가로채지 않는지.
  await page.evaluate(() => { document.querySelector('.ve-mobile-scroll').scrollLeft = 0; });
  await page.waitForTimeout(250);
  await page.click('.ve-mobile-btn[data-mobile-tool="mask"]');
  await page.waitForTimeout(500);
  const maskOpen = await page.evaluate(() => {
    const sheet = document.querySelector('.ve-sheet.is-open');
    return { open: !!sheet, title: sheet ? sheet.textContent.slice(0, 40) : '' };
  });
  check('v1.33.1 — 390px: 모자이크 버튼을 누르면 그 도구가 열린다',
    maskOpen.open && /모자이크/.test(maskOpen.title), JSON.stringify(maskOpen));

  await page.screenshot({ path: join(SHOTS, 'v1331-ve-mobile-mask.png') });

  await context.close();
}

/* ============================== 6. 날짜 계산기 D-day 라벨 ============================== */

{
  const { context, page } = await newPage({ width: 1180, height: 900 });
  await boot(page);
  await page.goto(`${BASE}/index.html#/date-calc`, { waitUntil: 'networkidle' });
  await page.waitForSelector('#dc-dday-rows', { timeout: 6000 });
  await page.waitForTimeout(400);

  const readRows = () => page.evaluate(() => {
    const rows = [...document.querySelectorAll('#dc-dday-rows .v16-kv-row')].map((row) => [
      row.querySelector('.v16-k')?.textContent || '',
      row.querySelector('.v16-v')?.textContent || '',
    ]);
    return { rows, big: document.querySelector('#dc-dday-out .dc-big')?.textContent || '' };
  });

  const iso = (offset) => {
    const date = new Date();
    date.setDate(date.getDate() + offset);
    // v1.34.0 — toISOString 은 UTC 라 밤(00:00~09:00 KST)에 하루 어긋났다. 기기 날짜로 만든다.
    const pad = (value) => String(value).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  };

  await page.fill('#dc-dday-date', iso(10));
  await page.waitForTimeout(250);
  const future = await readRows();
  check('v1.33.1 — 날짜 계산기: 미래는 남은 날 10일',
    future.rows.some(([label, value]) => label === '남은 날' && value === '10일')
      && !future.rows.some(([label]) => label === '지난 날'),
    JSON.stringify(future.rows.slice(0, 4)));
  check('v1.33.1 — 날짜 계산기: 미래 큰 글씨 D-10', future.big === 'D-10', future.big);
  await page.screenshot({ path: join(SHOTS, 'v1331-dday-future.png') });

  await page.fill('#dc-dday-date', iso(-5));
  await page.waitForTimeout(250);
  const past = await readRows();
  check('v1.33.1 — 날짜 계산기: 과거는 지난 날 5일',
    past.rows.some(([label, value]) => label === '지난 날' && value === '5일')
      && !past.rows.some(([label]) => label === '남은 날'),
    JSON.stringify(past.rows.slice(0, 4)));
  check('v1.33.1 — 날짜 계산기: 과거 큰 글씨 D+5', past.big === 'D+5', past.big);

  await page.fill('#dc-dday-date', iso(0));
  await page.waitForTimeout(250);
  const today = await readRows();
  check('v1.33.1 — 날짜 계산기: 당일은 D-day / 오늘',
    today.big === 'D-day' && today.rows.some(([label, value]) => label === 'D-day' && value === '오늘'),
    JSON.stringify({ big: today.big, rows: today.rows.slice(0, 4) }));
  await page.screenshot({ path: join(SHOTS, 'v1331-dday-today.png') });

  await context.close();
}

/* ============================== 7. 오프라인 주소 창 ============================== */

{
  const swSource = readFileSync(join(ROOT, 'sw.js'), 'utf8');
  // v1.33.2 — 캐시 이름은 버전을 따라간다. 박아 두면 버전을 올릴 때마다 이 검사가 깨진다.
  const swVersion = JSON.parse(readFileSync(join(ROOT, 'mac/package.json'), 'utf8')).version;
  check('v1.33.1 — sw.js 프리캐시에 js/address-frame.js', swSource.includes("'./js/address-frame.js'"));
  check(`v1.33.1 — sw.js 캐시 이름 tip-v${swVersion}`, swSource.includes(`tip-v${swVersion}`));

  const { context, page } = await newPage({ width: 1000, height: 700 }, { mock: false });
  await page.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
  const installed = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.register('./sw.js', { scope: './' });
    await navigator.serviceWorker.ready;
    const cacheKeys = await caches.keys();
    const cached = await caches.match('./js/address-frame.js');
    return {
      scope: registration.scope,
      cacheKeys,
      cached: !!cached,
    };
  });
  check('v1.33.1 — 서비스 워커 설치 뒤 주소 창 스크립트가 캐시에',
    installed.cached === true && installed.cacheKeys.includes(`tip-v${swVersion}`),
    JSON.stringify(installed));

  await page.waitForTimeout(800);
  await context.setOffline(true);
  const offline = await page.evaluate(async () => {
    try {
      const response = await fetch('./js/address-frame.js', { cache: 'no-store' });
      const text = await response.text();
      return { status: response.status, length: text.length, marker: /addEventListener|postMessage|function/.test(text) };
    } catch (error) {
      return { status: 0, error: String(error) };
    }
  });
  check('v1.33.1 — 오프라인에서 주소 창 스크립트 fetch 200',
    offline.status === 200 && offline.length > 500 && offline.marker === true, JSON.stringify(offline));
  await context.setOffline(false);
  await context.close();
}

/* ============================== 정적 확인 ============================== */

{
  const menubar = readFileSync(join(ROOT, 'js', 'menubar.js'), 'utf8');
  check('v1.33.1 — 메뉴 막대가 phase 대신 status 를 읽는다', !/\.phase\b/.test(menubar) && /state\.status/.test(menubar));
  const capture = readFileSync(join(ROOT, 'mac', 'src-tauri', 'src', 'capture.rs'), 'utf8');
  check('v1.33.1 — capture-ready 죽은 이벤트 제거', !capture.includes('emit("tip://capture-ready"') && capture.includes('_app: &AppHandle'));
  const css = readFileSync(join(ROOT, 'css', 'app.css'), 'utf8');
  const exportRule = (css.match(/\.ve-mobile-btn\[data-mobile-tool="export"\]\s*\{[^}]*\}/) || [''])[0];
  check('v1.33.1 — 내보내기 규칙에 position: sticky 없음', !/position:\s*sticky/.test(exportRule), exportRule.replace(/\s+/g, ' ').slice(0, 90));
  check('v1.33.1 — 도구 스크롤 영역(.ve-mobile-scroll) 정의', /\.ve-mobile-scroll\s*\{[^}]*overflow-x:\s*auto/.test(css));
}

/* ============================== 마무리 ============================== */

const errors = consoleErrors.filter((text) => !/favicon|service worker|ERR_FILE|no sw|Failed to load resource/i.test(text));
check('콘솔 오류 없음', errors.length === 0, errors.slice(0, 3).join(' | '));

await browser.close();
server.close();

const failed = results.filter((item) => !item.ok);
console.log(`\nTIP v1.33.1 회귀 E2E — 통과 ${results.length - failed.length} / 실패 ${failed.length}`);
if (failed.length) {
  failed.forEach((item, index) => console.log(`  ${index + 1}. ✗ ${item.name}${item.detail ? ` — ${item.detail}` : ''}`));
  process.exit(1);
}
console.log('  ✓ 전부 통과');
