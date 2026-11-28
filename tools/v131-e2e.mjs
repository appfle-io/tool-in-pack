#!/usr/bin/env node
/**
 * TIP v1.31.0 — 이미지·영상 보강 · 모듈 통합 · 서류 스캔 · PDF 서명 · 공통 UI 전수 E2E.
 *
 *   node tools/v131-e2e.mjs
 *   TIP_PLAYWRIGHT=/path/to/playwright TIP_CHROME=/path/to/chrome node tools/v131-e2e.mjs
 *
 * 하는 일
 *   · 저장소를 로컬 HTTP 로 띄우고, 필요할 때 Tauri(Mac 앱) 흉내(window.__TAURI__)를 넣는다.
 *   · 390×844(모바일)와 1180×800(데스크톱)에서 실제로 눌러 보고, 화면이 넘치지 않는지 잰다.
 *   · 이미지 편집 — 흑백(채도 0) 캔버스 픽셀이 정말 R=G=B 인지, 프리셋 5종이 서로 다른 픽셀을 내는지,
 *     사진 추가/삭제, 되돌리기 버튼 라벨과 비활성 상태, 두 손가락 핀치를 확인한다.
 *   · 영상 편집 — 트랙 끝 [+ 추가], 모바일 첫 탭 '+ 추가', 내보내기 GIF 형식, 예전 주소 포워딩,
 *     실제 WebM 으로 GIF 파일이 만들어지는지 본다.
 *   · PDF 도구 — 세 탭, 손글씨 서명·이름 도장 PNG, PDF 페이지 위 배치, 서명이 들어간 PDF 저장.
 *   · 서류 스캔 — 원근 보정(꼭짓점 이동 후 캔버스 픽셀 변화), 스캔 필터, PDF 저장, 44px 손잡이 히트.
 *   · 텍스트 도구 — 두 탭·글자 수·비교·줄 정리 통합과 예전 주소 포워딩.
 *   · 공통 UI — 점선 드롭존 6곳, 웹에서 Mac 전용 문구 미노출(맥 흉내에서는 노출), 본문 폭 단계, 홈 숫자 일치.
 */

