#!/usr/bin/env node
/**
 * TIP v1.39.0 — 맥 청소기(mac-cleaner) E2E.
 *
 *   node tools/v1390-e2e.mjs
 *   TIP_PLAYWRIGHT=/path/to/node_modules/playwright TIP_CHROME=/path/to/chrome node tools/v1390-e2e.mjs
 *
 * 확인하는 것 (Rust 스캔·휴지통은 흉내 낸다 — 실제 파일 시스템은 macOS 실기에서만 확인 가능)
 *  A. 웹(PWA)에서는 Mac 전용 모듈이 홈에 나오지 않는다.
 *  B. 캐시·설치파일 탭 — 그룹, 실행 중인 브라우저 행이 체크 불가(보호), 선택·모두 선택,
 *     인라인 확인(ESC 취소 → 다시 확인 → 실행), cleaner_trash 로 넘어간 경로, 옮긴 뒤 목록에서 사라짐.
 *  C. 앱 완전 삭제 — 잔여물 펼치기, 앱을 고르면 잔여물까지 선택, 앱과 잔여물이 함께 휴지통으로.
 *  D. 용량 분석 — 막대, 폴더 눌러 들어가기(cleaner_scan path), 위 폴더로, 파일은 안내만.
 *  E. 빌드 찌꺼기 — 최근 7일 프로젝트가 보호되어 모두 선택에서 빠진다.
 *  F. 라이트/다크 1180×800, 390×844 가로 넘침 0, 노치 인라인(616×522) 가로 넘침 0.
 *  G. 실패 응답(blocked)이 화면에 사유로 남는다.
 *  H. 콘솔 오류 0 · 404 없음.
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

const HOME = '/Users/leo';
const GB = 1_000_000_000;
const MB = 1_000_000;

const CACHES = {
  area: 'caches', root: HOME,
  items: [
    { path: `${HOME}/Library/Caches/com.google.Chrome`, name: 'com.google.Chrome', bytes: 880 * MB, files: 2400, kind: 'cache', group: '브라우저 캐시', detail: '', protected: false, protectReason: '', trashable: true, modified: 1764500000, children: [] },
    { path: `${HOME}/Downloads/Xcode_15.dmg`, name: 'Xcode_15.dmg', bytes: 3.2 * GB, files: 1, kind: 'installer', group: '설치파일', detail: '30일 전에 받은 설치파일', protected: false, protectReason: '', trashable: true, modified: 1760000000, children: [] },
    { path: `${HOME}/Library/Caches/com.apple.Safari`, name: 'com.apple.Safari', bytes: 640 * MB, files: 1200, kind: 'cache', group: '브라우저 캐시', detail: '', protected: true, protectReason: 'Safari 실행 중이라 남겨 둡니다', trashable: true, modified: 1764500000, children: [] },
    { path: `${HOME}/Library/Logs/DiagnosticReports`, name: 'DiagnosticReports', bytes: 12 * MB, files: 63, kind: 'log', group: '로그', detail: '', protected: false, protectReason: '', trashable: true, modified: 1764400000, children: [] },
  ],
  bytes: 4_732 * MB, selectableBytes: 4_092 * MB, protectedBytes: 640 * MB, itemCount: 4,
  running: ['Safari'], warnings: [], elapsedMs: 42, truncated: false,
};

const APPS = {
  area: 'apps', root: '/Applications',
  items: [
    {
      path: '/Applications/Xcode.app', name: 'Xcode', bytes: 12 * GB, files: 82000, kind: 'app', group: '응용 프로그램',
      detail: 'com.apple.dt.Xcode · 잔여물 1곳 5.0 GB', protected: true, protectReason: '지금 실행 중이라 지울 수 없습니다',
      trashable: true, modified: 1764500000,
      children: [
        { path: `${HOME}/Library/Application Support/Xcode`, name: 'Xcode', bytes: 5 * GB, files: 4100, kind: 'leftover', group: 'Application Support', detail: 'Application Support', protected: true, protectReason: '앱이 실행 중이라 남겨 둡니다', trashable: true, modified: 1764500000, children: [] },
      ],
    },
    {
      path: '/Applications/Slack.app', name: 'Slack', bytes: 420 * MB, files: 3200, kind: 'app', group: '응용 프로그램',
      detail: 'com.tinyspeck.slackmacgap · 잔여물 2곳 220 MB', protected: false, protectReason: '',
      trashable: true, modified: 1764000000,
      children: [
        { path: `${HOME}/Library/Application Support/Slack`, name: 'Slack', bytes: 180 * MB, files: 900, kind: 'leftover', group: 'Application Support', detail: 'Application Support', protected: false, protectReason: '', trashable: true, modified: 1764000000, children: [] },
        { path: `${HOME}/Library/Caches/com.tinyspeck.slackmacgap`, name: 'com.tinyspeck.slackmacgap', bytes: 40 * MB, files: 120, kind: 'leftover', group: 'Caches', detail: 'Caches', protected: false, protectReason: '', trashable: true, modified: 1764000000, children: [] },
      ],
    },
  ],
  bytes: 17_640 * MB, selectableBytes: 640 * MB, protectedBytes: 17_000 * MB, itemCount: 2,
  running: ['Xcode'], warnings: [], elapsedMs: 88, truncated: false,
};

const DISK_HOME = {
  area: 'disk', root: HOME,
  items: [
    { path: `${HOME}/Library`, name: 'Library', bytes: 48 * GB, files: 210000, kind: 'folder', group: '폴더', detail: '', protected: false, protectReason: '', trashable: false, modified: 1764500000, children: [] },
    { path: `${HOME}/Downloads`, name: 'Downloads', bytes: 12 * GB, files: 540, kind: 'folder', group: '폴더', detail: '', protected: false, protectReason: '', trashable: false, modified: 1764500000, children: [] },
    { path: `${HOME}/Movies`, name: 'Movies', bytes: 8 * GB, files: 120, kind: 'folder', group: '폴더', detail: '', protected: false, protectReason: '', trashable: false, modified: 1763000000, children: [] },
    { path: `${HOME}/tip`, name: 'tip', bytes: 3 * GB, files: 42000, kind: 'folder', group: '폴더', detail: '', protected: false, protectReason: '', trashable: false, modified: 1764500000, children: [] },
    { path: `${HOME}/note.txt`, name: 'note.txt', bytes: 2400, files: 1, kind: 'file', group: '파일', detail: '', protected: false, protectReason: '', trashable: false, modified: 1764500000, children: [] },
  ],
  bytes: 71 * GB, selectableBytes: 0, protectedBytes: 0, itemCount: 5,
  running: [], warnings: ['Downloads 폴더를 읽지 못했습니다(폴더 접근 권한)'], elapsedMs: 610, truncated: false,
};

const DISK_LIBRARY = {
  area: 'disk', root: `${HOME}/Library`,
  items: [
    { path: `${HOME}/Library/Caches`, name: 'Caches', bytes: 20 * GB, files: 120000, kind: 'folder', group: '폴더', detail: '', protected: false, protectReason: '', trashable: false, modified: 1764500000, children: [] },
    { path: `${HOME}/Library/Application Support`, name: 'Application Support', bytes: 18 * GB, files: 60000, kind: 'folder', group: '폴더', detail: '', protected: false, protectReason: '', trashable: false, modified: 1764500000, children: [] },
    { path: `${HOME}/Library/Containers`, name: 'Containers', bytes: 10 * GB, files: 30000, kind: 'folder', group: '폴더', detail: '', protected: false, protectReason: '', trashable: false, modified: 1764500000, children: [] },
  ],
  bytes: 48 * GB, selectableBytes: 0, protectedBytes: 0, itemCount: 3,
  running: [], warnings: [], elapsedMs: 240, truncated: false,
};

const BUILD = {
  area: 'build', root: HOME,
  items: [
    { path: `${HOME}/Library/Developer/Xcode/DerivedData/TIP-abc`, name: 'TIP-abc', bytes: 4.2 * GB, files: 18000, kind: 'build', group: 'Xcode DerivedData', detail: 'Xcode 빌드 캐시', protected: false, protectReason: '', trashable: true, modified: 1763000000, children: [] },
    { path: `${HOME}/tip/mac/node_modules`, name: 'node_modules', bytes: 800 * MB, files: 22000, kind: 'build', group: '프로젝트 빌드 폴더', detail: 'mac', protected: false, protectReason: '', trashable: true, modified: 1764000000, children: [] },
    { path: `${HOME}/newapp/.next`, name: '.next', bytes: 120 * MB, files: 900, kind: 'build', group: '프로젝트 빌드 폴더', detail: 'newapp', protected: true, protectReason: '최근 7일 안에 고친 프로젝트라 남겨 둡니다', trashable: true, modified: 1764500000, children: [] },
  ],
  bytes: 5_120 * MB, selectableBytes: 5_000 * MB, protectedBytes: 120 * MB, itemCount: 3,
  running: [], warnings: [], elapsedMs: 150, truncated: false,
};

const MOCK = `(() => {
  const calls = [];
  window.__TIP_CALLS__ = calls;
  window.__CONFIRMS__ = 0;
  window.confirm = () => { window.__CONFIRMS__ += 1; return true; };
  window.alert = () => { window.__CONFIRMS__ += 1; };
  window.prompt = () => { window.__CONFIRMS__ += 1; return ''; };
  window.__TRASH_MODE__ = 'ok';
  const SCANS = ${JSON.stringify({ caches: CACHES, apps: APPS, disk: DISK_HOME, 'disk:/Users/leo/Library': DISK_LIBRARY, build: BUILD })};
  const listeners = {};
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
        if (command === 'cleaner_scan') {
          const key = a.area === 'disk' && a.path ? 'disk:' + a.path : a.area;
          const data = SCANS[key] || SCANS[a.area];
          return Promise.resolve(data ? JSON.parse(JSON.stringify(data)) : null);
        }
        if (command === 'cleaner_trash') {
          const paths = a.paths || [];
          if (window.__TRASH_MODE__ === 'blocked') {
            return Promise.resolve({
              moved: paths.slice(0, 1),
              failed: [],
              blocked: paths.slice(1).map((path) => ({ path, reason: '이번 검사 목록에 없던 경로입니다' })),
            });
          }
          return Promise.resolve({ moved: paths.slice(), failed: [], blocked: [] });
        }
        if (command === 'get_autostart') return Promise.resolve(false);
        if (command === 'check_app_update') return Promise.resolve({ available: false, current: '1.39.0', message: '최신 버전입니다' });
        if (command === 'accessibility_trusted') return Promise.resolve(true);
        if (command === 'notch_cursor_inside') return Promise.resolve(true);
        if (command === 'notch_metrics') return Promise.resolve({ hasNotch: true, notchWidth: 180, notchHeight: 32, screenWidth: 1440, screenHeight: 900 });
        if (command === 'privacy_status') return Promise.resolve({ automation: 'granted', calendars: 'granted', camera: 'granted' });
        if (command === 'voice_mic_status') return Promise.resolve({ status: 'authorized', label: '마이크 허용됨' });
        if (command === 'calendar_list') return Promise.resolve([]);
        if (command === 'calendar_events' || command === 'calendar_today') return Promise.resolve([]);
        if (command === 'clipboard_list' || command === 'shelf_list' || command === 'voice_list' || command === 'menubar_refresh') return Promise.resolve([]);
        return Promise.resolve(null);
      },
      convertFileSrc(path) { return String(path); },
    },
    event: {
      listen(name, handler) { (listeners[name] = listeners[name] || []).push(handler); return Promise.resolve(() => {}); },
      emit() { return Promise.resolve(); },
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
const badResponses = [];

async function newPage(viewport, { tauri = true, scheme = 'light' } = {}) {
  const context = await browser.newContext({ viewport, locale: 'ko-KR', colorScheme: scheme, deviceScaleFactor: 1 });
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

const callsOf = (page, command) => page.evaluate((cmd) => (window.__TIP_CALLS__ || []).filter((entry) => entry.command === cmd), command);
const lastCall = async (page, command) => {
  const list = await callsOf(page, command);
  return list.length ? list[list.length - 1] : null;
};

async function openCleaner(page) {
  await page.goto(`${BASE}/index.html#/mac-cleaner`);
  await page.waitForSelector('.mc', { timeout: 5000 });
  await page.waitForSelector('#mc-list-caches .mc-row', { timeout: 5000 });
}

/* ------------------------- A. 웹에서는 숨김 ------------------------- */

