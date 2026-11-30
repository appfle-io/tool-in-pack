#!/usr/bin/env node
/**
 * TIP v1.36.0 — 번역(Mac 전용 · Apple 온디바이스) · 설정 `API · 오픈소스` E2E.
 *
 *   node tools/v1360-e2e.mjs
 *   TIP_PLAYWRIGHT=/path/to/node_modules/playwright TIP_CHROME=/path/to/chrome TIP_LIBS=/path node tools/v1360-e2e.mjs
 *
 * 확인하는 것
 *   1. 번역 모듈 — Mac 앱(TAURI 흉내)에서만 홈 '문서·글' 에 카드가 뜨고(Mac 배지),
 *      웹(PWA)에서는 홈·검색에 없다.
 *   2. 언어 — translate_languages 로 채운 셀렉트(자동 감지 + 20개), 팩이 없는 언어 표시,
 *      ⇄ 교체(원문/번역 자리와 두 칸 내용 바꾸기), 글자 수.
 *   3. 번역 — translate_text 호출 · 결과 표시 · 상태 줄 · 복사(copy_text) · 듣기(TTS),
 *      자동 감지가 번역할 언어와 같으면 반대쪽으로 한 번 바꿔 번역(same-language).
 *   4. 기록 — localStorage 에 쌓이고 20건에서 멈추며, 지우기가 비운다.
 *   5. 설정 `API · 오픈소스` — 웹·Mac 모두 탭이 있고, 외부 API 8곳과 오픈소스 라이브러리의
 *      사용처·용도·라이선스·전송 여부가 그려지며, 설정 검색이 그 줄을 걸러 낸다.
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

const LANGS = [
  { code: 'ko', name: '한국어', installed: true },
  { code: 'en', name: '영어', installed: true },
  { code: 'ja', name: '일본어', installed: false },
  { code: 'zh-Hans', name: '중국어(간체)', installed: true },
  { code: 'zh-Hant', name: '중국어(번체)', installed: false },
  { code: 'es', name: '스페인어', installed: false },
  { code: 'fr', name: '프랑스어', installed: true },
  { code: 'de', name: '독일어', installed: false },
];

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

  const langs = ${JSON.stringify(LANGS)};

  const resolve = (command, args) => {
    const a = args || {};
    if (command === 'translate_languages') {
      return { os: '26.1.0', supported: langs, ready: true, reason: '' };
    }
    if (command === 'translate_status') {
      const from = a.from; const to = a.to;
      if (from === 'auto') return { status: 'unknown', from, to, os: '26.1.0', reason: '' };
      const known = langs.find((item) => item.code === from);
      const target = langs.find((item) => item.code === to);
      if (!known || !target) return { status: 'unsupported', from, to, os: '26.1.0', reason: '지원하지 않습니다' };
      if (!target.installed) return { status: 'supported', from, to, os: '26.1.0', reason: '번역 언어 팩을 내려받아야 합니다.' };
      return { status: 'installed', from, to, os: '26.1.0', reason: '' };
    }
    return null;
  };

  window.__TAURI__ = {
    core: {
      invoke(command, args) {
        const a = args || {};
        calls.push({ command, args: a });
        if (command === 'translate_text') {
          const text = String(a.text || '');
          let source = a.from;
          if (source === 'auto') source = /[가-힣]/.test(text) ? 'ko' : 'en';
          if (source === a.to) return Promise.reject('same-language:' + source);
          return Promise.resolve({
            text: '[' + a.to + '] ' + text,
            source,
            target: a.to,
            engine: 'apple',
          });
        }
        if (command === 'translate_status') return Promise.resolve(resolve(command, a));
        if (command === 'translate_languages') return Promise.resolve(resolve(command, a));
        if (command === 'get_autostart') return Promise.resolve(false);
        if (command === 'check_app_update') return Promise.resolve({ available: false, current: '1.36.0', message: '최신 버전입니다' });
        if (command === 'accessibility_trusted') return Promise.resolve(true);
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

const browser = await chromium.launch({
  ...(EXE ? { executablePath: EXE } : {}),
  ...(LIB ? { env: { ...process.env, LD_LIBRARY_PATH: LIB } } : {}),
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
});

const consoleErrors = [];
const badResponses = [];
async function newPage(viewport, { tauri = true, seedHistory = 0 } = {}) {
  const context = await browser.newContext({ viewport, locale: 'ko-KR', colorScheme: 'light' });
  if (tauri) await context.addInitScript(MOCK);
  if (seedHistory) {
    const list = Array.from({ length: seedHistory }, (_, index) => ({
      from: 'en',
      to: 'ko',
      sourceText: `seed line ${index + 1}`,
      targetText: `씨앗 줄 ${index + 1}`,
      at: Date.now() - index * 60000,
    }));
    await context.addInitScript(`localStorage.setItem('tip.translator.history.v1', ${JSON.stringify(JSON.stringify(list))});`);
  }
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

/* ============================ 1. 홈 카드 ============================ */

