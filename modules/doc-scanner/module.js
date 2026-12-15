/**
 * TIP · 서류 스캔 · 문서 펴기 (doc-scanner) — v1.31.0
 *
 * 종이 문서를 비스듬히 찍은 사진을 네 꼭짓점으로 반듯하게 펴고, 그림자를 걷어 내고,
 * 선명한 흑백·컬러 스캔으로 다듬어 PDF 나 JPG 로 저장한다. 전부 기기 안 Canvas 처리다.
 *
 * 단계 — ① 사진 고르기/찍기 ② 꼭짓점 맞추기 ③ 필터·저장
 *   · 꼭짓점 손잡이는 손가락으로 잡기 쉽게 44px 히트영역을 둔다.
 *   · 미리보기 캔버스는 touch-action: none 이라 모바일에서 화면 스크롤과 다투지 않는다.
 *   · 원근 변환은 8×8 선형식(호모그래피)을 풀어 뒤에서 앞으로 되짚어 표본을 뜬다(양선형 보간).
 */

import { el, icons, formatBytes, statusIcon } from '../../js/ui.js';

const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H9"/><path d="M20 8V5.5A1.5 1.5 0 0 0 18.5 4H15"/><path d="M4 16v2.5A1.5 1.5 0 0 0 5.5 20H9"/><path d="M20 16v2.5A1.5 1.5 0 0 1 18.5 20H15"/><path d="M6.5 15.5 10 10.5l3 3 2-2.5 2.5 4.5z"/></svg>';

const ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif';
const HEIC_RE = /\.hei[cf]$/i;
const HANDLE_HIT = 22;   // 지름 44px — 손가락 히트영역
const PREVIEW_MAX = 760;
const EXPORT_MAX = 2400;

const FILTERS = [
  { id: 'color', label: '컬러' },
  { id: 'gray', label: '흑백' },
  { id: 'contrast', label: '고대비' },
  { id: 'original', label: '원본' },
];

/* ------------------------------ decoding ------------------------------ */

async function decodeNative(blob) {
  try {
    return await createImageBitmap(blob, { imageOrientation: 'from-image' });
  } catch {
    const url = URL.createObjectURL(blob);
    try {
      return await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('사진을 읽지 못했습니다.'));
        img.src = url;
      });
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    }
  }
}

async function decodeHEIC(file) {
  if (!window.heic2any) {
    await new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = './vendor/heic2any.min.js';
      script.onload = resolve;
      script.onerror = () => reject(new Error('HEIC 디코더를 불러오지 못했습니다.'));
      document.head.appendChild(script);
    });
  }
  const blob = await window.heic2any({ blob: file, toType: 'image/png' });
  return Array.isArray(blob) ? blob[0] : blob;
}

async function decodeFile(file) {
  if (HEIC_RE.test(file.name) || file.type === 'image/heic' || file.type === 'image/heif') {
    try {
      return await decodeNative(file);
    } catch {
      return decodeNative(await decodeHEIC(file));
    }
  }
  return decodeNative(file);
}

/* ----------------------------- geometry ------------------------------ */

/** 8×8 연립방정식 — 가우스 소거(부분 피벗). */
function solveLinear(matrix, vector) {
  const n = vector.length;
  const a = matrix.map((row, index) => [...row, vector[index]]);
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < n; row += 1) {
      if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row;
    }
    if (Math.abs(a[pivot][col]) < 1e-9) return null;
    if (pivot !== col) [a[pivot], a[col]] = [a[col], a[pivot]];
    const lead = a[col][col];
    for (let k = col; k <= n; k += 1) a[col][k] /= lead;
    for (let row = 0; row < n; row += 1) {
      if (row === col) continue;
      const factor = a[row][col];
      if (!factor) continue;
      for (let k = col; k <= n; k += 1) a[row][k] -= factor * a[col][k];
    }
  }
  return a.map((row) => row[n]);
}

/** 출력 사각형(u,v) → 원본 사진(x,y) 호모그래피. quad 는 [[x,y]×4] (원본 픽셀). */
function homographyToSource(quad, outW, outH) {
  const dst = [[0, 0], [outW, 0], [outW, outH], [0, outH]];
  const matrix = [];
  const vector = [];
  dst.forEach(([u, v], index) => {
    const [x, y] = quad[index];
    matrix.push([u, v, 1, 0, 0, 0, -u * x, -v * x]);
    vector.push(x);
    matrix.push([0, 0, 0, u, v, 1, -u * y, -v * y]);
    vector.push(y);
  });
  return solveLinear(matrix, vector);
}

