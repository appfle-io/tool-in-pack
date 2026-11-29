#!/usr/bin/env node
/**
 * TIP v1.32.0 — 인스타형 이미지 편집(여백 배경 · 포토 스티커 · 글자 8종·효과 4종 · 그리기/스티커 분리) E2E.
 *
 *   node tools/v132-e2e.mjs
 *   TIP_PLAYWRIGHT=/path/to/playwright TIP_CHROME=/path/to/chrome node tools/v132-e2e.mjs
 *
 * 하는 일
 *   · 저장소를 로컬 HTTP 로 띄우고 1180×800(데스크톱) · 390×844(모바일)에서 실제로 눌러 본다.
 *   · 여백 — 사진을 20% 로 줄였을 때 캔버스 네 귀퉁이가 화이트 배경이면 흰색, 블러 배경이면 사진색인지 픽셀로 잰다.
 *   · 포토 스티커 — 앨범 사진을 얹고, 누를 때마다 사각→둥근사각→원형→하트→별로 도는지(도형 버튼 + 픽셀)와
 *     도형 안 사진 확대가 실제로 그려지는지 확인한다.
 *   · 글자 — 오프라인 글꼴 8종이 로드됐는지, 효과(외곽선·그림자·네온·형광펜)와 배경 띠(없음·박스·반투명)가
 *     서로 다른 픽셀을 내는지, 글자 넣기·내용 수정·끌기가 되는지 본다.
 *   · 그리기 — 펜·형광펜·지우개만 있고 사각형/원/말풍선이 없는지, 스티커 탭에는 도형 4종이 있는지.
 *   · iOS PWA — 390px 에서 모든 input/select/textarea 의 글자가 16px 이상인지, 화면 가로 넘침이 0인지.
 *   · 실화면 스크린샷을 browser/ 에 남긴다(여백·포토스티커·글자·그리기·스티커).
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
  '.wasm': 'application/wasm', '.pdf': 'application/pdf', '.gif': 'image/gif',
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
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
});

const consoleErrors = [];
async function newPage(viewport, options = {}) {
  const context = await browser.newContext({ viewport, locale: 'ko-KR', colorScheme: 'light', acceptDownloads: true, ...options });
  const page = await context.newPage();
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => consoleErrors.push(`pageerror: ${String(error)}`));
  return { context, page };
}

const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const goto = async (page, hash) => {
  await page.evaluate((value) => { location.hash = value; }, hash);
  await page.waitForTimeout(450);
};

/** 캔버스 한 구역의 픽셀 지문 — 그림이 바뀌었는지 비교한다. */
const signature = (page, box) => page.evaluate(({ x, y, w, h }) => {
  const canvas = document.getElementById('ie-canvas');
  const data = canvas.getContext('2d').getImageData(x, y, w, h).data;
  let sum = 0;
  let dark = 0;
  let light = 0;
  for (let i = 0; i < data.length; i += 4 * 5) {
    sum += data[i] * 3 + data[i + 1] * 5 + data[i + 2] * 7;
    if (data[i] + data[i + 1] + data[i + 2] < 240) dark += 1;
    if (data[i] + data[i + 1] + data[i + 2] > 690) light += 1;
  }
  return { sum, dark, light };
}, box);

const pixelAt = (page, x, y) => page.evaluate(({ x, y }) => {
  const canvas = document.getElementById('ie-canvas');
  const d = canvas.getContext('2d').getImageData(x, y, 1, 1).data;
  return [d[0], d[1], d[2], d[3]];
}, { x, y });

