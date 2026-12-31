#!/usr/bin/env node
/**
 * TIP v1.42.0 · 음성 인식 엔진 선택 (기본 tinyasr 한국어 · 다국어 whisper.cpp) E2E
 *
 *   node tools/v1420-e2e.mjs
 *   TIP_CHROME=/path/to/chrome node tools/v1420-e2e.mjs
 *   TIP_PLAYWRIGHT=/path/to/node_modules/playwright node tools/v1420-e2e.mjs
 *   node tools/v1420-e2e.mjs --shots /path/to/shots
 *
 * Tauri(Mac 앱) 를 흉내 내는 window.__TAURI__ 를 페이지 스크립트보다 먼저 넣고, invoke 는
 * 커맨드별 가짜 값을 돌려주며 호출을 기록한다. 두 화면(녹음 회의록 · 영상 편집 자동 자막)이
 * 같은 고른 값(localStorage 'tip.sttEngine.v1')을 쓰는지, 엔진마다 상태·크기·언어 잠금이 맞는지 본다.
 */

import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, mkdirSync } from 'node:fs';
import { extname, join, dirname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let chromium;
for (const candidate of ['playwright', process.env.TIP_PLAYWRIGHT || ''].filter(Boolean)) {
  try {
    ({ chromium } = require(candidate));
    break;
  } catch { /* 다음 후보 */ }
}
if (!chromium) {
  console.error('playwright 를 찾지 못했습니다 — TIP_PLAYWRIGHT=/path/to/playwright 로 경로를 주세요.');
  process.exit(2);
}

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const EXE = process.env.TIP_CHROME || '';
const shotIndex = process.argv.indexOf('--shots');
const SHOTS = shotIndex > 0 ? process.argv[shotIndex + 1] : '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? `  — ${detail}` : ''}`);
}

/* ------------------------------ 정적 서버 ------------------------------ */

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
  '.gz': 'application/gzip',
};