{
  const { context, page } = await newPage({ width: 1180, height: 800 }, { tauri: false });
  await page.goto(`${BASE}/index.html`);
  await page.waitForTimeout(500);
  const cards = await page.locator('.module-card[data-module="mac-cleaner"]').count();
  const names = await page.locator('.module-card .module-name').allTextContents();
  check('A — 웹(PWA)에는 맥 청소기 카드가 없다', cards === 0 && !names.includes('맥 청소기'), String(cards));
  await context.close();
}

/* ------------------- B. 캐시·설치파일 탭 ------------------- */

{
  const { context, page } = await newPage({ width: 1180, height: 800 });
  await openCleaner(page);

  const tabs = await page.locator('.mc-tab').allTextContents();
  check('B1 — 탭 네 개가 확정 순서대로',
    tabs.length === 4 && tabs[0] === '캐시·설치파일' && tabs[1] === '앱 완전 삭제' && tabs[2] === '용량 분석' && tabs[3] === '빌드 찌꺼기',
    tabs.join(' / '));
  check('B1 — 첫 탭이 선택되어 있다',
    (await page.locator('.mc-tab[aria-selected="true"]').innerText()) === '캐시·설치파일');
  check('B2 — 캐시 스캔을 부른다', (await callsOf(page, 'cleaner_scan')).some((call) => call.args.area === 'caches'));

  const groups = await page.locator('#mc-list-caches .mc-group-title').allTextContents();
  check('B3 — 그룹(브라우저 캐시·설치파일·로그)으로 묶는다',
    groups.includes('브라우저 캐시') && groups.includes('설치파일') && groups.includes('로그'), groups.join(' / '));
  const safari = page.locator(`#mc-list-caches .mc-row[data-path="${HOME}/Library/Caches/com.apple.Safari"]`);
  check('B4 — 실행 중인 Safari 캐시는 체크할 수 없다', await safari.locator('.mc-check').isDisabled());
  check('B4 — 보호 사유가 줄에 적힌다', /Safari 실행 중/.test(await safari.innerText()), (await safari.innerText()).slice(0, 60));

  await page.locator(`#mc-list-caches .mc-row[data-path="${HOME}/Library/Caches/com.google.Chrome"] .mc-check`).check();
  await page.waitForTimeout(120);
  const sumOne = await page.locator('#mc-act-caches .mc-action-sum').innerText();
  check('B5 — 하나 고르면 선택 수·용량이 나온다', /선택한 1곳/.test(sumOne) && /880/.test(sumOne), sumOne);

  await page.locator('#mc-tools-caches button', { hasText: '모두 선택' }).click();
  await page.waitForTimeout(150);
  const sumAll = await page.locator('#mc-act-caches .mc-action-sum').innerText();
  check('B6 — 모두 선택은 보호 항목을 빼고 3곳', /선택한 3곳/.test(sumAll), sumAll);
  check('B6 — 보호된 Safari 는 여전히 꺼져 있다',
    !(await safari.locator('.mc-check').isChecked()));

  await page.locator('#mc-act-caches button', { hasText: '휴지통으로 옮기기' }).click();
  await page.waitForTimeout(150);
  check('B7 — 인라인 확인 줄이 열린다', await page.locator('#mc-act-caches .mc-confirm').isVisible());
  check('B7 — 브라우저 기본 확인창을 쓰지 않는다', (await page.evaluate(() => window.__CONFIRMS__)) === 0);
  check('B7 — 확인 줄에 영구 삭제가 아니라고 적는다', /영구 삭제하지 않/.test(await page.locator('#mc-act-caches .mc-confirm').innerText()));
  await page.screenshot({ path: join(SHOTS, 'v1390-cleaner-confirm.png') });

  await page.keyboard.press('Escape');
  await page.waitForTimeout(120);
  check('B8 — ESC 로 확인을 취소하면 실행 전으로 돌아온다',
    (await page.locator('#mc-act-caches .mc-confirm').count()) === 0
    && (await callsOf(page, 'cleaner_trash')).length === 0);

  await page.locator('#mc-act-caches button', { hasText: '휴지통으로 옮기기' }).click();
  await page.waitForTimeout(120);
  await page.locator('#mc-act-caches .mc-confirm button', { hasText: '휴지통으로 옮기기' }).click();
  await page.waitForTimeout(350);
  const trash = await lastCall(page, 'cleaner_trash');
  const sent = (trash?.args?.paths || []).slice().sort();
  const expected = [
    `${HOME}/Downloads/Xcode_15.dmg`,
    `${HOME}/Library/Caches/com.google.Chrome`,
    `${HOME}/Library/Logs/DiagnosticReports`,
  ].sort();
  check('B9 — 고른 3곳만 cleaner_trash 로 간다', JSON.stringify(sent) === JSON.stringify(expected), sent.join(', '));
  const rowsAfter = await page.locator('#mc-list-caches .mc-row').count();
  check('B9 — 옮긴 항목이 목록에서 사라진다(보호 1개만 남음)', rowsAfter === 1, String(rowsAfter));
  check('B9 — 옮긴 결과를 화면에 남긴다', /휴지통으로 옮겼습니다/.test(await page.locator('#mc-note-caches').innerText()), await page.locator('#mc-note-caches').innerText());

  await page.screenshot({ path: join(SHOTS, 'v1390-cleaner-caches-light.png') });

  // 다크 모드
  await page.evaluate(() => localStorage.setItem('tip.theme', 'dark'));
  await page.reload();
  await page.waitForSelector('#mc-list-caches .mc-row');
  await page.waitForTimeout(250);
  const bg = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg').trim());
  check('B10 — 다크 모드에서도 같은 화면', bg === '#0D0D10', bg);
  await page.screenshot({ path: join(SHOTS, 'v1390-cleaner-caches-dark.png') });
  await context.close();
}

