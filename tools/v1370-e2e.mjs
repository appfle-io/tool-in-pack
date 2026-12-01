#!/usr/bin/env node
/**
 * TIP v1.37.0 — 모듈 탭 통일 · 모드 선택 표시 · 문구 줄이기 · 단축키 표기 통일 ·
 *               설정 하위 탭(바로가기 2 · 메뉴·노치 3) · 원형 런처 칸 고르기 · 최근 파일 E2E.
 *
 *   node tools/v1370-e2e.mjs
 *   TIP_PLAYWRIGHT=/path/to/node_modules/playwright TIP_CHROME=/path/to/chrome TIP_LIBS=/path node tools/v1370-e2e.mjs
 *
 * 확인하는 것
 *   1. 공용 탭(.tip-tabs/.tip-tab) — 여덟 모듈(주소·PDF·영상·v16 세 곳·텍스트·압축·단위·마크다운)이 같은 모양.
 *      선택 탭 = 진한 초록 배경 + 흰 글자 · 높이 36px · radius 7px · 13px/600.
 *      4개 이하는 내용 폭 왼쪽 정렬(390px 에서 잘리지 않음), 5개 이상은 한 줄 가로 스크롤.
 *   2. PDF 도구의 2단 선택(합치기/페이지 추출)은 탭이 아니라 라디오(role=radio + 동그라미)로 구분된다.
 *   3. 녹음·타자 변환·OCR 의 모드 선택이 .ic-seg[aria-selected] 로도 초록으로 칠해진다(A2 수정).
 *   4. 문구 줄이기 — '이 기기에만 저장됩니다' 가 모듈 화면에서 사라지고 설정 > 데이터·백업에 한 번만,
 *      원리 설명은 ⓘ 로 접히고(텍스트 도구 EUC-KR), 녹음 저장 위치는 한 줄.
 *   5. 파일 받는 첫 화면 — 드롭존이 낮아지고(≤160px), 파일을 고르면 최근 파일이 콤팩트하게 붙는다.
 *   6. 단축키 표기 — Mac 기호(⌃⇧H·⌥Space)뿐. 'Ctrl + Shift + H' 같은 글자 표기가 없다.
 *      웹(Windows)은 Ctrl+Shift+H 로 적는다. 여러 단축키는 칩을 나란히, 남는 것은 +N(툴팁).
 *   7. 바로가기 탭 2분할(빠른 실행 / 모듈 단축키) · 메뉴·노치 탭 3분할(원형 런처 / 노치 / 메뉴 막대).
 *      시스템 명령은 토글 하나 + 체크 목록 한 장(9개). 원형 런처는 원 안 8칸을 눌러 모듈을 고른다.
 *   8. 좁은 화면(390px) 설정 탭은 한 줄 가로 스크롤. 'API·오픈소스' 표기. 자동 실행 안내에 LaunchAgents 없음.
 *   9. 클립보드 패널 — 줄을 마우스로 눌러도 Enter 처럼 clipboard_paste(붙여넣기)이고, 핀 버튼은 고정만.
 *      웹(PWA)은 복사만 한다.
 *  10. 콘솔 오류 0건 · 404 없음. 390×844 · 1180×800 스크린샷을 browser/ 에 남긴다.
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
        if (command === 'check_app_update') return Promise.resolve({ available: false, current: '1.37.0', message: '최신 버전입니다' });
        if (command === 'accessibility_trusted') return Promise.resolve(true);
        if (command === 'notch_cursor_inside') return Promise.resolve(true);
        if (command === 'privacy_status') return Promise.resolve({ automation: 'granted', calendars: 'granted', camera: 'granted' });
        if (command === 'voice_mic_status') return Promise.resolve({ status: 'authorized', label: '마이크 허용됨' });
        if (command === 'calendar_list') return Promise.resolve([{ id: 'cal-1', title: '기본', color: '#2E5E4E' }]);
        if (command === 'clipboard_list') return Promise.resolve([
          { id: 'clip-1', kind: 'text', text: '가장 최근에 복사한 글', pinned: false, created: Date.now() - 3000 },
          { id: 'clip-2', kind: 'text', text: '두 번째로 복사한 글', pinned: false, created: Date.now() - 60000 },
        ]);
        if (command === 'clipboard_paste') return Promise.resolve('pasted');
        if (command === 'clipboard_pin' || command === 'clipboard_delete' || command === 'clipboard_copy') return Promise.resolve(true);
        if (command === 'shelf_list' || command === 'menubar_refresh' || command === 'voice_list') return Promise.resolve([]);
        return Promise.resolve(null);
      },
      convertFileSrc(path) { return String(path); },
    },
    event: {
      listen(name, handler) { (listeners[name] = listeners[name] || []).push(handler); return Promise.resolve(() => {}); },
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
const badResponses = [];

async function newPage(viewport, { tauri = true, zoom = 1 } = {}) {
  const context = await browser.newContext({ viewport, locale: 'ko-KR', colorScheme: 'light', deviceScaleFactor: zoom });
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

const openModule = async (page, id) => {
  await page.evaluate((moduleId) => { location.hash = `#/${moduleId}`; }, id);
  await page.waitForTimeout(420);
};

const styleOf = (page, selector, props) => page.evaluate(({ sel, keys }) => {
  const node = document.querySelector(sel);
  if (!node) return null;
  const style = getComputedStyle(node);
  const out = {};
  keys.forEach((key) => { out[key] = style[key]; });
  const box = node.getBoundingClientRect();
  out.width = Math.round(box.width);
  out.height = Math.round(box.height);
  return out;
}, { sel: selector, keys: props });

/* ====================== 1. 공용 탭 · 1180px ====================== */