{
  const { context, page } = await newPage({ width: 1180, height: 800 });
  await page.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);

  const card = page.locator('.module-card[data-module-id="translator"]');
  check('v1.36.0 — Mac 홈 문서·글 섹션에 번역 카드', await card.count() === 1);
  check('v1.36.0 — 카드에 Mac 배지와 부제', (await card.innerText()).includes('Mac')
    && (await card.innerText()).includes('Apple 온디바이스'));

  // 설정 검색에도 잡힌다
  await page.fill('#home-search', '번역');
  await page.waitForTimeout(350);
  const searchHit = await page.locator('.home-sections .module-card[data-module-id="translator"]').count();
  check('v1.36.0 — 홈 검색 "번역"으로 찾힘', searchHit === 1, `${searchHit}건`);
  await context.close();
}

/* ============================ 2. 번역 화면 ============================ */

{
  const { context, page } = await newPage({ width: 1180, height: 800 });
  await page.goto(`${BASE}/index.html#/translator`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.tr', { timeout: 8000 });

  const langCall = await lastCall(page, 'translate_languages');
  check('v1.36.0 — 화면이 translate_languages 를 부른다', !!langCall);

  const fromOptions = await page.locator('#tr-from option').allTextContents();
  const toOptions = await page.locator('#tr-to option').allTextContents();
  check('v1.36.0 — 원문 셀렉트: 자동 감지 + 언어', fromOptions[0] === '자동 감지' && fromOptions.length === LANGS.length + 1,
    `${fromOptions.length}개`);
  check('v1.36.0 — 팩이 없는 언어는 "팩 필요"로 표시', toOptions.some((text) => text.includes('일본어 · 팩 필요')),
    toOptions.find((text) => text.includes('일본어')) || '없음');

  // 기본 상태: 원문 auto → 영어
  await page.waitForTimeout(500);
  const status = (await page.locator('#tr-status').innerText()).trim();
  check('v1.36.0 — 상태 줄이 번역 준비를 알린다', /영어|기기 안에서|언어를 알아내/.test(status), status.slice(0, 60));
  check('v1.36.0 — 기본 번역 대상은 영어', await page.inputValue('#tr-to') === 'en');

  // 글자 수
  await page.fill('#tr-input', '안녕하세요');
  await page.waitForTimeout(120);
  check('v1.36.0 — 글자 수 표시', (await page.locator('#tr-from-count').innerText()).replace(/\s/g, '') === '5/5,000',
    await page.locator('#tr-from-count').innerText());

  // 번역
  await page.click('#tr-run');
  await page.waitForFunction(() => document.querySelector('#tr-output').textContent.trim().length > 0, { timeout: 8000 });
  const out = (await page.locator('#tr-output').innerText()).trim();
  const translateCall = await lastCall(page, 'translate_text');
  check('v1.36.0 — [번역]이 translate_text 를 부르고 결과를 보여 준다',
    out === '[en] 안녕하세요' && translateCall && translateCall.args.from === 'auto' && translateCall.args.to === 'en', out);
  check('v1.36.0 — 번역 뒤 상태 줄', /기기 안에서 번역/.test(await page.locator('#tr-status').innerText()),
    (await page.locator('#tr-status').innerText()).slice(0, 60));

  // 복사
  await page.click('#tr-copy');
  await page.waitForTimeout(250);
  const copyCall = await lastCall(page, 'copy_text');
  check('v1.36.0 — [복사]가 copy_text 로 번역문을 보낸다', copyCall && copyCall.args.text === '[en] 안녕하세요',
    copyCall ? copyCall.args.text : '없음');

  // 듣기 (TTS) — 어떤 언어로 읽는지 버튼에 남는다
  await page.click('#tr-speak');
  await page.waitForTimeout(250);
  const speakLang = await page.getAttribute('#tr-output', 'data-speak-lang');
  check('v1.36.0 — [듣기]가 번역 대상 언어로 읽는다', speakLang === 'en-US', String(speakLang));
  await page.click('#tr-speak');

  // 기록
  const history = await page.evaluate(() => JSON.parse(localStorage.getItem('tip.translator.history.v1') || '[]'));
  check('v1.36.0 — 최근 번역에 남는다', history.length === 1 && history[0].sourceText === '안녕하세요'
    && history[0].targetText === '[en] 안녕하세요', `${history.length}건`);

  await page.screenshot({ path: join(SHOTS, 'v1360-translator-1180.png'), fullPage: false });
  await context.close();
}

/* ============================ 3. ⇄ 교체 ============================ */

{
  const { context, page } = await newPage({ width: 1180, height: 800 });
  await page.goto(`${BASE}/index.html#/translator`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.tr');

  await page.selectOption('#tr-from', 'en');
  await page.selectOption('#tr-to', 'ko');
  await page.fill('#tr-input', 'Good morning');
  await page.click('#tr-run');
  await page.waitForFunction(() => document.querySelector('#tr-output').textContent.trim().length > 0);
  await page.waitForTimeout(200);

  await page.click('#tr-swap');
  await page.waitForTimeout(250);
  const from = await page.inputValue('#tr-from');
  const to = await page.inputValue('#tr-to');
  const input = await page.inputValue('#tr-input');
  const output = (await page.locator('#tr-output').innerText()).trim();
  check('v1.36.0 — ⇄ 가 언어와 두 칸을 맞바꾼다',
    from === 'ko' && to === 'en' && input === '[ko] Good morning' && output === 'Good morning',
    `${from}→${to} · 입력 "${input}" · 결과 "${output}"`);
  await context.close();
}

/* ============================ 4. 자동 감지 = 같은 언어 ============================ */

{
  const { context, page } = await newPage({ width: 1180, height: 800 });
  await page.goto(`${BASE}/index.html#/translator`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.tr');

  await page.selectOption('#tr-to', 'ko');
  await page.fill('#tr-input', '안녕하세요 반갑습니다');
  await page.click('#tr-run');
  await page.waitForFunction(() => document.querySelector('#tr-output').textContent.trim().length > 0, { timeout: 8000 });
  await page.waitForTimeout(250);

  const target = await page.inputValue('#tr-to');
  const source = await page.inputValue('#tr-from');
  const output = (await page.locator('#tr-output').innerText()).trim();
  check('v1.36.0 — 자동 감지가 번역할 언어와 같으면 반대쪽으로 바꿔 번역',
    target === 'en' && source === 'ko' && output === '[en] 안녕하세요 반갑습니다', `${source}→${target} · ${output}`);

  const pair = await page.evaluate(() => JSON.parse(localStorage.getItem('tip.translator.pair.v1') || 'null'));
  check('v1.36.0 — 바뀐 언어 쌍이 저장된다', pair && pair.from === 'ko' && pair.to === 'en', JSON.stringify(pair));
  await context.close();
}

/* ============================ 5. 기록 20건 · 지우기 ============================ */

{
  const { context, page } = await newPage({ width: 390, height: 844 }, { seedHistory: 25 });
  await page.goto(`${BASE}/index.html#/translator`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.tr');
  await page.waitForTimeout(300);

  await page.fill('#tr-input', '한 줄 더');
  await page.click('#tr-run');
  await page.waitForTimeout(600);

  const history = await page.evaluate(() => JSON.parse(localStorage.getItem('tip.translator.history.v1') || '[]'));
  check('v1.36.0 — 기록은 20건까지만 남는다', history.length === 20, `${history.length}건`);
  await page.click('#tr-history-box summary');
  await page.waitForTimeout(200);
  const rows = await page.locator('.tr-history-row').count();
  check('v1.36.0 — 기록 목록에 20줄', rows === 20, `${rows}줄`);

  await page.screenshot({ path: join(SHOTS, 'v1360-translator-390.png'), fullPage: false });

  await page.click('#tr-history-clear');
  await page.waitForTimeout(200);
  const cleared = await page.evaluate(() => JSON.parse(localStorage.getItem('tip.translator.history.v1') || 'null'));
  check('v1.36.0 — [기록 지우기]가 비운다', Array.isArray(cleared) && cleared.length === 0
    && /아직 번역한 기록이 없습니다/.test(await page.locator('.tr-history-empty').innerText()));

  await page.screenshot({ path: join(SHOTS, 'v1360-translator-390-clear.png'), fullPage: false });
  await context.close();
}

/* ============================ 6. 설정 API · 오픈소스 (Mac) ============================ */

{
  const { context, page } = await newPage({ width: 1180, height: 800 });
  await page.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
  await page.click('#settings-btn');
  await page.waitForSelector('.sheet-tab');
  const tabs = await page.locator('.sheet-tab').allTextContents();
  check('v1.36.0 — 설정 탭에 API · 오픈소스', tabs.some((text) => text.includes('API · 오픈소스')), tabs.join(' / '));

  await page.click('.sheet-tab[data-tab="api"]');
  await page.waitForTimeout(350);

  const sections = await page.locator('.sheet-body .sheet-section').count();
  const rows = await page.locator('.sheet-body .sheet-oss-row').count();
  check('v1.36.0 — 네 묶음(외부 API·웹·Mac·나가는 정보)', sections === 4, `${sections}개`);
  check('v1.36.0 — 항목 줄이 모두 그려진다', rows >= 28, `${rows}줄`);

  const text = await page.locator('.sheet-body').innerText();
  check('v1.36.0 — 외부 API 8곳과 보내는 값', /open\.er-api\.com/.test(text) && /카카오/.test(text)
    && /cloudflare-dns\.com/.test(text) && /rdap\.org/.test(text) && /nominatim/.test(text)
    && /api\.github\.com/.test(text) && /Apple Translation/.test(text) && /보냄: 통화 코드만/.test(text));
  check('v1.36.0 — 오픈소스 라이선스와 전송 여부', /Apache-2\.0/.test(text) && /MIT/.test(text)
    && /SIL OFL-1\.1/.test(text) && /보냄: 없음/.test(text) && /pdf\.js/.test(text) && /Tauri 2/.test(text));

  await page.screenshot({ path: join(SHOTS, 'v1360-api-1180.png'), fullPage: false });

  // 설정 검색
  await page.fill('.sheet-search-input', '번역');
  await page.waitForTimeout(350);
  const visibleSections = await page.evaluate(() => [...document.querySelectorAll('.sheet-body .sheet-section')]
    .filter((section) => !section.hidden).length);
  const visibleText = await page.evaluate(() => [...document.querySelectorAll('.sheet-body .sheet-section')]
    .filter((section) => !section.hidden).map((section) => section.innerText).join(' '));
  const webSectionHidden = await page.evaluate(() => {
    const section = [...document.querySelectorAll('.sheet-body .sheet-section')]
      .find((node) => (node.querySelector('h3')?.textContent || '').includes('웹'));
    return !!section && section.hidden;
  });
  check('v1.36.0 — 설정 검색 "번역"이 번역 줄이 있는 묶음만 남긴다',
    /번역 \(Mac\)/.test(visibleText) && /외부 API/.test(visibleText) && webSectionHidden,
    `${visibleSections}묶음 · 웹묶음 숨김 ${webSectionHidden}`);

  // 390 화면
  await page.setViewportSize({ width: 390, height: 844 });
  await page.fill('.sheet-search-input', '');
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(SHOTS, 'v1360-api-390.png'), fullPage: false });
  await context.close();
}

/* ============================ 7. 웹(PWA) ============================ */

{
  const { context, page } = await newPage({ width: 1180, height: 800 }, { tauri: false });
  await page.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);

  const card = await page.locator('.module-card[data-module-id="translator"]').count();
  check('v1.36.0 — 웹(PWA) 홈에는 번역 카드가 없다(Mac 전용)', card === 0, `${card}개`);

  await page.fill('#home-search', '번역');
  await page.waitForTimeout(350);
  const hit = await page.locator('.home-sections .module-card[data-module-id="translator"]').count();
  check('v1.36.0 — 웹 홈 검색에도 없다', hit === 0, `${hit}건`);

  await page.click('#settings-btn');
  await page.waitForSelector('.sheet-tab');
  const tabs = await page.locator('.sheet-tab').allTextContents();
  check('v1.36.0 — 웹 설정에도 API · 오픈소스 탭', tabs.some((text) => text.includes('API · 오픈소스')), tabs.join(' / '));
  await page.click('.sheet-tab[data-tab="api"]');
  await page.waitForTimeout(300);
  const rows = await page.locator('.sheet-body .sheet-oss-row').count();
  check('v1.36.0 — 웹에서도 같은 목록이 보인다', rows >= 28, `${rows}줄`);
  await context.close();
}

/* ============================ 8. 콘솔 오류 ============================ */

const realErrors = consoleErrors.filter((text) => !/Failed to load resource/.test(text));
check('v1.36.0 — 콘솔 오류 0건', realErrors.length === 0, realErrors.slice(0, 3).join(' | '));
check('v1.36.0 — 404 응답 없음', badResponses.length === 0, badResponses.slice(0, 3).map((item) => item.url).join(' | '));

await browser.close();
server.close();

const passed = results.filter((item) => item.ok).length;
console.log(`\nTIP v1.36.0 E2E — ${passed}/${results.length} 통과`);
if (passed !== results.length) {
  results.filter((item) => !item.ok).forEach((item) => console.log(`  ✗ ${item.name} — ${item.detail}`));
  process.exit(1);
}
