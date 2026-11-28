/**
 * TIP · 이미지 편집 (image-editor) — v1.30.0
 *
 * 사진 모자이크(photo-privacy)를 품은 올인원 사진 편집기다. 전부 기기 안에서 처리한다.
 *   · 자르기·변형 — 자유 자르기, 1:1 · 4:5 · 9:16 · 16:9 · 3:4, 90° 회전, 미세 각도, 좌우/상하 반전
 *   · 색감·필터 — 밝기·대비·채도·색온도·선명도·비네트와 원클릭 프리셋
 *   · 가리기 — 사각/붓 모자이크·블러, EXIF(촬영 위치·기기) 확인과 제거
 *   · 콜라주 — 사진 2~9장 그리드, 칸별 확대·드래그, 여백·모서리·배경색
 *   · 글자·그리기·도형 — 글자(글꼴·색·배경), 펜/형광펜, 화살표·사각형·원·말풍선
 *   · 저장 — JPEG · PNG · WebP(화질), ⌘Z/⌘⇧Z, 전/후 비교
 *
 * 좌표는 사진 기준 0~1 로 저장해 자르기·회전을 바꿔도 그림이 사진에 붙어 있게 한다.
 * 되돌리기는 편집 상태(JSON)를 쌓아 두고 매번 처음부터 다시 그린다(사진 원본은 그대로).
 */

import { el, icons, toast, formatBytes } from '../../js/ui.js';
import { parseMetadata, describeMetadata } from '../photo-privacy/exif.js';
import { pixelate, clampRect } from '../../js/mosaic.js';
import { applyColor, blurRegion, num } from './pixels.js';

const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.6"/><path d="M21 15.5l-4.5-4.5L7 20.5"/></svg>';

const ACCEPT = 'image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,image/avif,.jpg,.jpeg,.png,.webp,.gif,.heic,.heif,.avif';
const HEIC_RE = /\.hei[cf]$/i;
const PREVIEW_MAX = 1400;
const EXPORT_MAX = 4096;

const ASPECTS = [
  { id: 'free', label: '자유' },
  { id: '1:1', label: '1:1', value: 1 },
  { id: '4:5', label: '4:5', value: 4 / 5 },
  { id: '9:16', label: '9:16', value: 9 / 16 },
  { id: '16:9', label: '16:9', value: 16 / 9 },
  { id: '3:4', label: '3:4', value: 3 / 4 },
];

const FONTS = [
  { id: 'sans', label: '본고딕', css: '"Pretendard", "Apple SD Gothic Neo", system-ui, sans-serif' },
  { id: 'serif', label: '명조', css: '"Apple SD Gothic Neo", "Nanum Myeongjo", Georgia, serif' },
  { id: 'mono', label: '고정폭', css: 'ui-monospace, "SF Mono", Menlo, monospace' },
  { id: 'round', label: '둥근', css: '"Apple SD Gothic Neo", "Verdana", sans-serif' },
];

const PRESETS = [
  { id: 'original', label: '원본', color: {} },
  { id: 'clear', label: '맑게', color: { brightness: 104, contrast: 104, saturation: 108, temperature: -4, sharpen: 20, vignette: 0 } },
  { id: 'warm', label: '따뜻하게', color: { brightness: 104, contrast: 102, saturation: 106, temperature: 18, sharpen: 10, vignette: 6 } },
  { id: 'film', label: '필름', color: { brightness: 100, contrast: 110, saturation: 88, temperature: 10, sharpen: 0, vignette: 26 } },
  { id: 'mono', label: '흑백', color: { brightness: 102, contrast: 110, saturation: 0, temperature: 0, sharpen: 14, vignette: 18 } },
  { id: 'cool', label: '차갑게', color: { brightness: 101, contrast: 103, saturation: 96, temperature: -16, sharpen: 8, vignette: 0 } },
];

const TEMPLATES = [
  { id: '2', label: '2분할', count: 2, cells: [{ x: 0, y: 0, w: 0.5, h: 1 }, { x: 0.5, y: 0, w: 0.5, h: 1 }] },
  { id: '3', label: '3분할', count: 3, cells: [{ x: 0, y: 0, w: 1, h: 0.5 }, { x: 0, y: 0.5, w: 0.5, h: 0.5 }, { x: 0.5, y: 0.5, w: 0.5, h: 0.5 }] },
  { id: '4', label: '4분할', count: 4, cells: [{ x: 0, y: 0, w: 0.5, h: 0.5 }, { x: 0.5, y: 0, w: 0.5, h: 0.5 }, { x: 0, y: 0.5, w: 0.5, h: 0.5 }, { x: 0.5, y: 0.5, w: 0.5, h: 0.5 }] },
  { id: '6', label: '6분할', count: 6, cells: [0, 1, 2].flatMap((col) => [0, 1].map((row) => ({ x: col / 3, y: row / 2, w: 1 / 3, h: 0.5 }))) },
  { id: '9', label: '9분할', count: 9, cells: [0, 1, 2].flatMap((col) => [0, 1, 2].map((row) => ({ x: col / 3, y: row / 3, w: 1 / 3, h: 1 / 3 }))) },
];

/* ------------------------------ 두 손가락 ------------------------------ */

/** 누르고 있는 손가락을 id 로 기억해 두 손가락 거리(핀치)를 잰다. */
function trackPointers(target, ids) {
  const onDown = (event) => { ids.set(event.pointerId, { x: event.clientX, y: event.clientY }); };
  const onMove = (event) => { if (ids.has(event.pointerId)) ids.set(event.pointerId, { x: event.clientX, y: event.clientY }); };
  const onUp = (event) => { ids.delete(event.pointerId); };
  target.addEventListener('pointerdown', onDown);
  target.addEventListener('pointermove', onMove);
  target.addEventListener('pointerup', onUp);
  target.addEventListener('pointercancel', onUp);
  return () => {
    target.removeEventListener('pointerdown', onDown);
    target.removeEventListener('pointermove', onMove);
    target.removeEventListener('pointerup', onUp);
    target.removeEventListener('pointercancel', onUp);
  };
}

/** 두 점의 거리와 가운데 점 — 핀치 확대·이동의 기준. */
function pinchOf(points) {
  const [a, b] = points;
  return {
    distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
  };
}

/* ------------------------------- decoding ------------------------------ */