/** 네 꼭짓점으로 사진을 반듯하게 편다. */
function warpQuad(source, quad, outW, outH) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(outW));
  canvas.height = Math.max(1, Math.round(outH));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = source.width;
  srcCanvas.height = source.height;
  const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
  srcCtx.drawImage(source, 0, 0);
  const src = srcCtx.getImageData(0, 0, source.width, source.height);
  const out = context.createImageData(canvas.width, canvas.height);
  const h = homographyToSource(quad, canvas.width, canvas.height);
  if (!h) return canvas;
  const [h11, h12, h13, h21, h22, h23, h31, h32] = h;
  const sw = source.width;
  const sh = source.height;
  const data = src.data;
  const target = out.data;
  for (let v = 0; v < canvas.height; v += 1) {
    for (let u = 0; u < canvas.width; u += 1) {
      const denom = h31 * u + h32 * v + 1;
      const sx = (h11 * u + h12 * v + h13) / (Math.abs(denom) < 1e-9 ? 1e-9 : denom);
      const sy = (h21 * u + h22 * v + h23) / (Math.abs(denom) < 1e-9 ? 1e-9 : denom);
      const o = (v * canvas.width + u) * 4;
      if (sx < 0 || sy < 0 || sx >= sw - 1 || sy >= sh - 1) {
        target[o] = 255; target[o + 1] = 255; target[o + 2] = 255; target[o + 3] = 255;
        continue;
      }
      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const fx = sx - x0;
      const fy = sy - y0;
      const i00 = (y0 * sw + x0) * 4;
      const i10 = i00 + 4;
      const i01 = i00 + sw * 4;
      const i11 = i01 + 4;
      for (let c = 0; c < 3; c += 1) {
        const top = data[i00 + c] * (1 - fx) + data[i10 + c] * fx;
        const bottom = data[i01 + c] * (1 - fx) + data[i11 + c] * fx;
        target[o + c] = top * (1 - fy) + bottom * fy;
      }
      target[o + 3] = 255;
    }
  }
  context.putImageData(out, 0, 0);
  return canvas;
}

/** 사진 크기에 맞춘 펴진 판 크기 — 위·아래 변과 왼쪽·오른쪽 변의 긴 쪽을 쓴다. */
function quadOutputSize(quad) {
  const [a, b, c, d] = quad;
  const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  const width = Math.max(dist(a, b), dist(d, c));
  const height = Math.max(dist(a, d), dist(b, c));
  const max = Math.max(width, height);
  const scale = max > 0 ? Math.min(1, 2600 / max) : 1;
  return { width: Math.max(8, Math.round(width * scale)), height: Math.max(8, Math.round(height * scale)), scale };
}

/** 종이의 밝은 영역 네 모서리를 찾는다 — '꼭짓점 자동 맞추기'. */
function detectQuad(source) {
  const canvas = document.createElement('canvas');
  const maxSide = 480;
  const scale = Math.min(1, maxSide / Math.max(source.width, source.height));
  canvas.width = Math.max(2, Math.round(source.width * scale));
  canvas.height = Math.max(2, Math.round(source.height * scale));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  let sum = 0;
  let count = 0;
  for (let i = 0; i < data.length; i += 4 * 7) {
    sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    count += 1;
  }
  const mean = count ? sum / count : 128;
  const threshold = Math.max(60, Math.min(232, mean + 24));
  const points = [];
  for (let y = 0; y < canvas.height; y += 2) {
    for (let x = 0; x < canvas.width; x += 2) {
      const i = (y * canvas.width + x) * 4;
      const luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      if (luma >= threshold) points.push([x, y]);
    }
  }
  if (points.length < 40) return null;
  let topLeft = points[0];
  let topRight = points[0];
  let bottomLeft = points[0];
  let bottomRight = points[0];
  points.forEach(([x, y]) => {
    if (x + y < topLeft[0] + topLeft[1]) topLeft = [x, y];
    if (x - y > topRight[0] - topRight[1]) topRight = [x, y];
    if (x - y < bottomLeft[0] - bottomLeft[1]) bottomLeft = [x, y];
    if (x + y > bottomRight[0] + bottomRight[1]) bottomRight = [x, y];
  });
  const inset = 0.01;
  const clamp = (value) => Math.min(1 - inset, Math.max(inset, value));
  return [topLeft, topRight, bottomRight, bottomLeft].map(([x, y]) => [
    clamp(x / canvas.width),
    clamp(y / canvas.height),
  ]);
}

/* ------------------------------ filters ------------------------------ */