/* ------------------- C. 앱 완전 삭제 탭 ------------------- */

{
  const { context, page } = await newPage({ width: 1180, height: 800 });
  await openCleaner(page);
  await page.locator('.mc-tab', { hasText: '앱 완전 삭제' }).click();
  await page.waitForSelector('#mc-list-apps .mc-row');
  check('C1 — 앱 탭이 apps 를 스캔', (await lastCall(page, 'cleaner_scan')).args.area === 'apps');

  const xcode = page.locator('#mc-list-apps .mc-row[data-path="/Applications/Xcode.app"]');
  check('C2 — 실행 중인 앱은 체크할 수 없다', await xcode.locator('.mc-check').isDisabled());
  check('C2 — 실행 중 사유를 적는다', /실행 중이라 지울 수 없습니다/.test(await xcode.innerText()), (await xcode.innerText()).slice(0, 50));

  const slack = page.locator('#mc-list-apps .mc-item[data-item="/Applications/Slack.app"]');
  check('C3 — 잔여물 수가 보인다', /잔여물 2곳/.test(await slack.innerText()), (await slack.innerText()).slice(0, 80));
  await slack.locator('.mc-more').click();
  await page.waitForTimeout(120);
  const kids = await slack.locator('.mc-children .mc-row').count();
  check('C3 — 펼치면 잔여물 2곳이 보인다', kids === 2, String(kids));
  check('C3 — 잔여물은 Application Support·Caches 로 표시',
    /Application Support/.test(await slack.locator('.mc-children').innerText())
    && /Caches/.test(await slack.locator('.mc-children').innerText()));

  await slack.locator('.mc-check').first().check();
  await page.waitForTimeout(120);
  check('C4 — 앱을 고르면 잔여물도 함께 선택된다',
    (await slack.locator('.mc-children .mc-check:checked').count()) === 2
    && /선택한 3개/.test(await page.locator('#mc-act-apps .mc-action-sum').innerText()),
    await page.locator('#mc-act-apps .mc-action-sum').innerText());

  await page.locator('#mc-act-apps button', { hasText: '휴지통으로 옮기기' }).click();
  await page.waitForTimeout(120);
  await page.locator('#mc-act-apps .mc-confirm button', { hasText: '휴지통으로 옮기기' }).click();
  await page.waitForTimeout(350);
  const trash = await lastCall(page, 'cleaner_trash');
  const sent = (trash?.args?.paths || []).slice().sort();
  const expected = [
    '/Applications/Slack.app',
    `${HOME}/Library/Application Support/Slack`,
    `${HOME}/Library/Caches/com.tinyspeck.slackmacgap`,
  ].sort();
  check('C5 — 앱과 잔여물을 한 번에 보낸다', JSON.stringify(sent) === JSON.stringify(expected), sent.join(', '));
  check('C5 — 실행 중 Xcode 는 목록에 남는다', await page.locator('#mc-list-apps .mc-row[data-path="/Applications/Xcode.app"]').count() === 1);
  await page.screenshot({ path: join(SHOTS, 'v1390-cleaner-apps.png') });
  await context.close();
}