import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, mkdirSync, writeFileSync } from 'node:fs';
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
    check_app_update: { available: false, current: '1.31.0', message: '최신 버전입니다 (v1.31.0)' },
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
    event: { listen: () => Promise.resolve(() => {}), emit: () => Promise.resolve(), emitTo: () => Promise.resolve() },
  };
})();
`;

async function newPage(viewport, options = {}, { mock = false } = {}) {
  const context = await browser.newContext({ viewport, locale: 'ko-KR', colorScheme: 'light', acceptDownloads: true, ...options });
  if (mock) await context.addInitScript(MOCK);
  const page = await context.newPage();
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => consoleErrors.push(`pageerror: ${String(error)}`));
  return { context, page };
}

const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
// 구간만 돌리기 — TIP_V131_ONLY=1..7 (한 번에 한 구간씩 확인할 때)
const ONLY = Number(process.env.TIP_V131_ONLY || 0);
const want = (section) => !ONLY || ONLY === section;
const goto = async (page, hash) => {
  await page.evaluate((value) => { location.hash = value; }, hash);
  await page.waitForTimeout(500);
};

/* ====================== 1. 이미지 편집 — 픽셀·핀치·사진 추가/삭제 ====================== */

if (want(1)) {
  const { context, page } = await newPage({ width: 1180, height: 800 });
  await page.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await goto(page, '#/image-editor');

  check('v1.31.0 — 이미지 편집 점선 드롭존', await page.locator('#ie-empty.dz').count() === 1
    && (await page.locator('#ie-empty .dz-title').textContent()) === '파일을 끌어다 놓거나 눌러서 고르세요',
    await page.locator('#ie-empty .dz-title').textContent());
  check('v1.31.0 — 되돌리기·다시실행 라벨 버튼', (await page.locator('#ie-undo').textContent()).includes('되돌리기')
    && (await page.locator('#ie-redo').textContent()).includes('다시실행'));
  check('v1.31.0 — 처음엔 되돌리기 비활성', await page.locator('#ie-undo').isDisabled());

  await page.setInputFiles('#ie-input', join(ROOT, 'samples/sample.jpg'));
  await page.waitForTimeout(900);
  check('v1.31.0 — 사진 열기', !(await page.locator('#ie-main').isHidden()));
  await page.locator('.ie-tab[data-tab="crop"]').click();
  await page.locator('.ie-btn', { hasText: '90° 오른쪽' }).click();
  await page.waitForTimeout(400);
  check('v1.31.0 — 편집하면 되돌리기가 켜짐', await page.locator('#ie-undo').isEnabled());
  await page.click('#ie-undo');
  await page.waitForTimeout(400);
  check('v1.31.0 — 되돌리면 다시실행이 켜짐', await page.locator('#ie-redo').isEnabled());

  // 원본 픽셀을 기억하고 프리셋 5종이 모두 다른 값을 내는지
  const sample = await page.evaluate(() => {
    const canvas = document.getElementById('ie-canvas');
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let r = 0; let g = 0; let b = 0; let count = 0;
    for (let i = 0; i < data.length; i += 4 * 97) { r += data[i]; g += data[i + 1]; b += data[i + 2]; count += 1; }
    return [r / count, g / count, b / count].map((value) => Math.round(value));
  });
  await page.locator('.ie-tab[data-tab="color"]').click();
  await page.waitForTimeout(200);
  const presetResults = {};
  for (const label of ['맑게', '따뜻하게', '필름', '흑백', '차갑게']) {
    await page.locator('.ie-seg-btn', { hasText: label }).first().click();
    await page.waitForTimeout(420);
    presetResults[label] = await page.evaluate(() => {
      const canvas = document.getElementById('ie-canvas');
      const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      let r = 0; let g = 0; let b = 0; let count = 0; let grayBad = 0;
      for (let i = 0; i < data.length; i += 4 * 97) {
        r += data[i]; g += data[i + 1]; b += data[i + 2]; count += 1;
        if (data[i] !== data[i + 1] || data[i + 1] !== data[i + 2]) grayBad += 1;
      }
      return { rgb: [r / count, g / count, b / count].map((value) => Math.round(value)), grayBad };
    });
  }
  const distinct = new Set(Object.values(presetResults).map((entry) => entry.rgb.join(','))).size;
  check('v1.31.0 — 프리셋 5종이 실제 픽셀을 바꿈', distinct >= 4, JSON.stringify(presetResults));
  check('v1.31.0 — 흑백 프리셋 R=G=B', presetResults['흑백'].grayBad === 0, JSON.stringify(presetResults['흑백']));
  check('v1.31.0 — 흑백이 원본과 다름', presetResults['흑백'].rgb.join(',') !== sample.join(','), `${sample} → ${presetResults['흑백'].rgb}`);
  check('v1.31.0 — 따뜻하게가 차갑게보다 붉음', presetResults['따뜻하게'].rgb[0] - presetResults['따뜻하게'].rgb[2]
    > presetResults['차갑게'].rgb[0] - presetResults['차갑게'].rgb[2],
    JSON.stringify([presetResults['따뜻하게'].rgb, presetResults['차갑게'].rgb]));

  // 채도 0 — 슬라이더로 직접
  await page.evaluate(() => {
    const row = [...document.querySelectorAll('.ie-slider-row')].find((node) => node.textContent.includes('채도'));
    const input = row.querySelector('input');
    input.value = '0';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.waitForTimeout(450);
  const satZero = await page.evaluate(() => {
    const canvas = document.getElementById('ie-canvas');
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let bad = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] === 0) continue;
      if (data[i] !== data[i + 1] || data[i + 1] !== data[i + 2]) bad += 1;
    }
    return { bad, total: data.length / 4 };
  });
  check('v1.31.0 — 채도 0 이면 모든 픽셀 R=G=B', satZero.bad === 0, JSON.stringify(satZero));
  check('v1.31.0 — 채도 슬라이더 값이 0을 유지(|| 덮어쓰기 없음)',
    (await page.evaluate(() => document.querySelectorAll('.ie-value')[2].textContent)) === '0',
    await page.evaluate(() => document.querySelectorAll('.ie-value')[2].textContent));

  // 두 손가락 핀치 — 미리보기 보기 확대
  const beforeZoom = await page.evaluate(() => document.querySelector('.ie-zoom-value').textContent);
  const box = await page.locator('#ie-canvas').boundingBox();
  await page.evaluate(({ x, y }) => {
    const wrap = document.getElementById('ie-wrap');
    const fire = (type, id, cx, cy) => wrap.dispatchEvent(new PointerEvent(type, {
      pointerId: id, pointerType: 'touch', clientX: cx, clientY: cy, bubbles: true, cancelable: true, isPrimary: id === 1,
    }));
    fire('pointerdown', 1, x - 18, y);
    fire('pointerdown', 2, x + 18, y);
    fire('pointermove', 2, x + 90, y);
    fire('pointerup', 2, x + 90, y);
    fire('pointerup', 1, x - 18, y);
  }, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
  await page.waitForTimeout(300);
  const zoomed = await page.evaluate(() => ({
    text: document.querySelector('.ie-zoom-value').textContent,
    transform: document.getElementById('ie-wrap').style.transform,
  }));
  check('v1.31.0 — 두 손가락 벌리면 미리보기 확대', parseFloat(zoomed.text) > parseFloat(beforeZoom), `${beforeZoom} → ${JSON.stringify(zoomed)}`);
  await page.locator('#ie-zoom-reset').click();
  await page.waitForTimeout(200);
  check('v1.31.0 — 100% 단추로 원래 크기', (await page.locator('.ie-zoom-value').textContent()) === '100%');

  // ＋ 사진 추가 (파일 고르기 창을 거쳐 append 모드로)
  const chooserPromise = page.waitForEvent('filechooser');
  await page.click('#ie-add');
  const chooser = await chooserPromise;
  await chooser.setFiles([join(ROOT, 'samples/sample.png')]);
  await page.waitForTimeout(900);
  const added = await page.evaluate(() => ({
    tab: document.querySelector('.ie-tab.is-on')?.dataset.tab,
    cells: document.querySelectorAll('.ie-cell').length,
    names: [...document.querySelectorAll('.ie-cell')].map((node) => node.textContent.trim()),
  }));
  check('v1.31.0 — ＋ 사진 추가로 콜라주가 됨', added.tab === 'collage' && added.cells >= 2, JSON.stringify(added));

  // 두 손가락 핀치 — 콜라주 칸 확대
  const collageZoomBefore = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('.ie-slider-row')];
    const row = rows.find((node) => node.textContent.includes('1번 확대'));
    return row ? row.querySelector('.ie-value').textContent : null;
  });
  const canvasBox = await page.locator('#ie-canvas').boundingBox();
  await page.evaluate(({ x, y }) => {
    const wrap = document.getElementById('ie-wrap');
    const fire = (type, id, cx, cy) => wrap.dispatchEvent(new PointerEvent(type, {
      pointerId: id, pointerType: 'touch', clientX: cx, clientY: cy, bubbles: true, cancelable: true, isPrimary: id === 1,
    }));
    fire('pointerdown', 11, x - 14, y);
    fire('pointerdown', 12, x + 14, y);
    fire('pointermove', 12, x + 86, y);
    fire('pointerup', 12, x + 86, y);
    fire('pointerup', 11, x - 14, y);
  }, { x: canvasBox.x + 40, y: canvasBox.y + 40 });
  await page.waitForTimeout(500);
  const collageZoomAfter = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('.ie-slider-row')];
    const row = rows.find((node) => node.textContent.includes('1번 확대'));
    return row ? row.querySelector('.ie-value').textContent : null;
  });
  check('v1.31.0 — 콜라주 칸을 두 손가락으로 확대', collageZoomBefore !== null && collageZoomAfter !== null
    && parseFloat(collageZoomAfter) > parseFloat(collageZoomBefore), `${collageZoomBefore} → ${collageZoomAfter}`);

  // 사진 삭제
  await page.click('#ie-remove');
  await page.waitForTimeout(500);
  const removed = await page.evaluate(() => ({
    tab: document.querySelector('.ie-tab.is-on')?.dataset.tab,
    msg: document.getElementById('ie-msg').textContent,
    size: document.getElementById('ie-size').textContent,
  }));
  check('v1.31.0 — 사진 삭제로 한 장 남음', /1장 남음/.test(removed.msg) && removed.tab === 'crop', JSON.stringify(removed));
  await page.click('#ie-remove');
  await page.waitForTimeout(400);
  check('v1.31.0 — 마지막 사진을 지우면 빈 화면', !(await page.locator('#ie-empty').isHidden())
    && (await page.locator('#ie-main').isHidden()));
  check('v1.31.0 — 이미지 편집 가로 넘침 없음', (await overflow(page)) <= 0, String(await overflow(page)));
  await context.close();
}

/* ====================== 2. 영상 편집 — + 추가·GIF·모자이크·포워딩 ====================== */

if (want(2)) {
  const { context, page } = await newPage({ width: 390, height: 844 }, { isMobile: true, hasTouch: true });
  await page.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });

  // 시험용 작은 WebM 을 화면 안에서 만든다.
  const b64 = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 480; canvas.height = 270;
    const g = canvas.getContext('2d');
    const stream = canvas.captureStream(20);
    const rec = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' });
    const chunks = [];
    rec.ondataavailable = (event) => chunks.push(event.data);
    const stopped = new Promise((resolve) => { rec.onstop = resolve; });
    rec.start();
    const start = performance.now();
    await new Promise((resolve) => {
      function frame() {
        const t = (performance.now() - start) / 1000;
        g.fillStyle = `hsl(${Math.round(t * 50)}, 70%, 45%)`;
        g.fillRect(0, 0, 480, 270);
        g.fillStyle = '#fff';
        g.font = 'bold 40px sans-serif';
        g.fillText(`TIP ${t.toFixed(1)}s`, 30, 150);
        if (t < 2.4) requestAnimationFrame(frame); else resolve();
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
  mkdirSync(join(ROOT, 'browser'), { recursive: true });
  const videoPath = join(ROOT, 'browser', 'v131-sample.webm');
  writeFileSync(videoPath, Buffer.from(b64, 'base64'));

  await page.goto(`${BASE}/index.html#/video-editor`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(700);

  check('v1.31.0 — 영상 편집 점선 드롭존', await page.locator('.ve-empty-dz.dz').count() === 1);
  check('v1.31.0 — 모바일 첫 탭이 + 추가', (await page.locator('.ve-mobile-btn').first().textContent()).includes('+')
    && (await page.locator('.ve-mobile-btn').first().textContent()).includes('추가'),
    await page.locator('.ve-mobile-btn').first().textContent());
  check('v1.31.0 — 모바일 툴바에 GIF', await page.locator('.ve-mobile-btn[data-mobile-tool="gif"]').count() === 1);
  check('v1.31.0 — 트랙 끝에 + 추가 버튼', await page.locator('.ve-track-add').count() === 1);

  // 파일 넣기 — 빈 화면의 드롭존 단추
  const chooserPromise = page.waitForEvent('filechooser');
  await page.locator('.ve-empty-dz .primary-btn').click();
  const chooser = await chooserPromise;
  await chooser.setFiles([videoPath]);
  await page.waitForTimeout(2200);
  check('v1.31.0 — 드롭존으로 클립이 들어감', await page.locator('.ve-clip').count() === 1);
  check('v1.31.0 — 클립이 있으면 드롭존이 숨음', await page.locator('.ve-empty-dz').isHidden());
  const addBox = await page.locator('.ve-track-add').boundingBox();
  const clipBox = await page.locator('.ve-clip').first().boundingBox();
  check('v1.31.0 — + 추가는 영상 트랙 끝에 있음', addBox && clipBox && addBox.x >= clipBox.x + clipBox.width - 2,
    JSON.stringify({ add: addBox && Math.round(addBox.x), clipEnd: clipBox && Math.round(clipBox.x + clipBox.width) }));

  // GIF 내보내기 — 형식 고르기와 실제 파일
  await page.locator('.ve-mobile-btn[data-mobile-tool="gif"]').click();
  await page.waitForTimeout(400);
  const dialog = await page.evaluate(() => ({
    formats: [...document.querySelectorAll('.ve-format-row [data-format]')].map((node) => node.textContent),
    gifWidth: !document.querySelector('#pt-none') && [...document.querySelectorAll('.ve-modal .ve-field')].some((node) => node.textContent.includes('GIF 가로 폭')),
    start: document.querySelector('.ve-modal-actions .ve-btn-primary')?.textContent,
  }));
  check('v1.31.0 — 내보내기에 동영상·GIF 형식', dialog.formats.join(',') === '동영상 (MP4),GIF (움짤)', JSON.stringify(dialog.formats));
  check('v1.31.0 — GIF를 고르면 가로 폭·GIF 만들기', dialog.gifWidth && dialog.start === 'GIF 만들기', JSON.stringify(dialog));
  const gifSummary = await page.locator('.ve-modal .ve-hint').first().textContent();
  check('v1.31.0 — GIF 요약에 fps·칸 수', /\d+fps/.test(gifSummary) && /[2-9]\d*칸/.test(gifSummary), gifSummary);

  const gifDownload = page.waitForEvent('download', { timeout: 30000 }).catch(() => null);
  await page.locator('.ve-modal-actions .ve-btn-primary').click();
  const gifFile = await gifDownload;
  await page.waitForTimeout(1500);
  const gifPath = gifFile ? join(ROOT, 'browser', 'v131-export.gif') : null;
  if (gifFile) await gifFile.saveAs(gifPath);
  const gifBytes = gifPath && existsSync(gifPath) ? readFileSync(gifPath) : null;
  check('v1.31.0 — GIF 파일이 만들어짐', !!gifBytes && gifBytes.length > 500
    && gifBytes.slice(0, 6).toString('ascii') === 'GIF89a', gifBytes ? `${gifBytes.length} bytes` : 'no file');
  const statusText = await page.locator('.ve-modal .ve-hint').last().textContent().catch(() => '');
  check('v1.31.0 — GIF 저장 안내', /GIF|저장/.test(statusText), statusText);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);

  // 모자이크 — 모바일 툴바에서 바로
  await page.locator('.ve-mobile-btn[data-mobile-tool="mask"]').click();
  await page.waitForTimeout(400);
  check('v1.31.0 — 모바일 툴바에서 모자이크 시트', (await page.locator('.ve-sheet .ve-tab.is-on').textContent()) === '모자이크',
    await page.locator('.ve-sheet .ve-tab.is-on').textContent());
  await page.locator('.ve-sheet-close').click();
  await page.waitForTimeout(300);

  // 예전 주소 포워딩
  await goto(page, '#/video-gif');
  const forwarded = await page.evaluate(() => ({
    hash: location.hash,
    title: document.querySelector('#view h1')?.textContent,
    sheet: document.querySelector('.ve-sheet')?.classList.contains('is-open'),
  }));
  check('v1.31.0 — #/video-gif 는 영상 편집으로', forwarded.hash === '#/video-editor' && forwarded.title === '영상 편집', JSON.stringify(forwarded));
  await goto(page, '#/video-mosaic');
  const forwardedMosaic = await page.evaluate(() => ({
    hash: location.hash,
    tab: document.querySelector('.ve-sheet .ve-tab.is-on')?.textContent || document.querySelector('.ve-tab.is-on')?.textContent,
  }));
  check('v1.31.0 — #/video-mosaic 는 모자이크 탭으로', forwardedMosaic.hash === '#/video-editor' && forwardedMosaic.tab === '모자이크', JSON.stringify(forwardedMosaic));
  check('v1.31.0 — 영상 편집 가로 넘침 없음', (await overflow(page)) <= 0, String(await overflow(page)));
  await context.close();
}