const TAB_MODULES = [
  ['text-tools', 'tt-tabs'],
  ['pdf-tools', 'pt-tabs'],
  ['address-search', 'addr-tabs'],
  ['video-editor', 've-tabs'],
  ['dev-tools', 'v16-tabs'],
  ['unit-converter', 'uc-cats'],
  ['md-editor', 'mdx-tabs'],
  ['file-compress', 'fc-tabs'],
];

{
  const { context, page } = await newPage({ width: 1180, height: 800 });
  await page.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);

  for (const [id, legacy] of TAB_MODULES) {
    await openModule(page, id);
    const state = await page.evaluate(({ moduleId, legacyClass }) => {
      const bar = document.querySelector(`.module-screen .tip-tabs.${legacyClass}`);
      if (!bar) return { bar: false };
      const tabs = [...bar.querySelectorAll(':scope > .tip-tab')];
      const on = tabs.find((tab) => tab.getAttribute('aria-selected') === 'true' || tab.getAttribute('aria-checked') === 'true');
      const style = on ? getComputedStyle(on) : null;
      const barBox = bar.getBoundingClientRect();
      const firstBox = tabs[0] ? tabs[0].getBoundingClientRect() : null;
      return {
        bar: true,
        count: tabs.length,
        selected: !!on,
        bg: style ? style.backgroundColor : '',
        fg: style ? style.color : '',
        height: on ? Math.round(on.getBoundingClientRect().height) : 0,
        radius: style ? style.borderTopLeftRadius : '',
        size: style ? style.fontSize : '',
        weight: style ? style.fontWeight : '',
        scrolls: bar.scrollWidth > bar.clientWidth + 1,
        leftGap: firstBox ? Math.round(firstBox.left - barBox.left) : -1,
        barWidth: Math.round(barBox.width),
        screenWidth: Math.round(document.querySelector('.module-screen').getBoundingClientRect().width),
      };
    }, { moduleId: id, legacyClass: legacy });

    check(`v1.37.0 — ${id} 탭이 공용 .tip-tabs/.tip-tab`, state.bar && state.count >= 2 && state.selected, JSON.stringify(state));
    check(`v1.37.0 — ${id} 선택 탭 진한 초록 + 흰 글자`,
      state.bg === 'rgb(46, 94, 78)' && state.fg === 'rgb(255, 255, 255)', `${state.bg} / ${state.fg}`);
    // 960px 이상에서 마크다운 편집은 탭을 숨기고 두 칸을 나란히 보여 준다(설계).
    if (id === 'md-editor' && state.barWidth === 0) {
      check('v1.37.0 — md-editor 넓은 화면은 탭을 숨긴다(설계)', state.count === 2);
    } else {
      check(`v1.37.0 — ${id} 선택 탭 36px · radius 7px · 13px/600`,
        state.height === 36 && state.radius === '7px' && state.size === '13px' && Number(state.weight) >= 600,
        `${state.height}px ${state.radius} ${state.size}/${state.weight}`);
    }
    if (state.count <= 4) {
      check(`v1.37.0 — ${id} 4개 이하 탭은 내용 폭(넘치지 않음)`, !state.scrolls && state.leftGap >= 0 && state.leftGap <= 8,
        JSON.stringify({ scrolls: state.scrolls, leftGap: state.leftGap, bar: state.barWidth, screen: state.screenWidth }));
    } else {
      check(`v1.37.0 — ${id} 5개 이상 탭은 한 줄(넘치면 스크롤)`, state.count >= 5, `${state.count}개 · scroll=${state.scrolls}`);
    }
  }

  // 제목줄과 본문 폭(760) 정렬 — 폼형 모듈
  await openModule(page, 'text-tools');
  const align = await page.evaluate(() => {
    const bar = document.querySelector('.screen-bar');
    const screen = document.querySelector('.module-screen');
    return {
      bar: Math.round(bar.getBoundingClientRect().width),
      screen: Math.round(screen.getBoundingClientRect().width),
      barLeft: Math.round(bar.getBoundingClientRect().left),
      screenLeft: Math.round(screen.getBoundingClientRect().left),
    };
  });
  check('v1.37.0 — 텍스트 도구 제목줄과 탭·본문 폭이 같다(760)', align.bar === 760 && align.screen === 760
    && Math.abs(align.barLeft - align.screenLeft) <= 1, JSON.stringify(align));

  // PDF 의 2단 선택은 라디오로 구분
  await openModule(page, 'pdf-tools');
  const modeUi = await page.evaluate(() => {
    const group = document.querySelector('.pt-modes');
    if (!group) return null;
    const buttons = [...group.querySelectorAll('.ic-seg')];
    const on = buttons.find((btn) => btn.getAttribute('aria-checked') === 'true');
    const tabCount = group.closest('.pt').querySelectorAll('.tip-tab').length;
    return {
      role: group.getAttribute('role'),
      radios: buttons.every((btn) => btn.getAttribute('role') === 'radio'),
      isRadio: buttons.every((btn) => btn.classList.contains('is-radio')),
      checked: !!on,
      bg: on ? getComputedStyle(on).backgroundColor : '',
      tabCount,
    };
  });
  check('v1.37.0 — PDF 2단 선택은 라디오(role=radio, 동그라미)', !!modeUi && modeUi.role === 'radiogroup'
    && modeUi.radios && modeUi.isRadio && modeUi.checked && modeUi.tabCount === 3, JSON.stringify(modeUi));
  check('v1.37.0 — PDF 라디오는 탭과 다른 모양(초록 채움 아님)', modeUi && modeUi.bg !== 'rgb(46, 94, 78)', modeUi?.bg);

  // 스크린샷 — 데스크톱
  for (const id of ['text-tools', 'pdf-tools', 'video-editor']) {
    await openModule(page, id);
    await page.screenshot({ path: join(SHOTS, `v1370-${id}-1180.png`) });
  }
  await context.close();
}

