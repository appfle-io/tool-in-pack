#!/usr/bin/env node
/**
 * TIP v1.41.0 · 물방울 UI(엣지 독 + 노치 물방울) 전수 검사 — 실제 브라우저로 그려 보며 확인한다.
 *
 *   node tools/v1410-e2e.mjs
 *   node tools/v1410-e2e.mjs --shots /경로/스크린샷     # 화면을 PNG 로 남긴다
 *   TIP_CHROME=/path/to/chrome node tools/v1410-e2e.mjs  # 직접 고른 브라우저
 *
 * 보는 것
 *   1. 도형 계산(js/bubble-geom.js) — 한 붓 패스가 닫히고, 좌우가 정확히 거울이며, NaN 이 없다.
 *   2. 엣지 독(edge-dock.html) — 링 4개·값 표시, 호버로 카드 열림, 고정(📌), 좌/우 전환,
 *      창 크기 통보(edge_dock_resize) 값, ESC 닫기.
 *   3. 노치 물방울(notch.html) — 아이콘 줄, 아이콘을 누르면 판이 줄고 카드가 아래에 붙으며
 *      도형 패스가 그려지고 창 높이(notch_resize)가 카드만큼 커진다. ESC 는 카드만 닫는다.
 *   4. 회귀 — v1.38.0 인라인 모듈 판·v1.38.1 자동 접힘 잠금 코드가 그대로인지(정적 검사).
 *
 * macOS 실기(실제 베젤 호버·NSPanel 투명도·포커스)는 여기서 확인할 수 없다 — 보고서에 따로 적는다.
 */

import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, mkdirSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { extname, join, dirname, normalize } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let chromium;
for (const candidate of ['playwright', process.env.TIP_PLAYWRIGHT || ''].filter(Boolean)) {
  try { ({ chromium } = require(candidate)); break; } catch { /* 다음 후보 */ }
}
if (!chromium) {
  console.error('playwright 를 찾지 못했습니다 — `npm i -D playwright` 뒤 다시 실행하거나 TIP_PLAYWRIGHT=/path/to/playwright 로 경로를 주세요.');
  process.exit(2);
}

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const SHOTS = argv.includes('--shots') ? argv[argv.indexOf('--shots') + 1] : '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

const server = createServer((request, response) => {
  let path = normalize(join(ROOT, decodeURIComponent(request.url.split('?')[0])));
  if (!path.startsWith(ROOT) || !existsSync(path)) {
    response.writeHead(404);
    response.end('not found');
    return;
  }
  if (statSync(path).isDirectory()) path = join(path, 'index.html');
  response.writeHead(200, { 'content-type': MIME[extname(path)] || 'application/octet-stream' });
  response.end(readFileSync(path));
});
await new Promise((resolve) => server.listen(8231, resolve));
const BASE = 'http://127.0.0.1:8231';

const fails = [];
const passes = [];
function check(name, ok, detail = '') {
  if (ok) passes.push(name);
  else fails.push(`${name}${detail ? ` — ${detail}` : ''}`);
}

/* ---------------------------------- 도형 ---------------------------------- */

const geom = await import(await loadModule('js/bubble-geom.js'));

/** 저장소의 .js 모듈을 ES 모듈로 읽는다 — package.json 에 type=module 이 없어 .mjs 사본으로 넣는다. */
async function loadModule(relative) {
  const dir = mkdtempSync(join(tmpdir(), 'tip-v1410-'));
  const copy = join(dir, 'geom.mjs');
  writeFileSync(copy, readFileSync(join(ROOT, relative)));
  return pathToFileURL(copy).href;
}

/** 패스 문자열 → [{cmd, args}] */
function parsePath(d) {
  return String(d).trim().split(/\s+(?=[MLAZ])/).map((chunk) => {
    const [cmd, ...rest] = chunk.trim().split(/\s+/);
    return { cmd, args: rest.map(Number) };
  });
}

/** 패스에서 좌표 쌍만 — M/L 끝점, A 끝점. */
function points(d) {
  const out = [];
  for (const { cmd, args } of parsePath(d)) {
    if (cmd === 'M' || cmd === 'L') out.push([args[0], args[1]]);
    else if (cmd === 'A') out.push([args[5], args[6]]);
  }
  return out;
}