/* ------------------- D. 용량 분석 탭 ------------------- */

{
  const { context, page } = await newPage({ width: 1180, height: 800 });
  await openCleaner(page);
  await page.locator('.mc-tab', { hasText: '용량 분석' }).click();
  await page.waitForSelector('#mc-list-disk .mc-bar-row');
  const bars = await page.locator('#mc-list-disk .mc-bar-row').count();
  check('D1 — 홈 바로 아래 5개를 막대로', bars === 5, String(bars));
  const width = await page.locator('#mc-list-disk .mc-bar-row').first().locator('.mc-bar-fill').evaluate((node) => node.style.width);
  check('D1 — 큰 폴더일수록 막대가 길다', parseFloat(width) > 50, width);
  check('D1 — 보기만 한다는 안내', /보기만 합니다/.test(await page.locator('#mc-note-disk').innerText()));
  check('D1 — 권한 경고를 함께 보여 준다', /Downloads 폴더를 읽지 못했습니다/.test(await page.locator('#mc-note-disk').innerText()));

  await page.locator(`#mc-list-disk .mc-bar-row[aria-label^="Library"]`).click();
  await page.waitForTimeout(350);
  const drilled = await lastCall(page, 'cleaner_scan');
  check('D2 — 폴더를 누르면 그 경로로 다시 잰다', drilled.args.area === 'disk' && drilled.args.path === `${HOME}/Library`, JSON.stringify(drilled.args));
  check('D2 — 안으로 들어가면 항목이 바뀐다', (await page.locator('#mc-list-disk .mc-bar-row').count()) === 3);
  check('D2 — 지금 위치를 홈 기준으로 보여 준다', /홈\/Library/.test(await page.locator('#mc-tools-disk').innerText()), await page.locator('#mc-tools-disk').innerText());

  await page.locator('#mc-tools-disk button', { hasText: '위 폴더로' }).click();
  await page.waitForTimeout(350);
  check('D3 — 위 폴더로 돌아오면 홈', (await lastCall(page, 'cleaner_scan')).args.path === undefined
    || (await lastCall(page, 'cleaner_scan')).args.path === null);
  check('D3 — 홈에서는 위 폴더로가 꺼진다', await page.locator('#mc-tools-disk button', { hasText: '위 폴더로' }).isDisabled());

  await page.locator(`#mc-list-disk .mc-bar-row[aria-label^="note.txt"]`).click();
  await page.waitForTimeout(200);
  check('D4 — 파일을 누르면 들어가지 않고 알려 준다', /파일입니다/.test(await page.locator('#toast').innerText()));
  check('D4 — 파일을 눌러도 스캔을 다시 부르지 않는다', (await lastCall(page, 'cleaner_scan')).args.area === 'disk');
  await page.screenshot({ path: join(SHOTS, 'v1390-cleaner-disk.png') });
  await context.close();
}