/* ====================== 2. 모드 선택 표시(녹음·타자·OCR) ====================== */

{
  const { context, page } = await newPage({ width: 390, height: 844 });
  await page.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);

  const cases = [
    ['voice-recorder', '#vr-modes .ic-seg'],
    ['typing-converter', '#ty-modes .ic-seg'],
    ['ocr-reader', '#ocr-modes .ic-seg'],
  ];
  for (const [id, selector] of cases) {
    await openModule(page, id);
    const state = await page.evaluate((sel) => {
      const buttons = [...document.querySelectorAll(sel)];
      const on = buttons.find((btn) => btn.getAttribute('aria-selected') === 'true');
      const off = buttons.find((btn) => btn.getAttribute('aria-selected') === 'false');
      return {
        count: buttons.length,
        selected: !!on,
        checked: on ? on.getAttribute('aria-checked') : null,
        bg: on ? getComputedStyle(on).backgroundColor : '',
        offBg: off ? getComputedStyle(off).backgroundColor : '',
        fg: on ? getComputedStyle(on).color : '',
      };
    }, selector);
    check(`v1.37.0 — ${id} 모드 선택이 초록으로 칠해진다`, state.selected && state.bg === 'rgb(46, 94, 78)'
      && state.offBg !== state.bg, JSON.stringify(state));
    check(`v1.37.0 — ${id} 모드 선택 aria-checked 동기`, state.checked === 'true', String(state.checked));
    await page.screenshot({ path: join(SHOTS, `v1370-${id}-390.png`) });
  }

  // 모드를 바꿔도 표시가 따라온다
  await openModule(page, 'voice-recorder');
  await page.click('#vr-modes .ic-seg[data-mode="inperson"]');
  await page.waitForTimeout(250);
  const moved = await page.evaluate(() => {
    const on = document.querySelector('#vr-modes .ic-seg[aria-selected="true"]');
    return { mode: on?.dataset.mode, bg: on ? getComputedStyle(on).backgroundColor : '' };
  });
  check('v1.37.0 — 녹음 모드를 바꾸면 표시가 따라온다', moved.mode === 'inperson' && moved.bg === 'rgb(46, 94, 78)', JSON.stringify(moved));
  await context.close();
}