const SPEC = {
  width: 364, height: 360, stripW: 72, stripH: 340, bubbleW: 292, bubbleH: 168, fillet: 18, radius: 18,
};
const right = geom.dockBubblePath({ ...SPEC, side: 'right' });
const left = geom.dockBubblePath({ ...SPEC, side: 'left' });

check('엣지 독 패스가 그려진다', right.startsWith('M ') && left.startsWith('M '), right.slice(0, 24));
check('패스가 닫힌다(Z)', /Z$/.test(right) && /Z$/.test(left));
check('패스에 NaN·Infinity 없음', !/NaN|Infinity/.test(right) && !/NaN|Infinity/.test(left));
check('패스에 필렛 호 4개(위·아래 × 좌·우)', (right.match(/A /g) || []).length === 6,
  String((right.match(/A /g) || []).length));

const rightPoints = points(right);
const leftPoints = points(left);
check('좌우 패스의 점 개수가 같다', rightPoints.length === leftPoints.length,
  `${rightPoints.length}/${leftPoints.length}`);
const mirrorOk = rightPoints.length === leftPoints.length && rightPoints.every(([x, y], index) => {
  const [lx, ly] = leftPoints[index];
  return Math.abs((SPEC.width - x) - lx) < 0.02 && Math.abs(y - ly) < 0.02;
});
check('좌우 패스가 정확한 거울(창 너비 x → W-x)', mirrorOk);
const sweeps = (d) => parsePath(d).filter((c) => c.cmd === 'A').map((c) => c.args[4]);
const rightSweep = sweeps(right);
const leftSweep = sweeps(left);
check('거울에서 호 진행 방향(sweep)이 뒤집힌다',
  rightSweep.length === leftSweep.length && rightSweep.every((v, i) => v + leftSweep[i] === 1),
  `${rightSweep.join('')} / ${leftSweep.join('')}`);

// 필렛이 없으면(자리가 모자라면) 곧은 이음매로 물러선다 — 깨진 도형을 내지 않는다.
const tight = geom.dockBubblePath({ ...SPEC, bubbleH: 340, fillet: 40 });
check('필렛 자리가 모자라면 곧은 이음매로 물러선다', tight.includes('M ') && !/NaN/.test(tight));
check('크기가 0이면 빈 문자열', geom.dockBubblePath({ width: 0, height: 0, stripW: 0, bubbleW: 0, bubbleH: 0 }) === '');

const island = geom.islandBubblePath({ width: 640, bubbleX: 180, bubbleW: 320, bubbleH: 190, fillet: 18, radius: 16 });
check('노치 물방울 패스가 그려진다', island.startsWith('M ') && /Z$/.test(island) && !/NaN/.test(island));
check('노치 물방울은 필렛 2개 + 둥근 모서리 2개', (island.match(/A /g) || []).length === 4,
  String((island.match(/A /g) || []).length));
const islandPoints = points(island);
check('노치 물방울의 첫 점은 판 아래 모서리 위(y=0)', Math.abs(islandPoints[0][1]) < 0.01, String(islandPoints[0][1]));
check('노치 물방울이 창 밖으로 나가지 않는다',
  islandPoints.every(([x]) => x >= -0.01 && x <= 640.01), JSON.stringify(islandPoints.slice(0, 3)));

/* ---------------------------------- 브라우저 ---------------------------------- */

const browser = await chromium.launch({
  ...(process.env.TIP_CHROME ? { executablePath: process.env.TIP_CHROME } : {}),
  ...(process.env.TIP_LIBS ? { env: { ...process.env, LD_LIBRARY_PATH: process.env.TIP_LIBS } } : {}),
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
});

