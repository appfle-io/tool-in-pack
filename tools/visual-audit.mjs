#!/usr/bin/env node
/**
 * TIP · 시각 검수 — 홈·설정 + 등록된 모든 모듈을 실제 브라우저로 그려 놓고 네 가지를 센다. (v1.40.0)
 *
 *   node tools/visual-audit.mjs                        # 전부 — 모바일 390×844 · 데스크톱 1180×800 × 라이트/다크
 *   node tools/visual-audit.mjs --width 390 --theme dark
 *   node tools/visual-audit.mjs --json out.json --shots shots/
 *
 * 보는 것 (화면 하나마다)
 *   1. 콘솔 오류 · 페이지 오류      0
 *   2. 가로 오버플로                documentElement.scrollWidth > clientWidth 인 화면 0
 *   3. 기계식 조사                  화면 글자에 `을(를)` `이(가)` `은(는)` 0 (소스 주석 밖도 함께 센다)
 *   4. 대비                         본문 글자 4.5:1(큰 글자 3:1) 미만 0 · 다크 입력칸 placeholder 4.5:1 미만 0
 *
 * 브라우저·Playwright 경로는 settings-e2e 와 같은 환경변수를 따른다.
 *   TIP_PLAYWRIGHT=/path/to/playwright  TIP_CHROME=/path/to/chrome  TIP_LIBS=/path/to/libs
 *
 * 판정에서 빼는 것(디자인 결함이 아닌 것): 화면 밖·투명·크기 0인 요소, `aria-hidden`,
 *   흐리게 켜 둔 비활성 컨트롤(opacity < 1), 그라데이션·이미지 위 글자(배경색을 알 수 없음),
 *   그리고 이 상자에서 나가는 외부 요청 실패(ERR_·MIME·favicon)는 '환경'으로 따로 센다.
 * 소스 조사는 앱이 싣는 것만 본다(js · modules · css · 루트 html) — 도구·시험 스크립트는 뺀다.
 */

import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { extname, join, dirname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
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

/* ------------------------------ 실행 인자 ------------------------------ */

const argv = process.argv.slice(2);
function arg(name, fallback = '') {
  const at = argv.indexOf(`--${name}`);
  return at >= 0 && argv[at + 1] && !argv[at + 1].startsWith('--') ? argv[at + 1] : fallback;
}
const WIDTHS = arg('width') ? [Number(arg('width'))] : [390, 1180];
const THEMES = arg('theme') ? [arg('theme')] : ['light', 'dark'];
const JSON_OUT = arg('json');
const SHOTS = arg('shots');
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

/* ------------------------------ 정적 서버 ------------------------------ */

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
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

/* ------------------------------ 조사 목록 ------------------------------ */

/** 등록된 모듈 id — registry 를 그대로 읽는다(모듈이 늘면 검사도 늘어난다). */
const MODULE_IDS = (() => {
  const text = readFileSync(join(ROOT, 'modules/registry.js'), 'utf8');
  const importMap = new Map();
  for (const m of text.matchAll(/import\s+(\w+)\s+from\s+'\.\/([\w-]+)\/module\.js'/g)) importMap.set(m[1], m[2]);
  const listed = text.match(/export const registry = \[([\s\S]*?)\];/);
  if (!listed) return [];
  return listed[1].split('\n')
    .map((line) => line.replace(/\/\/.*$/, '').trim().replace(/,$/, ''))
    .filter((line) => /^\w+$/.test(line))
    .map((name) => importMap.get(name))
    .filter(Boolean);
})();

/* ------------------------------ 소스 조사 ------------------------------ */

// 화면에 두 가지를 함께 적던 `을(를)` 류가 소스에 남았는지 — 주석은 뺀다.
function stripComments(text) {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:'"\\])\/\/[^\n]*/g, '$1');
}
const JOSA_PATTERN = /(을\(를\)|이\(가\)|은\(는\)|를\(을\)|가\(이\)|는\(은\))/;

function scanSources() {
  const hits = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) { walk(path); continue; }
      if (!/\.(js|mjs|html|css)$/.test(entry.name)) continue;
      const text = stripComments(readFileSync(path, 'utf8'));
      text.split('\n').forEach((line, index) => {
        const at = line.search(JOSA_PATTERN);
        if (at >= 0) hits.push(`${path.slice(ROOT.length + 1)}:${index + 1} …${line.trim().slice(Math.max(0, at - 24), at + 24)}`);
      });
    }
  };
  for (const dir of ['js', 'modules', 'css']) walk(join(ROOT, dir));
  for (const file of readdirSync(ROOT)) {
    if (!/\.html$/.test(file)) continue;
    const text = stripComments(readFileSync(join(ROOT, file), 'utf8'));
    text.split('\n').forEach((line, index) => {
      if (JOSA_PATTERN.test(line)) hits.push(`${file}:${index + 1} …${line.trim().slice(0, 60)}`);
    });
  }
  return hits;
}

