#!/usr/bin/env node
/**
 * TIP v1.30.0 — 원형 퀵 런처 · 이미지 편집 · 모바일 영상편집 · 설정 2단 개편 ·
 *              상단 TOOL-IN-PACK · 홈 그리드/분류 순서 · 파일로 시작하기 전수 E2E.
 *
 *   node tools/v130-e2e.mjs
 *   TIP_PLAYWRIGHT=/path/to/playwright TIP_CHROME=/path/to/chrome node tools/v130-e2e.mjs
 *
 * 하는 일
 *   · 저장소를 로컬 HTTP 로 띄우고 Tauri(Mac 앱) 흉내(window.__TAURI__)를 넣는다.
 *   · 390×844(모바일)와 1280×900(데스크톱)에서 실제로 눌러 보고, 화면이 넘치지 않는지 잰다.
 *   · 원형 런처 화면(radial.html)을 따로 열어 조각 클릭이 open_tool → hide_radial 로 가는지 본다.
 *   · 이미지 편집은 samples/sample.jpg 로 자르기·색감·모자이크·콜라주·글자·JPEG 저장까지 확인한다.
 *   · 영상 편집은 시험 중에 만든 작은 WebM 으로 재생·스크러버·모바일 시트를 확인한다.
 *   · Rust 쪽(원형 창을 NSPanel 로, hide 만, 커서로 닫기)은 파일 내용으로 확인한다.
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

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? `  — ${detail}` : ''}`);
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.webm': 'video/webm',
  '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8',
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

const browser = await chromium.launch({
  ...(EXE ? { executablePath: EXE } : {}),
  ...(LIB ? { env: { ...process.env, LD_LIBRARY_PATH: LIB } } : {}),
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required',
    ...(process.env.TIP_CHROME_ARGS || '').split(' ').filter(Boolean)],
});

const consoleErrors = [];
const MOCK = `
(() => {
  const calls = [];
  window.__TIP_CALLS__ = calls;
  try {
    Object.defineProperty(navigator, 'serviceWorker', {
      value: { register: () => Promise.reject(new Error('test: no sw')), ready: Promise.reject(new Error('test: no sw')), controller: null, addEventListener() {}, removeEventListener() {} },
      configurable: true,
    });
  } catch { /* 그대로 둔다 */ }
  const answers = {
    get_autostart: false, set_autostart: null, set_tray_visible: null,
    set_notch_enabled: null, set_notch_hover: null,
    set_module_shortcuts: [], get_module_shortcuts: [],
    get_search_shortcut: 'Alt+Space', set_search_shortcut: null,
    get_radial_shortcut: 'Control+Shift+Space', set_radial_shortcut: null,
    check_app_update: { available: false, current: '1.30.0', message: '최신 버전입니다 (v1.30.0)' },
    calendar_list: [], media_state: { app: 'Music', playing: false, title: '', artist: '', position: 0, duration: 0 },
    notch_metrics: { hasNotch: true, notchWidth: 200, notchHeight: 32, screenWidth: 1512, screenHeight: 982 },
    open_tool: null, hide_radial: null, copy_text: null, open_external_url: null,
    voice_mic_status: { status: 'authorized', label: '허용됨' }, voice_mic_request: null,
    video_engine_status: { available: false, path: null, source: null, version: null, arch: 'arm64', ffprobe: null, binaryDir: '/tmp/tip/bin', downloadSize: 96468992, message: '편집 엔진이 없습니다' },
    video_pick_media: [], video_pick_font: null, video_probe: { duration: 5, width: 640, height: 360, hasAudio: false, hasVideo: true },
    video_save_path: '/tmp/TIP.mp4', video_save_png: '/tmp/TIP.png', video_export: { path: '/tmp/TIP.mp4', seconds: 1, encoder: 'libx264' },
    video_whisper_status: { available: false, binary: null, model: null, modelSize: 0, binaryDir: '/tmp/tip/bin', downloadSize: null, message: null },
    voice_status: { status: 'idle', elapsedMs: 0, level: 0, name: null, mime: 'audio/mp4', error: null, dir: '', bytes: 0 },
    voice_list: [],
  };
  window.__TAURI__ = {
    core: {
      invoke(command, args) {
        calls.push({ command, args: args || {} });
        if (command === 'voice_status') return Promise.resolve(answers.voice_status);
        if (command === 'notch_cursor_inside') return Promise.resolve(false);
        const value = Object.prototype.hasOwnProperty.call(answers, command) ? answers[command] : null;
        return Promise.resolve(value);
      },
    },
    event: {
      listen: () => Promise.resolve(() => {}),
      emit: () => Promise.resolve(),
      emitTo: () => Promise.resolve(),
    },
  };
})();
`;

async function newPage(viewport, options = {}, { mock = true } = {}) {
  const context = await browser.newContext({ viewport, locale: 'ko-KR', colorScheme: 'light', acceptDownloads: true, ...options });
  if (mock) await context.addInitScript(MOCK);
  const page = await context.newPage();
  // v1.34.0 — 콘솔 문구에는 주소가 없어 favicon.ico 404 를 걸러 내지 못했다. 주소를 함께 적는다.
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const where = message.location && message.location().url ? ` @ ${message.location().url}` : '';
    consoleErrors.push(`${message.text()}${where}`);
  });
  page.on('pageerror', (error) => consoleErrors.push(`pageerror: ${String(error)}`));
  return { context, page };
}

const calls = (page, command) => page.evaluate((cmd) => window.__TIP_CALLS__.filter((call) => call.command === cmd), command);
const stored = (page, key) => page.evaluate((k) => {
  try { return JSON.parse(localStorage.getItem(k)); } catch { return localStorage.getItem(k); }
}, key);
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/* ====================== 1. 상단 TOOL-IN-PACK · 홈 그리드 ====================== */

{
  const { context, page } = await newPage({ width: 1280, height: 900 });
  await page.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });

  check('v1.30.0 — 상단 글자 TOOL-IN-PACK', (await page.locator('.brand-text').textContent()).trim() === 'TOOL-IN-PACK',
    await page.locator('.brand-text').textContent());
  check('v1.30.0 — 모듈 카드(36 → v1.31.0 통합 뒤 34 → v1.34.0 36)', (await page.locator('.module-card').count()) === 36, String(await page.locator('.module-card').count()));
  check('v1.30.0 — 이미지 편집 카드(모자이크 카드 없음)', await page.locator('.module-card[data-module-id="image-editor"]').count() === 1
    && await page.locator('.module-card[data-module-id="photo-privacy"]').count() === 0);

  // 그리드 전환
  check('v1.30.0 — 홈 그리드 버튼', await page.locator('.home-layout-btn').count() === 1);
  await page.click('.home-layout-btn');
  await page.waitForTimeout(200);
  const grid = await page.evaluate(() => ({
    cls: document.querySelector('.home-sections').className,
    cols: getComputedStyle(document.querySelector('.module-list')).gridTemplateColumns.split(' ').filter(Boolean).length,
    saved: JSON.parse(localStorage.getItem('tip.home.v1') || '{}').view,
  }));
  check('v1.30.0 — 그리드로 바뀜(3열 이상)', grid.cls.includes('is-grid') && grid.cols >= 3, JSON.stringify(grid));
  check('v1.30.0 — 그리드 보기 기억', grid.saved === 'grid', String(grid.saved));
  await page.reload({ waitUntil: 'networkidle' });
  check('v1.30.0 — 새로 열어도 그리드', (await page.evaluate(() => document.querySelector('.home-sections').className)).includes('is-grid'));
  await page.click('.home-layout-btn');
  await page.waitForTimeout(150);
  check('v1.30.0 — 리스트로 되돌아감', !(await page.evaluate(() => document.querySelector('.home-sections').className)).includes('is-grid'));

  // 편집에서 분류 순서 바꾸기
  const before = await page.locator('section.home-section[data-section]').evaluateAll((nodes) => nodes.map((node) => node.dataset.section));
  await page.click('#edit-btn');
  await page.waitForTimeout(250);
  check('v1.30.0 — 편집에 분류 ↑↓ 버튼', (await page.locator('.section-move').count()) >= 4, String(await page.locator('.section-move').count()));
  const firstCategory = before.find((id) => ['docs', 'media', 'file', 'calc', 'dev', 'game', 'mac'].includes(id));
  await page.click(`.section-move[data-section-id="${firstCategory}"][data-dir="down"]`);
  await page.waitForTimeout(250);
  const savedOrder = await stored(page, 'tip.categoryOrder.v1');
  check('v1.30.0 — 분류 순서 저장', Array.isArray(savedOrder) && savedOrder[0] !== firstCategory && savedOrder.indexOf(firstCategory) === 1,
    JSON.stringify(savedOrder));
  await page.click('#edit-btn');
  await page.reload({ waitUntil: 'networkidle' });
  const afterReload = await page.locator('section.home-section[data-section]').evaluateAll((nodes) => nodes.map((node) => node.dataset.section));
  const categoriesAfter = afterReload.filter((id) => ['docs', 'media', 'file', 'calc', 'dev', 'game', 'mac'].includes(id));
  check('v1.30.0 — 새로 열어도 분류 순서 유지', categoriesAfter[0] !== firstCategory && categoriesAfter.indexOf(firstCategory) === 1,
    JSON.stringify(categoriesAfter));

  // 분류 순서 백업 포함
  const backupHasOrder = await page.evaluate(async () => {
    const backup = await import('/js/backup.js');
    const text = await backup.collectBackup({ version: '1.30.0' });
    const data = JSON.parse(text);
    return Object.prototype.hasOwnProperty.call(data.settings, 'tip.categoryOrder.v1');
  });
  check('v1.30.0 — 백업에 분류 순서', backupHasOrder);

  await context.close();
}

/* ====================== 2. 설정 2단 탭 · 검색 · 원형 런처 ====================== */

{
  const { context, page } = await newPage({ width: 1280, height: 900 });
  await page.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('#settings-btn');
  await page.waitForSelector('.sheet .sheet-tabs');

  const tabs = await page.locator('.sheet-tab').allTextContents();
  check('v1.30.0 — 설정 탭 4개', tabs.join(',') === '일반,바로가기,메뉴·노치,데이터·백업', tabs.join(','));
  check('v1.30.0 — 2단(탭 옆 본문)', await page.locator('.sheet-pane .sheet-tabs').count() === 1
    && await page.locator('.sheet-pane .sheet-body').count() === 1);
  check('v1.30.0 — 검색창', await page.locator('.sheet-search-input').count() === 1);

  // 검색 — 지금 탭에 없으면 다른 탭으로 안내
  await page.fill('.sheet-search-input', '원형');
  await page.waitForTimeout(200);
  const elsewhere = await page.locator('.sheet-search-empty').textContent();
  check('v1.30.0 — 검색이 다른 탭을 알려 줌', elsewhere.includes('메뉴·노치'), elsewhere.slice(0, 40));
  await page.click('.sheet-search-empty .sheet-chip');
  await page.waitForTimeout(250);
  check('v1.30.0 — 검색에서 메뉴·노치 탭으로', await page.locator('.sheet-tab[data-tab="menunotch"]').getAttribute('aria-selected') === 'true');
  await page.fill('.sheet-search-input', '원형');
  await page.waitForTimeout(200);
  const visibleSections = await page.locator('.sheet-body .sheet-section:not([hidden]) h3').allTextContents();
  check('v1.30.0 — 검색이 본문을 거름', visibleSections.length === 1 && visibleSections[0].includes('원형'), JSON.stringify(visibleSections));
  await page.fill('.sheet-search-input', '');
  await page.waitForTimeout(150);

  // 원형 런처 즐겨찾기 8칸
  const selects = page.locator('.radial-slot-select');
  check('v1.30.0 — 즐겨찾기 8칸', await selects.count() === 8, String(await selects.count()));
  await selects.nth(0).selectOption('timer');
  await page.waitForTimeout(150);
  const favorites = await stored(page, 'tip.radialFavorites.v1');
  check('v1.30.0 — 1번 조각 저장', Array.isArray(favorites) && favorites[0] === 'timer', JSON.stringify(favorites));
  await selects.nth(1).selectOption('timer');
  await page.waitForTimeout(150);
  const favorites2 = await stored(page, 'tip.radialFavorites.v1');
  check('v1.30.0 — 같은 모듈은 한 칸만', favorites2[0] === null && favorites2[1] === 'timer', JSON.stringify(favorites2));

  // 원형 런처 단축키 변경
  const changeBtn = page.locator('.radial-shortcut-change');
  check('v1.30.0 — 기본 단축키 표시', (await page.locator('.radial-launcher-section .shortcut-chip').textContent()).includes('Space'),
    await page.locator('.radial-launcher-section .shortcut-chip').textContent());
  await changeBtn.click();
  await page.keyboard.press('Control+Shift+Space');
  await page.waitForTimeout(300);
  const radialCall = (await calls(page, 'set_radial_shortcut')).pop();
  check('v1.30.0 — 원형 런처 단축키 등록 호출', radialCall?.args.accelerator === 'CmdOrCtrl+Shift+Space', JSON.stringify(radialCall && radialCall.args));
  check('v1.30.0 — 원형 런처 단축키 저장', (await page.evaluate(() => localStorage.getItem('tip.radialShortcut.v1'))) === 'CmdOrCtrl+Shift+Space',
    await page.evaluate(() => localStorage.getItem('tip.radialShortcut.v1')));

  // 데이터·백업 탭에 백업·초기화
  await page.click('.sheet-tab[data-tab="data"]');
  await page.waitForTimeout(250);
  check('v1.30.0 — 데이터 탭에 백업', await page.locator('.backup-section').count() === 1);
  check('v1.30.0 — 데이터 탭에 홈 초기화', (await page.locator('.sheet-body').textContent()).includes('홈 화면 초기화'));

  check('v1.30.0 — 설정 가로 넘침 없음', (await overflow(page)) <= 0);
  await context.close();
}

/* ====================== 3. 파일로 시작하기 ====================== */

{
  const { context, page } = await newPage({ width: 1280, height: 900 });
  await page.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });

  await page.setInputFiles('#home-file-input', join(ROOT, 'samples/sample.jpg'));
  await page.waitForSelector('.drop-overlay .drop-panel');
  check('v1.30.0 — 파일로 시작하기: 배경(.drop-overlay)과 패널', await page.locator('.drop-overlay .drop-panel').count() === 1);
  const items = await page.locator('.drop-item').allTextContents();
  check('v1.30.0 — 고르는 목록에 이미지 편집', items.slice(0, 3).some((text) => text.includes('이미지 편집')), items.slice(0, 3).join(' / '));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  check('v1.30.0 — Esc 로 닫힘', await page.locator('.drop-overlay').count() === 0);

  await page.setInputFiles('#home-file-input', join(ROOT, 'samples/sample.jpg'));
  await page.waitForSelector('.drop-overlay .drop-panel');
  await page.click('.drop-overlay', { position: { x: 10, y: 10 } });
  await page.waitForTimeout(250);
  check('v1.30.0 — 배경을 눌러도 닫힘', await page.locator('.drop-overlay').count() === 0);

  await page.setInputFiles('#home-file-input', join(ROOT, 'samples/sample.jpg'));
  await page.waitForSelector('.drop-overlay .drop-panel');
  await page.click('.drop-panel .drop-close');
  await page.waitForTimeout(250);
  check('v1.30.0 — 닫기 버튼으로 닫힘', await page.locator('.drop-overlay').count() === 0);

  await page.setInputFiles('#home-file-input', join(ROOT, 'samples/sample.jpg'));
  await page.waitForSelector('.drop-overlay .drop-panel');
  await page.click('.drop-item:has-text("이미지 편집")');
  await page.waitForTimeout(700);
  check('v1.30.0 — 고른 모듈이 바로 열림', (await page.evaluate(() => location.hash)) === '#/image-editor',
    await page.evaluate(() => location.hash));
  check('v1.30.0 — 넘긴 파일이 열림', await page.locator('#ie-main').isVisible() && await page.locator('#ie-canvas').isVisible());
  check('v1.30.0 — 고른 뒤 패널이 닫힘', await page.locator('.drop-overlay').count() === 0);
  await context.close();
}

/* ====================== 4. 이미지 편집 ====================== */

{
  const { context, page } = await newPage({ width: 1280, height: 900 });
  await page.goto(`${BASE}/index.html#/photo-privacy`, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.goto(`${BASE}/index.html#/photo-privacy`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  check('v1.30.0 — #/photo-privacy 는 이미지 편집으로', (await page.locator('.screen-title h1').textContent()) === '이미지 편집',
    await page.locator('.screen-title h1').textContent());
  check('v1.30.0 — 가리기 탭으로 열림', await page.locator('.ie-tab.is-on[data-tab="mask"]').count() === 1);

  await page.setInputFiles('#ie-input', join(ROOT, 'samples/sample.jpg'));
  await page.waitForTimeout(800);
  check('v1.30.0 — 사진을 열면 편집 화면', await page.locator('#ie-main').isVisible());
  const size = await page.evaluate(() => { const c = document.querySelector('#ie-canvas'); return [c.width, c.height]; });
  check('v1.30.0 — 미리보기 캔버스', size[0] > 100 && size[1] > 100, JSON.stringify(size));

  // 탭 10개(v1.32.0 에서 여백·사진·글자·그리기·스티커로 나뉨)
  const tabNames = await page.locator('.ie-tab').allTextContents();
  check('v1.30.0 — 편집 탭 10개', tabNames.join(',') === '자르기,여백,색감,가리기,콜라주,사진,글자,그리기,스티커,저장', tabNames.join(','));

  // 자르기 — 1:1
  await page.click('.ie-tab[data-tab="crop"]');
  await page.waitForTimeout(200);
  await page.click('.ie-seg-btn:has-text("1:1")');
  await page.waitForTimeout(300);
  const square = await page.evaluate(() => {
    const rect = JSON.parse(JSON.stringify(window.__ieCropRect__ || null));
    const c = document.querySelector('#ie-canvas');
    return { w: c.width, h: c.height, rect };
  });
  check('v1.30.0 — 1:1 자르기(미리보기는 자르기 전 판)', square.w > 0 && square.h > 0);
  await page.click('.ie-tab[data-tab="color"]');
  await page.waitForTimeout(300);
  const cropped = await page.evaluate(() => { const c = document.querySelector('#ie-canvas'); return [c.width, c.height]; });
  check('v1.30.0 — 1:1 결과가 정사각형', Math.abs(cropped[0] - cropped[1]) <= 2, JSON.stringify(cropped));

  // 색감 프리셋 + 슬라이더
  await page.click('.ie-tab[data-tab="color"]');
  await page.click('.ie-seg-btn:has-text("따뜻하게")');
  await page.waitForTimeout(250);
  const colorState = await page.evaluate(() => {
    const range = document.querySelector('.ie-range');
    return { min: range.min, max: range.max, value: range.value };
  });
  check('v1.30.0 — 색감 슬라이더', colorState.min === '50' && Number(colorState.value) > 100, JSON.stringify(colorState));
  const beforeSharpen = await page.evaluate(() => document.querySelector('#ie-canvas').toDataURL().slice(-3000));
  await page.evaluate(() => {
    const range = [...document.querySelectorAll('.ie-range')].find((node) => node.getAttribute('aria-label') === '선명도');
    range.value = '100';
    range.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.waitForTimeout(500);
  const afterSharpen = await page.evaluate(() => document.querySelector('#ie-canvas').toDataURL().slice(-3000));
  check('v1.30.0 — 선명도 슬라이더가 화면에 반영', beforeSharpen !== afterSharpen);

  // 가리기 — 붓으로 그리고 되돌리기 활성화
  await page.click('.ie-tab[data-tab="mask"]');
  await page.waitForTimeout(200);
  const box = await page.locator('#ie-canvas').boundingBox();
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.5, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  check('v1.30.0 — 가리기 뒤 되돌리기 켜짐', await page.locator('#ie-undo').isEnabled());
  check('v1.30.0 — 사진 정보(EXIF) 카드', await page.locator('.ie-card').count() >= 1);
  await page.click('#ie-undo');
  await page.waitForTimeout(200);

  // 콜라주 — 사진 2장 + 9분할
  const collageChooser = page.waitForEvent('filechooser');
  await page.click('#ie-add');
  const collageFiles = await collageChooser;
  await collageFiles.setFiles([join(ROOT, 'samples/sample.jpg'), join(ROOT, 'samples/sample.png')]);
  await page.waitForTimeout(1400);
  check('v1.30.0 — 콜라주 탭으로', await page.locator('.ie-tab.is-on[data-tab="collage"]').count() === 1);
  await page.click('.ie-seg-btn:has-text("9분할")');
  await page.waitForTimeout(400);
  check('v1.30.0 — 9분할 칸 목록 9개', await page.locator('.ie-cell').count() === 9, String(await page.locator('.ie-cell').count()));
  await page.click('.ie-tab[data-tab="color"]');
  await page.waitForTimeout(300);
  const collage = await page.evaluate(() => { const c = document.querySelector('#ie-canvas'); return [c.width, c.height]; });
  check('v1.30.0 — 콜라주 미리보기 정사각', Math.abs(collage[0] - collage[1]) <= 2, JSON.stringify(collage));

  // 글자 (v1.32.0 — 글자 탭으로 분리)
  await page.click('.ie-tab[data-tab="text"]');
  await page.waitForTimeout(200);
  await page.click('.ie-btn:has-text("글자 넣기")');
  await page.waitForTimeout(250);
  check('v1.30.0 — 글자 넣기', await page.locator('.ie-textarea').count() === 1);

  // JPEG 저장
  await page.click('.ie-tab[data-tab="save"]');
  await page.waitForTimeout(200);
  await page.click('.ie-seg-btn:has-text("JPEG")');
  await page.waitForTimeout(150);
  const quality = await page.locator('.ie-range').count();
  check('v1.30.0 — JPEG 화질 슬라이더', quality >= 1);
  const downloadPromise = page.waitForEvent('download', { timeout: 20000 }).catch(() => null);
  await page.click('.ie-save-big');
  const download = await downloadPromise;
  check('v1.30.0 — JPEG 로 저장', !!download && /_collage\.jpg$/.test(download.suggestedFilename()),
    download ? download.suggestedFilename() : 'none');
  await page.waitForTimeout(500);
  check('v1.30.0 — 저장 뒤 촬영 정보 0개 안내', (await page.locator('.ie-verdict').textContent()).includes('촬영 정보'),
    await page.locator('.ie-verdict').textContent());
  check('v1.30.0 — 이미지 편집 가로 넘침 없음', (await overflow(page)) <= 0);
  await context.close();
}

/* ====================== 5. 원형 런처 화면 ====================== */

{
  const { context, page } = await newPage({ width: 380, height: 380 });
  await page.goto(`${BASE}/radial.html`, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.setItem('tip.radialFavorites.v1', JSON.stringify(['timer', 'qr-gen', 'doc-reader', 'pdf-tools', 'md-editor', 'image-editor', 'unit-converter', 'color-tools'])));
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(300);
  check('v1.30.0 — 원형 8조각', await page.locator('.radial-sector').count() === 8, String(await page.locator('.radial-sector').count()));
  const names = await page.locator('.radial-sector text').allTextContents();
  check('v1.30.0 — 즐겨찾기 순서대로 그려짐', names[0] === '타이머' && names[1] === 'QR 생성기', names.slice(0, 3).join(','));
  check('v1.30.0 — 가운데 TIP', (await page.locator('.radial-center-name').textContent()) === 'TIP');

  const first = await page.locator('.radial-sector').first().boundingBox();
  await page.mouse.move(first.x + first.width / 2, first.y + first.height * 0.85);
  await page.waitForTimeout(200);
  check('v1.30.0 — 조각에 올리면 밝아짐', await page.locator('.radial-sector.is-hot').count() === 1);
  check('v1.30.0 — 가운데에 모듈 이름', (await page.locator('.radial-center-name').textContent()) === '타이머',
    await page.locator('.radial-center-name').textContent());

  await page.mouse.click(first.x + first.width / 2, first.y + first.height * 0.85);
  await page.waitForTimeout(300);
  const radialCalls = await page.evaluate(() => window.__TIP_CALLS__);
  check('v1.30.0 — 조각 클릭이 hide_radial → open_tool', radialCalls[0]?.command === 'hide_radial'
    && radialCalls[1]?.command === 'open_tool' && radialCalls[1].args.id === 'timer', JSON.stringify(radialCalls.slice(0, 2)));

  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  check('v1.30.0 — Esc 로 hide_radial', (await page.evaluate(() => window.__TIP_CALLS__.filter((c) => c.command === 'hide_radial').length)) >= 2);

  await page.mouse.move(4, 4);
  await page.waitForTimeout(300);
  check('v1.30.0 — 원 밖으로 나가면 hide_radial', (await page.evaluate(() => window.__TIP_CALLS__.filter((c) => c.command === 'hide_radial').length)) >= 3);
  await context.close();
}

/* ====================== 6. 모바일 영상 편집 ====================== */

{
  // 영상 파일은 웹 모드(파일 고르기)로 넣는다 — Mac 모드는 저장 창을 쓴다.
  const { context, page } = await newPage({ width: 390, height: 844 }, { isMobile: true, hasTouch: true }, { mock: false });
  await page.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
  // 시험용 작은 WebM 을 화면 안에서 만든다.
  const b64 = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 640; canvas.height = 360;
    const g = canvas.getContext('2d');
    const stream = canvas.captureStream(24);
    const rec = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' });
    const chunks = [];
    rec.ondataavailable = (event) => chunks.push(event.data);
    const stopped = new Promise((resolve) => { rec.onstop = resolve; });
    rec.start();
    const start = performance.now();
    await new Promise((resolve) => {
      function frame() {
        const t = (performance.now() - start) / 1000;
        g.fillStyle = `hsl(${Math.round(t * 60)}, 70%, 45%)`;
        g.fillRect(0, 0, 640, 360);
        g.fillStyle = '#fff';
        g.font = 'bold 44px sans-serif';
        g.fillText(`TIP ${t.toFixed(1)}s`, 40, 200);
        if (t < 4) requestAnimationFrame(frame); else resolve();
      }
      frame();
    });
    rec.stop();
    await stopped;
    const buffer = await new Blob(chunks, { type: 'video/webm' }).arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let text = '';
    for (let i = 0; i < bytes.length; i += 1) text += String.fromCharCode(bytes[i]);
    return btoa(text);
  });
  const videoPath = join(ROOT, 'browser', 'v130-sample.webm');
  mkdirSync(join(ROOT, 'browser'), { recursive: true });
  const { writeFileSync } = await import('node:fs');
  writeFileSync(videoPath, Buffer.from(b64, 'base64'));

  await page.goto(`${BASE}/index.html#/video-editor`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);

  check('v1.30.0 — 모바일 하단 1줄 툴바', await page.locator('.ve-mobile-btn').count() === 8, String(await page.locator('.ve-mobile-btn').count()));
  const toolbar = await page.evaluate(() => {
    const bar = document.querySelector('.ve-mobile-tools');
    const style = getComputedStyle(bar);
    return { nowrap: style.flexWrap, scroll: bar.scrollWidth >= bar.clientWidth, bottom: Math.round(bar.getBoundingClientRect().bottom) };
  });
  check('v1.30.0 — 툴바는 줄바꿈 없는 가로 스크롤', toolbar.nowrap === 'nowrap' && toolbar.scroll, JSON.stringify(toolbar));

  await page.locator('.ve-mobile-btn', { hasText: '+ 추가' }).click();
  await page.waitForTimeout(300);
  await page.locator('.ve-btn-primary', { hasText: '영상·이미지 추가' }).click();
  await page.waitForTimeout(200);
  await page.setInputFiles('input[type=file]', videoPath);
  await page.waitForTimeout(1800);
  check('v1.30.0 — 클립이 타임라인에 들어감', await page.locator('.ve-clip').count() === 1);
  check('v1.30.0 — 모바일 타임라인 260px 이상', ((await page.locator('.ve-timeline').boundingBox())?.height || 0) >= 260,
    String((await page.locator('.ve-timeline').boundingBox())?.height));
  check('v1.30.0 — 빈 트랙은 숨김', await page.locator('.ve-track.is-empty').count() >= 1);

  const scrub = page.locator('.ve-scrub-range');
  check('v1.30.0 — 스크러버 재생바', await scrub.count() === 1);
  await scrub.evaluate((node) => { node.value = '1.5'; node.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForTimeout(200);
  check('v1.30.0 — 스크러버로 이동', (await page.evaluate(() => Number(document.querySelector('.ve-playhead').dataset.seconds))) >= 1.4,
    await page.locator('.ve-scrub-time').textContent());
  check('v1.30.0 — 시간코드 표시', (await page.locator('.ve-scrub-time').textContent()).includes('/'), await page.locator('.ve-scrub-time').textContent());

  // 미리보기를 눌러 재생
  const stageBox = await page.locator('.ve-canvas').boundingBox();
  await page.mouse.click(stageBox.x + stageBox.width / 2, stageBox.y + stageBox.height / 2);
  await page.waitForTimeout(900);
  check('v1.30.0 — 미리보기를 누르면 재생', (await page.locator('.ve-play').getAttribute('aria-label')) === '일시정지',
    await page.locator('.ve-play').getAttribute('aria-label'));
  const playingAt = await page.evaluate(() => Number(document.querySelector('.ve-playhead').dataset.seconds));
  await page.waitForTimeout(700);
  const playingNext = await page.evaluate(() => Number(document.querySelector('.ve-playhead').dataset.seconds));
  check('v1.30.0 — 영상 시계를 따라 재생', playingNext > playingAt + 0.3, `${playingAt} → ${playingNext}`);
  await page.locator('.ve-play').click();
  await page.waitForTimeout(200);

  // 하단 시트
  await page.locator('.ve-mobile-btn', { hasText: '자막' }).click();
  await page.waitForTimeout(400);
  check('v1.30.0 — 툴바가 하단 시트를 연다', await page.evaluate(() => document.querySelector('.ve-sheet')?.classList.contains('is-open')));
  check('v1.30.0 — 시트에 자막 패널', (await page.locator('.ve-sheet .ve-tab.is-on').textContent()) === '자막',
    await page.locator('.ve-sheet .ve-tab.is-on').textContent());
  await page.locator('.ve-sheet-close').click();
  await page.waitForTimeout(300);
  check('v1.30.0 — 시트 닫기', !(await page.evaluate(() => document.querySelector('.ve-sheet')?.classList.contains('is-open'))));
  check('v1.30.0 — 영상 편집 가로 넘침 없음', (await overflow(page)) <= 0, String(await overflow(page)));
  await context.close();
}

/* ====================== 7. Rust — 원형 런처 창 ====================== */

{
  const libRs = readFileSync(join(ROOT, 'mac/src-tauri/src/lib.rs'), 'utf8');
  const notchRs = readFileSync(join(ROOT, 'mac/src-tauri/src/notch.rs'), 'utf8');
  const caps = JSON.parse(readFileSync(join(ROOT, 'mac/src-tauri/capabilities/default.json'), 'utf8'));

  check('v1.30.0 — radial 창은 radial.html', /WebviewUrl::App\("radial\.html"\.into\(\)\)/.test(libRs));
  check('v1.30.0 — NSPanel 로 만든다', /pin_radial/.test(notchRs) && /NonactivatingPanel/.test(notchRs));
  check('v1.30.0 — 모든 Space·전체화면 위', /FullScreenAuxiliary/.test(notchRs) && /CanJoinAllSpaces/.test(notchRs));
  check('v1.30.0 — 닫지 않고 hide 만 한다', /CloseRequested \{ api, \.\. \} = event \{[\s\S]{0,200}api\.prevent_close\(\)/.test(libRs)
    && /fn hide_radial\(app: AppHandle\)/.test(libRs));
  check('v1.30.0 — 커서 위치로 창을 놓는다', /fn place_radial_at_cursor/.test(libRs) && /cursor_position\(\)/.test(libRs));
  check('v1.30.0 — 화면 밖으로 나가지 않게 가둔다', /clamp\(fx \+ 6\.0, fx \+ fw - RADIAL_W - 6\.0\)/.test(libRs)
    && /clamp\(6\.0, fh - RADIAL_H - 6\.0\)/.test(libRs));
  check('v1.30.0 — 원 밖으로 나가면 숨김', /RADIAL_RADIUS \+ 8\.0/.test(libRs));
  check('v1.30.0 — 다른 앱을 누르면 숨김', /moved_app/.test(libRs) && /radial_frontmost/.test(libRs));
  check('v1.30.0 — 전용 단축키(기본 ⌃⇧Space)', /DEFAULT_RADIAL_SHORTCUT: &str = "Control\+Shift\+Space"/.test(libRs));
  check('v1.30.0 — capabilities 에 radial 창', caps.windows.includes('radial') && caps.permissions.includes('allow-hide-radial'));
  check('v1.30.0 — open_tool 은 전체화면 위에 뜬다', /order_front_tool\(&win\)/.test(libRs));
}

/* ------------------------------ 결과 ------------------------------ */

const errors = consoleErrors.filter((line) => !/favicon|service worker|ERR_FILE|no sw|play\(\) failed/i.test(line));
check('콘솔 오류 없음', errors.length === 0, errors.slice(0, 3).join(' | '));

await browser.close();
server.close();

const failed = results.filter((item) => !item.ok);
console.log(`\nTIP v1.30.0 E2E — 통과 ${results.length - failed.length} / 실패 ${failed.length}`);
if (failed.length) {
  failed.forEach((item, index) => console.log(`  ${index + 1}. ✗ ${item.name}${item.detail ? ` — ${item.detail}` : ''}`));
  process.exit(1);
}