/** Mac 앱 흉내 — invoke 는 커맨드별 가짜 값, event 는 들은 핸들러를 남긴다. */
const MOCK = `
(() => {
  const calls = [];
  window.__TIP_CALLS__ = calls;
  window.__TIP_LISTENERS__ = {};
  const answers = {
    notch_metrics: { hasNotch: true, notchWidth: 200, notchHeight: 32, screenWidth: 1512, screenHeight: 982 },
    sysmon_snapshot: {
      cpuPercent: 26, cpuCount: 8, loadText: '부하 1.84 1.72 1.61',
      ramUsed: 10.9 * 1024 ** 3, ramTotal: 16 * 1024 ** 3, ramPercent: 68,
      diskUsed: 252 * 1024 ** 3, diskTotal: 494 * 1024 ** 3, diskPercent: 52,
      batteryPercent: 84, batteryState: '충전 중', batteryRemaining: '4:12', batteryCharging: true,
      batteryCycles: 132, batteryHealth: 96, thermalLimit: 0,
    },
    sysmon_details: { kind: 'cpu', procs: [], volumes: [], ram: null, net: null, battery: null },
    shelf_list: [],
    calendar_list: [{ id: 'c1', title: '개인', color: '#2E5E4E', source: 'iCloud', writable: true }],
    calendar_events: [
      { id: 'e1', title: '시우 예방접종', startMs: Date.now() + 3600e3, endMs: Date.now() + 5400e3, allDay: false, calendarId: 'c1', calendarTitle: '개인', color: '#2E5E4E' },
    ],
    media_state: { title: 'Dynamite', artist: 'BTS', playing: true, position: 42, duration: 199, app: 'Music' },
    timer_alert: null,
    open_tool: null,
    open_main: null,
    notch_resize: null,
    notch_expand: null,
    notch_collapse: null,
    set_notch_hover: null,
    edge_dock_apply: null,
    edge_dock_resize: null,
    edge_dock_peek: null,
    notch_cursor_inside: false,
  };
  window.__TAURI__ = {
    core: {
      invoke(command, args) {
        calls.push({ command, args: args || {} });
        const value = Object.prototype.hasOwnProperty.call(answers, command) ? answers[command] : null;
        return Promise.resolve(value);
      },
    },
    event: {
      listen(name, handler) {
        window.__TIP_LISTENERS__[name] = handler;
        return Promise.resolve(() => {});
      },
      emit: () => Promise.resolve(),
      emitTo: () => Promise.resolve(),
    },
  };
})();
`;

async function newPage({ width, height, storage = {} }) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 });
  await context.addInitScript((data) => {
    localStorage.setItem('tip.theme', 'dark');
    localStorage.setItem('tip.accent', 'green');
    Object.entries(data).forEach(([key, value]) => localStorage.setItem(key, value));
  }, storage);
  await context.addInitScript(MOCK);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error.message || error)));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text().slice(0, 160));
  });
  return { page, context, errors };
}

const shot = async (page, name) => {
  if (!SHOTS) return;
  await page.screenshot({ path: join(SHOTS, `${name}.png`) });
};

/* ------------------------------- 엣지 독 ------------------------------- */