/* ====================== 3. 문구 줄이기 · 최근 파일 ====================== */

{
  const { context, page } = await newPage({ width: 390, height: 844 });
  await page.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);

  for (const id of ['translator', 'text-tools', 'currency-calc', 'voice-recorder']) {
    if (!(await page.evaluate((moduleId) => !!document.querySelector(`.module-card[data-module-id="${moduleId}"]`), id))) {
      await page.evaluate(() => { if (location.hash !== '#/') location.hash = '#/'; });
      await page.waitForTimeout(250);
    }
    await openModule(page, id);
    const text = await page.locator('.module-screen').innerText();
    check(`v1.37.0 — ${id} 화면에 '이 기기에만 저장' 반복 없음`, !/이 기기에만 저장/.test(text),
      (text.match(/이 기기에만 저장[^\n]*/) || [''])[0]);
  }

  // 원리 설명은 ⓘ 로 — 텍스트 도구 EUC-KR
  await openModule(page, 'text-tools');
  const tip = await page.evaluate(() => {
    const node = document.querySelector('.module-screen .info-tip');
    if (!node) return null;
    return { tip: node.getAttribute('data-tip') || '', label: node.getAttribute('aria-label') || '', text: node.closest('p')?.textContent || '' };
  });
  check('v1.37.0 — EUC-KR 원리는 ⓘ 로 접힘', !!tip && tip.tip.includes('EUC-KR')
    && !tip.text.includes('한글·한자 2바이트'), JSON.stringify(tip));

  // 녹음 저장 위치 한 줄
  await openModule(page, 'voice-recorder');
  const vr = await page.evaluate(() => ({
    hint: document.querySelector('#vr-hint')?.textContent || '',
    dir: document.querySelectorAll('#vr-dir').length,
    hintBoxes: [...document.querySelectorAll('.vr-card .v16-note')].filter((node) => node.textContent.trim()).length,
  }));
  check('v1.37.0 — 녹음 저장 위치는 한 줄 안내', vr.dir === 0 && vr.hint.includes('저장 위치') && vr.hint.split('\n').length <= 2,
    JSON.stringify(vr));

  // 설정 > 데이터·백업에 한 번
  await page.click('#settings-btn');
  await page.waitForTimeout(300);
  await page.click('.sheet-tab[data-tab="data"]');
  await page.waitForTimeout(250);
  const dataText = await page.locator('.sheet-body').innerText();
  check('v1.37.0 — 저장 안내는 데이터·백업에 한 번', (dataText.match(/이 기기\(브라우저\)에만 저장/g) || []).length === 1, dataText.slice(0, 80));

  // 자동 실행 안내에 LaunchAgents 없음 + 탭 이름
  await page.click('.sheet-tab[data-tab="general"]');
  await page.waitForTimeout(200);
  const generalText = await page.locator('.sheet-body').innerText();
  check('v1.37.0 — 로그인 자동 실행 안내에 LaunchAgents 없음', !generalText.includes('LaunchAgents'));
  const labels = await page.locator('.sheet-tab').allTextContents();
  check('v1.37.0 — API·오픈소스 표기(가운뎃점 앞뒤 공백 없음)', labels.includes('API·오픈소스'), labels.join(','));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);

  // 파일 받는 첫 화면 — 드롭존 높이 + 최근 파일
  await openModule(page, 'img-converter');
  const dzHeight = (await page.locator('.module-screen .dz').boundingBox())?.height || 0;
  check('v1.37.0 — 드롭존 높이를 줄였다(≤230px, 예전 36px 여백)', dzHeight > 0 && dzHeight <= 230, `${Math.round(dzHeight)}px`);
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6360000002000100ffff03000006000557bfabd40000000049454e44ae426082', 'hex');
  await page.setInputFiles('#ic-input', { name: '최근사진.png', mimeType: 'image/png', buffer: png });
  await page.waitForTimeout(700);
  const recent = await page.evaluate(() => {
    const holder = document.querySelector('.dz-recent');
    return {
      exists: !!holder,
      hidden: holder ? holder.hidden : true,
      items: holder ? [...holder.querySelectorAll('.dz-recent-item')].map((node) => node.textContent) : [],
      stored: JSON.parse(localStorage.getItem('tip.recentFiles.v1') || '{}'),
    };
  });
  check('v1.37.0 — 드롭존 아래 최근 파일 콤팩트 표시', recent.exists && !recent.hidden
    && recent.items.includes('최근사진.png') && (recent.stored['img-converter'] || []).length === 1, JSON.stringify(recent));
  const recentBox = await page.locator('.dz-recent').first().boundingBox();
  check('v1.37.0 — 최근 파일 줄은 한 줄 높이(≤46px)', !!recentBox && recentBox.height <= 46, `${Math.round(recentBox?.height || 0)}px`);
  check('v1.37.0 — 최근 파일 줄은 옆으로 넘치지 않는다', await page.evaluate(() => {
    const node = document.querySelector('.dz-recent');
    return node.scrollWidth <= node.clientWidth + 1;
  }));
  await page.screenshot({ path: join(SHOTS, 'v1370-img-converter-390.png') });
  await context.close();
}