async function decodeNative(blob) {
  try {
    return await createImageBitmap(blob, { imageOrientation: 'from-image' });
  } catch {
    const url = URL.createObjectURL(blob);
    try {
      return await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('이미지를 읽지 못했습니다.'));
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

/* -------------------------------- module ------------------------------- */

const module = {
  id: 'image-editor',
  accepts: ['image/*'],
  name: '이미지 편집',
  shortName: '이미지 편집',
  kind: 'tool',
  category: 'media',
  version: '1.31.0',
  width: 'studio',
  subtitle: '자르기, 색감, 모자이크, 콜라주, 글자',
  description: '사진을 자르고 색을 다듬고, 콜라주로 붙이고, 가릴 곳을 모자이크한 뒤 촬영 정보까지 지워 저장합니다. 사진을 더하거나 빼고, 두 손가락으로 확대해 살피며 편집합니다. 전부 기기 안에서 처리합니다.',
  icon: ICON,
  defaultEnabled: true,
  defaultPinned: false,

  mount(root, mountCtx) {
    const controller = new AbortController();
    const { signal } = controller;

    /** 원본 사진들 — { id, name, image, width, height, size } */
    const sources = [];
    let primaryMeta = null;

    const defaultState = () => ({
      tab: 'crop',
      crop: { aspect: 'free', rect: { x: 0, y: 0, w: 1, h: 1 } },
      transform: { rotate: 0, flipH: false, flipV: false, angle: 0 },
      color: { brightness: 100, contrast: 100, saturation: 100, temperature: 0, sharpen: 0, vignette: 0 },
      preset: 'original',
      masks: [],
      texts: [],
      strokes: [],
      shapes: [],
      collage: { template: '2', gap: 8, radius: 8, bg: '#FFFFFF', zoom: {}, offset: {} },
      selectedText: null,
      selectedCell: 0,
      tool: 'pen',
      maskTool: 'mosaic',
      maskShape: 'brush',
      maskStrength: 8,
      maskSize: 34,
      colorPen: '#E23B2E',
      widthPen: 6,
      format: 'jpeg',
      quality: 92,
    });

    const state = defaultState();
    // #/photo-privacy 로 들어오면 가리기 탭부터 연다(예전 주소 호환).
    if (mountCtx?.intent?.tab) state.tab = mountCtx.intent.tab;
    const history = [];
    let historyIndex = -1;

    const baseCanvas = document.createElement('canvas');   // 콜라주 또는 원본 (합성 전)
    const scratch = document.createElement('canvas');
    const previewCanvas = document.createElement('canvas');
    const overlayCanvas = document.createElement('canvas');

    let busy = false;
    let drawing = null;
    let cropDrag = null;
    let collageDrag = null;
    let textDrag = null;
    let compare = false;
    let rafPending = 0;

    root.innerHTML = `
      <div class="ie">
        <div class="dz dr-empty" id="ie-empty">
          <div class="dz-icon">${ICON}</div>
          <p class="dz-title">파일을 끌어다 놓거나 눌러서 고르세요</p>
          <div class="dz-actions">
            <button class="primary-btn" type="button" id="ie-browse">${icons.upload} 사진 선택</button>
            <button class="primary-btn ghost" type="button" id="ie-browse-multi">콜라주로 시작 (2~9장)</button>
          </div>
          <p class="dz-hint">JPG·PNG·WebP·HEIC · 사진은 기기 밖으로 나가지 않습니다</p>
        </div>
        <input type="file" id="ie-input" class="sr-only" accept="${ACCEPT}">
        <div id="ie-main" hidden>
          <div class="ie-workspace">
            <aside class="ie-panel">
              <div class="ie-tabs" role="tablist" aria-label="편집 도구">
                <button class="ie-tab" type="button" role="tab" data-tab="crop">자르기</button>
                <button class="ie-tab" type="button" role="tab" data-tab="color">색감</button>
                <button class="ie-tab" type="button" role="tab" data-tab="mask">가리기</button>
                <button class="ie-tab" type="button" role="tab" data-tab="collage">콜라주</button>
                <button class="ie-tab" type="button" role="tab" data-tab="draw">글자·그리기</button>
                <button class="ie-tab" type="button" role="tab" data-tab="save">저장</button>
              </div>
              <div class="ie-body" id="ie-body"></div>
            </aside>
            <div class="ie-main">
              <div class="ie-topbar">
                <button class="ie-btn ie-history" type="button" id="ie-undo" aria-label="실행 취소" title="실행 취소 (⌘Z)" disabled><span aria-hidden="true">↶</span> 되돌리기</button>
                <button class="ie-btn ie-history" type="button" id="ie-redo" aria-label="다시 실행" title="다시 실행 (⌘⇧Z)" disabled><span aria-hidden="true">↷</span> 다시실행</button>
                <button class="ie-btn" type="button" id="ie-compare">비교</button>
                <span class="ie-size" id="ie-size"></span>
              </div>
              <div class="ie-stage">
                <div class="ie-canvas-wrap" id="ie-wrap">
                  <canvas id="ie-canvas" aria-label="편집할 사진"></canvas>
                  <canvas id="ie-overlay" class="ie-overlay" hidden></canvas>
                </div>
                <div class="ie-zoom" id="ie-zoom" hidden>
                  <button class="ie-zoom-btn" type="button" id="ie-zoom-out" aria-label="미리보기 축소">−</button>
                  <button class="ie-zoom-value" type="button" id="ie-zoom-reset" aria-label="미리보기 100%로" title="두 손가락으로 확대·이동, 눌러서 100%">100%</button>
                  <button class="ie-zoom-btn" type="button" id="ie-zoom-in" aria-label="미리보기 확대">+</button>
                </div>
                <div class="ie-stage-hint" id="ie-hint"></div>
                <div class="ie-compare-badge" id="ie-compare-badge" hidden>원본</div>
              </div>
              <div class="ie-bar">
                <button class="ie-btn" type="button" id="ie-add">＋ 사진 추가</button>
                <button class="ie-btn ie-danger" type="button" id="ie-remove">사진 삭제</button>
                <button class="ie-btn" type="button" id="ie-change">다른 사진</button>
                <button class="ie-btn ie-save" type="button" id="ie-save">저장</button>
              </div>
              <div id="ie-msg"></div>
            </div>
          </div>
        </div>
      </div>`;

    const $ = (sel) => root.querySelector(sel);
    const empty = $('#ie-empty');
    const input = $('#ie-input');
    const main = $('#ie-main');
    const canvas = $('#ie-canvas');
    const ctx = canvas.getContext('2d');
    const overlay = $('#ie-overlay');
    const octx = overlay.getContext('2d');
    const body = $('#ie-body');
    const hint = $('#ie-hint');
    const sizeEl = $('#ie-size');
    const msgEl = $('#ie-msg');
    const undoBtn = $('#ie-undo');
    const redoBtn = $('#ie-redo');
    const wrapEl = $('#ie-wrap');
    const zoomBox = $('#ie-zoom');
    const zoomValue = $('#ie-zoom-reset');

    /* v1.31.0 — 미리보기 확대·이동(보기만 바뀐다. 사진·저장 결과는 그대로). */
    const view = { scale: 1, x: 0, y: 0 };
    const pointers = new Map();
    let pinchStart = null;
    let panStart = null;

    function applyView() {
      view.scale = Math.max(1, Math.min(6, view.scale));
      if (view.scale <= 1.001) { view.x = 0; view.y = 0; }
      wrapEl.style.transform = view.scale === 1 && !view.x && !view.y
        ? ''
        : `translate(${view.x}px, ${view.y}px) scale(${view.scale})`;
      wrapEl.classList.toggle('is-zoomed', view.scale > 1.001);
      zoomBox.hidden = !sources.length;
      zoomValue.textContent = `${Math.round(view.scale * 100)}%`;
    }

    function clampView() {
      // 사진 밖으로 너무 멀리 밀리지 않게 — 확대한 만큼만 움직인다.
      const rect = canvas.getBoundingClientRect();
      const limitX = (rect.width * (view.scale - 1)) / 2 / view.scale + 80;
      const limitY = (rect.height * (view.scale - 1)) / 2 / view.scale + 80;
      view.x = Math.max(-limitX, Math.min(limitX, view.x));
      view.y = Math.max(-limitY, Math.min(limitY, view.y));
    }

    function zoomBy(factor, origin) {
      const next = Math.max(1, Math.min(6, view.scale * factor));
      if (Math.abs(next - view.scale) < 0.001) return;
      // 가운데(또는 손가락 사이 점)를 기준으로 확대한다.
      const rect = wrapEl.getBoundingClientRect();
      const cx = origin ? origin.x - (rect.left + rect.width / 2) : 0;
      const cy = origin ? origin.y - (rect.top + rect.height / 2) : 0;
      const ratio = next / view.scale;
      view.x = cx - (cx - view.x) * ratio;
      view.y = cy - (cy - view.y) * ratio;
      view.scale = next;
      clampView();
      applyView();
    }

    function resetView() {
      view.scale = 1;
      view.x = 0;
      view.y = 0;
      applyView();
    }

    function note(title, text, kind = '') {
      const box = el('div', { class: `notice${kind ? ` ${kind}` : ''}` });
      box.innerHTML = '<span class="n-icon">ℹ</span><div class="n-body"><div class="n-title"></div><div class="n-text"></div></div>';
      box.querySelector('.n-title').textContent = title;
      box.querySelector('.n-text').textContent = text;
      return box;
    }

    /* ------------------------------ history ------------------------------ */

    function snapshot() {
      return JSON.stringify(state);
    }

    function commit() {
      history.splice(historyIndex + 1);
      history.push(snapshot());
      historyIndex = history.length - 1;
      syncHistoryButtons();
    }

    function restore(json) {
      const parsed = JSON.parse(json);
      Object.assign(state, parsed);
    }

    function syncHistoryButtons() {
      undoBtn.disabled = historyIndex <= 0;
      redoBtn.disabled = historyIndex >= history.length - 1;
    }

    function undo() {
      if (historyIndex <= 0) return;
      historyIndex -= 1;
      restore(history[historyIndex]);
      renderBody();
      paintSoon();
      syncHistoryButtons();
      say('되돌렸습니다');
    }

    function redo() {
      if (historyIndex >= history.length - 1) return;
      historyIndex += 1;
      restore(history[historyIndex]);
      renderBody();
      paintSoon();
      syncHistoryButtons();
      say('다시 실행했습니다');
    }

    /* ------------------------------- loading ------------------------------ */

    /** 'replace' — 고른 사진으로 새로 시작, 'append' — 지금 사진에 더한다(없으면 첫 사진). */
    let inputMode = 'replace';

    $('#ie-browse').addEventListener('click', () => { inputMode = 'replace'; input.multiple = false; input.click(); }, { signal });
    $('#ie-browse-multi').addEventListener('click', () => { inputMode = 'append'; input.multiple = true; input.click(); }, { signal });
    $('#ie-change').addEventListener('click', () => { inputMode = 'replace'; input.multiple = false; input.click(); }, { signal });
    $('#ie-add').addEventListener('click', () => { inputMode = 'append'; input.multiple = true; input.click(); }, { signal });
    $('#ie-remove').addEventListener('click', removeCurrentPhoto, { signal });

    input.addEventListener('change', () => {
      const picked = Array.from(input.files || []);
      const mode = inputMode;
      input.value = '';
      if (mode === 'replace') {
        sources.forEach((src) => { if (typeof src.image?.close === 'function') src.image.close(); });
        sources.length = 0;
        primaryMeta = null;
        baseKey = '';
        state.collage.zoom = {};
        state.collage.offset = {};
        state.selectedCell = 0;
        resetView();
      }
      picked.forEach((file, index) => addSource(file, mode === 'append' && (index > 0 || sources.length > 0)));
    }, { signal });

    /** 지금 고른 사진(똑은 콜라주 칸)을 하나 지운다. 마지막 한 장이면 빈 화면으로 돌아간다. */
    function removeCurrentPhoto() {
      if (!sources.length) return;
      if (sources.length === 1) {
        sources.forEach((src) => { if (typeof src.image?.close === 'function') src.image.close(); });
        sources.length = 0;
        primaryMeta = null;
        baseKey = '';
        history.length = 0;
        historyIndex = -1;
        Object.assign(state, defaultState());
        msgEl.innerHTML = '';
        empty.hidden = false;
        main.hidden = true;
        resetView();
        renderBody();
        say('사진을 비웠습니다. 새 사진을 고르세요.');
        return;
      }
      const index = Math.max(0, Math.min(sources.length - 1, Number(state.selectedCell) || 0));
      const [removed] = sources.splice(index, 1);
      if (removed && typeof removed.image?.close === 'function') removed.image.close();

      // 콜라주 칸별 확대·위치값을 한 칸씩 앞으로 당긴다(지운 칸의 상태가 다른 칸에 붙지 않게).
      const zoom = {};
      const offset = {};
      sources.forEach((_, next) => {
        const from = next < index ? next : next + 1;
        if (state.collage.zoom[from] !== undefined) zoom[next] = state.collage.zoom[from];
        if (state.collage.offset[from] !== undefined) offset[next] = state.collage.offset[from];
      });
      state.collage.zoom = zoom;
      state.collage.offset = offset;
      state.selectedCell = Math.min(index, sources.length - 1);
      if (sources.length === 1) {
        state.collage.template = templateForCount(1);
        state.tab = 'crop';
      } else if (sources.length > templateOf(state.collage.template).count || templateOf(state.collage.template).count > sources.length) {
        state.collage.template = templateForCount(sources.length);
      }
      baseKey = '';
      commit();
      renderBody();
      paintSoon(true);
      say(`${index + 1}번 사진을 지웠습니다 (${sources.length}장 남음)`);
    }

    async function addSource(file, keep) {
      try {
        const bitmap = await decodeFile(file);
        sources.push({
          id: `src-${sources.length}-${Date.now()}`,
          name: file.name || 'photo',
          image: bitmap,
          width: bitmap.width || bitmap.naturalWidth,
          height: bitmap.height || bitmap.naturalHeight,
          size: file.size,
        });
        if (!primaryMeta && file.size) {
          try { primaryMeta = parseMetadata(new Uint8Array(await file.arrayBuffer())); } catch { primaryMeta = null; }
        }
        if (!keep && sources.length === 1) {
          Object.assign(state, defaultState());
          history.length = 0;
          historyIndex = -1;
          commit();
        } else if (keep) {
          // 콜라주 — 새 사진을 넣으면 그 칸으로 옮긴다. 자르기·회전은 판이 바뀌므로 처음으로.
          if (sources.length === 2) {
            state.crop = { aspect: 'free', rect: { x: 0, y: 0, w: 1, h: 1 } };
            state.transform = { rotate: 0, flipH: false, flipV: false, angle: 0 };
            baseKey = '';
          }
          const template = templateOf(state.collage.template);
          if (sources.length > template.count) state.collage.template = templateForCount(sources.length);
          state.tab = 'collage';
          commit();
        }
        empty.hidden = true;
        main.hidden = false;
        renderBody();
        paintSoon(true);
        if (sources.length === 1 && !keep) say(`${file.name}을(를) 열었습니다`);
      } catch (error) {
        console.error('[TIP image-editor]', error);
        msgEl.innerHTML = '';
        msgEl.append(note('사진을 열지 못했습니다', String((error && error.message) || error)));
      }
    }

    function say(text) {
      msgEl.innerHTML = '';
      if (text) msgEl.append(note('', text));
    }

    function templateOf(id) {
      return TEMPLATES.find((item) => item.id === id) || TEMPLATES[0];
    }

    function templateForCount(count) {
      const fit = TEMPLATES.filter((item) => item.count <= count).pop();
      return (fit || TEMPLATES[0]).id;
    }

    /* ------------------------------- geometry ----------------------------- */

    function usingCollage() {
      return sources.length > 1;
    }

    /** 합성 전 바탕 — 콜라주면 칸을 붙여 한 장으로, 아니면 첫 사진. 값이 그대로면 다시 그리지 않는다. */
    let baseKey = '';
    function buildBase() {
      if (!sources.length) return null;
      const key = usingCollage()
        ? `c|${state.collage.template}|${state.collage.gap}|${state.collage.radius}|${state.collage.bg}|${JSON.stringify(state.collage.zoom)}|${JSON.stringify(state.collage.offset)}|${sources.map((src) => src.id).join(',')}`
        : `s|${sources[0].id}|${sources[0].width}x${sources[0].height}`;
      if (key === baseKey && baseCanvas.width) return baseCanvas;
      baseKey = key;
      if (!usingCollage()) {
        const src = sources[0];
        const scale = Math.min(1, 2400 / Math.max(src.width, src.height));
        baseCanvas.width = Math.max(1, Math.round(src.width * scale));
        baseCanvas.height = Math.max(1, Math.round(src.height * scale));
        const bctx = baseCanvas.getContext('2d');
        bctx.setTransform(1, 0, 0, 1, 0, 0);
        bctx.clearRect(0, 0, baseCanvas.width, baseCanvas.height);
        bctx.imageSmoothingQuality = 'high';
        bctx.drawImage(src.image, 0, 0, baseCanvas.width, baseCanvas.height);
        return baseCanvas;
      }

      const template = templateOf(state.collage.template);
      const size = 1800;
      const aspect = 1;   // 콜라주는 정사각형 판에 붙인다
      baseCanvas.width = size;
      baseCanvas.height = Math.round(size / aspect);
      const bctx = baseCanvas.getContext('2d');
      bctx.setTransform(1, 0, 0, 1, 0, 0);
      bctx.fillStyle = state.collage.bg || '#FFFFFF';
      bctx.fillRect(0, 0, baseCanvas.width, baseCanvas.height);
      const gap = Math.max(0, Number(state.collage.gap) || 0);
      const radius = Math.max(0, Number(state.collage.radius) || 0);

      template.cells.forEach((cell, index) => {
        const src = sources[index];
        if (!src) return;
        const x = cell.x * baseCanvas.width + gap / 2;
        const y = cell.y * baseCanvas.height + gap / 2;
        const w = cell.w * baseCanvas.width - gap;
        const h = cell.h * baseCanvas.height - gap;
        if (w <= 1 || h <= 1) return;
        const zoom = Math.max(1, Number(state.collage.zoom[index]) || 1);
        const offset = state.collage.offset[index] || { x: 0, y: 0 };
        const cover = Math.max(w / src.width, h / src.height) * zoom;
        const dw = src.width * cover;
        const dh = src.height * cover;
        const dx = x + (w - dw) / 2 + offset.x * w;
        const dy = y + (h - dh) / 2 + offset.y * h;
        bctx.save();
        roundedPath(bctx, x, y, w, h, radius);
        bctx.clip();
        bctx.imageSmoothingQuality = 'high';
        bctx.drawImage(src.image, dx, dy, dw, dh);
        bctx.restore();
      });
      return baseCanvas;
    }

    function roundedPath(context, x, y, w, h, radius) {
      const r = Math.max(0, Math.min(radius, Math.min(w, h) / 2));
      context.beginPath();
      context.moveTo(x + r, y);
      context.arcTo(x + w, y, x + w, y + h, r);
      context.arcTo(x + w, y + h, x, y + h, r);
      context.arcTo(x, y + h, x, y, r);
      context.arcTo(x, y, x + w, y, r);
      context.closePath();
    }

    /** 편집 기하 — 회전·반전·미세 각도·자르기를 한 번에 정리한다. */
    function geometry() {
      const base = buildBase();
      if (!base) return null;
      const rot = ((Number(state.transform.rotate) || 0) % 360 + 360) % 360;
      const swap = rot === 90 || rot === 270;
      const rw = swap ? base.height : base.width;
      const rh = swap ? base.width : base.height;
      const angle = (Math.max(-45, Math.min(45, Number(state.transform.angle) || 0)) * Math.PI) / 180;
      const cos = Math.abs(Math.cos(angle));
      const sin = Math.abs(Math.sin(angle));
      const aw = Math.max(1, Math.round(rw * cos + rh * sin));
      const ah = Math.max(1, Math.round(rw * sin + rh * cos));
      const crop = state.crop.rect;
      const cropX = crop.x * aw;
      const cropY = crop.y * ah;
      const cropW = Math.max(1, crop.w * aw);
      const cropH = Math.max(1, crop.h * ah);
      return { base, rot, rw, rh, angle, aw, ah, crop, cropX, cropY, cropW, cropH };
    }

    /** 사진(콜라주 판) 좌표 0~1 → 결과 픽셀 좌표. `g` 는 geometry(), scale 은 미리보기 배율. */
    function mapPoint(x, y, g, scale) {
      const bw = g.base.width;
      const bh = g.base.height;
      let px = x * bw;
      let py = y * bh;
      if (state.transform.flipH) px = bw - px;
      if (state.transform.flipV) py = bh - py;
      let rx;
      let ry;
      switch (g.rot) {
        case 90: rx = bh - py; ry = px; break;
        case 180: rx = bw - px; ry = bh - py; break;
        case 270: rx = py; ry = bw - px; break;
        default: rx = px; ry = py;
      }
      const dx = rx - g.rw / 2;
      const dy = ry - g.rh / 2;
      const ax = g.aw / 2 + dx * Math.cos(g.angle) - dy * Math.sin(g.angle);
      const ay = g.ah / 2 + dx * Math.sin(g.angle) + dy * Math.cos(g.angle);
      return { x: (ax - g.cropX) * scale, y: (ay - g.cropY) * scale };
    }

    /** 결과 픽셀 좌표 → 사진 좌표 0~1 (자르기 탭의 끌기용). */
    function unmapPoint(px, py, g) {
      let ax = px + g.cropX;
      let ay = py + g.cropY;
      const dx = ax - g.aw / 2;
      const dy = ay - g.ah / 2;
      const rx = g.rw / 2 + dx * Math.cos(-g.angle) - dy * Math.sin(-g.angle);
      const ry = g.rh / 2 + dx * Math.sin(-g.angle) + dy * Math.cos(-g.angle);
      let bx;
      let by;
      switch (g.rot) {
        case 90: bx = ry; by = g.rw - rx; break;
        case 180: bx = g.rw - rx; by = g.rh - ry; break;
        case 270: bx = g.rh - ry; by = rx; break;
        default: bx = rx; by = ry;
      }
      if (state.transform.flipH) bx = g.base.width - bx;
      if (state.transform.flipV) by = g.base.height - by;
      return { x: bx / g.base.width, y: by / g.base.height };
    }

    /* -------------------------------- paint ------------------------------- */

    function paintSoon(full = false) {
      if (rafPending) cancelAnimationFrame(rafPending);
      rafPending = requestAnimationFrame(() => {
        rafPending = 0;
        paint(full ? PREVIEW_MAX : PREVIEW_MAX);
      });
    }

    /** 자르기 탭에서는 자르지 않은 판을 보여 주고 그 위에 자를 사각형을 얹는다. */
    function viewGeometry() {
      const g = geometry();
      if (!g) return null;
      if (state.tab !== 'crop') return g;
      return { ...g, cropX: 0, cropY: 0, cropW: g.aw, cropH: g.ah, viewCrop: true };
    }

    function paint(maxSize) {
      const g = viewGeometry();
      if (!g) return;
      const scale = Math.min(1, maxSize / Math.max(g.cropW, g.cropH));
      const outW = Math.max(1, Math.round(g.cropW * scale));
      const outH = Math.max(1, Math.round(g.cropH * scale));
      if (canvas.width !== outW || canvas.height !== outH) {
        canvas.width = outW;
        canvas.height = outH;
        overlay.width = outW;
        overlay.height = outH;
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, outW, outH);
      ctx.imageSmoothingQuality = 'high';

      drawScene(ctx, g, scale, outW, outH, compare);

      overlay.hidden = state.tab !== 'crop';
      if (!overlay.hidden) drawCropOverlay(g, scale);

      hint.hidden = true;

      const fullW = Math.round(g.cropW);
      const fullH = Math.round(g.cropH);
      sizeEl.textContent = `${fullW}×${fullH}`;
      zoomBox.hidden = !sources.length;
      zoomValue.textContent = `${Math.round(view.scale * 100)}%`;
    }

    /** 선명도 — 언샤프 마스크(주변 4점 평균과의 차이를 더한다). 브라우저 필터에 기대지 않아 어디서나 같다. */
    function applySharpen(context, width, height, amount) {
      const strength = Math.max(0, Math.min(100, num(amount, 0))) / 100;
      if (strength <= 0.01 || width < 3 || height < 3) return;
      const image = context.getImageData(0, 0, width, height);
      const src = new Uint8ClampedArray(image.data);
      const data = image.data;
      const gain = strength * 0.9;
      for (let y = 1; y < height - 1; y += 1) {
        const row = y * width;
        for (let x = 1; x < width - 1; x += 1) {
          const index = (row + x) * 4;
          for (let channel = 0; channel < 3; channel += 1) {
            const i = index + channel;
            const blur = (src[i - 4] + src[i + 4] + src[i - width * 4] + src[i + width * 4]) * 0.25;
            data[i] = src[i] + (src[i] - blur) * gain;
          }
        }
      }
      context.putImageData(image, 0, 0);
    }

    function drawScene(context, g, scale, outW, outH, original = false) {
      context.save();
      context.scale(scale, scale);
      context.translate(-g.cropX, -g.cropY);
      context.translate(g.aw / 2, g.ah / 2);
      context.rotate(g.angle);
      context.translate(-g.rw / 2, -g.rh / 2);

      // 90° 회전과 반전 — 사진을 그리는 자리에서 처리한다.
      const bw = g.base.width;
      const bh = g.base.height;
      context.save();
      switch (g.rot) {
        case 90: context.translate(g.rw, 0); context.rotate(Math.PI / 2); break;
        case 180: context.translate(g.rw, g.rh); context.rotate(Math.PI); break;
        case 270: context.translate(0, g.rh); context.rotate(-Math.PI / 2); break;
        default: break;
      }
      if (state.transform.flipH) { context.translate(bw, 0); context.scale(-1, 1); }
      if (state.transform.flipV) { context.translate(0, bh); context.scale(1, -1); }
      context.drawImage(g.base, 0, 0);
      context.restore();
      context.restore();

      if (original) return;

      // v1.31.0 — 색감(밝기·대비·채도·색온도)은 캔버스 픽셀을 직접 계산한다.
      //  iOS 사파리의 ctx.filter 미지원·차이 문제를 없애고, 프리셋 5종이 어느 기기에서나 같게 보인다.
      //  채도 0(흑백)은 R=G=B 로 맞춰진다.
      applyColor(context, outW, outH, state.color);

      // 선명도 — 사진에만 적용(모자이크·글자 위에는 걸지 않는다).
      applySharpen(context, outW, outH, state.color.sharpen);
      // 모자이크·블러
      for (const mask of state.masks) drawMask(context, mask, g, scale);

      // 펜·형광펜
      for (const stroke of state.strokes) drawStroke(context, stroke, g, scale);

      // 도형
      for (const shape of state.shapes) drawShape(context, shape, g, scale);

      // 글자
      for (const text of state.texts) drawText(context, text, g, scale);

      // 비네트
      const vignette = Math.max(0, Math.min(100, num(state.color.vignette, 0)));
      if (vignette > 0) {
        const gradient = context.createRadialGradient(outW / 2, outH / 2, Math.min(outW, outH) * 0.25, outW / 2, outH / 2, Math.max(outW, outH) * 0.72);
        gradient.addColorStop(0, 'rgba(0,0,0,0)');
        gradient.addColorStop(1, `rgba(0,0,0,${Math.min(0.7, vignette / 130)})`);
        context.fillStyle = gradient;
        context.fillRect(0, 0, outW, outH);
      }
    }

    function drawMask(context, mask, g, scale) {
      const strength = Math.max(1, num(mask.strength, 6));
      const apply = (rect) => {
        const area = clampRect(rect.x, rect.y, rect.w, rect.h, context.canvas.width, context.canvas.height);
        if (area.w < 2 || area.h < 2) return;
        if (mask.kind === 'mosaic') {
          pixelate(context, scratch, context.canvas, area, strength);
        } else {
          // iOS 사파리는 ctx.filter 블러를 지원하지 않는다 — 픽셀 상자 블러로 같은 효과를 낸다.
          blurRegion(context, area, Math.max(1, strength));
        }
      };
      if (mask.shape === 'rect' && mask.rect) {
        const a = mapPoint(mask.rect.x1, mask.rect.y1, g, scale);
        const b = mapPoint(mask.rect.x2, mask.rect.y2, g, scale);
        apply({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) });
        return;
      }
      const brush = Math.max(4, num(mask.size, 34) * scale);
      for (const point of mask.points || []) {
        const p = mapPoint(point.x, point.y, g, scale);
        apply({ x: p.x - brush / 2, y: p.y - brush / 2, w: brush, h: brush });
      }
    }

    function drawStroke(context, stroke, g, scale) {
      if (!stroke.points || stroke.points.length < 2) return;
      context.save();
      context.lineCap = 'round';
      context.lineJoin = 'round';
      context.strokeStyle = stroke.color;
      context.globalAlpha = stroke.mode === 'marker' ? 0.38 : 1;
      context.lineWidth = Math.max(1, num(stroke.width, 6) * scale);
      context.beginPath();
      stroke.points.forEach((point, index) => {
        const p = mapPoint(point.x, point.y, g, scale);
        if (index === 0) context.moveTo(p.x, p.y);
        else context.lineTo(p.x, p.y);
      });
      context.stroke();
      context.restore();
    }

    function drawShape(context, shape, g, scale) {
      const a = mapPoint(shape.x1, shape.y1, g, scale);
      const b = mapPoint(shape.x2, shape.y2, g, scale);
      const width = Math.max(1, num(shape.width, 6) * scale);
      context.save();
      context.strokeStyle = shape.color;
      context.fillStyle = shape.color;
      context.lineWidth = width;
      context.lineCap = 'round';
      context.lineJoin = 'round';
      if (shape.kind === 'arrow') {
        drawArrow(context, a, b, width);
      } else if (shape.kind === 'rect') {
        context.strokeRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
      } else if (shape.kind === 'circle') {
        context.beginPath();
        context.ellipse((a.x + b.x) / 2, (a.y + b.y) / 2, Math.abs(b.x - a.x) / 2, Math.abs(b.y - a.y) / 2, 0, 0, Math.PI * 2);
        context.stroke();
      } else if (shape.kind === 'bubble') {
        drawBubble(context, a, b, width);
      }
      context.restore();
    }

    function drawArrow(context, a, b, width) {
      const angle = Math.atan2(b.y - a.y, b.x - a.x);
      const head = Math.max(10, width * 4);
      context.beginPath();
      context.moveTo(a.x, a.y);
      context.lineTo(b.x - Math.cos(angle) * head * 0.8, b.y - Math.sin(angle) * head * 0.8);
      context.stroke();
      context.beginPath();
      context.moveTo(b.x, b.y);
      context.lineTo(b.x - Math.cos(angle - 0.45) * head, b.y - Math.sin(angle - 0.45) * head);
      context.lineTo(b.x - Math.cos(angle + 0.45) * head, b.y - Math.sin(angle + 0.45) * head);
      context.closePath();
      context.fill();
    }

    function drawBubble(context, a, b, width) {
      const x = Math.min(a.x, b.x);
      const y = Math.min(a.y, b.y);
      const w = Math.abs(b.x - a.x);
      const h = Math.abs(b.y - a.y);
      const r = Math.min(w, h) * 0.22;
      roundedPath(context, x, y, w, h, r);
      context.stroke();
      const tail = Math.min(w, h) * 0.2;
      context.beginPath();
      context.moveTo(x + w * 0.25, y + h);
      context.lineTo(x + w * 0.25 + tail * 0.4, y + h + tail);
      context.lineTo(x + w * 0.25 + tail, y + h);
      context.closePath();
      context.fill();
    }

    function drawText(context, text, g, scale) {
      const p = mapPoint(text.x, text.y, g, scale);
      const font = FONTS.find((item) => item.id === text.font) || FONTS[0];
      const size = Math.max(8, num(text.size, 40) * scale);
      context.save();
      context.font = `700 ${size}px ${font.css}`;
      context.textAlign = text.align || 'center';
      context.textBaseline = 'middle';
      const lines = String(text.text || '').split('\n');
      const lineHeight = size * 1.25;
      const startY = p.y - ((lines.length - 1) * lineHeight) / 2;
      lines.forEach((line, index) => {
        const y = startY + index * lineHeight;
        if (text.bg && text.bg !== 'none') {
          const metrics = context.measureText(line);
          const padX = size * 0.3;
          const padY = size * 0.16;
          const w = metrics.width + padX * 2;
          let x = p.x - w / 2;
          if (context.textAlign === 'left') x = p.x - padX;
          if (context.textAlign === 'right') x = p.x - w + padX;
          context.save();
          context.fillStyle = text.bg;
          roundedPath(context, x, y - size / 2 - padY, w, size + padY * 2, size * 0.18);
          context.fill();
          context.restore();
        }
        context.fillStyle = text.color || '#FFFFFF';
        context.fillText(line, p.x, y);
      });
      context.restore();
    }

    /* ------------------------------- crop UI ------------------------------ */

    function drawCropOverlay(g, scale) {
      const w = overlay.width;
      const h = overlay.height;
      octx.setTransform(1, 0, 0, 1, 0, 0);
      octx.clearRect(0, 0, w, h);
      if (!g) return;
      const rect = cropRectPx(g, scale);
      octx.save();
      octx.fillStyle = 'rgba(0,0,0,0.48)';
      octx.fillRect(0, 0, w, rect.y);
      octx.fillRect(0, rect.y + rect.h, w, h - rect.y - rect.h);
      octx.fillRect(0, rect.y, rect.x, rect.h);
      octx.fillRect(rect.x + rect.w, rect.y, w - rect.x - rect.w, rect.h);
      octx.strokeStyle = 'rgba(255,255,255,0.95)';
      octx.lineWidth = 1.5;
      octx.strokeRect(rect.x, rect.y, rect.w, rect.h);
      octx.strokeStyle = 'rgba(255,255,255,0.35)';
      octx.lineWidth = 1;
      for (let i = 1; i < 3; i += 1) {
        octx.beginPath();
        octx.moveTo(rect.x + (rect.w * i) / 3, rect.y);
        octx.lineTo(rect.x + (rect.w * i) / 3, rect.y + rect.h);
        octx.moveTo(rect.x, rect.y + (rect.h * i) / 3);
        octx.lineTo(rect.x + rect.w, rect.y + (rect.h * i) / 3);
        octx.stroke();
      }
      const grip = Math.max(8, Math.min(16, rect.w * 0.06));
      octx.fillStyle = '#FFFFFF';
      [[rect.x, rect.y], [rect.x + rect.w, rect.y], [rect.x, rect.y + rect.h], [rect.x + rect.w, rect.y + rect.h]].forEach(([x, y]) => {
        octx.fillRect(x - grip / 2, y - grip / 2, grip, grip);
      });
      octx.restore();
    }

    /** 자르기 사각형을 미리보기 픽셀로 — 자르기 탭에서는 자르지 않은 판 위에 그린다. */
    function cropRectPx(g, scale) {
      const crop = state.crop.rect;
      return {
        x: crop.x * g.aw * scale,
        y: crop.y * g.ah * scale,
        w: crop.w * g.aw * scale,
        h: crop.h * g.ah * scale,
      };
    }

    function fitCropToAspect() {
      const aspect = ASPECTS.find((item) => item.id === state.crop.aspect);
      const g = geometry();
      if (!g) return;
      if (!aspect || aspect.id === 'free' || !aspect.value) return;
      const canvasAspect = g.aw / g.ah;
      let w = 1;
      let h = 1;
      if (aspect.value > canvasAspect) h = canvasAspect / aspect.value;
      else w = aspect.value / canvasAspect;
      state.crop.rect = { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
    }

    /* -------------------------------- masks ------------------------------- */

    function overlayPoint(event) {
      const rect = overlay.getBoundingClientRect();
      const sx = overlay.width / Math.max(1, rect.width);
      const sy = overlay.height / Math.max(1, rect.height);
      return { x: (event.clientX - rect.left) * sx, y: (event.clientY - rect.top) * sy };
    }

    overlay.addEventListener('pointerdown', (event) => {
      if (event.button > 0 || pointers.size > 1) return;
      const g = viewGeometry();
      if (!g) return;
      event.preventDefault();
      const p = overlayPoint(event);
      const rect = cropRectPx(g, canvas.width / g.cropW);
      const near = (x, y) => Math.hypot(p.x - x, p.y - y) < 22;
      const corners = [
        ['nw', rect.x, rect.y], ['ne', rect.x + rect.w, rect.y],
        ['sw', rect.x, rect.y + rect.h], ['se', rect.x + rect.w, rect.y + rect.h],
      ];
      const hit = corners.find(([, x, y]) => near(x, y));
      const inside = p.x > rect.x && p.x < rect.x + rect.w && p.y > rect.y && p.y < rect.y + rect.h;
      if (!hit && !inside) return;
      cropDrag = {
        corner: hit ? hit[0] : 'move',
        start: p,
        rect: { ...rect },
        full: { w: overlay.width, h: overlay.height },
      };
      try { overlay.setPointerCapture(event.pointerId); } catch { /* ignore */ }
    }, { signal });

    overlay.addEventListener('pointermove', (event) => {
      if (!cropDrag || pointers.size > 1) return;
      event.preventDefault();
      const g = viewGeometry();
      if (!g) return;
      const p = overlayPoint(event);
      const dx = p.x - cropDrag.start.x;
      const dy = p.y - cropDrag.start.y;
      const full = cropDrag.full;
      let x = cropDrag.rect.x;
      let y = cropDrag.rect.y;
      let w = cropDrag.rect.w;
      let h = cropDrag.rect.h;
      const min = 40;
      if (cropDrag.corner === 'move') {
        x = Math.max(0, Math.min(full.w - w, x + dx));
        y = Math.max(0, Math.min(full.h - h, y + dy));
      } else {
        if (cropDrag.corner.includes('n')) { const bottom = y + h; y = Math.min(bottom - min, Math.max(0, y + dy)); h = bottom - y; }
        if (cropDrag.corner.includes('s')) { h = Math.max(min, Math.min(full.h - y, h + dy)); }
        if (cropDrag.corner.includes('w')) { const right = x + w; x = Math.min(right - min, Math.max(0, x + dx)); w = right - x; }
        if (cropDrag.corner.includes('e')) { w = Math.max(min, Math.min(full.w - x, w + dx)); }
      }
      if (state.crop.aspect !== 'free') {
        const aspect = ASPECTS.find((item) => item.id === state.crop.aspect);
        if (aspect && aspect.value) {
          const ratio = aspect.value;
          if (cropDrag.corner === 'move') {
            // 옮기는 동안에는 비율 그대로
          } else if (Math.abs(dx) > Math.abs(dy)) {
            h = w / ratio;
            if (cropDrag.corner.includes('n')) y = cropDrag.rect.y + cropDrag.rect.h - h;
          } else {
            w = h * ratio;
            if (cropDrag.corner.includes('w')) x = cropDrag.rect.x + cropDrag.rect.w - w;
          }
          x = Math.max(0, Math.min(full.w - w, x));
          y = Math.max(0, Math.min(full.h - h, y));
        }
      }
      state.crop.rect = { x: x / full.w, y: y / full.h, w: w / full.w, h: h / full.h };
      const scale = canvas.width / g.cropW;
      drawCropOverlay(g, scale);
    }, { signal });

    function endCrop() {
      if (!cropDrag) return;
      if (pointers.size > 1) { cropDrag = null; return; }
      cropDrag = null;
      commit();
      paintSoon();
      renderBody();
    }
    overlay.addEventListener('pointerup', endCrop, { signal });
    overlay.addEventListener('pointercancel', endCrop, { signal });

    /* ----------------------------- canvas drag ---------------------------- */

    function canvasPoint(event) {
      const rect = canvas.getBoundingClientRect();
      const sx = canvas.width / Math.max(1, rect.width);
      const sy = canvas.height / Math.max(1, rect.height);
      return { x: (event.clientX - rect.left) * sx, y: (event.clientY - rect.top) * sy };
    }

    function toPhoto(point) {
      const g = viewGeometry();
      if (!g) return { x: 0, y: 0 };
      const scale = canvas.width / g.cropW;
      return unmapPoint(point.x / scale, point.y / scale, g);
    }
    function hitText(point) {
      const g = viewGeometry();
      if (!g) return null;
      const scale = canvas.width / g.cropW;
      for (let index = state.texts.length - 1; index >= 0; index -= 1) {
        const text = state.texts[index];
        const p = mapPoint(text.x, text.y, g, scale);
        const size = Math.max(10, (Number(text.size) || 40) * scale);
        const width = Math.max(size * 1.5, String(text.text || '').length * size * 0.55);
        if (Math.abs(point.x - p.x) < width / 2 && Math.abs(point.y - p.y) < size) return text;
      }
      return null;
    }

    canvas.addEventListener('pointerdown', (event) => {
      if (event.button > 0 || !sources.length || pointers.size > 1) return;
      const point = canvasPoint(event);
      if (state.tab === 'draw') {
        event.preventDefault();
        try { canvas.setPointerCapture(event.pointerId); } catch { /* ignore */ }
        const photo = toPhoto(point);
        if (['pen', 'marker'].includes(state.tool)) {
          const entry = { points: [photo], color: state.colorPen, width: state.widthPen, mode: state.tool };
          state.strokes.push(entry);
          drawing = { kind: 'stroke', entry };
        } else {
          const entry = { kind: state.tool, x1: photo.x, y1: photo.y, x2: photo.x, y2: photo.y, color: state.colorPen, width: state.widthPen };
          state.shapes.push(entry);
          drawing = { kind: 'shape', entry };
        }
        return;
      }
      if (state.tab === 'mask') {
        event.preventDefault();
        try { canvas.setPointerCapture(event.pointerId); } catch { /* ignore */ }
        const photo = toPhoto(point);
        const maskTool = state.maskTool || 'mosaic';
        const shape = state.maskShape || 'brush';
        const mask = shape === 'rect'
          ? { kind: maskTool, shape: 'rect', strength: state.maskStrength || 8, rect: { x1: photo.x, y1: photo.y, x2: photo.x, y2: photo.y } }
          : { kind: maskTool, shape: 'brush', strength: state.maskStrength || 8, size: state.maskSize || 34, points: [photo] };
        state.masks.push(mask);
        drawing = { kind: 'mask', mask };
        return;
      }
      if (state.tab === 'collage' && usingCollage()) {
        event.preventDefault();
        try { canvas.setPointerCapture(event.pointerId); } catch { /* ignore */ }
        const cell = cellAt(point);
        if (cell == null) return;
        state.selectedCell = cell;
        const offset = state.collage.offset[cell] || { x: 0, y: 0 };
        collageDrag = { cell, start: point, offset: { ...offset }, moved: false };
        renderBody();
        return;
      }
      const text = hitText(point);
      if (text) {
        event.preventDefault();
        state.selectedText = text.id;
        state.tab = 'draw';
        textDrag = { text, start: point, origin: { x: text.x, y: text.y }, moved: false };
        try { canvas.setPointerCapture(event.pointerId); } catch { /* ignore */ }
        renderBody();
      }
    }, { signal });

    canvas.addEventListener('pointermove', (event) => {
      if (pointers.size > 1) return;
      if (drawing) {
        event.preventDefault();
        const point = canvasPoint(event);
        const photo = toPhoto(point);
        if (drawing.kind === 'stroke') {
          const points = drawing.entry.points;
          const last = points[points.length - 1];
          if (Math.hypot(photo.x - last.x, photo.y - last.y) < 0.003) return;
          points.push(photo);
          paintSoon();
          return;
        }
        if (drawing.kind === 'shape') {
          drawing.entry.x2 = photo.x;
          drawing.entry.y2 = photo.y;
          paintSoon();
          return;
        }
        if (drawing.kind === 'mask') {
          if (drawing.mask.shape === 'rect') {
            drawing.mask.rect.x2 = photo.x;
            drawing.mask.rect.y2 = photo.y;
          } else {
            drawing.mask.points.push(photo);
          }
          paintSoon();
        }
        return;
      }
      if (collageDrag) {
        event.preventDefault();
        const point = canvasPoint(event);
        const dx = (point.x - collageDrag.start.x) / Math.max(1, canvas.width);
        const dy = (point.y - collageDrag.start.y) / Math.max(1, canvas.height);
        if (Math.hypot(dx, dy) > 0.002) collageDrag.moved = true;
        state.collage.offset[collageDrag.cell] = { x: collageDrag.offset.x + dx, y: collageDrag.offset.y + dy };
        paintSoon();
        return;
      }
      if (textDrag) {
        event.preventDefault();
        const point = canvasPoint(event);
        const g = geometry();
        if (!g) return;
        const scale = canvas.width / g.cropW;
        textDrag.text.x = textDrag.origin.x + (point.x - textDrag.start.x) / scale / g.base.width;
        textDrag.text.y = textDrag.origin.y + (point.y - textDrag.start.y) / scale / g.base.height;
        if (Math.hypot(point.x - textDrag.start.x, point.y - textDrag.start.y) > 3) textDrag.moved = true;
        paintSoon();
      }
    }, { signal });

    function endCanvasDrag() {
      if (pointers.size > 1) { drawing = null; collageDrag = null; textDrag = null; return; }
      if (!drawing && !collageDrag && !textDrag) return;
      if (drawing && drawing.kind === 'stroke') {
        if (drawing.entry.points.length < 2) state.strokes.pop();
      }
      if (drawing && drawing.kind === 'shape') {
        const shape = drawing.entry;
        if (Math.hypot(shape.x2 - shape.x1, shape.y2 - shape.y1) <= 0.01) state.shapes.pop();
      }
      if (drawing && drawing.kind === 'mask') {
        const mask = drawing.mask;
        const tooSmall = mask.shape === 'rect'
          ? Math.abs(mask.rect.x2 - mask.rect.x1) <= 0.01 || Math.abs(mask.rect.y2 - mask.rect.y1) <= 0.01
          : mask.points.length < 1;
        if (tooSmall) state.masks.pop();
      }
      drawing = null;
      if (collageDrag) { if (collageDrag.moved) commit(); collageDrag = null; }
      if (textDrag) { if (textDrag.moved) commit(); textDrag = null; }
      if (state.tab === 'draw' || state.tab === 'mask') commit();
      paintSoon();
      renderBody();
    }

    canvas.addEventListener('pointerup', endCanvasDrag, { signal });
    canvas.addEventListener('pointercancel', endCanvasDrag, { signal });
    canvas.addEventListener('lostpointercapture', () => { if (drawing) endCanvasDrag(); }, { signal });

    /* --------------------------- 두 손가락 핀치·이동 --------------------------- */

    function startPinch() {
      const p = pinchOf([...pointers.values()]);
      pinchStart = { distance: p.distance, x: p.x, y: p.y, scale: view.scale, vx: view.x, vy: view.y, cell: null };
      // 두 번째 손가락이 닿으면 그리던 획·자르기·콜라주 이동은 취소한다(그림이 찢어지지 않게).
      cropDrag = null;
      if (drawing) {
        if (drawing.kind === 'stroke') state.strokes.pop();
        else if (drawing.kind === 'shape') state.shapes.pop();
        else if (drawing.kind === 'mask') state.masks.pop();
        drawing = null;
      }
      collageDrag = null;
      textDrag = null;
      // 콜라주 탭 — 두 손가락이 닿은 칸의 사진을 확대·이동한다(칸 자체의 그림이 바뀐다).
      if (state.tab === 'collage' && usingCollage()) {
        const index = cellAtInView(p);
        if (index != null) {
          pinchStart.cell = {
            index,
            zoom: Math.max(1, num(state.collage.zoom[index], 1)),
            offset: { ...(state.collage.offset[index] || { x: 0, y: 0 }) },
          };
          state.selectedCell = index;
        }
      }
      wrapEl.classList.add('is-pinching');
    }

    function movePinch() {
      if (!pinchStart) return;
      const p = pinchOf([...pointers.values()]);
      const ratio = p.distance / Math.max(1, pinchStart.distance);
      if (pinchStart.cell) {
        const cell = pinchStart.cell;
        state.collage.zoom[cell.index] = Math.max(1, Math.min(6, cell.zoom * ratio));
        state.collage.offset[cell.index] = {
          x: Math.max(-0.5, Math.min(0.5, cell.offset.x + (p.x - pinchStart.x) / Math.max(1, canvas.clientWidth || 1))),
          y: Math.max(-0.5, Math.min(0.5, cell.offset.y + (p.y - pinchStart.y) / Math.max(1, canvas.clientHeight || 1))),
        };
        paintSoon();
        return;
      }
      const scale = Math.max(1, Math.min(6, pinchStart.scale * ratio));
      const rect = wrapEl.getBoundingClientRect();
      const scaleRatio = scale / Math.max(0.001, pinchStart.scale);
      const cx = pinchStart.x - (rect.left + rect.width / 2);
      const cy = pinchStart.y - (rect.top + rect.height / 2);
      view.scale = scale;
      view.x = cx - (cx - pinchStart.vx) * scaleRatio + (p.x - pinchStart.x);
      view.y = cy - (cy - pinchStart.vy) * scaleRatio + (p.y - pinchStart.y);
      clampView();
      applyView();
      paintSoon();
    }

    /** 화면 좌표(클라이언트)가 놓인 콜라주 칸 — 핀치가 어느 칸을 확대할지 정한다. */
    function cellAtInView(p) {
      const rect = canvas.getBoundingClientRect();
      if (p.x < rect.left || p.x > rect.right || p.y < rect.top || p.y > rect.bottom) return null;
      const sx = canvas.width / Math.max(1, rect.width);
      const sy = canvas.height / Math.max(1, rect.height);
      return cellAt({ x: (p.x - rect.left) * sx, y: (p.y - rect.top) * sy });
    }

    wrapEl.addEventListener('pointerdown', (event) => {
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size === 2 && sources.length) startPinch();
    }, { signal });

    wrapEl.addEventListener('pointermove', (event) => {
      if (!pointers.has(event.pointerId)) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size >= 2) {
        if (!pinchStart) startPinch();
        event.preventDefault();
        movePinch();
      }
    }, { signal, passive: false });

    function endPointer(event) {
      pointers.delete(event.pointerId);
      if (pointers.size < 2) {
        if (pinchStart && pinchStart.cell) {
          commit();
          renderBody();   // 칸별 확대 슬라이더 값도 따라오게
        }
        pinchStart = null;
        wrapEl.classList.remove('is-pinching');
      }
      if (panStart) {
        panStart = null;
        wrapEl.classList.remove('is-panning');
      }
    }
    wrapEl.addEventListener('pointerup', endPointer, { signal });
    wrapEl.addEventListener('pointercancel', endPointer, { signal });

    // 한 손가락 이동 — 도구가 없는 탭(색감·저장)에서 미리보기를 밀어 본다.
    wrapEl.addEventListener('pointerdown', (event) => {
      if (pointers.size > 1 || !sources.length) return;
      if (!['color', 'save'].includes(state.tab)) return;
      panStart = { x: event.clientX, y: event.clientY, vx: view.x, vy: view.y };
      wrapEl.classList.add('is-panning');
    }, { signal });
    wrapEl.addEventListener('pointermove', (event) => {
      if (!panStart || pointers.size > 1) return;
      event.preventDefault();
      view.x = panStart.vx + (event.clientX - panStart.x);
      view.y = panStart.vy + (event.clientY - panStart.y);
      clampView();
      applyView();
    }, { signal, passive: false });

    zoomBox.querySelector('#ie-zoom-in').addEventListener('click', () => zoomBy(1.4), { signal });
    zoomBox.querySelector('#ie-zoom-out').addEventListener('click', () => zoomBy(1 / 1.4), { signal });
    zoomValue.addEventListener('click', resetView, { signal });

    // 마우스 휠·트랙패드 — ⌘(Ctrl)을 누른 채 굴리면 미리보기만 확대한다.
    wrapEl.addEventListener('wheel', (event) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      zoomBy(event.deltaY < 0 ? 1.08 : 1 / 1.08, { x: event.clientX, y: event.clientY });
    }, { signal, passive: false });

    function cellAt(point) {
      const g = viewGeometry();
      const template = templateOf(state.collage.template);
      const scale = canvas.width / g.cropW;
      const fullW = g.aw * scale;
      const fullH = g.ah * scale;
      for (let index = 0; index < template.cells.length; index += 1) {
        const cell = template.cells[index];
        const x = cell.x * fullW;
        const y = cell.y * fullH;
        if (point.x >= x && point.x <= x + cell.w * fullW && point.y >= y && point.y <= y + cell.h * fullH) return index;
      }
      return null;
    }

    /* ------------------------------- render UI ---------------------------- */

    function renderBody() {
      body.innerHTML = '';
      root.querySelectorAll('.ie-tab').forEach((tab) => {
        const active = tab.dataset.tab === state.tab;
        tab.classList.toggle('is-on', active);
        tab.setAttribute('aria-selected', String(active));
      });
      const painter = {
        crop: cropTab,
        color: colorTab,
        mask: maskTab,
        collage: collageTab,
        draw: drawTab,
        save: saveTab,
      }[state.tab] || cropTab;
      body.append(painter());
      syncHistoryButtons();
    }

    function segRow(label, options, value, onPick) {
      const group = el('div', { class: 'ie-seg', role: 'radiogroup', 'aria-label': label });
      options.forEach(({ id, label: text }) => {
        const button = el('button', {
          class: `ie-seg-btn${value === id ? ' is-on' : ''}`,
          type: 'button',
          role: 'radio',
          'aria-checked': String(value === id),
          text,
          'data-value': id,
        });
        button.addEventListener('click', () => {
          group.querySelectorAll('.ie-seg-btn').forEach((node) => {
            node.classList.toggle('is-on', node === button);
            node.setAttribute('aria-checked', String(node === button));
          });
          onPick(id);
        });
        group.append(button);
      });
      return el('div', { class: 'ie-field' }, [el('span', { class: 'ie-label', text: label }), group]);
    }

    function slider(label, key, min, max, step, value, unit, onChange) {
      const readout = el('span', { class: 'ie-value', text: `${value}${unit || ''}` });
      const range = el('input', {
        class: 'ie-range',
        type: 'range',
        min: String(min),
        max: String(max),
        step: String(step),
        value: String(value),
        'aria-label': label,
        'data-key': key,
      });
      range.addEventListener('input', () => {
        readout.textContent = `${range.value}${unit || ''}`;
        onChange(Number(range.value));
        paintSoon();
      });
      range.addEventListener('change', () => commit());
      return el('div', { class: 'ie-slider-row' }, [
        el('span', { class: 'ie-label', text: label }),
        range,
        readout,
      ]);
    }

    function cropTab() {
      const box = el('div', { class: 'ie-stack' });
      box.append(el('p', { class: 'ie-note', text: '사진에서 남길 부분을 끌어 정하세요. 모서리를 끌면 크기가 바뀝니다.' }));
      box.append(segRow('비율', ASPECTS, state.crop.aspect, (id) => {
        state.crop.aspect = id;
        fitCropToAspect();
        commit();
        paintSoon();
        renderBody();
      }));
      const row = el('div', { class: 'ie-btn-grid' }, [
        el('button', { class: 'ie-btn', type: 'button', text: '↺ 90° 왼쪽', onclick: () => rotate(-90) }),
        el('button', { class: 'ie-btn', type: 'button', text: '↻ 90° 오른쪽', onclick: () => rotate(90) }),
        el('button', { class: 'ie-btn', type: 'button', text: '⇄ 좌우 반전', onclick: () => flip('h') }),
        el('button', { class: 'ie-btn', type: 'button', text: '⇅ 상하 반전', onclick: () => flip('v') }),
        el('button', { class: 'ie-btn', type: 'button', text: '자르기 초기화', onclick: () => { state.crop.rect = { x: 0, y: 0, w: 1, h: 1 }; state.crop.aspect = 'free'; commit(); paintSoon(); renderBody(); } }),
      ]);
      box.append(row);
      box.append(slider('미세 각도', 'angle', -45, 45, 1, state.transform.angle || 0, '°', (value) => {
        state.transform.angle = value;
        // 각도를 돌리면 판이 커지므로 자르기를 조금 줄여 빈 곳이 보이지 않게 한다.
        const g = geometry();
        if (g && state.crop.rect.w >= 0.999 && state.transform.angle !== 0) {
          const t = Math.abs(value) * Math.PI / 180;
          const c = Math.cos(t) + Math.sin(t);
          const scale = Math.min(1, (g.rw / g.aw) / c, (g.rh / g.ah) / c);
          const w = Math.max(0.5, Math.min(1, scale));
          state.crop.rect = { x: (1 - w) / 2, y: (1 - w) / 2, w, h: w };
        }
      }));
      return box;
    }

    function rotate(delta) {
      state.transform.rotate = ((state.transform.rotate || 0) + delta + 360) % 360;
      state.crop.rect = { x: 0, y: 0, w: 1, h: 1 };
      state.crop.aspect = 'free';
      commit();
      paintSoon();
      renderBody();
    }

    function flip(dir) {
      if (dir === 'h') state.transform.flipH = !state.transform.flipH;
      else state.transform.flipV = !state.transform.flipV;
      commit();
      paintSoon();
      renderBody();
    }

    function colorTab() {
      const box = el('div', { class: 'ie-stack' });
      box.append(segRow('감성 프리셋', PRESETS.map(({ id, label }) => ({ id, label })), state.preset, (id) => {
        const preset = PRESETS.find((item) => item.id === id);
        state.color = { brightness: 100, contrast: 100, saturation: 100, temperature: 0, sharpen: 0, vignette: 0, ...(preset.color || {}) };
        state.preset = id;
        commit();
        paintSoon();
        renderBody();
      }));
      box.append(slider('밝기', 'brightness', 50, 160, 1, state.color.brightness, '', (value) => { state.color.brightness = value; state.preset = 'custom'; }));
      box.append(slider('대비', 'contrast', 50, 160, 1, state.color.contrast, '', (value) => { state.color.contrast = value; state.preset = 'custom'; }));
      box.append(slider('채도', 'saturation', 0, 200, 1, state.color.saturation, '', (value) => { state.color.saturation = value; state.preset = 'custom'; }));
      box.append(slider('색온도', 'temperature', -40, 40, 1, state.color.temperature, '', (value) => { state.color.temperature = value; state.preset = 'custom'; }));
      box.append(slider('선명도', 'sharpen', 0, 100, 1, state.color.sharpen, '', (value) => { state.color.sharpen = value; state.preset = 'custom'; }));
      box.append(slider('비네트', 'vignette', 0, 100, 1, state.color.vignette, '', (value) => { state.color.vignette = value; state.preset = 'custom'; }));
      box.append(el('button', {
        class: 'ie-btn',
        type: 'button',
        text: '색감 초기화',
        onclick: () => {
          state.color = { brightness: 100, contrast: 100, saturation: 100, temperature: 0, sharpen: 0, vignette: 0 };
          state.preset = 'original';
          commit();
          paintSoon();
          renderBody();
        },
      }));
      return box;
    }

    function maskTab() {
      const box = el('div', { class: 'ie-stack' });
      box.append(segRow('방식', [{ id: 'mosaic', label: '모자이크' }, { id: 'blur', label: '블러' }], state.maskTool || 'mosaic', (id) => { state.maskTool = id; renderBody(); }));
      box.append(segRow('모양', [{ id: 'brush', label: '붓' }, { id: 'rect', label: '사각' }], state.maskShape || 'brush', (id) => { state.maskShape = id; renderBody(); }));
      box.append(slider('강도', 'maskStrength', 2, 24, 1, state.maskStrength || 8, '', (value) => { state.maskStrength = value; }));
      if ((state.maskShape || 'brush') === 'brush') {
        box.append(slider('붓 크기', 'maskSize', 8, 120, 2, state.maskSize || 34, '', (value) => { state.maskSize = value; }));
      }
      box.append(el('p', { class: 'ie-note', text: '사진 위를 끌어 가릴 곳을 칠하거나 사각형으로 그리세요.' }));
      box.append(el('button', {
        class: 'ie-btn ie-danger',
        type: 'button',
        text: '가리기 모두 지우기',
        onclick: () => { state.masks = []; commit(); paintSoon(); renderBody(); },
      }));

      // 사진 정보(EXIF) — 저장할 때 다시 인코딩하므로 결과물에는 남지 않는다.
      const meta = primaryMeta;
      const card = el('div', { class: 'ie-card' }, [
        el('h4', { class: 'ie-card-title', text: '사진 정보 (EXIF)' }),
      ]);
      if (!meta) {
        card.append(el('p', { class: 'ie-note', text: '촬영 정보를 읽지 못했습니다.' }));
      } else {
        const count = meta.count || 0;
        card.append(el('p', { class: 'ie-note', text: count ? `촬영 정보 ${count}개${meta.gps ? ' · 위치 정보 포함' : ''} - 저장하면 모두 지워집니다.` : '촬영 정보와 위치 정보가 없습니다.' }));
        const rows = el('div', { class: 'ie-meta-rows' });
        (meta.items || []).slice(0, 8).forEach((item) => {
          rows.append(el('div', { class: 'ie-meta-row' }, [
            el('span', { class: 'ie-meta-k', text: item.label }),
            el('span', { class: 'ie-meta-v', text: item.value }),
          ]));
        });
        card.append(rows);
      }
      box.append(card);
      return box;
    }

    function collageTab() {
      const box = el('div', { class: 'ie-stack' });
      box.append(el('p', { class: 'ie-note', text: sources.length < 2 ? '사진을 2장 이상 열면 콜라주를 만들 수 있습니다. 위 [＋ 사진 추가]로 넣으세요.' : '칸을 누르면 고르고, 한 손가락으로 끌면 사진이 움직입니다. 두 손가락으로 벌리면 그 칸만 확대됩니다.' }));
      box.append(segRow('배치', TEMPLATES.map(({ id, label }) => ({ id, label })), state.collage.template, (id) => {
        state.collage.template = id;
        commit();
        paintSoon();
        renderBody();
      }));
      const add = el('button', { class: 'ie-btn', type: 'button', text: '＋ 사진 추가', onclick: () => { inputMode = 'append'; input.multiple = true; input.click(); } });
      box.append(add);
      const thumbs = el('div', { class: 'ie-cell-list' });
      const template = templateOf(state.collage.template);
      for (let index = 0; index < template.count; index += 1) {
        const src = sources[index];
        const button = el('button', {
          class: `ie-cell${state.selectedCell === index ? ' is-on' : ''}`,
          type: 'button',
          'data-cell': String(index),
          text: src ? `${index + 1}. ${src.name.slice(0, 12)}` : `${index + 1}. 비어 있음`,
        });
        button.addEventListener('click', () => { state.selectedCell = index; renderBody(); });
        thumbs.append(button);
      }
      box.append(thumbs);
      const cell = state.selectedCell;
      if (sources[cell]) {
        const zoom = Math.max(1, Number(state.collage.zoom[cell]) || 1);
        box.append(slider(`${cell + 1}번 확대`, 'zoom', 100, 260, 1, Math.round(zoom * 100), '%', (value) => {
          state.collage.zoom[cell] = value / 100;
        }));
        const offset = state.collage.offset[cell] || { x: 0, y: 0 };
        box.append(slider(`${cell + 1}번 가로`, 'ox', -50, 50, 1, Math.round(offset.x * 100), '', (value) => {
          state.collage.offset[cell] = { ...(state.collage.offset[cell] || { x: 0, y: 0 }), x: value / 100 };
        }));
        box.append(slider(`${cell + 1}번 세로`, 'oy', -50, 50, 1, Math.round(offset.y * 100), '', (value) => {
          state.collage.offset[cell] = { ...(state.collage.offset[cell] || { x: 0, y: 0 }), y: value / 100 };
        }));
      }
      box.append(slider('여백', 'gap', 0, 40, 1, state.collage.gap, 'px', (value) => { state.collage.gap = value; }));
      box.append(slider('모서리 둥글기', 'radius', 0, 120, 2, state.collage.radius, 'px', (value) => { state.collage.radius = value; }));
      const bg = el('input', { class: 'ie-color', type: 'color', value: state.collage.bg || '#FFFFFF', 'aria-label': '콜라주 배경색' });
      bg.addEventListener('input', () => { state.collage.bg = bg.value; paintSoon(); });
      bg.addEventListener('change', () => commit());
      box.append(el('div', { class: 'ie-field' }, [el('span', { class: 'ie-label', text: '배경색' }), bg]));
      return box;
    }

    function drawTab() {
      const box = el('div', { class: 'ie-stack' });
      box.append(segRow('도구', [
        { id: 'pen', label: '펜' }, { id: 'marker', label: '형광펜' },
        { id: 'arrow', label: '화살표' }, { id: 'rect', label: '사각형' },
        { id: 'circle', label: '원' }, { id: 'bubble', label: '말풍선' },
      ], ['pen', 'marker', 'arrow', 'rect', 'circle', 'bubble'].includes(state.tool) ? state.tool : 'pen', (id) => {
        state.tool = id;
        renderBody();
      }));

      const color = el('input', { class: 'ie-color', type: 'color', value: state.colorPen, 'aria-label': '그리기 색' });
      color.addEventListener('input', () => { state.colorPen = color.value; paintSoon(); });
      color.addEventListener('change', () => commit());
      box.append(el('div', { class: 'ie-field' }, [el('span', { class: 'ie-label', text: '색' }), color]));
      box.append(slider('굵기', 'widthPen', 1, 40, 1, state.widthPen, '', (value) => { state.widthPen = value; }));

      const addText = el('button', {
        class: 'ie-btn ie-btn-primary',
        type: 'button',
        text: '글자 넣기',
        onclick: () => {
          const text = {
            id: `t-${Date.now()}`,
            text: '글자를 입력하세요',
            x: 0.5, y: 0.5,
            size: 48,
            color: '#FFFFFF',
            bg: 'none',
            font: 'sans',
            align: 'center',
          };
          state.texts.push(text);
          state.selectedText = text.id;
          commit();
          paintSoon();
          renderBody();
        },
      });
      box.append(addText);

      const selected = state.texts.find((item) => item.id === state.selectedText);
      if (selected) {
        const inputEl = el('textarea', { class: 'ie-textarea', 'aria-label': '글자 내용', rows: '2' });
        inputEl.value = selected.text;
        inputEl.addEventListener('input', () => { selected.text = inputEl.value; paintSoon(); });
        inputEl.addEventListener('change', () => commit());
        box.append(inputEl);
        box.append(segRow('글꼴', FONTS.map(({ id, label }) => ({ id, label })), selected.font, (id) => {
          selected.font = id;
          commit();
          paintSoon();
        }));
        box.append(slider('크기', 'textSize', 12, 140, 1, selected.size, '', (value) => { selected.size = value; }));
        const textColor = el('input', { class: 'ie-color', type: 'color', value: /^#/.test(selected.color) ? selected.color : '#FFFFFF', 'aria-label': '글자 색' });
        textColor.addEventListener('input', () => { selected.color = textColor.value; paintSoon(); });
        textColor.addEventListener('change', () => commit());
        box.append(el('div', { class: 'ie-field' }, [el('span', { class: 'ie-label', text: '글자 색' }), textColor]));
        const bgColor = el('input', { class: 'ie-color', type: 'color', value: /^#/.test(selected.bg) ? selected.bg : '#2E5E4E', 'aria-label': '글자 배경 색' });
        bgColor.addEventListener('input', () => { selected.bg = bgColor.value; paintSoon(); });
        bgColor.addEventListener('change', () => commit());
        const bgToggle = el('button', {
          class: `ie-btn${selected.bg !== 'none' ? ' is-on' : ''}`,
          type: 'button',
          text: selected.bg === 'none' ? '배경 넣기' : '배경 빼기',
          onclick: () => {
            selected.bg = selected.bg === 'none' ? bgColor.value : 'none';
            commit();
            paintSoon();
            renderBody();
          },
        });
        box.append(el('div', { class: 'ie-field' }, [el('span', { class: 'ie-label', text: '글자 배경' }), el('div', { class: 'ie-inline' }, [bgToggle, bgColor])]));
        box.append(el('button', {
          class: 'ie-btn ie-danger',
          type: 'button',
          text: '이 글자 지우기',
          onclick: () => {
            state.texts = state.texts.filter((item) => item.id !== selected.id);
            state.selectedText = null;
            commit();
            paintSoon();
            renderBody();
          },
        }));
      }

      const counts = `획 ${state.strokes.length} · 도형 ${state.shapes.length} · 글자 ${state.texts.length}`;
      box.append(el('p', { class: 'ie-note', text: counts }));
      if (state.strokes.length || state.shapes.length || state.texts.length) {
        box.append(el('button', {
          class: 'ie-btn ie-danger',
          type: 'button',
          text: '그리기·글자 모두 지우기',
          onclick: () => {
            state.strokes = [];
            state.shapes = [];
            state.texts = [];
            state.selectedText = null;
            commit();
            paintSoon();
            renderBody();
          },
        }));
      }
      return box;
    }

    function saveTab() {
      const box = el('div', { class: 'ie-stack' });
      box.append(segRow('형식', [
        { id: 'jpeg', label: 'JPEG' }, { id: 'png', label: 'PNG' }, { id: 'webp', label: 'WebP' },
      ], state.format, (id) => { state.format = id; renderBody(); }));
      if (state.format !== 'png') {
        box.append(slider('화질', 'quality', 40, 100, 1, state.quality, '%', (value) => { state.quality = value; }));
      }
      box.append(el('p', { class: 'ie-note', text: '저장할 때 사진을 다시 인코딩하므로 촬영 기기·시간·위치 같은 EXIF 정보가 모두 지워집니다.' }));
      const name = outputName();
      box.append(el('p', { class: 'ie-note', text: `파일 이름: ${name}` }));
      box.append(el('button', {
        class: 'ie-btn ie-btn-primary ie-save-big',
        type: 'button',
        text: '이미지 저장',
        onclick: save,
      }));
      return box;
    }

    function outputName() {
      const base = (sources[0]?.name || 'image').replace(/\.[^.]+$/, '');
      const ext = state.format === 'jpeg' ? 'jpg' : state.format;
      return sources.length > 1 ? `${base}_collage.${ext}` : `${base}_edited.${ext}`;
    }

    /* -------------------------------- saving ------------------------------ */

    async function save() {
      if (!sources.length) return;
      const btn = root.querySelector('.ie-save-big') || $('#ie-save');
      if (btn) { btn.disabled = true; btn.textContent = '저장 중…'; }
      msgEl.innerHTML = '';
      try {
        const g = geometry();
        if (!g) throw new Error('사진이 없습니다');
        const scale = Math.min(1, EXPORT_MAX / Math.max(g.cropW, g.cropH));
        const out = document.createElement('canvas');
        out.width = Math.max(1, Math.round(g.cropW * scale));
        out.height = Math.max(1, Math.round(g.cropH * scale));
        const octx2 = out.getContext('2d');
        if (state.format === 'jpeg') {
          octx2.fillStyle = '#FFFFFF';
          octx2.fillRect(0, 0, out.width, out.height);
        }
        drawScene(octx2, g, scale, out.width, out.height, false);

        const mime = state.format === 'jpeg' ? 'image/jpeg' : (state.format === 'webp' ? 'image/webp' : 'image/png');
        const blob = await new Promise((resolve, reject) => {
          out.toBlob((result) => (result ? resolve(result) : reject(new Error('저장하지 못했습니다'))), mime, state.quality / 100);
        });
        const bytes = new Uint8Array(await blob.arrayBuffer());
        let after = { count: 0, gps: null };
        try { after = parseMetadata(bytes); } catch { after = { count: 0, gps: null }; }

        const name = outputName();
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = name;
        document.body.append(anchor);
        anchor.click();
        anchor.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);

        const before = primaryMeta || { count: 0, gps: null };
        msgEl.innerHTML = '';
        const card = el('div', { class: 'ie-saved' });
        card.append(el('p', { class: 'ie-saved-title', text: `저장했습니다: ${name}` }));
        card.append(el('p', { class: 'ie-note', text: `${out.width}×${out.height}px · ${formatBytes(bytes.length)} · ${state.format.toUpperCase()}` }));
        card.append(el('p', { class: 'ie-note', text: `저장 전 촬영 정보 ${before.count || 0}개${before.gps ? ' (위치 포함)' : ''} → 저장 후 ${after.count || 0}개${after.gps ? ' (위치 남음)' : ''}` }));
        card.append(el('p', { class: `ie-verdict${(after.count || 0) === 0 && !after.gps ? ' good' : ' bad'}`, text: (after.count || 0) === 0 && !after.gps ? '촬영 정보와 위치 정보가 하나도 남지 않았습니다.' : '촬영 정보가 남아 있습니다. 다시 저장해 주세요.' }));
        msgEl.append(card);
        toast(filesNote(name), 3200);
      } catch (error) {
        console.error('[TIP image-editor]', error);
        msgEl.innerHTML = '';
        msgEl.append(note('저장하지 못했습니다', String((error && error.message) || error)));
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = btn.classList.contains('ie-save-big') ? '이미지 저장' : '저장'; }
      }
    }

    function filesNote(name) {
      return `${name} 을(를) 저장했습니다`;
    }

    /* ------------------------------ bar actions --------------------------- */

    $('#ie-undo').addEventListener('click', undo, { signal });
    $('#ie-redo').addEventListener('click', redo, { signal });
    $('#ie-save').addEventListener('click', save, { signal });

    const compareBtn = $('#ie-compare');
    const compareBadge = $('#ie-compare-badge');
    const startCompare = (event) => {
      event.preventDefault();
      if (!sources.length) return;
      compare = true;
      compareBadge.hidden = false;
      paintSoon();
    };
    const endCompare = () => {
      if (!compare) return;
      compare = false;
      compareBadge.hidden = true;
      paintSoon();
    };
    compareBtn.addEventListener('pointerdown', startCompare, { signal });
    compareBtn.addEventListener('pointerup', endCompare, { signal });
    compareBtn.addEventListener('pointerleave', endCompare, { signal });
    compareBtn.addEventListener('pointercancel', endCompare, { signal });

    root.querySelector('.ie-tabs').addEventListener('click', (event) => {
      const tab = event.target.closest('.ie-tab');
      if (!tab) return;
      state.tab = tab.dataset.tab;
      if (state.tab === 'crop') fitCropToAspect();
      paintSoon();
      renderBody();
    }, { signal });

    document.addEventListener('keydown', (event) => {
      const mod = event.metaKey || event.ctrlKey;
      if (!mod) {
        if (event.key === 'Escape' && state.tab === 'crop') {
          // 자르기만 되돌리기
        }
        return;
      }
      if (event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
      }
    }, { signal });

    /* ---------------------------- drag & drop ----------------------------- */

    ['dragenter', 'dragover'].forEach((type) => root.addEventListener(type, (event) => {
      if (!event.dataTransfer || !Array.from(event.dataTransfer.types || []).includes('Files')) return;
      event.preventDefault();
      root.classList.add('dr-over');
    }, { signal }));

    ['dragleave', 'drop'].forEach((type) => root.addEventListener(type, (event) => {
      event.preventDefault();
      root.classList.remove('dr-over');
    }, { signal }));

    root.addEventListener('drop', (event) => {
      const files = Array.from(event.dataTransfer?.files || []);
      if (!files.length) return;
      const images = files.filter((file) => /^image\//.test(file.type) || /\.(jpe?g|png|webp|heic|heif|gif|avif)$/i.test(file.name));
      if (!images.length) {
        msgEl.innerHTML = '';
        msgEl.append(note('이미지가 아닙니다', 'JPG, PNG, WebP, HEIC 사진을 끌어다 놓아 주세요.'));
        return;
      }
      images.forEach((file, index) => addSource(file, index > 0 || sources.length > 0));
    }, { signal });

    // v1.16.0 — '이어서 하기'로 넘어온 그림 한 장을 바로 연다.
    const continued = mountCtx?.takeContinue ? mountCtx.takeContinue() : null;
    if (continued && Array.isArray(continued.files) && continued.files.length) {
      continued.files.forEach((file, index) => addSource(file, index > 0));
    }

    // 처음에는 비어 있는 화면
    renderBody();
    syncHistoryButtons();

    return () => {
      controller.abort();
      sources.forEach((src) => { if (typeof src.image?.close === 'function') src.image.close(); });
    };
  },
};

export default module;