/* ------------------- E. 빌드 찌꺼기 탭 ------------------- */

{
  const { context, page } = await newPage({ width: 1180, height: 800 });
  await openCleaner(page);
  await page.locator('.mc-tab', { hasText: '빌드 찌꺼기' }).click();
  await page.waitForSelector('#mc-list-build .mc-row');
  const groups = await page.locator('#mc-list-build .mc-group-title').allTextContents();
  check('E1 — DerivedData 와 프로젝트 폴더로 나뉜다',
    groups.includes('Xcode DerivedData') && groups.includes('프로젝트 빌드 폴더'), groups.join(' / '));
  const next = page.locator(`#mc-list-build .mc-row[data-path="${HOME}/newapp/.next"]`);
  check('E2 — 최근 7일 프로젝트는 보호(체크 불가)', await next.locator('.mc-check').isDisabled());
  check('E2 — 보호 사유가 적힌다', /최근 7일 안에 고친 프로젝트/.test(await next.innerText()), (await next.innerText()).slice(0, 60));
  await page.locator('#mc-tools-build button', { hasText: '모두 선택' }).click();
  await page.waitForTimeout(120);
  check('E3 — 모두 선택에서 보호 항목이 빠진다', /선택한 2곳/.test(await page.locator('#mc-act-build .mc-action-sum').innerText()), await page.locator('#mc-act-build .mc-action-sum').innerText());
  await page.screenshot({ path: join(SHOTS, 'v1390-cleaner-build.png') });
  await context.close();
}