const server = createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]);
  let path = normalize(join(ROOT, url === '/' ? 'index.html' : url));
  if (!path.startsWith(ROOT)) {
    res.writeHead(403).end('no');
    return;
  }
  if (existsSync(path) && statSync(path).isDirectory()) path = join(path, 'index.html');
  if (!existsSync(path)) {
    res.writeHead(404).end('not found');
    return;
  }
  res.writeHead(200, { 'Content-Type': MIME[extname(path)] || 'application/octet-stream' });
  res.end(readFileSync(path));
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${server.address().port}`;

/* ------------------------------ Tauri 흉내 ------------------------------ */

const MOCK = `
(() => {
  const calls = [];
  window.__TIP_CALLS__ = calls;
  try {
    Object.defineProperty(navigator, 'serviceWorker', {
      value: { register: () => Promise.reject(new Error('test: no sw')), ready: Promise.reject(new Error('test: no sw')), controller: null, addEventListener() {}, removeEventListener() {} },
      configurable: true,
    });
  } catch { /* 못 바꾸면 그대로 */ }

  const ready = { tinyasr: false, whisper: false };
  window.__TIP_READY__ = ready;
  window.__TIP_ENGINE_RESOLVE__ = null;

  const voice = { status: 'idle', acc: 0, started: 0, name: null, mode: 'normal', partner: null, notice: null, error: null };
  const files = [{ name: 'TIP 2026-12-31 10-00-00.m4a', size: 480000, created: 1798680000000 }];
  const out = () => ({
    status: voice.status, elapsedMs: voice.acc, level: 0, name: voice.name, mime: 'audio/mp4', error: voice.error,
    dir: '~/Music/TIP Recordings', bytes: 12000, mode: voice.mode, partner: voice.partner, notice: voice.notice,
  });
  const voiceStatus = (args) => {
    const id = args && args.engine === 'whisper' ? 'whisper' : 'tinyasr';
    const stt = !!ready[id];
    return {
      engine: id, stt, tinyasr: ready.tinyasr, whisper: ready.whisper, diarizer: true, ready: stt,
      missing: stt ? [] : [id === 'whisper' ? '음성 인식(whisper.cpp, 약 144MB)' : '음성 인식(tinyasr 한국어, 약 38MB)'],
      downloadSize: stt ? 0 : (id === 'whisper' ? 151000000 : 39708507),
      message: stt ? null : '회의록 엔진을 아직 받지 않았습니다',
    };
  };
  const sttStatus = () => ({
    defaultEngine: 'tinyasr',
    tinyasr: { id: 'tinyasr', available: ready.tinyasr, model: ready.tinyasr ? 'ko.tzf' : null, modelSize: ready.tinyasr ? 44445509 : null, downloadSize: ready.tinyasr ? null : 39708507, message: null },
    whisper: { id: 'whisper', available: ready.whisper, model: ready.whisper ? 'ggml-base.bin' : null, modelSize: ready.whisper ? 147951465 : null, downloadSize: ready.whisper ? null : 151096329, message: null },
    binaryDir: '',
  });
  const answers = {
    take_pending_settings: false,
    get_autostart: false,
    set_autostart: null,
    set_tray_visible: null,
    set_notch_enabled: null,
    set_notch_hover: null,
    notch_hover_hold: null,
    set_module_shortcuts: [],
    get_module_shortcuts: [],
    set_search_shortcut: null,
    get_search_shortcut: 'Alt+Space',
    check_app_update: { available: false, current: '1.42.0', message: '최신 버전입니다 (v1.42.0)' },
    calendar_list: [], calendar_events: [], calendar_today: [],
    media_state: { app: 'Music', playing: false, title: '', artist: '', position: 0, duration: 0 },
    media_control: null,
    notch_metrics: { hasNotch: true, notchWidth: 200, notchHeight: 32, screenWidth: 1512, screenHeight: 982 },
    clip_list: [], list_installed_apps: [], search_local_files: [], open_tool: null, open_main: null,
    copy_text: null, open_external_url: null,
    voice_mic_status: { status: 'authorized', label: '허용됨' }, voice_mic_request: null, voice_reveal: null,
    voice_status: () => out(), voice_list: () => files.slice(), voice_transcript: () => null,
    voice_set_engine: (args) => (args && args.engine) || 'tinyasr',
    voice_engine_status: voiceStatus,
    voice_engine_download: (args) => new Promise((resolve) => {
      const id = (args && args.engine) || 'tinyasr';
      window.__TIP_ENGINE_RESOLVE__ = () => { ready[id] = true; resolve(voiceStatus({ engine: id })); };
    }),
    voice_transcribe: (args) => ({
      name: 'TIP 2026-12-31 10-00-00.m4a', mode: 'inperson',
      segments: [{ start: 0, end: 3.2, speaker: '화자 1', text: '안녕하세요. 오늘 회의를 시작하겠습니다.' }],
      speakers: ['화자 1'], created: Date.now(), seconds: 3.2,
      engine: (args && args.engine === 'whisper' ? 'whisper.cpp' : 'tinyasr') + ' + sherpa-onnx (aarch64)',
    }),
    video_engine_status: { available: true, path: '/app/ffmpeg', source: 'app', version: '6.0', arch: 'arm64', ffprobe: '/app/ffprobe', binaryDir: '', downloadSize: null, message: null },
    video_whisper_status: () => sttStatus(),
    video_pick_media: () => [{ path: '/tmp/sample.mp4', name: 'sample.mp4', kind: 'video', size: 1200000 }],
    video_probe: () => ({ duration: 6.0, width: 1280, height: 720, hasAudio: true }),
    video_whisper_download: (args) => { ready[(args && args.engine) || 'tinyasr'] = true; return sttStatus(); },
    video_transcribe: (args) => ({
      segments: [{ start: 0.5, end: 2.4, text: '안녕하세요' }, { start: 2.6, end: 4.8, text: '오늘 날씨가 좋네요' }],
      model: args && args.spec && args.spec.engine === 'whisper' ? 'ggml-base.bin' : 'ko.tzf (tinyasr)',
      seconds: 1.2,
    }),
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
      listen: (name, handler) => {
        window.__TIP_LISTENERS__ = window.__TIP_LISTENERS__ || {};
        window.__TIP_LISTENERS__[name] = handler;
        return Promise.resolve(() => {});
      },
      emit: () => Promise.resolve(),
      emitTo: () => Promise.resolve(),
    },
  };
})();
`;

const launchOptions = {
  headless: true,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    ...(process.env.TIP_CHROME_ARGS || '').split(' ').filter(Boolean)],
};
if (EXE) launchOptions.executablePath = EXE;
const browser = await chromium.launch(launchOptions);

const consoleErrors = [];
async function newPage(viewport) {
  const context = await browser.newContext({ viewport, locale: 'ko-KR', colorScheme: 'light' });
  await context.addInitScript(MOCK);
  const page = await context.newPage();
  page.on('console', (message) => { if (message.type() === 'error' && !/test: no sw/.test(message.text())) consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => { if (!/test: no sw/.test(String(error))) consoleErrors.push(`pageerror: ${String(error)}`); });
  return { context, page };
}

const calls = (page, command) => page.evaluate((cmd) => window.__TIP_CALLS__.filter((call) => call.command === cmd), command);
const lastCall = async (page, command) => {
  const list = await calls(page, command);
  return list.length ? list[list.length - 1] : null;
};

/* ============================ ① 녹음 회의록 — 엔진 고르기 ============================ */

const { context: voiceContext, page: voice } = await newPage({ width: 1280, height: 900 });
await voice.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
await voice.evaluate(() => localStorage.clear());
await voice.reload({ waitUntil: 'networkidle' });
await voice.evaluate(() => { location.hash = '#/voice-recorder'; });
await voice.waitForSelector('#vr-modes .ic-seg', { timeout: 6000 });
await voice.waitForTimeout(450);

const synced = await lastCall(voice, 'voice_set_engine');
check('v1.42.0 — 앱을 켜면 기본 엔진(tinyasr)을 Rust 에 알린다', synced && synced.args.engine === 'tinyasr', JSON.stringify(synced && synced.args));
check('v1.42.0 — 저장값이 없으면 기본 tinyasr', await voice.evaluate(() => document.getElementById('vr-stt-engine').value) === 'tinyasr');

await voice.click('#vr-modes .ic-seg:nth-child(2)');
await voice.waitForTimeout(250);
check('v1.42.0 — 회의록 엔진 카드에 [음성 인식] 선택이 보인다', await voice.locator('#vr-stt-engine').isVisible());
const voiceOptions = await voice.locator('#vr-stt-engine option').allTextContents();
check('v1.42.0 — 두 엔진과 크기 안내(약 38MB · 약 144MB)', voiceOptions.length === 2
  && voiceOptions[0].includes('tinyasr') && voiceOptions[0].includes('약 38MB')
  && voiceOptions[1].includes('whisper.cpp') && voiceOptions[1].includes('약 144MB'), voiceOptions.join(' | '));
const firstStatus = await lastCall(voice, 'voice_engine_status');
check('v1.42.0 — 처음 상태는 tinyasr 로 묻는다', firstStatus && firstStatus.args.engine === 'tinyasr', JSON.stringify(firstStatus && firstStatus.args));
const tinyNote = await voice.locator('#vr-engine-note').textContent();
check('v1.42.0 — tinyasr 안내에 이름·크기', tinyNote.includes('tinyasr') && tinyNote.includes('약 38MB'), tinyNote);

await voice.selectOption('#vr-stt-engine', 'whisper');
await voice.waitForTimeout(300);
check('v1.42.0 — whisper 를 고르면 저장값이 whisper', await voice.evaluate(() => localStorage.getItem('tip.sttEngine.v1')) === 'whisper');
const setWhisper = await lastCall(voice, 'voice_set_engine');
check('v1.42.0 — whisper 를 고르면 Rust 에 whisper 를 알린다', setWhisper && setWhisper.args.engine === 'whisper', JSON.stringify(setWhisper && setWhisper.args));
const whisperStatus = await lastCall(voice, 'voice_engine_status');
check('v1.42.0 — 상태를 whisper 로 다시 묻는다', whisperStatus && whisperStatus.args.engine === 'whisper', JSON.stringify(whisperStatus && whisperStatus.args));
const whisperNote = await voice.locator('#vr-engine-note').textContent();
check('v1.42.0 — whisper 안내에 이름·크기(약 144MB)', whisperNote.includes('whisper.cpp') && whisperNote.includes('약 144MB'), whisperNote);

// 받기 — 고른 엔진(whisper)만 받는다.
await voice.click('#vr-engine-get');
await voice.waitForTimeout(200);
const downCall = await lastCall(voice, 'voice_engine_download');
check('v1.42.0 — 받기는 고른 엔진(whisper)을 넘긴다', downCall && downCall.args.engine === 'whisper', JSON.stringify(downCall && downCall.args));
await voice.evaluate(() => {
  const handler = window.__TIP_LISTENERS__['tip://video-whisper-progress'];
  if (handler) handler({ payload: { stage: 'download', percent: 30, received: 104857600, total: 151096329 } });
});
await voice.waitForTimeout(150);
const whisperBar = await voice.evaluate(() => document.getElementById('vr-engine-fill').style.width);
check('v1.42.0 — 음성 인식 진행률이 막대에 반영', parseInt(whisperBar, 10) > 2, whisperBar);
await voice.evaluate(() => window.__TIP_ENGINE_RESOLVE__());
await voice.waitForTimeout(350);
check('v1.42.0 — whisper 를 받은 뒤 준비됨', await voice.locator('#vr-engine-state').textContent() === '준비됨');
check('v1.42.0 — tinyasr 는 아직 없음으로 남는다(엔진별 상태)', await voice.evaluate(() => window.__TIP_READY__.tinyasr === false && window.__TIP_READY__.whisper === true));

// 다시 만들기 — 고른 엔진(whisper)으로 요청한다.
await voice.evaluate(() => {
  const handler = window.__TIP_LISTENERS__['tip://voice-transcript'];
  if (!handler) return;
  handler({ payload: {
    name: 'TIP 2026-12-31 10-00-00.m4a', mode: 'inperson', stage: 'done', percent: 100, error: null,
    transcript: {
      name: 'TIP 2026-12-31 10-00-00.m4a', mode: 'inperson', speakers: ['화자 1'],
      segments: [{ start: 0, end: 3.2, speaker: '화자 1', text: '안녕하세요. 오늘 회의를 시작하겠습니다.' }],
      engine: 'whisper.cpp + sherpa-onnx (aarch64)', created: Date.now(), seconds: 3.2,
    },
  } });
});
await voice.waitForTimeout(250);
if (SHOTS) await voice.screenshot({ path: join(SHOTS, 'v142-voice-engine.png') });
await voice.click('#vr-transcript-again');
await voice.waitForTimeout(350);
const transcribeCall = await lastCall(voice, 'voice_transcribe');
check('v1.42.0 — 다시 만들기도 고른 엔진(whisper)으로', transcribeCall && transcribeCall.args.engine === 'whisper', JSON.stringify(transcribeCall && transcribeCall.args));
await voiceContext.close();

/* ============================ ② 영상 편집 자동 자막 — 엔진 고르기 ============================ */

const { context: videoContext, page: video } = await newPage({ width: 1180, height: 860 });
await video.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
await video.evaluate(() => localStorage.clear());
await video.reload({ waitUntil: 'networkidle' });
await video.evaluate(() => { location.hash = '#/video-editor'; });
await video.waitForSelector('.ve-tabs', { timeout: 8000 });
await video.waitForTimeout(400);

const statusCall = await lastCall(video, 'video_whisper_status');
check('v1.42.0 — 영상 편집이 두 엔진 상태를 읽는다', !!statusCall);

// 자동 자막을 시험할 영상 하나를 타임라인에 넣는다(가짜 video_pick_media).
await video.click('.ve-empty-dz .primary-btn');
await video.waitForTimeout(400);

await video.evaluate(() => {
  const tabs = Array.from(document.querySelectorAll('.ve-tab'));
  const subtitle = tabs.find((tab) => tab.textContent.trim() === '자막');
  if (subtitle) subtitle.click();
});
await video.waitForTimeout(250);
await video.click('button[aria-label="음성으로 자동 자막"]');
await video.waitForSelector('.ve-whisper', { timeout: 5000 });
await video.waitForTimeout(200);

const selects = await video.evaluate(() => Array.from(document.querySelectorAll('.ve-whisper select')).map((node) => ({
  label: node.getAttribute('aria-label'), value: node.value, disabled: node.disabled,
  options: Array.from(node.options).map((option) => ({ value: option.value, text: option.textContent })),
})));
const engineSelect = selects.find((item) => item.label === '음성 인식 엔진');
const langSelect = selects.find((item) => item.label === '언어');
check('v1.42.0 — 자동 자막 창에 엔진 선택(두 엔진)', !!engineSelect && engineSelect.options.length === 2
  && engineSelect.options[0].value === 'tinyasr' && engineSelect.options[0].text.includes('약 38MB')
  && engineSelect.options[1].value === 'whisper' && engineSelect.options[1].text.includes('약 144MB'), JSON.stringify(engineSelect && engineSelect.options));
check('v1.42.0 — 처음은 tinyasr · 한국어로 잠김', engineSelect && engineSelect.value === 'tinyasr'
  && langSelect && langSelect.disabled === true && langSelect.value === 'ko', JSON.stringify({ e: engineSelect && engineSelect.value, l: langSelect }));
const sttDialogText = await video.locator('.ve-whisper').textContent();
check('v1.42.0 — 준비 안내가 tinyasr·약 38MB', sttDialogText.includes('tinyasr') && sttDialogText.includes('약 38MB'), sttDialogText.slice(0, 160));
if (SHOTS) await video.screenshot({ path: join(SHOTS, 'v142-video-engine-tinyasr.png') });

// whisper 로 바꾸면 언어 선택이 풀린다.
await video.evaluate(() => {
  const node = Array.from(document.querySelectorAll('.ve-whisper select')).find((item) => item.getAttribute('aria-label') === '음성 인식 엔진');
  node.value = 'whisper';
  node.dispatchEvent(new Event('change', { bubbles: true }));
});
await video.waitForTimeout(200);
const afterWhisper = await video.evaluate(() => {
  const lang = Array.from(document.querySelectorAll('.ve-whisper select')).find((item) => item.getAttribute('aria-label') === '언어');
  const download = Array.from(document.querySelectorAll('.ve-whisper button')).find((button) => button.textContent.includes('엔진 받기'));
  return { langDisabled: lang.disabled, langValue: lang.value, download: download ? download.textContent : '', text: document.querySelector('.ve-whisper').textContent };
});
check('v1.42.0 — whisper 는 언어 선택이 풀린다', afterWhisper.langDisabled === false, JSON.stringify({ disabled: afterWhisper.langDisabled }));
check('v1.42.0 — whisper 안내·받기 버튼(약 144MB)', afterWhisper.text.includes('whisper.cpp') && afterWhisper.text.includes('약 144MB')
  && afterWhisper.download.includes('약 144MB'), afterWhisper.download);
check('v1.42.0 — 고른 값이 localStorage 에 저장', await video.evaluate(() => localStorage.getItem('tip.sttEngine.v1')) === 'whisper');

// whisper 받기 → 준비됨 → 자막 만들기
await video.evaluate(() => {
  const button = Array.from(document.querySelectorAll('.ve-whisper button')).find((item) => item.textContent.includes('엔진 받기'));
  button.click();
});
await video.waitForTimeout(350);
const vDown = await lastCall(video, 'video_whisper_download');
check('v1.42.0 — 영상 편집 받기도 고른 엔진(whisper)만', vDown && vDown.args.engine === 'whisper', JSON.stringify(vDown && vDown.args));
const readyText = await video.locator('.ve-whisper').textContent();
const startEnabled = await video.evaluate(() => {
  const button = Array.from(document.querySelectorAll('.ve-whisper button')).find((item) => item.textContent === '자막 만들기');
  return !!button && button.disabled === false;
});
check('v1.42.0 — 받은 뒤 준비됨·[자막 만들기] 켜짐', readyText.includes('준비됨') && startEnabled, readyText.slice(0, 160));

await video.evaluate(() => {
  const button = Array.from(document.querySelectorAll('.ve-whisper button')).find((item) => item.textContent === '자막 만들기');
  button.click();
});
await video.waitForTimeout(500);
const vTranscribe = await lastCall(video, 'video_transcribe');
const spec = vTranscribe && vTranscribe.args ? vTranscribe.args.spec : null;
check('v1.42.0 — 받아 적기는 engine·language 를 함께 넘긴다', !!spec && spec.engine === 'whisper' && spec.language === 'ko', JSON.stringify(spec && { engine: spec.engine, language: spec.language }));
const doneText = await video.locator('.ve-whisper').textContent();
check('v1.42.0 — 받아 적은 구간이 자막이 된다', doneText.includes('자막 2개를 만들었습니다'), doneText.slice(0, 200));
if (SHOTS) await video.screenshot({ path: join(SHOTS, 'v142-video-engine-done.png') });
await videoContext.close();

check('v1.42.0 — 콘솔 오류 없음', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));

await browser.close();
server.close();

const passed = results.filter((item) => item.ok).length;
const failed = results.filter((item) => !item.ok);
console.log(`\nTIP v1.42.0 E2E — ${passed}/${results.length} 통과`);
if (failed.length) {
  failed.forEach((item) => console.log(`  ✗ ${item.name} ${item.detail}`));
  process.exit(1);
}