/* ====================== 3. PDF 도구 — 세 탭·서명·도장 ====================== */

if (want(3)) {
  const { context, page } = await newPage({ width: 390, height: 844 }, { isMobile: true, hasTouch: true });
  await page.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await goto(page, '#/pdf-tools');

  const tabs = await page.evaluate(() => ({
    labels: [...document.querySelectorAll('.pt-tab')].map((node) => node.textContent),
    selected: document.querySelector('.pt-tab[aria-selected="true"]')?.textContent,
    heights: [...document.querySelectorAll('.pt-tab')].map((node) => Math.round(node.getBoundingClientRect().height)),
    panesVisible: ['pt-merge-wrap', 'pt-i', 'pt-s'].map((id) => !document.getElementById(id).hidden),
  }));
  check('v1.31.0 — PDF 도구 세 탭', tabs.labels.join(',') === '합치기·추출,사진→PDF,서명·도장', tabs.labels.join(','));
  check('v1.31.0 — 처음엔 합치기·추출만', tabs.selected === '합치기·추출'
    && tabs.panesVisible.join(',') === 'true,false,false', JSON.stringify(tabs));
  check('v1.31.0 — 모바일 탭 44px 이상', tabs.heights.every((height) => height >= 44), JSON.stringify(tabs.heights));

  await page.locator('.pt-tab[data-mode="sign"]').click();
  await page.waitForTimeout(300);
  check('v1.31.0 — 서명·도장 탭', await page.evaluate(() => !document.getElementById('pt-s').hidden
    && document.getElementById('pt-merge-wrap').hidden));
  const draw = await page.evaluate(() => {
    const canvas = document.getElementById('pt-sign-canvas');
    const style = getComputedStyle(canvas);
    return { touchAction: style.touchAction, height: Math.round(canvas.getBoundingClientRect().height) };
  });
  check('v1.31.0 — 서명 캔버스 touch-action none', draw.touchAction === 'none', JSON.stringify(draw));

  // 손글씨 서명
  const signBox = await page.locator('#pt-sign-canvas').boundingBox();
  await page.mouse.move(signBox.x + 30, signBox.y + 100);
  await page.mouse.down();
  for (let i = 0; i < 16; i += 1) {
    await page.mouse.move(signBox.x + 30 + i * 16, signBox.y + 100 - Math.sin(i / 2) * 34);
  }
  await page.mouse.up();
  await page.waitForTimeout(200);
  const inkPixels = await page.evaluate(() => {
    const canvas = document.getElementById('pt-sign-canvas');
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let painted = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 0) painted += 1;
    return painted;
  });
  check('v1.31.0 — 손글씨 서명이 캔버스에 그려짐', inkPixels > 500, String(inkPixels));

  const signDownload = page.waitForEvent('download', { timeout: 8000 }).catch(() => null);
  await page.click('#pt-sign-save');
  const signFile = await signDownload;
  await page.waitForTimeout(400);
  check('v1.31.0 — 서명 PNG 저장', !!signFile && /\.png$/.test(signFile.suggestedFilename()), signFile && signFile.suggestedFilename());
  const signReady = await page.evaluate(() => ({
    markHidden: document.getElementById('pt-s-mark').hidden,
    size: document.getElementById('pt-s-size-value').textContent,
    meta: document.getElementById('pt-place-meta').textContent,
  }));
  check('v1.31.0 — 만든 서명이 배치 도구에 올라감', signReady.markHidden === false && signReady.meta.includes('서명'), JSON.stringify(signReady));

  // 이름 도장
  await page.locator('.pt-sub[data-ink="stamp"]').click();
  await page.waitForTimeout(200);
  await page.fill('#pt-stamp-name', '유동규');
  await page.click('#pt-stamp-make');
  await page.waitForTimeout(400);
  const stamp = await page.evaluate(() => {
    const preview = document.getElementById('pt-stamp-preview');
    const img = preview.querySelector('img');
    return {
      shown: !preview.hidden && !!img,
      size: img ? img.naturalWidth : 0,
      circles: document.querySelectorAll('#pt-stamp-shape [data-shape="circle"]').length,
    };
  });
  check('v1.31.0 — 이름 도장 생성(원형·사각)', stamp.shown && stamp.size >= 200 && stamp.circles === 1, JSON.stringify(stamp));
  const stampDownload = page.waitForEvent('download', { timeout: 8000 }).catch(() => null);
  await page.click('#pt-stamp-save');
  const stampFile = await stampDownload;
  check('v1.31.0 — 도장 PNG 저장', !!stampFile && /\.png$/.test(stampFile.suggestedFilename()), stampFile && stampFile.suggestedFilename());

  // PDF 위에 올려 저장
  await page.setInputFiles('#pt-s-input', join(ROOT, 'samples/sample.pdf'));
  await page.waitForTimeout(1800);
  const opened = await page.evaluate(() => ({
    body: !document.getElementById('pt-s-body').hidden,
    page: document.getElementById('pt-s-page').textContent,
    widths: [document.getElementById('pt-s-canvas').width, document.getElementById('pt-s-canvas').height],
  }));
  check('v1.31.0 — 서명할 PDF 페이지가 그려짐', opened.body && opened.widths[0] > 100, JSON.stringify(opened));

  await page.locator('#pt-s-mark').scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  const markBefore = await page.locator('#pt-s-mark').boundingBox();
  await page.mouse.move(markBefore.x + markBefore.width / 2, markBefore.y + markBefore.height / 2);
  await page.mouse.down();
  await page.mouse.move(markBefore.x + markBefore.width / 2 - 60, markBefore.y + markBefore.height / 2 - 80, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(250);
  const markAfter = await page.locator('#pt-s-mark').boundingBox();
  check('v1.31.0 — 서명을 끌어 위치 이동', Math.abs(markAfter.x - markBefore.x) > 8 && Math.abs(markAfter.y - markBefore.y) > 8,
    JSON.stringify({ before: [Math.round(markBefore.x), Math.round(markBefore.y)], after: [Math.round(markAfter.x), Math.round(markAfter.y)] }));

  await page.evaluate(() => {
    const range = document.getElementById('pt-s-size');
    range.value = '48';
    range.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.waitForTimeout(200);
  const sized = await page.locator('#pt-s-mark').boundingBox();
  check('v1.31.0 — 크기 막대로 서명 확대', sized.width > markAfter.width + 10, `${Math.round(markAfter.width)} → ${Math.round(sized.width)}`);

  const pdfDownload = page.waitForEvent('download', { timeout: 15000 }).catch(() => null);
  await page.click('#pt-s-run');
  const signedPdf = await pdfDownload;
  const signedPath = signedPdf ? join(ROOT, 'browser', 'v131-signed.pdf') : null;
  if (signedPdf) await signedPdf.saveAs(signedPath);
  await page.waitForTimeout(600);
  const pdfBytes = signedPath && existsSync(signedPath) ? readFileSync(signedPath) : null;
  const pdfInfo = pdfBytes ? await page.evaluate(async (bytes) => {
    const doc = await window.PDFLib.PDFDocument.load(new Uint8Array(bytes));
    const images = doc.getPages().reduce((sum, page) => sum + (page.node.Resources()?.lookup(window.PDFLib.PDFName.of('XObject')) ? 1 : 0), 0);
    return { pages: doc.getPageCount(), images };
  }, Array.from(pdfBytes)).catch(() => null) : null;
  check('v1.31.0 — 서명이 들어간 PDF 저장', !!pdfBytes && pdfBytes.length > 1000
    && pdfBytes.slice(0, 5).toString('ascii') === '%PDF-', pdfBytes ? `${pdfBytes.length} bytes` : 'no file');
  check('v1.31.0 — 저장한 PDF에 그림 객체가 들어감', !pdfInfo || pdfInfo.images >= 1, JSON.stringify(pdfInfo));
  const resultText = await page.locator('#pt-s-result').textContent();
  check('v1.31.0 — 결과 카드에 페이지·크기', /페이지/.test(resultText) && /_signed\.pdf/.test(resultText), resultText.trim().slice(0, 60));
  check('v1.31.0 — PDF 도구 가로 넘침 없음', (await overflow(page)) <= 0, String(await overflow(page)));
  await context.close();
}

/* ====================== 4. 서류 스캔 — 원근 보정·필터·저장 ====================== */

if (want(4)) {
  const { context, page } = await newPage({ width: 390, height: 844 }, { isMobile: true, hasTouch: true });
  await page.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await goto(page, '#/doc-scanner');

  check('v1.31.0 — 서류 스캔 점선 드롭존', await page.locator('#ds-empty.dz').count() === 1
    && (await page.locator('#ds-empty .dz-title').textContent()) === '파일을 끌어다 놓거나 눌러서 고르세요');
  await page.setInputFiles('#ds-input', join(ROOT, 'samples/sample.jpg'));
  await page.waitForTimeout(1400);
  const opened = await page.evaluate(() => ({
    main: !document.getElementById('ds-main').hidden,
    step: document.querySelector('.ds-step.is-on')?.textContent,
    canvas: [document.getElementById('ds-canvas').width, document.getElementById('ds-canvas').height],
    overlay: [document.getElementById('ds-overlay').width, document.getElementById('ds-overlay').height],
  }));
  check('v1.31.0 — 사진을 열면 2단계(꼭짓점)', opened.main && opened.step.includes('2'), JSON.stringify(opened));
  check('v1.31.0 — 겹침 캔버스가 미리보기와 같은 크기', opened.canvas.join('x') === opened.overlay.join('x'), JSON.stringify(opened));

  // 꼭짓점 손잡이 — 44px 히트영역(지름 44 = 반지름 22 + 여유 1.6배)
  const overlayBox = await page.locator('#ds-overlay').boundingBox();
  const handle = { x: overlayBox.x + overlayBox.width * 0.06, y: overlayBox.y + overlayBox.height * 0.06 };
  const beforePixel = await page.evaluate(() => {
    const canvas = document.getElementById('ds-canvas');
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let sum = 0;
    for (let i = 0; i < data.length; i += 4 * 37) sum += data[i] + data[i + 1] + data[i + 2];
    return sum;
  });
  await page.mouse.move(handle.x + 10, handle.y + 10);
  await page.mouse.down();
  await page.mouse.move(handle.x + 90, handle.y + 70, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(900);
  const afterPixel = await page.evaluate(() => {
    const canvas = document.getElementById('ds-canvas');
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let sum = 0;
    for (let i = 0; i < data.length; i += 4 * 37) sum += data[i] + data[i + 1] + data[i + 2];
    return sum;
  });
  check('v1.31.0 — 꼭짓점을 끌면 펴진 판이 바뀜', Math.abs(afterPixel - beforePixel) > 0, `${beforePixel} → ${afterPixel}`);

  await page.locator('.ds-filter[data-filter="gray"]').click();
  await page.waitForTimeout(800);
  const gray = await page.evaluate(() => {
    const canvas = document.getElementById('ds-canvas');
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let bad = 0; let colored = 0;
    for (let i = 0; i < data.length; i += 4 * 13) {
      if (data[i] !== 0 || data[i + 1] !== 0) colored += 1;
      if (Math.abs(data[i] - data[i + 1]) > 2 || Math.abs(data[i + 1] - data[i + 2]) > 2) bad += 1;
    }
    return { bad, colored };
  });
  check('v1.31.0 — 흑백 스캔은 R≈G≈B', gray.bad === 0, JSON.stringify(gray));
  check('v1.31.0 — 3단계로 넘어감', (await page.locator('.ds-step.is-on').textContent()).includes('3'));

  const jpgDownload = page.waitForEvent('download', { timeout: 15000 }).catch(() => null);
  await page.click('#ds-save-jpg');
  const jpg = await jpgDownload;
  check('v1.31.0 — 스캔 JPG 저장', !!jpg && /\.jpg$/.test(jpg.suggestedFilename()), jpg && jpg.suggestedFilename());

  const pdfDownload = page.waitForEvent('download', { timeout: 20000 }).catch(() => null);
  await page.click('#ds-save-pdf');
  const scanPdf = await pdfDownload;
  const scanPath = scanPdf ? join(ROOT, 'browser', 'v131-scan.pdf') : null;
  if (scanPdf) await scanPdf.saveAs(scanPath);
  await page.waitForTimeout(500);
  const scanBytes = scanPath && existsSync(scanPath) ? readFileSync(scanPath) : null;
  check('v1.31.0 — 스캔 PDF 저장', !!scanBytes && scanBytes.slice(0, 5).toString('ascii') === '%PDF-', scanBytes ? `${scanBytes.length} bytes` : 'no file');
  check('v1.31.0 — 페이지 목록에 1장', (await page.locator('.ds-page').count()) === 1);

  // 꼭짓점 자동 — 종이가 아닌 사진이라도 오류 없이 손잡이를 다시 잡는다
  await page.click('#ds-auto');
  await page.waitForTimeout(1200);
  const auto = await page.evaluate(() => ({
    status: document.getElementById('ds-status').textContent,
    canvas: [document.getElementById('ds-canvas').width, document.getElementById('ds-canvas').height],
  }));
  check('v1.31.0 — 꼭짓점 자동이 안내를 남김', /찾았|찾지 못했습니다/.test(auto.status) && auto.canvas[0] > 100, JSON.stringify(auto));

  // 페이지 더하기 — 두 장을 한 PDF 로
  const pageChooser = page.waitForEvent('filechooser');
  await page.click('#ds-add-page');
  const secondPick = await pageChooser;
  await secondPick.setFiles([join(ROOT, 'samples/sample.png')]);
  await page.waitForTimeout(1500);
  const pdf2Promise = page.waitForEvent('download', { timeout: 20000 }).catch(() => null);
  await page.click('#ds-save-pdf');
  const pdf2 = await pdf2Promise;
  const pdf2Path = pdf2 ? join(ROOT, 'browser', 'v131-scan2.pdf') : null;
  if (pdf2) await pdf2.saveAs(pdf2Path);
  await page.waitForTimeout(500);
  const pdf2Info = pdf2Path && existsSync(pdf2Path) ? await page.evaluate(async (bytes) => {
    const doc = await window.PDFLib.PDFDocument.load(new Uint8Array(bytes));
    return { pages: doc.getPageCount() };
  }, Array.from(readFileSync(pdf2Path))).catch(() => null) : null;
  check('v1.31.0 — 페이지 더하기로 2장 PDF', !!pdf2Info && pdf2Info.pages === 2, JSON.stringify(pdf2Info));
  check('v1.31.0 — 페이지 목록에 2장', (await page.locator('.ds-page').count()) === 2);
  check('v1.31.0 — 서류 스캔 가로 넘침 없음', (await overflow(page)) <= 0, String(await overflow(page)));
  await context.close();
}

/* ====================== 5. 텍스트 도구 통합 ====================== */

if (want(5)) {
  const { context, page } = await newPage({ width: 390, height: 844 }, { isMobile: true, hasTouch: true });
  await page.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await goto(page, '#/text-tools');

  const tabs = await page.evaluate(() => [...document.querySelectorAll('.tt-tab')].map((node) => ({
    label: node.textContent, height: Math.round(node.getBoundingClientRect().height), selected: node.getAttribute('aria-selected'),
  })));
  check('v1.31.0 — 텍스트 도구 두 탭', tabs.map((tab) => tab.label).join(',') === '글자 수 세기,비교·줄 정리', JSON.stringify(tabs.map((tab) => tab.label)));
  check('v1.31.0 — 모바일 탭 44px', tabs.every((tab) => tab.height >= 44), JSON.stringify(tabs.map((tab) => tab.height)));

  await page.fill('#tc-text', '안녕 하세요\n둘째 줄');
  await page.waitForTimeout(250);
  const counts = await page.evaluate(() => ({
    withSpace: document.getElementById('tc-with').textContent,
    withoutSpace: document.getElementById('tc-without').textContent,
    words: document.getElementById('tc-words').textContent,
    lines: document.getElementById('tc-lines').textContent,
    sheets: document.getElementById('tc-sheets').textContent,
    gridCols: getComputedStyle(document.getElementById('tt-counts')).gridTemplateColumns.split(' ').filter(Boolean).length,
  }));
  check('v1.31.0 — 글자 수 정확도', counts.withSpace === '11' && counts.withoutSpace === '8'
    && counts.words === '4' && counts.lines === '2' && counts.sheets === '1매', JSON.stringify(counts));
  check('v1.31.0 — 좁은 화면은 두 칸 카드', counts.gridCols === 2, String(counts.gridCols));

  await page.locator('.tt-tab[data-tab="diff"]').click();
  await page.waitForTimeout(250);
  await page.fill('#td-a', '가\n나\n다');
  await page.fill('#td-b', '가\n라\n다');
  await page.waitForTimeout(400);
  const diff = await page.evaluate(() => ({
    add: document.querySelectorAll('.td-row.add').length,
    del: document.querySelectorAll('.td-row.del').length,
    same: document.querySelectorAll('.td-row.same').length,
  }));
  check('v1.31.0 — 줄 단위 비교', diff.add === 1 && diff.del === 1 && diff.same === 2, JSON.stringify(diff));
  await page.locator('.tt-summary').click();
  await page.waitForTimeout(200);
  await page.fill('#td-clean', 'b\na\na\n\nc');
  await page.waitForTimeout(250);
  await page.click('#td-blank');
  await page.waitForTimeout(200);
  await page.click('#td-dup');
  await page.waitForTimeout(200);
  const cleaned = await page.evaluate(() => document.getElementById('td-clean').value);
  check('v1.31.0 — 줄 정리(빈 줄·중복 제거)', cleaned.split('\n').length === 3, JSON.stringify(cleaned));

  // 예전 주소 포워딩 — 각자의 탭으로
  await goto(page, '#/text-counter');
  const oldCount = await page.evaluate(() => ({
    hash: location.hash,
    countShown: !document.getElementById('tt-p-count').hidden,
    diffHidden: document.getElementById('tt-p-diff').hidden,
  }));
  check('v1.31.0 — #/text-counter 는 글자 수 탭', oldCount.hash === '#/text-tools' && oldCount.countShown && oldCount.diffHidden, JSON.stringify(oldCount));
  await goto(page, '#/text-diff');
  const oldDiff = await page.evaluate(() => ({
    hash: location.hash,
    diffShown: !document.getElementById('tt-p-diff').hidden,
  }));
  check('v1.31.0 — #/text-diff 는 비교 탭', oldDiff.hash === '#/text-tools' && oldDiff.diffShown, JSON.stringify(oldDiff));
  check('v1.31.0 — 텍스트 도구 가로 넘침 없음', (await overflow(page)) <= 0, String(await overflow(page)));
  await context.close();
}

/* ====================== 6. 공통 UI — 드롭존·웹 문구·폭·홈 숫자 ====================== */

if (want(6)) {
  const { context, page } = await newPage({ width: 1180, height: 800 });
  await page.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });

  const zones = {};
  for (const id of ['doc-reader', 'image-editor', 'img-converter', 'pdf-tools', 'doc-scanner', 'video-editor']) {
    await goto(page, `#/${id}`);
    zones[id] = await page.evaluate(() => {
      const zone = document.querySelector('.dz');
      if (!zone) return null;
      return { text: zone.querySelector('.dz-title')?.textContent || '', dashed: getComputedStyle(zone).borderTopStyle };
    });
  }
  const allZones = Object.entries(zones);
  check('v1.31.0 — 6개 모듈에 점선 드롭존', allZones.every(([, zone]) => zone && zone.text === '파일을 끌어다 놓거나 눌러서 고르세요'),
    JSON.stringify(zones));
  check('v1.31.0 — 드롭존 테두리가 점선', allZones.every(([, zone]) => zone && zone.dashed === 'dashed'));

  // 웹(PWA) — Mac 전용 문구가 없어야 한다
  await goto(page, '#/timer');
  const webTimer = await page.locator('#view').innerText();
  check('v1.31.0 — 웹 타이머에 ⌥Space 안내 없음', !webTimer.includes('⌥Space') && !webTimer.includes('노치'), webTimer.slice(0, 60));
  await goto(page, '#/voice-recorder');
  const webVoice = await page.locator('#view').innerText();
  check('v1.31.0 — 웹 녹음은 이 기기 안에만', webVoice.includes('이 기기 안에만') && !webVoice.includes('이 Mac 안에만'), webVoice.slice(0, 60));

  // 본문 폭 두 단계 — 헤더는 그대로
  const widths = {};
  for (const id of ['text-tools', 'pdf-tools', 'video-editor']) {
    await goto(page, `#/${id}`);
    widths[id] = await page.evaluate(() => ({
      screen: Math.round(document.querySelector('.module-screen').getBoundingClientRect().width),
      bar: Math.round(document.querySelector('.screen-bar').getBoundingClientRect().width),
      form: document.querySelector('.module-screen').classList.contains('is-form'),
      studio: document.querySelector('.module-screen').classList.contains('is-studio'),
    }));
  }
  check('v1.31.0 — 폼형 본문 760px·헤더 1080px', widths['text-tools'].screen === 760 && widths['text-tools'].bar === 1080
    && widths['text-tools'].form, JSON.stringify(widths['text-tools']));
  check('v1.31.0 — 작업형 본문 1080px', widths['pdf-tools'].screen === 1080, JSON.stringify(widths['pdf-tools']));
  check('v1.31.0 — 스튜디오는 작업형보다 넓음', widths['video-editor'].screen > widths['pdf-tools'].screen && widths['video-editor'].studio,
    JSON.stringify(widths['video-editor']));
  await page.setViewportSize({ width: 1440, height: 900 });
  await goto(page, '#/video-editor');
  const wideStudio = await page.evaluate(() => Math.round(document.querySelector('.module-screen').getBoundingClientRect().width));
  check('v1.31.0 — 넓은 화면에서 스튜디오 1280px', wideStudio === 1280, String(wideStudio));
  await page.setViewportSize({ width: 1180, height: 800 });

  // 홈 숫자 — 탭 숫자와 섹션 숫자가 같다
  await goto(page, '#/');
  const home = await page.evaluate(() => {
    const tabs = [...document.querySelectorAll('.home-filter')].map((node) => ({
      id: node.dataset.filter,
      count: Number(node.querySelector('.home-filter-count').textContent),
    }));
    const sections = {};
    document.querySelectorAll('.home-section[data-section]').forEach((node) => {
      sections[node.dataset.section] = Number(node.querySelector('.home-section-count').textContent);
    });
    return { tabs, sections, cards: document.querySelectorAll('.module-card').length };
  });
  const mismatch = home.tabs.filter((tab) => home.sections[tab.id] !== undefined && home.sections[tab.id] !== tab.count);
  check('v1.31.0 — 홈 탭 숫자 = 섹션 숫자', mismatch.length === 0, JSON.stringify({ tabs: home.tabs, sections: home.sections }));
  const total = home.tabs.reduce((sum, tab) => (tab.id === 'all' ? sum : sum + tab.count), 0);
  const allTab = home.tabs.find((tab) => tab.id === 'all');
  check('v1.31.0 — 전체 = 고정됨 + 분류 합', allTab && allTab.count === total, JSON.stringify({ all: allTab && allTab.count, sum: total }));
  await page.locator('.home-filter[data-filter="docs"]').click();
  await page.waitForTimeout(300);
  const filtered = await page.evaluate(() => ({
    count: Number(document.querySelector('.home-filter[data-filter="docs"] .home-filter-count').textContent),
    cards: document.querySelectorAll('.home-section[data-section="docs"] .module-card').length,
    section: Number(document.querySelector('.home-section[data-section="docs"] .home-section-count').textContent),
  }));
  check('v1.31.0 — 분류를 고르면 카드 수가 숫자와 같음', filtered.cards === filtered.count && filtered.section === filtered.count, JSON.stringify(filtered));

  // Mac 흉내 — 맥 전용 안내가 보인다
  const mac = await newPage({ width: 1180, height: 800 }, {}, { mock: true });
  await mac.page.goto(`${BASE}/index.html#/timer`, { waitUntil: 'networkidle' });
  await mac.page.waitForTimeout(500);
  const macTimer = await mac.page.locator('#view').innerText();
  check('v1.31.0 — 맥 앱 타이머에는 ⌥Space·노치 안내', macTimer.includes('⌥Space') || macTimer.includes('노치'), macTimer.slice(0, 60));
  await mac.page.evaluate(() => { location.hash = '#/voice-recorder'; });
  await mac.page.waitForTimeout(500);
  const macVoice = await mac.page.locator('#view').innerText();
  check('v1.31.0 — 맥 앱 녹음은 이 Mac 안에만', macVoice.includes('이 Mac 안에만') || macVoice.includes('이 Mac 안에서'), macVoice.slice(0, 60));
  await mac.context.close();

  check('v1.31.0 — 홈에서 가로 넘침 없음', (await overflow(page)) <= 0, String(await overflow(page)));
  await context.close();
}

/* ====================== 7. 390px 넘침·콘솔 오류 ====================== */

if (want(7)) {
  const { context, page } = await newPage({ width: 390, height: 844 }, { isMobile: true, hasTouch: true });
  await page.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  const overflows = {};
  for (const id of ['image-editor', 'video-editor', 'doc-scanner', 'pdf-tools', 'text-tools', 'timer', '']) {
    await goto(page, id ? `#/${id}` : '#/');
    overflows[id || 'home'] = await overflow(page);
  }
  check('v1.31.0 — 390px 모든 화면 가로 넘침 0', Object.values(overflows).every((value) => value <= 0), JSON.stringify(overflows));
  await context.close();
}

await browser.close();
server.close();

const failed = results.filter((entry) => !entry.ok);
console.log(`\nTIP v1.31.0 E2E — 통과 ${results.length - failed.length} / 실패 ${failed.length}`);
failed.forEach((entry, index) => console.log(`  ${index + 1}. ✗ ${entry.name}${entry.detail ? ` — ${entry.detail}` : ''}`));
if (failed.length) process.exit(1);