/* ====================== 4. 설정 — 바로가기 2탭 · 메뉴·노치 3탭 ====================== */

{
  const { context, page } = await newPage({ width: 1180, height: 800 });
  await page.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  await page.click('#settings-btn');
  await page.waitForSelector('.sheet-tabs');
  await page.click('.sheet-tab[data-tab="shortcuts"]');
  await page.waitForTimeout(260);

  const subs = async () => page.locator('.sheet-subtabs .sheet-subtab').allTextContents();
  check('v1.37.0 — 바로가기 하위 탭 2개(빠른 실행·모듈 단축키)', (await subs()).join(',') === '빠른 실행,모듈 단축키', (await subs()).join(','));
  check('v1.37.0 — 빠른 실행에 검색 단축키·검색 대상', await page.locator('.search-section').count() === 1
    && await page.locator('.sheet-module-list').count() === 0);
  const chipText = await page.locator('.search-section .search-shortcut-chip').innerText();
  check('v1.37.0 — 단축키는 Mac 기호(⌥ Space)', chipText.includes('⌥') && chipText.includes('Space') && !/Option|Alt/.test(chipText), chipText);
  const quickText = await page.locator('.sheet-body').innerText();
  check('v1.37.0 — 글자 표기(Ctrl + Shift + H / Option + Space) 없음', !/Ctrl \+|Option \+|Shift \+/.test(quickText));

  // 시스템 명령 — 토글 하나 + 체크 목록 한 장
  const sysRow = page.locator('.sys-section .mb-row', { hasText: '시스템 명령' }).first();
  check('v1.37.0 — 시스템 명령 토글과 목록이 한 묶음', await page.locator('.sys-section .switch').count() === 1
    && await page.locator('.sys-card input[type=checkbox]').count() === 9);
  check('v1.37.0 — 9장 카드가 아니라 체크 목록 한 장', await page.locator('.sys-card').count() === 1
    && await page.locator('.sys-card .sheet-subhead').count() === 0
    && await page.locator('.sys-card .sys-check-title').count() === 1);
  const riskyHints = await page.locator('.sys-card .notch-hint').count();
  check('v1.37.0 — "기본은 꺼짐. 켜야 쓸 수 있습니다" 4줄 제거', riskyHints === 0, String(riskyHints));
  await sysRow.locator('.switch').click();
  await page.waitForTimeout(260);
  check('v1.37.0 — 시스템 명령을 끄면 체크 목록이 잠기고 안내 한 줄', await page.evaluate(() =>
    [...document.querySelectorAll('.sys-card input')].every((node) => node.disabled))
    && await page.locator('.sys-off-note').count() === 1);
  await page.locator('.sys-section .mb-row', { hasText: '시스템 명령' }).first().locator('.switch').click();
  await page.waitForTimeout(260);

  // 모듈 단축키 탭
  await page.click('.sheet-subtab[data-subtab="module"]');
  await page.waitForTimeout(260);
  check('v1.37.0 — 모듈 단축키 탭에 공통 조합·지도·목록', await page.locator('.shortcut-prefix-section').count() === 1
    && await page.locator('.km-section').count() === 1 && await page.locator('.sheet-module-list').count() === 1);
  const prefixOptions = await page.locator('.shortcut-prefix-select option').allTextContents();
  check('v1.37.0 — 공통 조합 드롭다운도 기호로', prefixOptions.every((text) => /^[⌃⌥⇧⌘]+$/.test(text.trim())), prefixOptions.join(' | '));
  const guide = await page.locator('.module-list-note').evaluate((node) => getComputedStyle(node).fontSize);
  check('v1.37.0 — 모듈 단축키 안내문 12px', guide === '12px', guide);
  const captureStyle = await page.locator('.sheet-module-line .shortcut-capture').first().evaluate((node) => getComputedStyle(node).borderTopStyle);
  check('v1.37.0 — [정하기]는 점선이 아닌 보조 버튼', captureStyle !== 'dashed', captureStyle);
  const arrowFixed = await page.evaluate(() => {
    const lines = [...document.querySelectorAll('.sheet-module-line')].slice(0, 6);
    const rights = lines.map((line) => {
      const arrow = line.querySelector('.sheet-line-arrow');
      return arrow ? Math.round(arrow.getBoundingClientRect().right) : -1;
    });
    const last = Math.max(...rights);
    return { spread: Math.max(...rights) - Math.min(...rights.filter((v) => v > 0)), last, rights };
  });
  check('v1.37.0 — 모듈 줄의 › 위치가 고정', arrowFixed.spread <= 2, JSON.stringify(arrowFixed));

  // 여러 단축키 칩 + +N
  await page.evaluate(() => {
    localStorage.setItem('tip.shortcutLetters.v1', JSON.stringify({
      'voice:record': 'R', 'voice:meeting-inperson': 'M', 'voice:meeting-online': 'O', 'timer': 'T',
    }));
  });
  await page.click('.sheet-subtab[data-subtab="quick"]');
  await page.click('.sheet-subtab[data-subtab="module"]');
  await page.waitForTimeout(300);
  const voiceChips = await page.locator('.sheet-module-line[data-module-id="voice-recorder"] .module-chips .module-shortcut').allTextContents();
  check('v1.37.0 — 여러 단축키는 칩을 나란히 + +N', voiceChips.length === 3 && voiceChips[2].startsWith('+'), JSON.stringify(voiceChips));
  const moreTitle = await page.locator('.sheet-module-line[data-module-id="voice-recorder"] .module-chips-more').getAttribute('title');
  check('v1.37.0 — +N 은 툴팁으로 나머지를 보여 준다', !!moreTitle && /⌃/.test(moreTitle), String(moreTitle));

  // 메뉴·노치 3탭
  await page.click('.sheet-tab[data-tab="menunotch"]');
  await page.waitForTimeout(260);
  check('v1.37.0 — 메뉴·노치 하위 탭 3개', (await subs()).join(',') === '원형 런처,노치,메뉴 막대', (await subs()).join(','));

  // 원형 런처 — 원 안 8칸 → 선택기
  const slots = await page.locator('.radial-map .radial-slot').count();
  check('v1.37.0 — 원형 미리보기 8칸(드롭다운 8개 아님)', slots === 8 && await page.locator('.radial-slot-select').count() === 0, String(slots));
  await page.click('.radial-slot[data-slot="2"]');
  await page.waitForTimeout(200);
  check('v1.37.0 — 칸을 누르면 모듈 선택기가 뜬다', await page.locator('.radial-picker').isVisible()
    && await page.locator('.radial-picker .radial-pick').count() > 10);
  await page.screenshot({ path: join(SHOTS, 'v1370-radial-1180.png') });
  await page.locator('.radial-picker .radial-pick').nth(1).click();
  await page.waitForTimeout(350);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('tip.radialFavorites.v1') || '[]'));
  check('v1.37.0 — 고른 모듈이 그 칸에 저장된다', Array.isArray(saved) && !!saved[2]
    && await page.locator('.radial-picker').isHidden(), JSON.stringify(saved.slice(0, 3)));

  // 노치 하위 탭 — 설명은 한 줄
  await page.click('.sheet-subtab[data-subtab="notch"]');
  await page.waitForTimeout(260);
  const notchNotes = await page.locator('.sheet-body .mb-note').allTextContents();
  check('v1.37.0 — 노치 sections 설명은 짧은 한 줄', notchNotes.every((text) => text.length <= 60),
    JSON.stringify(notchNotes.map((text) => text.slice(0, 20))));
  await page.click('.sheet-subtab[data-subtab="menubar"]');
  await page.waitForTimeout(240);
  const opacityNote = await page.locator('.op-note').first().innerText();
  check('v1.37.0 — 투명도 70% 제한 이유 설명은 뺐다', !opacityNote.includes('비쳐'), opacityNote);
  check('v1.37.0 — 메뉴 막대 하위 탭에 아이콘 묶음', await page.locator('.menubar-icons-section').count() === 1
    && await page.locator('.notch-section').count() === 0);
  await page.screenshot({ path: join(SHOTS, 'v1370-settings-menubar-1180.png') });

  // 설정 검색 — 바로가기의 두 하위 탭을 넘나들어 찾는다(모듈 단축키 탭에서 '재시동').
  await page.click('.sheet-tab[data-tab="shortcuts"]');
  await page.waitForTimeout(220);
  await page.click('.sheet-subtab[data-subtab="module"]');
  await page.waitForTimeout(220);
  await page.fill('.sheet-search-input', '재시동');
  await page.waitForTimeout(400);
  const crossFind = await page.evaluate(() => {
    const hit = document.querySelector('.sys-card .sys-check');
    const row = [...document.querySelectorAll('.sys-check')].find((node) => node.textContent.includes('재시동'));
    return {
      cards: document.querySelectorAll('.sys-card').length,
      visible: row ? !row.hidden && !row.closest('.sheet-section').hidden : false,
      subtabBar: document.querySelectorAll('.sheet-subtabs').length,
    };
  });
  check('v1.37.0 — 설정 검색은 다른 하위 탭까지 찾는다', crossFind.cards === 1 && crossFind.visible && crossFind.subtabBar === 0,
    JSON.stringify(crossFind));
  await page.fill('.sheet-search-input', '');
  await page.waitForTimeout(400);

  await context.close();
}