/* ------------------------------ 브라우저 ------------------------------ */

const browser = await chromium.launch({
  ...(process.env.TIP_CHROME ? { executablePath: process.env.TIP_CHROME } : {}),
  ...(process.env.TIP_LIBS ? { env: { ...process.env, LD_LIBRARY_PATH: process.env.TIP_LIBS } } : {}),
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    ...(process.env.TIP_CHROME_ARGS || '').split(' ').filter(Boolean)],
});

/* ------------------------------ 페이지 안 검사 ------------------------------ */

/** 이 함수는 브라우저 안에서 돈다 — 바깥 변수를 쓰지 않는다. */
function inspectPage() {
  // rgb(1, 2, 3) · rgba(1, 2, 3, .5) · color(srgb 1 1 1 / .92)  — color-mix() 는 마지막 모양으로 계산된다.
  function parseColor(value) {
    const text = String(value || '').trim();
    const rgb = text.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s\/]+([\d.]+))?\s*\)$/i);
    if (rgb) {
      const [r, g, b] = [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
      const a = rgb[4] === undefined ? 1 : Number(rgb[4]);
      if ([r, g, b, a].some((n) => Number.isNaN(n))) return null;
      return { r, g, b, a };
    }
    const space = text.match(/^color\(\s*srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)$/i);
    if (space) {
      const a = space[4] === undefined ? 1 : Number(space[4]);
      return { r: Number(space[1]) * 255, g: Number(space[2]) * 255, b: Number(space[3]) * 255, a };
    }
    return null;
  }
  function over(top, bottom) {
    const a = top.a + bottom.a * (1 - top.a);
    if (a <= 0) return { r: 0, g: 0, b: 0, a: 0 };
    return {
      r: (top.r * top.a + bottom.r * bottom.a * (1 - top.a)) / a,
      g: (top.g * top.a + bottom.g * bottom.a * (1 - top.a)) / a,
      b: (top.b * top.a + bottom.b * bottom.a * (1 - top.a)) / a,
      a,
    };
  }
  function overlapArea(a, b) {
    const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    return w > 0 && h > 0 ? w * h : 0;
  }
  function luminance({ r, g, b }) {
    const channel = (v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
  }
  function ratio(fg, bg) {
    const [a, b] = [luminance(fg), luminance(bg)].sort((x, y) => y - x);
    return (a + 0.05) / (b + 0.05);
  }
  /** 요소 뒤의 실제 배경색 — 글자 상자의 절반 이상을 덮는 조상만 '뒤에 있다'고 본다
      (1px 눈금선의 배경처럼 글자 아래를 지나지 않는 것은 건너뛴다). */
  function backgroundOf(el, box) {
    const area = Math.max(1, box.width * box.height);
    const layers = [];
    let node = el;
    while (node && node.nodeType === 1) {
      if (overlapArea(node.getBoundingClientRect(), box) >= area * 0.5) {
        const cs = getComputedStyle(node);
        if (cs.backgroundImage && cs.backgroundImage !== 'none') return null;
        const color = parseColor(cs.backgroundColor);
        if (color && color.a > 0) {
          layers.push(color);
          if (color.a >= 1) break;
        }
      }
      node = node.parentElement;
    }
    if (!layers.length) {
      const app = parseColor(getComputedStyle(document.body).backgroundColor);
      layers.push(app ? { ...app, a: 1 } : { r: 255, g: 255, b: 255, a: 1 });
    }
    let base = { r: 255, g: 255, b: 255, a: 1 };
    for (let i = layers.length - 1; i >= 0; i -= 1) base = over(layers[i], base);
    return base;
  }
  const rgbText = (c) => `rgb(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)})`;
  function isFaded(el) {
    let node = el;
    while (node && node.nodeType === 1) {
      const cs = getComputedStyle(node);
      if (Number(cs.opacity || 1) < 0.999) return true;
      node = node.parentElement;
    }
    return false;
  }
  function isVisible(el) {
    if (el.closest('[aria-hidden="true"]')) return false;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none') return false;
    const rects = el.getClientRects();
    if (!rects.length) return false;
    // 화면 밖으로 밀어 둔 sr-only 는 rect 가 1px 안팎이다.
    if (!Array.from(rects).some((rect) => rect.width >= 2 && rect.height >= 2)) return false;
    // 넘치는 내용을 잘라 내는 조상 밖으로 완전히 나가 있으면 지금 화면에는 없다(가로 스크롤 목록·접힌 시트).
    const box = el.getBoundingClientRect();
    let node = el.parentElement;
    while (node && node.nodeType === 1) {
      const ncs = getComputedStyle(node);
      if (ncs.overflowX !== 'visible' || ncs.overflowY !== 'visible') {
        if (overlapArea(node.getBoundingClientRect(), box) <= 0.5) return false;
      }
      node = node.parentElement;
    }
    return true;
  }
  function label(el) {
    const tag = el.tagName.toLowerCase();
    const id = el.id ? `#${el.id}` : '';
    const cls = typeof el.className === 'string' && el.className
      ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}` : '';
    return `${tag}${id}${cls}`;
  }

  const contrast = [];
  let skippedGradient = 0;
  let checkedTexts = 0;

  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.nodeValue || '';
    if (!text.trim()) continue;
    const el = node.parentElement;
    if (!el || !isVisible(el) || isFaded(el)) continue;
    const cs = getComputedStyle(el);
    const fg = parseColor(cs.color);
    if (!fg || fg.a === 0) continue;
    const bg = backgroundOf(el, el.getBoundingClientRect());
    if (!bg) { skippedGradient += 1; continue; }
    checkedTexts += 1;
    const painted = over(fg, bg);
    const size = parseFloat(cs.fontSize) || 16;
    const weight = Number(cs.fontWeight) || 400;
    const large = size >= 24 || (size >= 18.66 && weight >= 700);
    const need = large ? 3 : 4.5;
    const got = ratio(painted, bg);
    if (got + 0.01 < need) {
      contrast.push({ where: label(el), text: text.trim().slice(0, 40), got: Number(got.toFixed(2)), need, size, weight, fg: rgbText(painted), bg: rgbText(bg) });
    }
  }

  const placeholders = [];
  let placeholdersChecked = 0;
  for (const el of document.querySelectorAll('input[placeholder], textarea[placeholder]')) {
    if (!isVisible(el) || isFaded(el)) continue;
    const color = parseColor(getComputedStyle(el, '::placeholder').color);
    if (!color || color.a === 0) continue;
    const bg = backgroundOf(el, el.getBoundingClientRect());
    if (!bg) continue;
    placeholdersChecked += 1;
    const painted = over(color, bg);
    const got = ratio(painted, bg);
    if (got + 0.01 < 4.5) {
      placeholders.push({ where: label(el), text: (el.getAttribute('placeholder') || '').slice(0, 30), got: Number(got.toFixed(2)), need: 4.5 });
    }
  }

  const josa = (document.body.innerText.match(/을\(를\)|이\(가\)|은\(는\)|를\(을\)|가\(이\)|는\(은\)/g) || []);
  const docEl = document.documentElement;
  const screen = document.querySelector('.module-screen');
  return {
    title: screen ? (screen.getAttribute('aria-label') || '') : (document.querySelector('.screen-title h1')?.textContent || (document.querySelector('#view')?.className || '')),
    onModule: !!screen,
    overflowX: Math.max(0, docEl.scrollWidth - docEl.clientWidth),
    josa,
    contrast: contrast.slice(0, 8),
    contrastCount: contrast.length,
    placeholders,
    placeholdersChecked,
    checkedTexts,
    skippedGradient,
  };
}

/* ------------------------------ 오류 분류 ------------------------------ */

// 이 상자는 바깥 인터넷이 막혀 있다 — 앱 결함이 아닌 실패는 따로 센다.
const ENV_ERROR = /ERR_(INTERNET|NAME|CONNECTION|NETWORK|BLOCKED|FAILED|ABORTED|CERT)|Failed to load resource|MIME type|favicon|net::ERR|status of 4\d\d|status of 5\d\d/i;

/* ------------------------------ 검사 실행 ------------------------------ */

const rows = [];
const shotsBase = SHOTS;

function record(row) {
  rows.push(row);
  const flags = [
    row.errors.length ? `오류 ${row.errors.length}` : '',
    row.envErrors.length ? `환경 ${row.envErrors.length}` : '',
    row.overflowX > 0 ? `오버플로 ${row.overflowX}px` : '',
    row.josa.length ? `조사 ${row.josa.length}` : '',
    row.contrastCount ? `대비 ${row.contrastCount}` : '',
    row.placeholders.length ? `placeholder ${row.placeholders.length}` : '',
  ].filter(Boolean);
  console.log(`${flags.length ? '✗' : '✓'} [${row.width}/${row.theme}] ${row.screen}${flags.length ? `  — ${flags.join(' · ')}` : ''}`);
  for (const item of row.errors.slice(0, 3)) console.log(`    ! ${item}`);
  for (const item of row.contrast.slice(0, 3)) console.log(`    · ${item.where} "${item.text}" ${item.got}:1 (필요 ${item.need}) ${item.fg} / ${item.bg}`);
  for (const item of row.placeholders.slice(0, 2)) console.log(`    · placeholder ${item.where} ${item.got}:1 (필요 4.5)`);
}

for (const width of WIDTHS) {
  for (const theme of THEMES) {
    const mobile = width < 500;
    const context = await browser.newContext({
      viewport: { width, height: mobile ? 844 : 800 },
      deviceScaleFactor: 1,
      isMobile: mobile,
      hasTouch: mobile,
    });
    await context.addInitScript((mode) => {
      localStorage.setItem('tip.theme', mode);
      if (!localStorage.getItem('tip.accent')) localStorage.setItem('tip.accent', 'green');
    }, theme);

    const page = await context.newPage();
    let errors = [];
    let envErrors = [];
    page.on('console', (message) => {
      if (message.type() !== 'error') return;
      const text = message.text().slice(0, 160);
      if (ENV_ERROR.test(text)) envErrors.push(text); else errors.push(text);
    });
    page.on('pageerror', (error) => errors.push(`pageerror ${String(error.message || error).slice(0, 160)}`));

    const visit = async (screen, url, { expectModule = null, tab = null } = {}) => {
      errors = [];
      envErrors = [];
      await page.goto(`${BASE}${url}`, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch((error) => {
        errors.push(`goto ${String(error.message || error).slice(0, 120)}`);
      });
      await page.waitForTimeout(tab === null ? 420 : 520);
      if (tab) {
        const clicked = await page.evaluate((id) => {
          const button = document.querySelector(`.sheet-tab[data-tab="${id}"]`);
          if (!button) return false;
          button.click();
          return true;
        }, tab);
        if (!clicked) errors.push(`설정 탭 없음: ${tab}`);
        await page.waitForTimeout(260);
      }
      const info = await page.evaluate(inspectPage);
      if (expectModule && info.title !== expectModule) {
        errors.push(`화면이 ${expectModule} 이 아님 (${info.title || '제목 없음'})`);
      }
      if (shotsBase) {
        const name = `${width}-${theme}-${screen}`.replace(/[^\w.-]+/g, '_');
        await page.screenshot({ path: join(shotsBase, `${name}.png`), fullPage: false }).catch(() => {});
      }
      record({
        width, theme, screen,
        errors: errors.slice(),
        envErrors: envErrors.slice(),
        overflowX: info.overflowX,
        josa: info.josa,
        contrast: info.contrast,
        contrastCount: info.contrastCount,
        placeholders: info.placeholders,
        placeholdersChecked: info.placeholdersChecked,
        checkedTexts: info.checkedTexts,
      });
    };

    // 홈 → 설정(탭 넷) → 모듈 전부.
    await visit('home', '/#/');
    await visit('settings-general', '/?settings=1#/');
    for (const tab of ['data', 'api']) await visit(`settings-${tab}`, '/?settings=1#/', { tab });
    for (const id of MODULE_IDS) {
      await visit(id, `/#/${id}`, { expectModule: null });
    }

    await context.close();
    console.log(`— ${width}×${mobile ? 844 : 800} · ${theme} 끝`);
  }
}