/* ------------------- F. 390px · 노치 인라인 ------------------- */

{
  const { context, page } = await newPage({ width: 390, height: 844 });
  await openCleaner(page);
  await page.waitForTimeout(200);
  const overflow = await page.evaluate(() => {
    const wide = [];
    document.querySelectorAll('body *').forEach((node) => {
      const box = node.getBoundingClientRect();
      if (node.scrollWidth > node.clientWidth + 1) {
        wide.push(`${node.tagName}.${String(node.className)} sw=${node.scrollWidth} cw=${node.clientWidth} r=${Math.round(box.right)}`);
      }
    });
    return { doc: document.documentElement.scrollWidth, win: window.innerWidth, wide: wide.slice(0, 6) };
  });
  check('F1 — 390px 가로 넘침 없음', overflow.doc <= overflow.win, JSON.stringify(overflow));
  const tabBox = await page.locator('.mc-tabs').boundingBox();
  check('F1 — 탭 줄은 한 줄(가로 스크롤)', tabBox.height < 60, String(Math.round(tabBox.height)));
  await page.screenshot({ path: join(SHOTS, 'v1390-cleaner-390.png') });
  await context.close();
}

{
  const { context, page } = await newPage({ width: 616, height: 522 });
  await page.goto(`${BASE}/index.html?module=mac-cleaner&embed=notch`);
  await page.waitForSelector('.mc', { timeout: 5000 });
  await page.waitForSelector('#mc-list-caches .mc-row', { timeout: 5000 });
  await page.waitForTimeout(300);
  const embed = await page.evaluate(() => document.documentElement.getAttribute('data-embed'));
  check('F2 — 노치 인라인(embed=notch)에서 모듈이 그려진다', embed === 'notch');
  const overflow = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, win: window.innerWidth }));
  check('F2 — 노치 인라인 가로 넘침 없음', overflow.doc <= overflow.win, JSON.stringify(overflow));
  const topbar = await page.locator('.topbar').evaluate((node) => getComputedStyle(node).display).catch(() => 'none');
  check('F2 — 인라인에서는 상단 바를 숨긴다', topbar === 'none', topbar);
  await page.screenshot({ path: join(SHOTS, 'v1390-cleaner-notch.png') });
  await context.close();
}