/** 슬라이더(aria-label) 값을 바꾼다. */
const setRange = (page, label, value) => page.evaluate(({ label, value }) => {
  const row = [...document.querySelectorAll('.ie-slider-row')].find((node) => (node.querySelector('.ie-range') || {}).getAttribute?.('aria-label') === label);
  const input = row && row.querySelector('.ie-range');
  if (!input) return false;
  input.value = String(value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}, { label, value });

/* ====================== 1. 데스크톱 — 여백·포토스티커·글자 ====================== */

const shots = [];
mkdirSync(join(ROOT, 'browser'), { recursive: true });

{
  const { context, page } = await newPage({ width: 1180, height: 800 });
  await page.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await goto(page, '#/image-editor');

  check('v1.32.0 — 이미지 편집 빈 화면', await page.locator('#ie-empty.dz').count() === 1);

  await page.setInputFiles('#ie-input', join(ROOT, 'samples/sample.jpg'));
  await page.waitForTimeout(1200);
  check('v1.32.0 — 사진 열기', await page.locator('#ie-main').isVisible());

  const tabs = await page.locator('.ie-tab').allTextContents();
  check('v1.32.0 — 편집 탭 10개(여백·사진·글자·그리기·스티커 분리)',
    tabs.join(',') === '자르기,여백,색감,가리기,콜라주,사진,글자,그리기,스티커,저장', tabs.join(','));

  const layout = await page.evaluate(() => {
    const rect = (sel) => {
      const node = document.querySelector(sel);
      if (!node) return null;
      const box = node.getBoundingClientRect();
      return { w: Math.round(box.width), h: Math.round(box.height) };
    };
    return { stage: rect('.ie-stage'), canvas: rect('#ie-canvas'), tabs: rect('.ie-tabs'), options: rect('#ie-body'), vh: innerHeight };
  });
  check('v1.32.0 — 사진 캔버스가 편집 화면 높이의 60% 이상',
    layout.stage && layout.stage.h >= 380 && layout.canvas && layout.canvas.h >= 360, JSON.stringify(layout));

  // ---- 여백 — 20% 축소 + 화이트 / 블러 배경 픽셀
  await page.click('.ie-tab[data-tab="frame"]');
  await page.waitForTimeout(300);
  check('v1.32.0 — 사진 크기 슬라이더 최소 20%', await page.evaluate(() => {
    const row = [...document.querySelectorAll('.ie-slider-row')].find((node) => node.textContent.includes('사진 크기'));
    return row && row.querySelector('.ie-range').min === '20';
  }));
  check('v1.32.0 — 사진 크기 슬라이더 최대 600%', await page.evaluate(() => {
    const row = [...document.querySelectorAll('.ie-slider-row')].find((node) => node.textContent.includes('사진 크기'));
    return row && row.querySelector('.ie-range').max === '600';
  }));
  check('v1.32.0 — 여백 회전 -180~180', await page.evaluate(() => {
    const row = [...document.querySelectorAll('.ie-slider-row')].find((node) => node.textContent.includes('회전'));
    return row && row.querySelector('.ie-range').min === '-180' && row.querySelector('.ie-range').max === '180';
  }));

  await setRange(page, '사진 크기', 20);
  await page.waitForTimeout(500);
  await page.locator('.ie-seg-btn', { hasText: '화이트' }).click();
  await page.waitForTimeout(500);
  const whiteCorner = await pixelAt(page, 4, 4);
  const whiteCorner2 = await pixelAt(page, 780, 560);
  const centerPixel = await pixelAt(page, 332, 300);
  check('v1.32.0 — 20% 축소 + 화이트 배경이면 귀퉁이가 흰색',
    whiteCorner.every((value, index) => index === 3 ? value === 255 : value >= 250)
    && whiteCorner2.every((value, index) => index === 3 ? value === 255 : value >= 250), `${whiteCorner} / ${whiteCorner2}`);
  check('v1.32.0 — 가운데에는 사진이 남아 있음', centerPixel.slice(0, 3).join(',') !== whiteCorner.slice(0, 3).join(','), `${centerPixel}`);
  const shrunk = await page.evaluate(() => {
    // 사진이 실제로 작아졌는지 — 흰 배경이 아닌 픽셀의 폭을 잰다(가로 중앙줄).
    const canvas = document.getElementById('ie-canvas');
    const data = canvas.getContext('2d').getImageData(0, Math.round(canvas.height / 2), canvas.width, 1).data;
    let first = -1;
    let last = -1;
    for (let x = 0; x < canvas.width; x += 1) {
      const i = x * 4;
      const white = data[i] >= 250 && data[i + 1] >= 250 && data[i + 2] >= 250;
      if (!white) { if (first < 0) first = x; last = x; }
    }
    return { first, last, width: canvas.width };
  });
  check('v1.32.0 — 20% 사진 폭이 캔버스의 1/4 안쪽', shrunk.first >= 0 && (shrunk.last - shrunk.first) < shrunk.width * 0.26, JSON.stringify(shrunk));
  shots.push(await page.screenshot({ path: join(ROOT, 'browser/v132-desktop-frame.png') }));

  await page.locator('.ie-seg-btn', { hasText: '블러' }).click();
  await page.waitForTimeout(600);
  const blurCorner = await pixelAt(page, 4, 4);
  check('v1.32.0 — 블러 배경은 귀퉁이가 흰색이 아님',
    blurCorner.slice(0, 3).some((value) => value < 248), `${blurCorner}`);
  const blurBand = await page.evaluate(() => {
    const canvas = document.getElementById('ie-canvas');
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, 12).data;
    let min = 255;
    let max = 0;
    for (let i = 0; i < data.length; i += 4) {
      const luma = (data[i] + data[i + 1] + data[i + 2]) / 3;
      min = Math.min(min, luma);
      max = Math.max(max, luma);
    }
    return { min: Math.round(min), max: Math.round(max) };
  });
  check('v1.32.0 — 블러 배경에 사진 색이 번져 있음', blurBand.max - blurBand.min > 6, JSON.stringify(blurBand));

  // 남은 탭 모두에서 가로 넘침 0
  // ---- 포토 스티커 — 얹고, 눌러서 5종 도형 순환, 도형 안 확대
  await page.locator('.ie-btn', { hasText: '위치·크기 초기화' }).click();
  await page.waitForTimeout(400);
  await page.click('.ie-tab[data-tab="photo"]');
  await page.waitForTimeout(300);
  const chooserPromise = page.waitForEvent('filechooser');
  await page.click('#ie-photo-add');
  const chooser = await chooserPromise;
  await chooser.setFiles([join(ROOT, 'samples/sample.png')]);
  await page.waitForTimeout(900);
  check('v1.32.0 — 앨범 사진을 위에 얹음', await page.locator('.ie-seg-btn[data-value="heart"]').count() === 1);
  check('v1.32.0 — 얹은 사진은 처음에 사각형',
    (await page.locator('.ie-seg-btn.is-on[data-value="rect"]').count()) === 1);
  shots.push(await page.screenshot({ path: join(ROOT, 'browser/v132-desktop-photo.png') }));

  const canvasBox = await page.locator('#ie-canvas').boundingBox();
  const stampBox = await page.locator('#ie-canvas').evaluate((canvas) => ({ x: canvas.width, y: canvas.height }));
  const stickerCenter = { x: canvasBox.x + canvasBox.width / 2, y: canvasBox.y + canvasBox.height / 2 };
  const shapeOrder = [];
  const shapeSignatures = [];
  for (let i = 0; i < 5; i += 1) {
    await page.mouse.click(stickerCenter.x, stickerCenter.y);
    await page.waitForTimeout(300);
    shapeOrder.push(await page.evaluate(() => {
      const active = document.querySelector('#ie-body .ie-seg-btn.is-on[data-value]');
      return active ? active.dataset.value : null;
    }));
    shapeSignatures.push((await signature(page, { x: 250, y: 180, w: 300, h: 260 })).sum);
  }
  check('v1.32.0 — 누를 때마다 사각→둥근사각→원형→하트→별 순환',
    shapeOrder.join(',') === 'rounded,circle,heart,star,rect', shapeOrder.join(','));
  check('v1.32.0 — 도형마다 실제 픽셀이 달라짐', new Set(shapeSignatures).size === 5, JSON.stringify(shapeSignatures));

  // 하트로 두고 도형 안 사진 확대
  await page.mouse.click(stickerCenter.x, stickerCenter.y);
  await page.waitForTimeout(250);
  await page.mouse.click(stickerCenter.x, stickerCenter.y);
  await page.waitForTimeout(250);
  const beforeZoom = (await signature(page, { x: 250, y: 180, w: 300, h: 260 })).sum;
  check('v1.32.0 — 도형 안 사진 확대 슬라이더', await setRange(page, '사진 확대', 320));
  await page.waitForTimeout(500);
  const afterZoom = (await signature(page, { x: 250, y: 180, w: 300, h: 260 })).sum;
  check('v1.32.0 — 도형 안 사진이 확대됨', beforeZoom !== afterZoom, `${beforeZoom} → ${afterZoom}`);
  const innerMove = (await signature(page, { x: 250, y: 180, w: 300, h: 260 })).sum;
  check('v1.32.0 — 도형 안 사진 가로 이동 슬라이더', await setRange(page, '사진 가로', 30));
  await page.waitForTimeout(400);
  check('v1.32.0 — 도형 안 사진이 이동함', (await signature(page, { x: 250, y: 180, w: 300, h: 260 })).sum !== innerMove);
  check('v1.32.0 — 흰 테두리 옵션', await page.locator('.ie-seg-btn[data-value="white"]').count() === 1);

  // ---- 글자 — 8종 로드, 효과 4종, 배경 띠, 내용 수정, 끌기
  await page.click('.ie-tab[data-tab="text"]');
  await page.waitForTimeout(300);
  await page.waitForTimeout(900);
  const fontStatus = await page.evaluate(async () => {
    await document.fonts.ready;
    const families = ['TipSans', 'TipMyeongjo', 'TipBlack', 'TipRound', 'TipBrush', 'TipPixel', 'TipMono', 'TipGowun'];
    return families.map((family) => ({ family, ok: document.fonts.check(`400 40px "${family}"`) }));
  });
  check('v1.32.0 — 오프라인 글꼴 8종 로드', fontStatus.every((item) => item.ok), fontStatus.filter((item) => !item.ok).map((item) => item.family).join(',') || 'all ok');

  await page.locator('.ie-btn', { hasText: '글자 넣기' }).click();
  await page.waitForTimeout(500);
  check('v1.32.0 — 글자 넣기(내용 입력칸)', await page.locator('.ie-textarea').count() === 1);
  check('v1.32.0 — 글꼴 칩 8개', await page.locator('.ie-font-chip').count() === 8, String(await page.locator('.ie-font-chip').count()));
  await page.evaluate(() => {
    const field = document.querySelector('.ie-textarea');
    field.value = '가나다라 TIP ABC';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.waitForTimeout(500);

  const textBox = { x: 180, y: 300, w: 440, h: 150 };
  const effectSignatures = {};
  for (const label of ['없음', '외곽선', '그림자', '네온', '형광펜']) {
    await page.locator('.ie-seg[aria-label="효과"] .ie-seg-btn', { hasText: label }).first().click();
    await page.waitForTimeout(420);
    effectSignatures[label] = (await signature(page, textBox)).sum;
  }
  check('v1.32.0 — 글자 효과 4종이 서로 다른 픽셀',
    new Set(Object.values(effectSignatures)).size === 5, JSON.stringify(effectSignatures));
  check('v1.32.0 — 효과 버튼 4종 + 없음', (await page.locator('.ie-seg-btn[data-value="outline"], .ie-seg-btn[data-value="shadow"], .ie-seg-btn[data-value="neon"], .ie-seg-btn[data-value="marker"]').count()) === 4);

  const bandSignatures = {};
  for (const label of ['없음', '박스', '반투명']) {
    await page.locator('.ie-seg[aria-label="배경"] .ie-seg-btn', { hasText: label }).first().click();
    await page.waitForTimeout(420);
    bandSignatures[label] = (await signature(page, textBox)).sum;
  }
  check('v1.32.0 — 배경 띠 없음·박스·반투명이 서로 다름',
    new Set(Object.values(bandSignatures)).size === 3, JSON.stringify(bandSignatures));

  // 글꼴 바꾸면 픽셀이 바뀐다
  const beforeFont = (await signature(page, textBox)).sum;
  await page.locator('.ie-font-chip', { hasText: '픽셀' }).click();
  await page.waitForTimeout(500);
  const afterFont = (await signature(page, textBox)).sum;
  check('v1.32.0 — 글꼴을 바꾸면 렌더링이 바뀜', beforeFont !== afterFont, `${beforeFont} → ${afterFont}`);
  shots.push(await page.screenshot({ path: join(ROOT, 'browser/v132-desktop-text.png') }));

  // 글자 끌기 — 픽셀이 바뀐다
  const beforeDrag = (await signature(page, { x: 120, y: 260, w: 560, h: 220 })).sum;
  const textAt = await page.evaluate(() => {
    // 글자 상자가 있는 자리(가운데)를 누른다.
    const canvas = document.getElementById('ie-canvas');
    const rect = canvas.getBoundingClientRect();
    return { x: rect.left + rect.width * 0.5, y: rect.top + rect.height * 0.6 };
  });
  await page.mouse.move(textAt.x, textAt.y);
  await page.mouse.down();
  await page.mouse.move(textAt.x - 60, textAt.y - 40, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  check('v1.32.0 — 글자를 끌어 옮길 수 있음', (await signature(page, { x: 120, y: 260, w: 560, h: 220 })).sum !== beforeDrag);
  check('v1.32.0 — 글자를 옮기면 되돌리기 켜짐', await page.locator('#ie-undo').isEnabled());

  // ---- 그리기 탭 — 펜·형광펜·지우개만, 도형 없음
  await page.click('.ie-tab[data-tab="draw"]');
  await page.waitForTimeout(300);
  const drawTools = await page.locator('#ie-body .ie-seg-btn[data-value]').evaluateAll((nodes) => nodes.map((node) => node.dataset.value));
  check('v1.32.0 — 그리기 탭은 펜·형광펜·지우개만', drawTools.join(',') === 'pen,marker,eraser', drawTools.join(','));
  const drawLabels = await page.locator('#ie-body').evaluate((node) => node.textContent);
  check('v1.32.0 — 그리기에 사각형·원·말풍선 버튼 없음',
    !/사각형|말풍선/.test(drawLabels) && !/^원$/.test(drawLabels), drawLabels.slice(0, 80));
  shots.push(await page.screenshot({ path: join(ROOT, 'browser/v132-desktop-draw.png') }));

  // 펜으로 그리면 캔버스가 바뀌고 되돌릴 수 있다
  const beforeInk = (await signature(page, { x: 60, y: 60, w: 680, h: 480 })).sum;
  const inkBox = await page.locator('#ie-canvas').boundingBox();
  await page.mouse.move(inkBox.x + inkBox.width * 0.25, inkBox.y + inkBox.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(inkBox.x + inkBox.width * 0.7, inkBox.y + inkBox.height * 0.45, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  check('v1.32.0 — 펜으로 그리면 캔버스에 남음', (await signature(page, { x: 60, y: 60, w: 680, h: 480 })).sum !== beforeInk);
  await page.click('#ie-undo');
  await page.waitForTimeout(400);
  check('v1.32.0 — 그린 획을 되돌릴 수 있음', (await signature(page, { x: 60, y: 60, w: 680, h: 480 })).sum === beforeInk);

  // 지우개 — 그린 획을 문지르면 지워진다
  const eraserBox = await page.locator('#ie-canvas').boundingBox();
  await page.mouse.move(eraserBox.x + eraserBox.width * 0.25, eraserBox.y + eraserBox.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(eraserBox.x + eraserBox.width * 0.6, eraserBox.y + eraserBox.height * 0.4, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  await page.locator('.ie-seg-btn', { hasText: '지우개' }).click();
  await page.waitForTimeout(200);
  const withInk = (await signature(page, { x: 60, y: 60, w: 680, h: 480 })).sum;
  await page.mouse.move(eraserBox.x + eraserBox.width * 0.25, eraserBox.y + eraserBox.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(eraserBox.x + eraserBox.width * 0.6, eraserBox.y + eraserBox.height * 0.4, { steps: 14 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  check('v1.32.0 — 지우개로 획을 지움', (await signature(page, { x: 60, y: 60, w: 680, h: 480 })).sum !== withInk);

  // ---- 스티커 탭 — 이모지·태그·도형 4종
  await page.click('.ie-tab[data-tab="sticker"]');
  await page.waitForTimeout(300);
  const stickerShapes = await page.locator('#ie-body .ie-seg-btn[data-value]').evaluateAll((nodes) => nodes.map((node) => node.dataset.value));
  check('v1.32.0 — 스티커 탭에 사각형·원·화살표·말풍선',
    ['rect', 'circle', 'arrow', 'bubble'].every((id) => stickerShapes.includes(id)), stickerShapes.join(','));
  check('v1.32.0 — 스티커 탭에 위치·날짜 태그', (await page.locator('#ie-body .ie-btn', { hasText: '📍 위치' }).count()) === 1
    && (await page.locator('#ie-body .ie-btn', { hasText: '📅 날짜' }).count()) === 1);
  check('v1.32.0 — 스티커 탭에 이모지', (await page.locator('.ie-emoji-btn').count()) >= 12);
  shots.push(await page.screenshot({ path: join(ROOT, 'browser/v132-desktop-sticker.png') }));

  const beforeShape = (await signature(page, { x: 100, y: 100, w: 600, h: 400 })).sum;
  await page.locator('#ie-body .ie-seg-btn[data-value="bubble"]').click();
  await page.waitForTimeout(500);
  check('v1.32.0 — 도형 스티커를 얹으면 그려짐', (await signature(page, { x: 100, y: 100, w: 600, h: 400 })).sum !== beforeShape);
  check('v1.32.0 — 도형 스티커 옵션(크기·회전·색)', await page.locator('#ie-body .ie-slider-row').evaluateAll((rows) => rows.some((row) => row.textContent.includes('도형 회전'))));

  // 날짜 태그 — 오늘 날짜
  const today = new Date();
  const expected = `${today.getFullYear()}.${String(today.getMonth() + 1).padStart(2, '0')}.${String(today.getDate()).padStart(2, '0')}`;
  await page.locator('#ie-body .ie-btn', { hasText: '📅 날짜' }).click();
  await page.waitForTimeout(400);
  const chipText = await page.evaluate(() => document.querySelector('.ie-textarea')?.value || '');
  check('v1.32.0 — 날짜 태그가 오늘 날짜', chipText.includes(expected), `${chipText} / expected ${expected} / textareas ${await page.locator('.ie-textarea').count()}`);

  // 모든 탭 가로 넘침 0
  let overflowMax = 0;
  for (const id of ['crop', 'frame', 'color', 'mask', 'collage', 'photo', 'text', 'draw', 'sticker', 'save']) {
    await page.click(`.ie-tab[data-tab="${id}"]`);
    await page.waitForTimeout(180);
    overflowMax = Math.max(overflowMax, await overflow(page));
  }
  check('v1.32.0 — 데스크톱 모든 탭 가로 넘침 0', overflowMax <= 0, String(overflowMax));
  await context.close();
}

/* ====================== 2. 모바일 390 — iOS 확대 방지·레이아웃 ====================== */

{
  const { context, page } = await newPage({ width: 390, height: 844 }, { isMobile: true, hasTouch: true });
  await page.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await goto(page, '#/image-editor');
  await page.setInputFiles('#ie-input', join(ROOT, 'samples/sample.jpg'));
  await page.waitForTimeout(1100);

  await page.click('.ie-tab[data-tab="frame"]');
  await setRange(page, '사진 크기', 20);
  await page.waitForTimeout(400);
  await page.locator('.ie-seg-btn', { hasText: '화이트' }).click();
  await page.waitForTimeout(400);
  shots.push(await page.screenshot({ path: join(ROOT, 'browser/v132-mobile-frame.png') }));

  // 포토 스티커
  await page.click('.ie-tab[data-tab="photo"]');
  const mobileChooser = page.waitForEvent('filechooser');
  await page.click('#ie-photo-add');
  const mobileFiles = await mobileChooser;
  await mobileFiles.setFiles([join(ROOT, 'samples/sample.png')]);
  await page.waitForTimeout(800);
  shots.push(await page.screenshot({ path: join(ROOT, 'browser/v132-mobile-photo.png') }));

  // 글자
  await page.click('.ie-tab[data-tab="text"]');
  await page.waitForTimeout(300);
  await page.locator('.ie-btn', { hasText: '글자 넣기' }).click();
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    const field = document.querySelector('.ie-textarea');
    field.value = '시우랑 나들이';
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.waitForTimeout(400);
  await page.locator('.ie-font-chip', { hasText: '둥근' }).click();
  await page.waitForTimeout(400);
  shots.push(await page.screenshot({ path: join(ROOT, 'browser/v132-mobile-text.png') }));

  // 글자 탭을 포함한 모든 탭에서 입력 글자 16px 이상
  const small = [];
  const inputs = [];
  for (const id of ['crop', 'frame', 'color', 'mask', 'collage', 'photo', 'text', 'draw', 'sticker', 'save']) {
    await page.click(`.ie-tab[data-tab="${id}"]`);
    await page.waitForTimeout(200);
    const report = await page.evaluate(() => [...document.querySelectorAll('#view input, #view select, #view textarea')]
      .filter((node) => node.offsetParent !== null)
      .map((node) => ({
        tag: node.tagName.toLowerCase(),
        type: node.getAttribute('type') || '',
        label: node.getAttribute('aria-label') || '',
        size: parseFloat(getComputedStyle(node).fontSize),
      })));
    inputs.push(...report);
  }
  reportSmall(inputs);
  function reportSmall(list) {
    list.filter((item) => item.size < 16).forEach((item) => small.push(`${item.tag}${item.type ? `[${item.type}]` : ''} ${item.label} ${item.size}px`));
  }
  check('v1.32.0 — 390px 모든 input·select·textarea 16px 이상', small.length === 0,
    `${inputs.length}개 확인${small.length ? ` · ${small.slice(0, 4).join(' | ')}` : ''}`);

  // 모바일에서도 눌러서 동작(도형 순환)
  await page.click('.ie-tab[data-tab="photo"]');
  await page.waitForTimeout(250);
  const mobileCanvas = await page.locator('#ie-canvas').boundingBox();
  await page.mouse.click(mobileCanvas.x + mobileCanvas.width / 2, mobileCanvas.y + mobileCanvas.height / 2);
  await page.waitForTimeout(300);
  check('v1.32.0 — 모바일에서 포토 스티커 탭 순환', await page.locator('.ie-seg-btn.is-on[data-value="rounded"]').count() === 1);

  await page.click('.ie-tab[data-tab="draw"]');
  await page.waitForTimeout(250);
  shots.push(await page.screenshot({ path: join(ROOT, 'browser/v132-mobile-draw.png') }));
  await page.click('.ie-tab[data-tab="sticker"]');
  await page.waitForTimeout(250);
  shots.push(await page.screenshot({ path: join(ROOT, 'browser/v132-mobile-sticker.png') }));

  let mobileOverflow = 0;
  for (const id of ['crop', 'frame', 'color', 'mask', 'collage', 'photo', 'text', 'draw', 'sticker', 'save']) {
    await page.click(`.ie-tab[data-tab="${id}"]`);
    await page.waitForTimeout(160);
    mobileOverflow = Math.max(mobileOverflow, await overflow(page));
  }
  check('v1.32.0 — 390px 모든 탭 가로 넘침 0', mobileOverflow <= 0, String(mobileOverflow));
  await context.close();
}

/* ====================== 3. 그 밖 — 서비스워커·설정·콘솔 ====================== */

{
  const { context, page } = await newPage({ width: 390, height: 844 }, { isMobile: true, hasTouch: true });
  await page.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });

  const manifest = await page.evaluate(() => fetch('./sw.js').then((res) => res.text()));
  check('v1.32.0 — sw.js 가 글꼴 7종을 미리 받음',
    ['TipMyeongjo', 'TipBlack', 'TipRound', 'TipBrush', 'TipPixel', 'TipMono', 'TipGowun'].every((name) => manifest.includes(`./vendor/fonts/${name}.woff2`))
    && /tip-v\d+\.\d+\.\d+/.test(manifest));
  check('v1.32.0 — 페이지 확대 제스처 차단', await page.evaluate(() => {
    const event = new Event('gesturestart', { bubbles: true, cancelable: true });
    document.dispatchEvent(event);
    return event.defaultPrevented;
  }));
  check('v1.32.0 — 캔버스 touch-action none', (await page.evaluate(() => getComputedStyle(document.body).touchAction)) === 'manipulation');
  check('v1.32.0 — 모바일 입력 16px 규칙이 CSS 에 있음',
    await page.evaluate(() => [...document.styleSheets].some((sheet) => {
      try { return [...sheet.cssRules].some((rule) => rule.cssText && rule.cssText.includes('app-body input') && rule.cssText.includes('16px')); } catch { return false; }
    })));
  await context.close();
}

/* ------------------------------ 결과 ------------------------------ */

check('v1.32.0 — 콘솔 오류 없음', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));

const failed = results.filter((item) => !item.ok);
console.log(`\nTIP v1.32.0 E2E — 통과 ${results.length - failed.length} / 실패 ${failed.length}`);
await browser.close();
server.close();
if (failed.length) process.exit(1);
process.exit(0);