await browser.close();
server.close();

/* ------------------------------ 소스 조사 결과 ------------------------------ */

const sourceJosa = scanSources();

/* ------------------------------ 합계 ------------------------------ */

const total = rows.length;
const failErrors = rows.filter((row) => row.errors.length);
const failOverflow = rows.filter((row) => row.overflowX > 0);
const failJosa = rows.filter((row) => row.josa.length);
const failContrast = rows.filter((row) => row.contrastCount > 0);
const failPlaceholder = rows.filter((row) => row.placeholders.length);
const envOnly = rows.reduce((sum, row) => sum + row.envErrors.length, 0);

console.log('\n===== 시각 검수 결과 =====');
console.log(`화면 ${total}개 (모듈 ${MODULE_IDS.length}종 × ${WIDTHS.length}뷰포트 × ${THEMES.length}테마)`);
console.log(`  콘솔·페이지 오류   ${failErrors.length ? `✗ ${failErrors.length}화면` : '✓ 0'}`);
console.log(`  가로 오버플로      ${failOverflow.length ? `✗ ${failOverflow.length}화면` : '✓ 0'}`);
console.log(`  기계식 조사(화면)  ${failJosa.length ? `✗ ${failJosa.length}화면` : '✓ 0'}`);
console.log(`  기계식 조사(소스)  ${sourceJosa.length ? `✗ ${sourceJosa.length}곳` : '✓ 0'}`);
console.log(`  본문·placeholder 대비 ${failContrast.length || failPlaceholder.length ? `✗ 본문 ${failContrast.length}화면 · placeholder ${failPlaceholder.length}화면` : '✓ 0'}`);
console.log(`  (검사한 글자 ${rows.reduce((sum, row) => sum + row.checkedTexts, 0)}개 · placeholder ${rows.reduce((sum, row) => sum + row.placeholdersChecked, 0)}개)`);
if (envOnly) console.log(`  (환경) 이 상자에서 막힌 외부 요청 오류 ${envOnly}건 — 앱 결함 아님`);
for (const hit of sourceJosa.slice(0, 10)) console.log(`    · ${hit}`);

if (JSON_OUT) {
  writeFileSync(JSON_OUT, JSON.stringify({ moduleIds: MODULE_IDS, widths: WIDTHS, themes: THEMES, sourceJosa, rows }, null, 2));
  console.log(`기록: ${JSON_OUT}`);
}

const failed = failErrors.length + failOverflow.length + failJosa.length + failContrast.length + failPlaceholder.length + sourceJosa.length;
if (failed) {
  console.log(`\n결과: FAIL — 손볼 곳 ${failed}군데`);
  process.exit(1);
}
console.log('\n결과: PASS — 콘솔 오류 0 · 가로 오버플로 0 · 기계식 조사 0 · 대비 위반 0');