/* ------------------- G. 휴지통 거부 응답 ------------------- */

{
  const { context, page } = await newPage({ width: 1180, height: 800 });
  await openCleaner(page);
  await page.evaluate(() => { window.__TRASH_MODE__ = 'blocked'; });
  await page.locator('#mc-tools-caches button', { hasText: '모두 선택' }).click();
  await page.waitForTimeout(120);
  await page.locator('#mc-act-caches button', { hasText: '휴지통으로 옮기기' }).click();
  await page.waitForTimeout(100);
  await page.locator('#mc-act-caches .mc-confirm button', { hasText: '휴지통으로 옮기기' }).click();
  await page.waitForTimeout(300);
  const note = await page.locator('#mc-note-caches').innerText();
  check('G1 — 거부된 항목의 사유를 화면에 남긴다', /옮기지 못했습니다/.test(note) && /이번 검사 목록에 없던 경로/.test(note), note);
  await context.close();
}

check('H — 콘솔 오류 0건', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));
check('H — 404 없음', badResponses.length === 0, badResponses.slice(0, 3).map((entry) => entry.url).join(' | '));

await browser.close();
server.close();

const failed = results.filter((entry) => !entry.ok);
console.log(`\nTIP v1.39.0 맥 청소기 E2E — 통과 ${results.length - failed.length} / 실패 ${failed.length}`);
if (failed.length) {
  failed.forEach((entry) => console.log(`  ✗ ${entry.name} ${entry.detail || ''}`));
  process.exit(1);
}