/** 스캔 필터 — 컬러(화이트밸런스·대비), 흑백, 고대비. 모두 픽셀 직접 계산. */
function applyScanFilter(context, width, height, kind) {
  if (kind === 'original') return;
  const image = context.getImageData(0, 0, width, height);
  const data = image.data;
  // 밝은 쪽(종이)을 흰색에 가깝게 끌어올린다.
  let high = 1;
  const step = Math.max(4, Math.floor(data.length / 4000 / 4) * 4);
  for (let i = 0; i < data.length; i += step) {
    const luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    if (luma > high) high = luma;
  }
  const gain = high > 40 ? Math.min(1.6, 235 / high) : 1;
  for (let i = 0; i < data.length; i += 4) {
    let r = data[i] * gain;
    let g = data[i + 1] * gain;
    let b = data[i + 2] * gain;
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    if (kind === 'color') {
      // 종이의 누런 기운을 걷어 낸다 — 평균 채널을 흰색 쪽으로.
      const avg = (r + g + b) / 3;
      r = avg + (r - avg) * 1.12;
      g = avg + (g - avg) * 1.12;
      b = avg + (b - avg) * 1.12;
      const contrast = 1.18;
      r = (r - 128) * contrast + 132;
      g = (g - 128) * contrast + 132;
      b = (b - 128) * contrast + 132;
    } else if (kind === 'gray') {
      const contrast = 1.32;
      const value = (luma - 128) * contrast + 138;
      r = value; g = value; b = value;
    } else {
      // 고대비 — 글씨를 또렷하게.
      const value = luma > 168 ? 255 : luma < 96 ? 22 : (luma - 96) * 3.3;
      r = value; g = value; b = value;
    }
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
  }
  context.putImageData(image, 0, 0);
}

/* -------------------------------- module ------------------------------- */

/** 처음 꼭짓점 — 종이 테두리 안쪽으로 조금 들어간 네 모서리. */
function defaultQuad() {
  return [[0.06, 0.06], [0.94, 0.06], [0.94, 0.94], [0.06, 0.94]];
}