{
  const { page, context, errors } = await newPage({ width: 380, height: 420 });
  await page.goto(`${BASE}/edge-dock.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(400);

  check('엣지 독 — 콘솔·페이지 오류 없음', errors.length === 0, errors.slice(0, 2).join(' | '));
  check('엣지 독 — 기둥이 화면 오른쪽에 붙는다', await page.evaluate(() => {
    const dock = document.getElementById('dock');
    const strip = document.getElementById('dock-strip');
    return dock.dataset.side === 'right'
      && Math.abs(strip.getBoundingClientRect().right - window.innerWidth) < 1.5;
  }));
  const rings = await page.evaluate(() => [...document.querySelectorAll('.ring')]
    .filter((ring) => !ring.hidden)
    .map((ring) => ring.dataset.ring || ring.id));
  check('엣지 독 — 링 3개 + 설정이 보인다', rings.includes('cpu') && rings.includes('ram')
    && rings.includes('disk') && rings.includes('dock-settings'), rings.join(','));
  check('엣지 독 — CPU 값이 들어간다', (await page.locator('#ring-cpu-value').textContent()).includes('%'));

  const closed = await page.evaluate(() => window.__TIP_CALLS__.filter((c) => c.command === 'edge_dock_resize').pop());
  check('엣지 독 — 닫힘 크기를 창에 알린다(기둥 폭)', !!closed && closed.args.open === false && closed.args.width === 72,
    JSON.stringify(closed && closed.args));

  await shot(page, 'edge-dock-closed');

  // 호버 → 카드가 열리고 창 폭이 기둥+카드로 커진다.
  await page.hover('#ring-ram');
  await page.waitForTimeout(420);
  const openState = await page.evaluate(() => ({
    state: document.getElementById('dock').dataset.state,
    bubble: !document.getElementById('dock-bubble').hidden,
    path: document.getElementById('dock-path').getAttribute('d') || '',
    title: document.getElementById('bubble-title').textContent,
  }));
  check('엣지 독 — 호버하면 카드가 열린다', openState.bubble && openState.state === 'open', JSON.stringify(openState.title));
  check('엣지 독 — 카드 제목이 메모리', openState.title.includes('메모리'), openState.title);
  check('엣지 독 — 물방울 패스가 그려진다', openState.path.startsWith('M ') && /Z$/.test(openState.path));
  const openSize = await page.evaluate(() => window.__TIP_CALLS__.filter((c) => c.command === 'edge_dock_resize').pop());
  check('엣지 독 — 열림 크기 = 기둥 72 + 카드 292', !!openSize && openSize.args.open === true && openSize.args.width === 364,
    JSON.stringify(openSize && openSize.args));
  await shot(page, 'edge-dock-open');

  // 고정(📌) — 마우스가 떠나도 남는다.
  await page.click('#bubble-pin');
  await page.mouse.move(10, 10);
  await page.waitForTimeout(400);
  check('엣지 독 — 고정하면 마우스가 떠나도 카드가 남는다',
    await page.evaluate(() => !document.getElementById('dock-bubble').hidden));

  // ESC → 고정 해제 + 닫힘.
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  check('엣지 독 — ESC 로 카드가 닫힌다',
    await page.evaluate(() => document.getElementById('dock-bubble').hidden));

  // 위치를 왼쪽으로 바꾸면 기둥·카드가 왼쪽으로 붙는다.
  await page.evaluate(() => {
    localStorage.setItem('tip.edgeDock.v1', JSON.stringify({ enabled: true, side: 'left', autoHide: true, rings: { cpu: true, ram: true, disk: true, battery: true } }));
    window.__TIP_LISTENERS__['tip://edge-dock-refresh'] && window.__TIP_LISTENERS__['tip://edge-dock-refresh']();
  });
  await page.waitForTimeout(300);
  check('엣지 독 — 왼쪽으로 옮기면 기둥이 왼쪽 끝에 붙는다', await page.evaluate(() => {
    const dock = document.getElementById('dock');
    const strip = document.getElementById('dock-strip');
    return dock.dataset.side === 'left' && Math.abs(strip.getBoundingClientRect().left) < 1.5;
  }));
  await page.hover('#ring-cpu');
  await page.waitForTimeout(400);
  const leftPath = await page.evaluate(() => document.getElementById('dock-path').getAttribute('d') || '');
  check('엣지 독 — 왼쪽에서도 물방울 패스가 그려진다', leftPath.startsWith('M ') && /Z$/.test(leftPath));
  await shot(page, 'edge-dock-left');

  await context.close();
}

/* ------------------------------- 노치 물방울 ------------------------------- */

{
  const storage = {
    'tip.notch.v1': JSON.stringify({
      enabled: true, hoverOpen: false, startView: 'full', rotation: 'loop', pillActivity: true,
      widgets: { media: true, calendar: true, shelf: true, timer: true, memo: true, recent: true, mirror: false, launcher: true },
    }),
  };
  const { page, context, errors } = await newPage({ width: 640, height: 420, storage });
  await page.goto(`${BASE}/notch.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(500);

  check('노치 — 콘솔·페이지 오류 없음', errors.length === 0, errors.slice(0, 2).join(' | '));

  // 창이 이미 펼쳐진 상태(높이 200px 이상)면 화면이 스스로 판을 연다 — Rust 가 펼친 것과 같은 상태다.
  await page.waitForTimeout(300);
  check('노치 — 펼친 판(전체 보기)이 그려졌다', await page.evaluate(() => {
    const notch = document.getElementById('notch');
    return notch.classList.contains('is-expanded') && notch.classList.contains('is-full');
  }));

  const chips = await page.evaluate(() => [...document.querySelectorAll('.ib-chip')].map((chip) => chip.dataset.chip));
  check('노치 — 아이콘 줄에 켜 둔 위젯 + 설정', chips.length >= 4 && chips.includes('timer') && chips.includes('settings'), chips.join(','));

  const sheetBefore = await page.evaluate(() => document.getElementById('sheet').getBoundingClientRect().height);
  await page.click('.ib-chip[data-chip="timer"]');
  await page.waitForTimeout(450);

  const bubble = await page.evaluate(() => {
    const el = document.getElementById('island-bubble');
    return {
      hidden: el.hidden,
      path: document.getElementById('ib-path').getAttribute('d') || '',
      body: document.getElementById('ib-body').textContent.trim(),
      sheet: document.getElementById('sheet').getBoundingClientRect().height,
      bubbleH: el.getBoundingClientRect().height,
      sheetBottom: document.getElementById('sheet').getBoundingClientRect().bottom,
      bubbleTop: el.getBoundingClientRect().top,
    };
  });
  check('노치 — 아이콘을 누르면 카드가 열린다', !bubble.hidden && bubble.body.length > 0);
  check('노치 — 카드에 타이머 내용이 있다', bubble.body.includes('타이머'), bubble.body.slice(0, 40));
  check('노치 — 판이 줄어든다(칩 줄만 남음)', bubble.sheet < sheetBefore - 20, `${Math.round(bubble.sheet)} < ${Math.round(sheetBefore)}`);
  check('노치 — 카드가 판 아래에 붙는다', Math.abs(bubble.bubbleTop - bubble.sheetBottom) < 2,
    `${Math.round(bubble.bubbleTop)} vs ${Math.round(bubble.sheetBottom)}`);
  check('노치 — 물방울 패스가 그려진다', bubble.path.startsWith('M ') && /Z$/.test(bubble.path));
  const resize = await page.evaluate(() => window.__TIP_CALLS__.filter((c) => c.command === 'notch_resize').pop());
  check('노치 — 창 높이를 판+카드로 알린다', !!resize && resize.args.height >= Math.round(bubble.sheet + bubble.bubbleH) - 8,
    JSON.stringify(resize && resize.args));
  await shot(page, 'notch-bubble');

  await page.keyboard.press('Escape');
  await page.waitForTimeout(350);
  const afterEsc = await page.evaluate(() => ({
    bubble: document.getElementById('island-bubble').hidden,
    expanded: document.getElementById('notch').classList.contains('is-expanded'),
    sheet: document.getElementById('sheet').getBoundingClientRect().height,
  }));
  check('노치 — ESC 는 카드만 닫고 노치는 남는다', afterEsc.bubble && afterEsc.expanded, JSON.stringify(afterEsc));
  check('노치 — 카드가 닫히면 판이 원래대로 돌아온다', afterEsc.sheet > bubble.sheet + 20, `${Math.round(afterEsc.sheet)}`);
  await shot(page, 'notch-bubble-closed');

  // v1.38.0 회귀 — 인라인 모듈 판이 그대로 있고, 열면 자동 접힘이 잠긴다(정적 확인).
  const inlineOk = await page.evaluate(() => {
    const section = document.getElementById('notch-module');
    return !!section && !!document.getElementById('nm-close') && !!document.getElementById('nm-body');
  });
  check('노치 — 인라인 모듈 판(v1.38.0) 그대로', inlineOk);

  // 라이트 테마 — 카드 배경이 밝게 바뀌고 글자가 읽히는지(도형 채움색 확인)
  await page.emulateMedia({ colorScheme: 'light' }).catch(() => {});
  await page.evaluate(() => { document.documentElement.setAttribute('data-theme', 'light'); });
  await page.waitForTimeout(150);
  await page.click('.ib-chip[data-chip="shelf"]');
  await page.waitForTimeout(350);
  const lightBubble = await page.evaluate(() => {
    const shape = document.getElementById('ib-path');
    const fill = getComputedStyle(shape).fill;
    const color = getComputedStyle(document.getElementById('ib-body')).color;
    return { hidden: document.getElementById('island-bubble').hidden, fill, color };
  });
  check('노치 — 라이트 테마에서도 카드가 열린다', !lightBubble.hidden, JSON.stringify(lightBubble));
  check('노치 — 라이트 카드 채움색·글자색이 밝은 판', /250|249|255/.test(lightBubble.fill) && /28, 28, 30|0, 0, 0/.test(lightBubble.color),
    `${lightBubble.fill} / ${lightBubble.color}`);
  await shot(page, 'notch-bubble-light');

  await context.close();
}

/* ------------------------------- 설정 항목 ------------------------------- */

{
  const { page, context, errors } = await newPage({ width: 1180, height: 800 });
  await page.goto(`${BASE}/?settings=1#/`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.sheet .sheet-tabs', { timeout: 8000 }).catch(() => {});
  await page.click('.sheet-tab[data-tab="menunotch"]').catch(() => {});
  await page.waitForTimeout(200);
  await page.click('.sheet-subtab[data-subtab="notch"]').catch(() => {});
  await page.waitForTimeout(250);

  const section = await page.evaluate(() => {
    const box = document.querySelector('.edge-dock-section');
    if (!box) return null;
    return {
      title: box.querySelector('h3')?.textContent || '',
      rows: [...box.querySelectorAll('.mb-row .mb-label')].map((label) => label.textContent.trim()),
      choices: [...box.querySelectorAll('.mode-row b')].map((b) => b.textContent),
    };
  });
  check('설정 — 메뉴·노치 탭에 엣지 독 항목이 있다', !!section && section.title === '엣지 독', JSON.stringify(section));
  check('설정 — 사용·자동 숨김 스위치', !!section
    && section.rows.some((row) => row.startsWith('엣지 독 사용'))
    && section.rows.some((row) => row.startsWith('자동 숨김')),
    section ? section.rows.join(',') : '');
  check('설정 — 위치 선택(오른쪽/왼쪽)', !!section && section.choices.includes('오른쪽') && section.choices.includes('왼쪽'),
    section ? section.choices.join(',') : '');
  check('설정 — 링별 표시 항목', !!section && ['CPU', '메모리', '저장 공간', '배터리']
    .every((label) => section.rows.some((row) => row.startsWith(label))), section ? section.rows.join(',') : '');

  // 위치를 왼쪽으로 바꾸면 저장값과 Rust 호출이 따라간다.
  await page.click('.edge-dock-section .mode-row[data-choice="left"]');
  await page.waitForTimeout(300);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('tip.edgeDock.v1') || '{}'));
  check('설정 — 위치를 바꾸면 저장된다', saved.side === 'left', JSON.stringify(saved));
  const applied = await page.evaluate(() => window.__TIP_CALLS__.filter((call) => call.command === 'edge_dock_apply').pop());
  check('설정 — 바꾼 값을 Rust 에 알린다(side=left)', !!applied && applied.args.side === 'left',
    JSON.stringify(applied && applied.args));

  // 화면을 다시 그려도 하위 탭이 유지되는지(설정 중복·누락 확인)
  check('설정 — 엣지 독 항목은 한 번만 나온다', (await page.locator('.edge-dock-section').count()) === 1);
  check('설정 — 콘솔 오류 없음', errors.length === 0, errors.slice(0, 2).join(' | '));
  await page.evaluate(() => document.querySelector('.edge-dock-section')?.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(250);
  await shot(page, 'settings-edge-dock');
  await context.close();
}

/* ------------------------------- 정적 회귀 ------------------------------- */

const notchSource = readFileSync(join(ROOT, 'js/notch.js'), 'utf8');
check('회귀 — v1.38.0 인라인 잠금(notch_inline_hold) 그대로', notchSource.includes('notch_inline_hold') || notchSource.includes('inlineHold'));
check('회귀 — v1.38.1 다른 앱 클릭 접힘(tip://notch-external-click) 그대로',
  notchSource.includes('tip://notch-external-click'));
check('회귀 — 달력 보기·일정 폼 그대로', notchSource.includes('function openCalendarView') && notchSource.includes('function saveCalendarEvent'));
const settingsSource = readFileSync(join(ROOT, 'js/app.js'), 'utf8');
check('설정 — 엣지 독 항목(사용·위치·자동 숨김)이 있다', settingsSource.includes('edgeDockSection')
  && settingsSource.includes('setEdgeDockSide') && settingsSource.includes('setEdgeDockAutoHide'));
const rustEdge = readFileSync(join(ROOT, 'mac/src-tauri/src/edge_dock.rs'), 'utf8');
check('Rust — 엣지 독 패널·자동 숨김 감시·세로 가운데 배치', rustEdge.includes('notch::pin_edge')
  && rustEdge.includes('EDGE_WATCH_TICK') && rustEdge.includes('notch::place_edge'));
const notchRust = readFileSync(join(ROOT, 'mac/src-tauri/src/notch.rs'), 'utf8');
check('Rust — place_edge 가 베젤에 붙인다', notchRust.includes('pub fn place_edge') && notchRust.includes('frame_x + frame_w - width'));

await browser.close();
server.close();

console.log(`\nTIP v1.41.0 물방울 UI 검사 — 통과 ${passes.length} · 실패 ${fails.length}`);
if (fails.length) {
  fails.forEach((line, index) => console.log(`  ${index + 1}. ✗ ${line}`));
  process.exit(1);
}
console.log('  ✓ 전부 통과');
if (SHOTS) console.log(`  스크린샷: ${SHOTS}`);