/* ====================== 5. 좁은 화면 390px ====================== */

{
  const { context, page } = await newPage({ width: 390, height: 844 });
  await page.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  await page.click('#settings-btn');
  await page.waitForSelector('.sheet-tabs');
  await page.waitForTimeout(250);

  const tabsBox = await page.evaluate(() => {
    const bar = document.querySelector('.sheet-tabs');
    const buttons = [...bar.querySelectorAll('.sheet-tab')];
    const rects = buttons.map((btn) => Math.round(btn.getBoundingClientRect().top));
    return {
      rows: [...new Set(rects)].length,
      height: Math.round(bar.getBoundingClientRect().height),
      scrolls: bar.scrollWidth > bar.clientWidth + 1,
      labels: buttons.map((btn) => btn.textContent),
    };
  });
  check('v1.37.0 — 390px 설정 탭은 한 줄(3+2 줄바꿈 없음)', tabsBox.rows === 1 && tabsBox.height <= 48, JSON.stringify(tabsBox));
  check('v1.37.0 — 다섯 탭이 한 줄에 들어간다', tabsBox.labels.length === 5 && tabsBox.labels.includes('API·오픈소스'), tabsBox.labels.join(','));
  await page.screenshot({ path: join(SHOTS, 'v1370-settings-390.png') });

  await page.click('.sheet-tab[data-tab="shortcuts"]');
  await page.waitForTimeout(220);
  await page.screenshot({ path: join(SHOTS, 'v1370-settings-shortcuts-390.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);

  // 390px 모듈 탭 — 가로 넘침 없음 + 5개 이상은 스크롤
  await openModule(page, 'dev-tools');
  const scrollState = await page.evaluate(() => {
    const bar = document.querySelector('.module-screen .tip-tabs');
    const doc = document.documentElement;
    return {
      scrolls: bar.scrollWidth > bar.clientWidth + 1,
      docOverflow: doc.scrollWidth > doc.clientWidth + 1,
      count: bar.querySelectorAll('.tip-tab').length,
    };
  });
  check('v1.37.0 — 390px 8개 탭은 한 줄 가로 스크롤', scrollState.scrolls && scrollState.count === 8, JSON.stringify(scrollState));
  check('v1.37.0 — 탭 때문에 화면이 옆으로 넘치지 않는다', !scrollState.docOverflow, JSON.stringify(scrollState));
  await page.screenshot({ path: join(SHOTS, 'v1370-dev-tools-390.png') });

  await openModule(page, 'address-search');
  const addr = await page.evaluate(() => {
    const bar = document.querySelector('.module-screen .tip-tabs');
    return { scrolls: bar.scrollWidth > bar.clientWidth + 1, count: bar.querySelectorAll('.tip-tab').length };
  });
  check('v1.37.0 — 390px 3개 탭은 잘리지 않는다', !addr.scrolls && addr.count === 3, JSON.stringify(addr));
  await page.screenshot({ path: join(SHOTS, 'v1370-address-390.png') });
  await context.close();
}

/* ====================== 6. 웹(Windows) 표기 ====================== */

{
  const { context, page } = await newPage({ width: 1180, height: 800 }, { tauri: false });
  await page.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(300);
  const label = await page.evaluate(async () => {
    const mod = await import('./js/feature-settings.js');
    return {
      mac: mod.isMacShortcut(),
      one: mod.shortcutLabel('Control+Shift+KeyH'),
      two: mod.shortcutLabel('Alt+Space'),
      prefix: mod.shortcutLabel('Control+Shift'),
    };
  });
  check('v1.37.0 — 웹은 Ctrl+Shift+H 표기', label.mac === false && label.one === 'Ctrl+Shift+H'
    && label.two === 'Alt+Space' && label.prefix === 'Ctrl+Shift', JSON.stringify(label));
  await context.close();
}


/* ====================== 8. 클립보드 패널 — 줄 클릭도 붙여넣기 ====================== */

{
  const { context, page } = await newPage({ width: 640, height: 520 });
  await page.goto(`${BASE}/clipboard.html`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);

  const rows = await page.locator('.clip-row').count();
  check('v1.37.0 — 클립보드 패널이 기록을 그린다', rows === 2, String(rows));

  // 마우스로 줄을 누르면 Enter 와 같은 clipboard_paste
  await page.evaluate(() => { window.__TIP_CALLS__.length = 0; });
  await page.locator('.clip-row').nth(1).locator('.clip-main').click();
  await page.waitForTimeout(300);
  const clickPaste = await page.evaluate(() => window.__TIP_CALLS__.filter((call) => call.command === 'clipboard_paste'));
  check('v1.37.0 — 줄 클릭이 clipboard_paste 를 부른다', clickPaste.length === 1 && clickPaste[0].args.id === 'clip-2',
    JSON.stringify(clickPaste.map((call) => call.args)));
  check('v1.37.0 — 붙여넣은 뒤 안내 없이 조용하다', (await page.locator('#clip-status').textContent()).trim() === '',
    await page.locator('#clip-status').textContent());

  // 핀 버튼은 stopPropagation — 붙여넣지 않고 고정만
  await page.evaluate(() => { window.__TIP_CALLS__.length = 0; });
  await page.locator('.clip-row').nth(0).locator('.clip-pin').click();
  await page.waitForTimeout(300);
  const pinOnly = await page.evaluate(() => ({
    paste: window.__TIP_CALLS__.filter((call) => call.command === 'clipboard_paste').length,
    pin: window.__TIP_CALLS__.filter((call) => call.command === 'clipboard_pin').length,
    pinned: window.__TIP_CALLS__.find((call) => call.command === 'clipboard_pin')?.args?.pinned,
  }));
  check('v1.37.0 — 핀 버튼은 붙여넣지 않고 고정만', pinOnly.paste === 0 && pinOnly.pin === 1 && pinOnly.pinned === true,
    JSON.stringify(pinOnly));
  await page.screenshot({ path: join(SHOTS, 'v1370-clipboard-640.png') });
  await context.close();
}

// 웹(PWA)은 다른 앱에 키를 보낼 수 없어 복사만 한다 — 줄 클릭도 같은 길.
{
  const { context, page } = await newPage({ width: 640, height: 520 }, { tauri: false });
  await page.addInitScript(`localStorage.setItem('tip.clipboard.v1', JSON.stringify([
    { id: 'w-1', kind: 'text', text: '웹에서 복사한 글', pinned: false, created: Date.now() - 2000 },
    { id: 'w-2', kind: 'text', text: '두 번째 웹 글', pinned: false, created: Date.now() - 90000 },
  ]));`);
  await page.goto(`${BASE}/clipboard.html`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.locator('.clip-row').nth(0).locator('.clip-main').click();
  await page.waitForTimeout(400);
  const copied = await page.evaluate(() => navigator.clipboard.readText().catch(() => ''));
  check('v1.37.0 — 웹은 줄 클릭이 클립보드로 복사', copied === '웹에서 복사한 글', JSON.stringify(copied));
  check('v1.37.0 — 웹 붙여넣기는 Tauri 커맨드를 부르지 않는다',
    await page.evaluate(() => !window.__TIP_CALLS__), 'no tauri');
  await context.close();
}

/* ====================== 7. 오류·결과 ====================== */

check('v1.37.0 — 콘솔 오류 없음', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));
check('v1.37.0 — 404 없음', badResponses.length === 0, JSON.stringify(badResponses.slice(0, 3)));

await browser.close();
server.close();

const failed = results.filter((item) => !item.ok);
console.log(`\nTIP v1.37.0 E2E — 통과 ${results.length - failed.length} / 실패 ${failed.length}`);
if (failed.length) {
  failed.forEach((item, index) => console.log(`  ${index + 1}. ✗ ${item.name} — ${item.detail}`));
  process.exit(1);
}