const module = {
  id: 'doc-scanner',
  name: '서류 스캔',
  shortName: '서류 스캔',
  kind: 'tool',
  category: 'docs',
  version: '1.31.0',
  width: 'work',
  accepts: ['image/*'],
  subtitle: '비스듬한 종이를 반듯하게, PDF로',
  description: '비스듬히 찍은 종이 문서의 네 꼭짓점을 맞춰 반듯하게 펴고, 그림자를 걷어 내고, 선명한 흑백이나 컬러 스캔으로 다듬어 PDF나 JPG로 저장합니다. 전부 기기 안에서 처리합니다.',
  icon: ICON,
  defaultEnabled: true,
  defaultPinned: false,

  mount(root, ctx) {
    const controller = new AbortController();
    const { signal } = controller;

    /** 지금 편집 중인 사진 */ let source = null;
    /** 꼭짓점(0~1, 사진 좌표) — 좌상·우상·우하·좌하 */ let quad = defaultQuad();
    /**
     * 페이지 칸들 — 각 칸이 자기 편집 상태(원본 사진·꼭짓점·필터)를 들고 있다(v1.34.0).
     * 예전에는 `{ canvas, name }` 만 들어 있어 썸네일을 눌러도 그 페이지가 열리지 않았고,
     * 저장할 때 지금 열려 있던 사진이 그 칸을 덮어썼다(다른 페이지 유실).
     */
    const pages = [];
    /** 지금 편집 중인 페이지 칸 — -1 이면 아직 칸이 없다. */
    let activeIndex = -1;
    let filter = 'color';
    let dragIndex = -1;
    let busy = false;

    root.innerHTML = `
      <div class="ds">
        <div class="dz dr-empty" id="ds-empty">
          <div class="dz-icon">${ICON}</div>
          <p class="dz-title">파일을 끌어다 놓거나 눌러서 고르세요</p>
          <div class="dz-actions">
            <button class="primary-btn" type="button" id="ds-pick">${icons.upload} 사진 선택</button>
            <button class="primary-btn ghost" type="button" id="ds-camera">사진 찍기</button>
          </div>
          <p class="dz-hint">JPG·PNG·HEIC · 찍은 사진은 기기 밖으로 나가지 않습니다</p>
        </div>
        <input type="file" id="ds-input" class="sr-only" accept="${ACCEPT}" multiple>
        <input type="file" id="ds-capture" class="sr-only" accept="image/*" capture="environment">

        <div id="ds-main" hidden>
          <div class="ds-steps" role="list" aria-label="스캔 단계">
            <span class="ds-step" role="listitem" data-step="1"><b>1</b> 사진</span>
            <span class="ds-step is-on" role="listitem" data-step="2"><b>2</b> 꼭짓점</span>
            <span class="ds-step" role="listitem" data-step="3"><b>3</b> 필터·저장</span>
          </div>

          <div class="ds-stage" id="ds-stage">
            <div class="ds-frame" id="ds-frame">
              <canvas id="ds-canvas" aria-label="펴진 문서 미리보기"></canvas>
              <canvas id="ds-overlay" class="ds-overlay" aria-label="꼭짓점 손잡이"></canvas>
            </div>
          </div>
          <p class="ds-note" id="ds-hint">네 모서리의 동그라미를 종이 끝으로 끌어 맞추세요</p>

          <div class="ds-filters" role="group" aria-label="스캔 필터" id="ds-filters"></div>

          <div class="ds-actions">
            <button class="ds-btn" type="button" id="ds-auto">꼭짓점 자동</button>
            <button class="ds-btn" type="button" id="ds-rotate">${icons.rotateRight}<span>90°</span></button>
            <button class="ds-btn" type="button" id="ds-flip">${icons.flipH}<span>뒤집기</span></button>
            <button class="ds-btn" type="button" id="ds-add-page">＋ 페이지</button>
            <button class="ds-btn" type="button" id="ds-reset">처음부터</button>
          </div>
          <div class="ds-actions">
            <button class="primary-btn" type="button" id="ds-save-pdf">PDF 저장</button>
            <button class="primary-btn ghost" type="button" id="ds-save-jpg">JPG 저장</button>
          </div>
          <div class="ds-status" id="ds-status" aria-live="polite"></div>

          <div class="ds-pages" id="ds-pages" hidden>
            <div class="ds-pages-head"><span>스캔한 페이지</span><span class="ds-pages-count" id="ds-pages-count"></span></div>
            <div class="ds-page-list" id="ds-page-list"></div>
          </div>
        </div>
        <div id="ds-msg"></div>
      </div>`;

    const $ = (sel) => root.querySelector(sel);
    const empty = $('#ds-empty');
    const main = $('#ds-main');
    const input = $('#ds-input');
    const capture = $('#ds-capture');
    const canvas = $('#ds-canvas');
    const context = canvas.getContext('2d');
    const overlay = $('#ds-overlay');
    const octx = overlay.getContext('2d');
    const stage = $('#ds-stage');
    const statusEl = $('#ds-status');
    const msgEl = $('#ds-msg');

    function say(text) {
      statusEl.textContent = text || '';
    }

    function setStep(step) {
      root.querySelectorAll('.ds-step').forEach((node) => {
        node.classList.toggle('is-on', Number(node.dataset.step) === step);
        node.classList.toggle('is-done', Number(node.dataset.step) < step);
      });
    }

    /* ------------------------------- filters UI ------------------------------ */

    const filterBar = $('#ds-filters');
    FILTERS.forEach((item) => {
      const button = el('button', {
        class: `ds-filter${filter === item.id ? ' is-on' : ''}`,
        type: 'button',
        text: item.label,
        'data-filter': item.id,
        'aria-pressed': String(filter === item.id),
      });
      button.addEventListener('click', () => {
        filter = item.id;
        filterBar.querySelectorAll('.ds-filter').forEach((node) => {
          const on = node.dataset.filter === filter;
          node.classList.toggle('is-on', on);
          node.setAttribute('aria-pressed', String(on));
        });
        setStep(3);
        render();
      });
      filterBar.append(button);
    });

    /* ------------------------------- loading ------------------------------- */

    let appendNext = false;
    $('#ds-pick').addEventListener('click', () => { appendNext = false; input.multiple = false; input.click(); }, { signal });
    $('#ds-add-page').addEventListener('click', () => { appendNext = true; input.multiple = true; input.click(); }, { signal });
    $('#ds-camera').addEventListener('click', () => capture.click(), { signal });
    capture.addEventListener('change', () => {
      const file = capture.files && capture.files[0];
      capture.value = '';
      if (file) openFiles([file], 'append');
    }, { signal });
    input.addEventListener('change', () => {
      const files = Array.from(input.files || []);
      input.value = '';
      const mode = appendNext ? 'append' : 'new';
      appendNext = false;
      // v1.34.0 — 여러 장을 한 번에 골라도 **차례대로** 다 들어간다.
      //  예전에는 forEach 로 동시에 디코드해 마지막 1장만 남았다(나머지는 조용히 사라짐).
      openFiles(files, mode);
    }, { signal });
    $('#ds-reset').addEventListener('click', () => {
      source = null;
      pages.length = 0;
      activeIndex = -1;
      quad = defaultQuad();
      filter = 'color';
      syncFilterBar();
      main.hidden = true;
      empty.hidden = false;
      renderPages();
      say('');
    }, { signal });

    /** 스캔 필터 버튼의 켜짐 표시를 지금 filter 값에 맞춘다. */
    function syncFilterBar() {
      filterBar.querySelectorAll('.ds-filter').forEach((node) => {
        const on = node.dataset.filter === filter;
        node.classList.toggle('is-on', on);
        node.setAttribute('aria-pressed', String(on));
      });
    }

    /** 지금 편집 중인 판을 그 페이지 칸에 되쓴다 — 다른 페이지로 넘어가기 전에 부른다. */
    function commitActive() {
      const slot = pages[activeIndex];
      if (!slot || !source) return;
      slot.source = source;
      slot.quad = quad.map(([x, y]) => [x, y]);
      slot.filter = filter;
      slot.thumb = buildThumb(slot);
    }

    /** 그 페이지 칸을 편집 화면으로 올린다 — 사진·꼭짓점·필터가 그 페이지의 것으로 바뀐다. */
    function loadActive() {
      const slot = pages[activeIndex];
      if (!slot) return;
      source = slot.source;
      quad = slot.quad.map(([x, y]) => [x, y]);
      filter = slot.filter || 'color';
      syncFilterBar();
      render();
    }

    /** 그 페이지 칸의 작은 미리보기 캔버스 — 목록(썸네일)에 쓴다. */
    function buildThumb(slot) {
      const quadPx = slot.quad.map(([x, y]) => [x * slot.source.width, y * slot.source.height]);
      const size = quadOutputSize(quadPx);
      const scale = Math.min(1, 160 / Math.max(1, Math.max(size.width, size.height)));
      const out = warpQuad(
        slot.source.image,
        quadPx,
        Math.max(2, Math.round(size.width * scale)),
        Math.max(2, Math.round(size.height * scale)),
      );
      if (slot.filter !== 'original') applyScanFilter(out.getContext('2d'), out.width, out.height, slot.filter);
      return out;
    }

    /**
     * 고른 사진들을 차례로 페이지로 연다.
     *  mode 'new'    — 지금 페이지를 모두 지우고 이 사진으로 새로 시작
     *  mode 'append' — 저장해 둔 페이지 뒤에 이어 쌓기(한 장만 끌어다 놓아도 기존 페이지는 그대로)
     *  페이지가 하나도 없으면 'append' 도 새로 시작이다.
     */
    async function openFiles(files, mode) {
      const list = Array.from(files || []).filter(Boolean);
      if (!list.length) return;
      if (mode !== 'append' || !pages.length) {
        pages.length = 0;
        activeIndex = -1;
      } else {
        commitActive();
      }
      for (const file of list) {
        try {
          const bitmap = await decodeFile(file);
          const next = {
            image: bitmap,
            width: bitmap.width || bitmap.naturalWidth,
            height: bitmap.height || bitmap.naturalHeight,
            name: file.name || 'scan',
          };
          pages.push({ source: next, quad: defaultQuad(), filter: 'color', name: baseName(next.name), thumb: null });
          activeIndex = pages.length - 1;
          empty.hidden = true;
          main.hidden = false;
          setStep(2);
          loadActive();
          const slot = pages[activeIndex];
          slot.thumb = buildThumb(slot);
          renderPages();
          say(pages.length > 1
            ? `${activeIndex + 1}번째 페이지를 여는 중입니다(모두 ${pages.length}장)`
            : '모서리를 맞춘 뒤 필터를 고르고 저장하세요');
        } catch (error) {
          console.error('[TIP doc-scanner]', error);
          msgEl.innerHTML = '';
          msgEl.append(notice('사진을 열지 못했습니다', String((error && error.message) || error)));
        }
      }
    }

    function notice(title, text, kind = '') {
      const box = el('div', { class: `notice${kind ? ` ${kind}` : ''}` });
      box.innerHTML = `${statusIcon(kind)}<div class="n-body"><div class="n-title"></div><div class="n-text"></div></div>`;
      box.querySelector('.n-title').textContent = title;
      box.querySelector('.n-text').textContent = text;
      return box;
    }

    /* -------------------------------- render -------------------------------- */

    /** 화면 배율 — 미리보기 캔버스와 겹침 캔버스를 같은 크기로. */
    function fit() {
      if (!source) return 1;
      const available = Math.max(220, Math.min(PREVIEW_MAX, stage.clientWidth - 16 || PREVIEW_MAX));
      return Math.min(1, available / source.width);
    }

    function render() {
      if (!source) return;
      const scale = fit();
      const previewW = Math.max(2, Math.round(source.width * scale));
      const previewH = Math.max(2, Math.round(source.height * scale));
      if (canvas.width !== previewW || canvas.height !== previewH) {
        canvas.width = previewW;
        canvas.height = previewH;
        overlay.width = previewW;
        overlay.height = previewH;
      }
      // 꼭짓점이 정해진 판을 미리 보여 준다(작게).
      const quadPx = quad.map(([x, y]) => [x * source.width, y * source.height]);
      const size = quadOutputSize(quadPx);
      const previewScale = Math.min(1, 640 / Math.max(size.width, size.height));
      const warped = warpQuad(source.image, quadPx, Math.max(2, Math.round(size.width * previewScale)), Math.max(2, Math.round(size.height * previewScale)));
      const warpCtx = warped.getContext('2d');
      applyScanFilter(warpCtx, warped.width, warped.height, filter);

      context.fillStyle = '#111417';
      context.fillRect(0, 0, canvas.width, canvas.height);
      const fitScale = Math.min(canvas.width / warped.width, canvas.height / warped.height);
      const drawW = warped.width * fitScale;
      const drawH = warped.height * fitScale;
      context.drawImage(warped, (canvas.width - drawW) / 2, (canvas.height - drawH) / 2, drawW, drawH);
      drawHandles();
    }

    /** 꼭짓점 손잡이와 사각형 선 — 캔버스 위에 겹쳐 그린다. */
    function drawHandles() {
      octx.setTransform(1, 0, 0, 1, 0, 0);
      octx.clearRect(0, 0, overlay.width, overlay.height);
      const points = quad.map(([x, y]) => [x * overlay.width, y * overlay.height]);
      octx.save();
      octx.strokeStyle = 'rgba(255,255,255,0.92)';
      octx.lineWidth = 2;
      octx.beginPath();
      points.forEach(([x, y], index) => {
        if (index === 0) octx.moveTo(x, y);
        else octx.lineTo(x, y);
      });
      octx.closePath();
      octx.stroke();
      points.forEach(([x, y], index) => {
        octx.beginPath();
        octx.arc(x, y, 13, 0, Math.PI * 2);
        octx.fillStyle = 'rgba(46,94,78,0.92)';
        octx.fill();
        octx.strokeStyle = '#FFFFFF';
        octx.lineWidth = 2.5;
        octx.stroke();
        octx.fillStyle = '#FFFFFF';
        octx.font = '700 12px "Pretendard", sans-serif';
        octx.textAlign = 'center';
        octx.textBaseline = 'middle';
        octx.fillText(String(index + 1), x, y);
      });
      octx.restore();
    }

    /* ------------------------------ handles ------------------------------ */

    function overlayPoint(event) {
      const rect = overlay.getBoundingClientRect();
      return {
        x: ((event.clientX - rect.left) / Math.max(1, rect.width)) * overlay.width,
        y: ((event.clientY - rect.top) / Math.max(1, rect.height)) * overlay.height,
      };
    }

    overlay.addEventListener('pointerdown', (event) => {
      if (!source) return;
      event.preventDefault();
      const point = overlayPoint(event);
      const points = quad.map(([x, y]) => [x * overlay.width, y * overlay.height]);
      let best = -1;
      let bestDistance = Infinity;
      points.forEach(([x, y], index) => {
        const distance = Math.hypot(point.x - x, point.y - y);
        if (distance < bestDistance) { bestDistance = distance; best = index; }
      });
      if (bestDistance > HANDLE_HIT * 1.6) return;
      dragIndex = best;
      try { overlay.setPointerCapture(event.pointerId); } catch { /* ignore */ }
    }, { signal });

    overlay.addEventListener('pointermove', (event) => {
      if (dragIndex < 0) return;
      event.preventDefault();
      const point = overlayPoint(event);
      quad[dragIndex] = [
        Math.min(1, Math.max(0, point.x / Math.max(1, overlay.width))),
        Math.min(1, Math.max(0, point.y / Math.max(1, overlay.height))),
      ];
      drawHandles();
    }, { signal });

    const endHandle = () => { dragIndex = -1; render(); };
    overlay.addEventListener('pointerup', endHandle, { signal });
    overlay.addEventListener('pointercancel', endHandle, { signal });

    /* ------------------------------- actions ------------------------------- */

    $('#ds-auto').addEventListener('click', () => {
      if (!source) return;
      const found = detectQuad(source.image);
      if (found) {
        quad = found;
        setStep(2);
        render();
        say('종이 모서리를 찾았습니다. 다르면 손으로 맞추세요');
      } else {
        say('종이를 찾지 못했습니다. 손으로 모서리를 맞춰 주세요');
      }
    }, { signal });

    $('#ds-rotate').addEventListener('click', () => {
      if (!source) return;
      // 사진을 90° 돌려 새 원본으로 — 꼭짓점도 함께 돌린다.
      const rotated = document.createElement('canvas');
      rotated.width = source.height;
      rotated.height = source.width;
      const rctx = rotated.getContext('2d');
      rctx.translate(rotated.width, 0);
      rctx.rotate(Math.PI / 2);
      rctx.drawImage(source.image, 0, 0);
      source = { ...source, image: rotated, width: rotated.width, height: rotated.height };
      quad = [quad[3], quad[0], quad[1], quad[2]].map(([x, y]) => [1 - y, x]);
      render();
    }, { signal });

    $('#ds-flip').addEventListener('click', () => {
      if (!source) return;
      const flipped = document.createElement('canvas');
      flipped.width = source.width;
      flipped.height = source.height;
      const fctx = flipped.getContext('2d');
      fctx.translate(flipped.width, 0);
      fctx.scale(-1, 1);
      fctx.drawImage(source.image, 0, 0);
      source = { ...source, image: flipped, width: flipped.width, height: flipped.height };
      quad = [quad[1], quad[0], quad[3], quad[2]].map(([x, y]) => [1 - x, y]);
      render();
    }, { signal });

    /** 지금 꼭짓점·필터로 펴진 판을 만든다(저장·페이지 추가가 함께 쓴다). */
    function renderPage(slot) {
      const quadPx = slot.quad.map(([x, y]) => [x * slot.source.width, y * slot.source.height]);
      const size = quadOutputSize(quadPx);
      const scale = Math.min(1, EXPORT_MAX / Math.max(size.width, size.height));
      const out = warpQuad(slot.source.image, quadPx, Math.max(2, Math.round(size.width * scale)), Math.max(2, Math.round(size.height * scale)));
      const octx2 = out.getContext('2d');
      if (slot.filter !== 'original') applyScanFilter(octx2, out.width, out.height, slot.filter);
      return out;
    }

    function buildPage() {
      return renderPage({ source, quad, filter });
    }

    function download(blob, name) {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    }

    function baseName(name) {
      return (name || 'scan').replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]+/g, '_') || 'scan';
    }

    $('#ds-save-jpg').addEventListener('click', async () => {
      if (!source || busy) return;
      busy = true;
      setStep(3);
      say('JPG로 만드는 중…');
      try {
        const page = buildPage();
        const blob = await new Promise((resolve) => page.toBlob(resolve, 'image/jpeg', 0.92));
        if (!blob) throw new Error('JPG를 만들지 못했습니다');
        commitActive();
        const slot = pages[activeIndex];
        download(blob, `${baseName(source.name)}_scan.jpg`);
        say(`JPG 저장 완료 · ${page.width}×${page.height} · ${formatBytes(blob.size)}${slot ? ` · ${pages.filter(Boolean).length}장 중 ${activeIndex + 1}장` : ''}`);
        renderPages();
      } catch (error) {
        console.error('[TIP doc-scanner]', error);
        msgEl.innerHTML = '';
        msgEl.append(notice('저장하지 못했습니다', String((error && error.message) || error)));
      } finally {
        busy = false;
      }
    }, { signal });

    $('#ds-save-pdf').addEventListener('click', async () => {
      if (!source || busy) return;
      busy = true;
      setStep(3);
      say('PDF로 만드는 중…');
      try {
        commitActive();
        const { PDFDocument } = window.PDFLib || {};
        if (!PDFDocument) throw new Error('PDF 엔진(pdf-lib)을 불러오지 못했습니다.');
        const doc = await PDFDocument.create();
        // v1.33.1 — 사진 픽셀 수를 pt 로 그대로 쓰면 A4 의 1.8배(약 94×125cm)짜리 종이가 됐다.
        // 인쇄·공유가 되는 A4(595.28×841.89pt)에 여백을 두고 비율을 지켜 앉힌다(사진→PDF 와 같다).
        const A4 = [595.28, 841.89];
        const MARGIN = 24;
        // v1.34.0 — 페이지 칸마다 그 칸의 사진·꼭짓점·필터로 한 장씩 만든다(지금 사진으로 덮어쓰지 않는다).
        let built = 0;
        for (const slot of pages) {
          if (!slot || !slot.source) continue;
          const canvas = renderPage(slot);
          const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
          const bytes = new Uint8Array(await blob.arrayBuffer());
          const image = await doc.embedJpg(bytes);
          // 세로 사진은 세로 A4, 가로 사진은 가로 A4 로 종이를 돌린다.
          const size = image.height >= image.width ? A4 : [A4[1], A4[0]];
          const scale = Math.min((size[0] - MARGIN * 2) / image.width, (size[1] - MARGIN * 2) / image.height);
          const width = image.width * scale;
          const height = image.height * scale;
          const pdfPage = doc.addPage(size);
          pdfPage.drawImage(image, {
            x: (size[0] - width) / 2,
            y: (size[1] - height) / 2,
            width,
            height,
          });
          built += 1;
        }
        const bytes = await doc.save();
        const name = `${baseName(source.name)}_scan.pdf`;
        download(new Blob([bytes], { type: 'application/pdf' }), name);
        say(`PDF 저장 완료 · A4 ${built}페이지 · ${formatBytes(bytes.length)}`);
        renderPages();
      } catch (error) {
        console.error('[TIP doc-scanner]', error);
        msgEl.innerHTML = '';
        msgEl.append(notice('PDF를 만들지 못했습니다', String((error && error.message) || error)));
      } finally {
        busy = false;
      }
    }, { signal });

    function renderPages() {
      const host = $('#ds-pages');
      const list = $('#ds-page-list');
      const filled = pages.filter(Boolean);
      host.hidden = filled.length === 0;
      $('#ds-pages-count').textContent = filled.length ? `${filled.length}장` : '';
      list.innerHTML = '';
      pages.forEach((page, index) => {
        if (!page) return;
        const button = el('button', {
          class: `ds-page${index === activeIndex ? ' is-on' : ''}`,
          type: 'button',
          'aria-label': `${index + 1}번째 스캔 페이지`,
        });
        const thumb = document.createElement('canvas');
        if (!page.thumb) page.thumb = buildThumb(page);
        const scale = Math.min(1, 120 / Math.max(1, page.thumb.width));
        thumb.width = Math.max(1, Math.round(page.thumb.width * scale));
        thumb.height = Math.max(1, Math.round(page.thumb.height * scale));
        thumb.getContext('2d').drawImage(page.thumb, 0, 0, thumb.width, thumb.height);
        button.append(thumb, el('span', { text: String(index + 1) }));
        // v1.34.0 — 누르면 그 페이지가 편집 화면에 실제로 열린다.
        button.addEventListener('click', () => {
          if (index === activeIndex) return;
          commitActive();
          activeIndex = index;
          loadActive();
          setStep(3);
          renderPages();
          say(`${index + 1}번째 페이지를 열었습니다`);
        });
        list.append(button);
      });
    }

    /* ------------------------------ drag & drop ----------------------------- */

    ['dragenter', 'dragover'].forEach((type) => root.addEventListener(type, (event) => {
      if (!event.dataTransfer || !Array.from(event.dataTransfer.types || []).includes('Files')) return;
      event.preventDefault();
      root.classList.add('dr-over');
      empty.classList.add('dr-over');
    }, { signal }));
    ['dragleave', 'drop'].forEach((type) => root.addEventListener(type, (event) => {
      event.preventDefault();
      root.classList.remove('dr-over');
      empty.classList.remove('dr-over');
    }, { signal }));
    root.addEventListener('drop', (event) => {
      const files = Array.from(event.dataTransfer?.files || []);
      if (!files.length) return;
      const images = files.filter((file) => /^image\//.test(file.type) || /\.(jpe?g|png|webp|heic|heif|gif|avif)$/i.test(file.name));
      if (!images.length) {
        msgEl.innerHTML = '';
        msgEl.append(notice('사진이 아닙니다', 'JPG, PNG, WEBP, HEIC 사진을 끌어다 놓아 주세요.'));
        return;
      }
      // v1.34.0 — 한 장만 끌어다 놓아도 저장해 둔 페이지 뒤에 **더한다**.
      //  예전에는 첫 파일만 '새로 시작'으로 보내 기존 페이지가 전부 지워졌다.
      openFiles(images, 'append');
    }, { signal });

    // 창 크기가 바뀌면 미리보기도 따라간다.
    const onResize = () => { if (source) render(); };
    window.addEventListener('resize', onResize, { signal });

    // '이어서 하기'로 넘어온 사진.
    const continued = ctx?.takeContinue ? ctx.takeContinue() : null;
    if (continued && Array.isArray(continued.files)) {
      openFiles(continued.files, 'append');
    }

    return () => {
      window.removeEventListener('resize', onResize);
      controller.abort();
    };
  },
};

export default module;
