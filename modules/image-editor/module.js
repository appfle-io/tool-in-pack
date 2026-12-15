/**
 * TIP · 이미지 편집 (image-editor) — v1.32.0
 *
 * 사진 모자이크(photo-privacy)를 품은 올인원 사진 편집기다. 전부 기기 안에서 처리한다.
 *   · 자르기·변형 — 자유 자르기, 1:1 · 4:5 · 9:16 · 16:9 · 3:4, 90° 회전, 미세 각도, 좌우/상하 반전
 *   · 색감·필터 — 밝기·대비·채도·색온도·선명도·비네트와 원클릭 프리셋
 *   · 가리기 — 사각/붓 모자이크·블러, EXIF(촬영 위치·기기) 확인과 제거
 *   · 콜라주 — 사진 2~9장 격자, 칸별 확대·드래그, 여백·모서리·배경색
 *   · 여백·배경 — 사진을 20%~600% 로 줄이고 돌려 여백을 만들고, 블러·화이트·블랙·그라데이션·단색 배경
 *   · 사진 얹기 — 앨범 사진을 위에 레이어로 올리고, 탭할 때마다 사각→둥근사각→원형→하트→별
 *   · 글자 — 사진 위에서 바로 쓰고 끌고 두 손가락으로 키우고 돌린다. 오프라인 글꼴 8종, 효과 4종
 *   · 그리기 — 펜·형광펜·굵기·색·지우개
 *   · 스티커 — 이모지·날짜/위치 태그·사각형/원/화살표/말풍선 도형(끌고 돌리고 키운다)
 *   · 저장 — JPEG · PNG · WebP(화질), ⌘Z/⌘⇧Z, 전/후 비교
 *
 * 좌표는 사진 기준 0~1 로 저장해 자르기·회전을 바꿔도 그림이 사진에 붙어 있게 한다.
 * 되돌리기는 편집 상태(JSON)를 쌓아 두고 매번 처음부터 다시 그린다(사진 원본은 그대로).
 */

import { el, icons, formatBytes, hscrollHint, statusIcon } from '../../js/ui.js';
import { josa } from '../../js/josa.js';
import { parseMetadata } from '../photo-privacy/exif.js';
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

/* v1.32.0 — 오프라인 글꼴 8종(vendor/fonts, 전부 OFL). 파일 이름은 vendor/fonts/README.md 참고. */
const FONTS = [
  { id: 'sans', label: '프리텐다드', css: '"TipSans", "Pretendard", system-ui, sans-serif', weight: 800 },
  { id: 'myeongjo', label: '명조', css: '"TipMyeongjo", "Nanum Myeongjo", serif', weight: 400 },
  { id: 'black', label: '타이틀', css: '"TipBlack", "Black Han Sans", sans-serif', weight: 400 },
  { id: 'round', label: '둥근', css: '"TipRound", "Jua", sans-serif', weight: 400 },
  { id: 'brush', label: '손글씨', css: '"TipBrush", "Nanum Brush Script", cursive', weight: 400 },
  { id: 'pixel', label: '픽셀', css: '"TipPixel", "Galmuri11", monospace', weight: 400 },
  { id: 'mono', label: '타자기', css: '"TipMono", "Nanum Gothic Coding", ui-monospace, monospace', weight: 400 },
  { id: 'gowun', label: '고운돋움', css: '"TipGowun", "Gowun Dodum", sans-serif', weight: 400 },
];
const EMOJI_FONT = { id: 'emoji', label: '이모지', css: '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif', weight: 400 };
const FONT_LOAD = FONTS.map((font) => `${font.weight} 48px ${font.css}`);

const BANDS = [
  { id: 'none', label: '없음' },
  { id: 'solid', label: '박스' },
  { id: 'soft', label: '반투명' },
];
const EFFECTS = [
  { id: 'none', label: '없음' },
  { id: 'outline', label: '외곽선' },
  { id: 'shadow', label: '그림자' },
  { id: 'neon', label: '네온' },
  { id: 'marker', label: '형광펜' },
];
const BG_FILLS = [
  { id: 'blur', label: '블러' },
  { id: 'white', label: '화이트' },
  { id: 'black', label: '블랙' },
  { id: 'gradient', label: '그라데이션' },
  { id: 'solid', label: '단색' },
];
const PHOTO_SHAPES = [
  { id: 'rect', label: '사각' },
  { id: 'rounded', label: '둥근사각' },
  { id: 'circle', label: '원형' },
  { id: 'heart', label: '하트' },
  { id: 'star', label: '별' },
];
const PHOTO_SHAPE_ORDER = PHOTO_SHAPES.map((item) => item.id);
const STICKER_SHAPES = [
  { id: 'rect', label: '사각형' },
  { id: 'circle', label: '원' },
  { id: 'arrow', label: '화살표' },
  { id: 'bubble', label: '말풍선' },
];
const EMOJIS = ['😀', '😍', '😂', '🥳', '😎', '🔥', '✨', '❤️', '💚', '👍', '🙌', '🎉', '🌈', '☀️', '🌙', '⭐', '🍀', '🐶', '🐣', '☕'];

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

/** 두 점의 거리와 가운데 점 — 핀치 확대·이동의 기준. */
function pinchOf(points) {
  const [a, b] = points;
  return {
    distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    angle: Math.atan2(b.y - a.y, b.x - a.x),
  };
}

/* ------------------------------- geometry ------------------------------ */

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

function heartPath(context, x, y, w, h) {
  const cx = x + w / 2;
  context.beginPath();
  context.moveTo(cx, y + h * 0.96);
  context.bezierCurveTo(x, y + h * 0.56, x, y + h * 0.1, x + w * 0.26, y + h * 0.1);
  context.bezierCurveTo(x + w * 0.4, y + h * 0.1, cx, y + h * 0.24, cx, y + h * 0.34);
  context.bezierCurveTo(cx, y + h * 0.24, x + w * 0.6, y + h * 0.1, x + w * 0.74, y + h * 0.1);
  context.bezierCurveTo(x + w, y + h * 0.1, x + w, y + h * 0.56, cx, y + h * 0.96);
  context.closePath();
}

function starPath(context, x, y, w, h) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const outer = Math.min(w, h) / 2;
  const inner = outer * 0.44;
  context.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = -Math.PI / 2 + (Math.PI / 5) * i;
    const px = cx + Math.cos(angle) * radius;
    const py = cy + Math.sin(angle) * radius * (h / Math.min(w, h));
    if (i === 0) context.moveTo(px, py); else context.lineTo(px, py);
  }
  context.closePath();
}

/** 포토 스티커/도형 스티커의 모양 길. */
function stickerPath(context, shape, x, y, w, h) {
  if (shape === 'circle') {
    context.beginPath();
    context.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    return;
  }
  if (shape === 'rounded') { roundedPath(context, x, y, w, h, Math.min(w, h) * 0.2); return; }
  if (shape === 'heart') { heartPath(context, x, y, w, h); return; }
  if (shape === 'star') { starPath(context, x, y, w, h); return; }
  context.beginPath();
  context.rect(x, y, w, h);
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
  version: '1.32.0',
  width: 'studio',
  subtitle: '자르기, 여백, 색감, 콜라주, 글자, 스티커',
  description: '사진을 자르고 색을 다듬고, 여백을 만들고, 사진과 글자, 스티커를 얹고, 콜라주로 붙이고, 가릴 곳을 모자이크한 뒤 촬영 정보까지 지워 저장합니다. 두 손가락으로 확대해 살피며 편집합니다. 전부 기기 안에서 처리합니다.',
  icon: ICON,
  defaultEnabled: true,
  defaultPinned: false,

  mount(root, mountCtx) {
    const controller = new AbortController();
    const { signal } = controller;

    /** 원본 사진들 — { id, name, image, width, height, size } */
    const sources = [];
    /**
     * 되돌리기를 위해 살려 두는 사진 보관소 — id → 사진(v1.34.0).
     * 예전에는 히스토리가 `state` 만 담아 콜라주 사진 삭제를 되돌리면 빈칸만 남았고,
     * 삭제할 때 `ImageBitmap.close()` 까지 해 원본도 이미 풀려 있었다.
     * 이제 지운 사진도 히스토리에서 더 이상 쓰지 않을 때까지 여기에 두고, 되돌리면 다시 꺼낸다.
     */
    const sourcePool = new Map();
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
      photoStickers: [],
      collage: { template: '2', gap: 8, radius: 8, bg: '#FFFFFF', zoom: {}, offset: {} },
      /* v1.32.0 — 사진 자체의 크기·회전·위치와 여백 배경 */
      frame: { scale: 1, rotate: 0, x: 0, y: 0, bg: 'blur', color: '#2E5E4E', radius: 0, border: 0 },
      selectedText: null,
      selectedPhoto: null,
      selectedShape: null,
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
    const photoCanvas = document.createElement('canvas');    // 여백(프레임) 변환을 걸기 전 사진 판
    const blurCanvas = document.createElement('canvas');     // 블러 배경용 작은 판

    /** 사진 얹기 레이어의 실제 그림 — state.photoStickers 의 id 로 찾는다. */
    const photoLayers = new Map();

    let busy = false;
    let drawing = null;
    let cropDrag = null;
    let collageDrag = null;
    let textDrag = null;
    let photoDrag = null;
    let shapeDrag = null;
    let frameDrag = null;
    let erasing = null;
    let compare = false;
    /** 끌어 옮길 때 가운데에 붙었는지 — 점선 정렬선을 그린다. */
    const guides = { v: false, h: false };
    const SNAP = 0.014;
    let rafPending = 0;
    let controlId = 0;
    let fontsReady = false;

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
            <div class="ie-main">
              <div class="ie-topbar">
                <button class="ie-btn ie-history" type="button" id="ie-undo" aria-label="실행 취소" title="실행 취소 (⌘Z)" disabled><span class="ie-glyph" aria-hidden="true">${icons.undo}</span> 되돌리기</button>
                <button class="ie-btn ie-history" type="button" id="ie-redo" aria-label="다시 실행" title="다시 실행 (⌘⇧Z)" disabled><span class="ie-glyph" aria-hidden="true">${icons.redo}</span> 다시실행</button>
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
                <div id="ie-msg"></div>
              </div>
              <div class="ie-tools">
                <div class="ie-body" id="ie-body" aria-label="선택한 도구의 옵션"></div>
                <div class="ie-tabs" role="tablist" aria-label="편집 도구">
                  <button class="ie-tab" type="button" role="tab" data-tab="crop">자르기</button>
                  <button class="ie-tab" type="button" role="tab" data-tab="frame">여백</button>
                  <button class="ie-tab" type="button" role="tab" data-tab="color">색감</button>
                  <button class="ie-tab" type="button" role="tab" data-tab="mask">가리기</button>
                  <button class="ie-tab" type="button" role="tab" data-tab="collage">콜라주</button>
                  <button class="ie-tab" type="button" role="tab" data-tab="photo">사진</button>
                  <button class="ie-tab" type="button" role="tab" data-tab="text">글자</button>
                  <button class="ie-tab" type="button" role="tab" data-tab="draw">그리기</button>
                  <button class="ie-tab" type="button" role="tab" data-tab="sticker">스티커</button>
                  <button class="ie-tab" type="button" role="tab" data-tab="save">저장</button>
                </div>
                <div class="ie-bar">
                  <button class="ie-btn" type="button" id="ie-add">＋ 사진 추가</button>
                  <button class="ie-btn ie-danger" type="button" id="ie-remove">사진 삭제</button>
                  <button class="ie-btn" type="button" id="ie-change">다른 사진</button>
                  <button class="ie-btn ie-save" type="button" id="ie-save">저장</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>`;

    // 진단 P0-2 — 사진 아래 옵션 줄과 도구 탭은 390px 에서 넘친다. 끝단 페이드로 '더 있다'를 보인다.
    hscrollHint(root.querySelector('.ie-body'));
    hscrollHint(root.querySelector('.ie-tabs'), { activeSelector: '.ie-tab.is-on' });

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
      box.innerHTML = `${statusIcon(kind)}<div class="n-body"><div class="n-title"></div><div class="n-text"></div></div>`;
      box.querySelector('.n-title').textContent = title;
      box.querySelector('.n-text').textContent = text;
      return box;
    }

    /* ------------------------------ history ------------------------------ */

    /** 되돌리기 한 칸 — 그림 상태(state) + 그때 열려 있던 사진 id 순서. */
    function snapshot() {
      return JSON.stringify({ state, sourceIds: sources.map((src) => src.id) });
    }

    /** 지금 화면과 히스토리 어디에서도 쓰지 않는 사진만 닫아 메모리를 돌려준다. */
    function pruneSources() {
      const live = new Set(sources.map((src) => src.id));
      history.forEach((entry) => {
        try {
          const parsed = JSON.parse(entry);
          const ids = parsed && Array.isArray(parsed.sourceIds) ? parsed.sourceIds : [];
          ids.forEach((id) => live.add(id));
        } catch { /* 깨진 기록은 버린다 */ }
      });
      for (const [id, src] of sourcePool) {
        if (live.has(id)) continue;
        if (typeof src.image?.close === 'function') src.image.close();
        sourcePool.delete(id);
      }
    }

    function commit() {
      history.splice(historyIndex + 1);
      history.push(snapshot());
      historyIndex = history.length - 1;
      pruneSources();
      syncHistoryButtons();
    }

    function restore(json) {
      const parsed = JSON.parse(json);
      // 예전 모양(그림 상태만)도 받아 준다.
      const saved = parsed && parsed.state ? parsed : { state: parsed, sourceIds: null };
      // 되돌리기가 보고 있던 탭·고른 것을 바꾸지 않게 지금 값을 지킨다(그림만 되돌린다).
      const keep = {
        tab: state.tab,
        selectedText: state.selectedText,
        selectedPhoto: state.selectedPhoto,
        selectedShape: state.selectedShape,
        selectedCell: state.selectedCell,
      };
      Object.assign(state, saved.state, keep);
      // 사진 — 지운 사진도 보관소에 남아 있으므로 그 칸의 순서대로 다시 꺼낸다(v1.34.0).
      if (Array.isArray(saved.sourceIds)) {
        const next = saved.sourceIds.map((id) => sourcePool.get(id)).filter(Boolean);
        sources.length = 0;
        sources.push(...next);
        baseKey = '';
      }
      // 사진 얹기 레이어는 그림을 따로 보관하므로 상태에 없던 id 는 버린다.
      state.photoStickers = (state.photoStickers || []).filter((sticker) => photoLayers.has(sticker.id));
      if (!state.texts.some((item) => item.id === state.selectedText)) state.selectedText = null;
      if (!state.photoStickers.some((item) => item.id === state.selectedPhoto)) state.selectedPhoto = null;
      if (!state.shapes.some((item) => item.id === state.selectedShape)) state.selectedShape = null;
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

    /* ------------------------------- fonts ------------------------------- */

    function loadFonts() {
      if (!document.fonts || typeof document.fonts.load !== 'function') { fontsReady = true; return; }
      Promise.all(FONT_LOAD.map((spec) => document.fonts.load(spec).catch(() => null)))
        .then(() => { fontsReady = true; if (sources.length) paintSoon(true); });
    }

    /* ------------------------------- loading ------------------------------ */

    /** 'replace' — 고른 사진으로 새로 시작, 'append' — 지금 사진에 더한다(없으면 첫 사진), 'photo' — 위에 얹을 사진. */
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
      if (!picked.length) return;
      if (mode === 'photo') { picked.forEach((file) => addPhotoSticker(file)); return; }
      if (mode === 'replace') {
        sources.forEach((src) => { if (typeof src.image?.close === 'function') src.image.close(); });
        sources.length = 0;
        // v1.34.0 — 새 사진으로 갈아타면 되돌리기 기록도 비므로 보관소의 사진도 함께 정리한다.
        sourcePool.forEach((src) => { if (typeof src.image?.close === 'function') src.image.close(); });
        sourcePool.clear();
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
        photoLayers.forEach((layer) => { if (typeof layer.image?.close === 'function') layer.image.close(); });
        photoLayers.clear();
        sourcePool.forEach((src) => { if (typeof src.image?.close === 'function') src.image.close(); });
        sourcePool.clear();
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
      // v1.34.0 — 지운 사진은 닫지 않는다. 되돌리기에서 다시 꺼내야 하므로 보관소에 그대로 둔다.
      //  히스토리에서도 더 이상 쓰지 않을 때만 commit → pruneSources 가 닫는다.
      if (removed && !sourcePool.has(removed.id)) sourcePool.set(removed.id, removed);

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
        const next = {
          id: `src-${sources.length}-${Date.now()}`,
          name: file.name || 'photo',
          image: bitmap,
          width: bitmap.width || bitmap.naturalWidth,
          height: bitmap.height || bitmap.naturalHeight,
          size: file.size,
        };
        sources.push(next);
        sourcePool.set(next.id, next);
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
            state.frame = { scale: 1, rotate: 0, x: 0, y: 0, bg: 'blur', color: '#2E5E4E', radius: 0, border: 0 };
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
        if (sources.length === 1 && !keep) say(`${file.name}${josa(file.name, 'eul')} 열었습니다`);
      } catch (error) {
        console.error('[TIP image-editor]', error);
        msgEl.innerHTML = '';
        msgEl.append(note('사진을 열지 못했습니다', String((error && error.message) || error)));
      }
    }

    /** 사진 얹기 — 앨범 사진을 위에 레이어로 올린다. */
    async function addPhotoSticker(file) {
      try {
        if (!sources.length) return;
        const bitmap = await decodeFile(file);
        const width = bitmap.width || bitmap.naturalWidth;
        const height = bitmap.height || bitmap.naturalHeight;
        const id = `ph-${Date.now()}-${Math.round(Math.random() * 1000)}`;
        photoLayers.set(id, { image: bitmap, width, height });
        const sticker = {
          id,
          x: 0.5,
          y: 0.5,
          w: 0.46,
          rot: 0,
          shape: 'rect',
          zoom: 1,
          ox: 0,
          oy: 0,
          border: true,
        };
        state.photoStickers.push(sticker);
        state.selectedPhoto = id;
        state.tab = 'photo';
        commit();
        renderBody();
        paintSoon(true);
        say('사진을 얹었습니다. 스티커를 누를 때마다 모양이 바뀝니다.');
      } catch (error) {
        console.error('[TIP image-editor]', error);
        msgEl.innerHTML = '';
        msgEl.append(note('사진을 얹지 못했습니다', String((error && error.message) || error)));
      }
    }

    let sayTimer = 0;
    /** 짧은 알림은 화면 아래 토스트로 — 사진 위에 상자를 띄우지 않는다. */
    /* 진단 P2 — 전역 토스트가 하단 저장 줄(.ie-bar: 사진 삭제·다른 사진·저장)을 덮었다.
       이 모듈의 확인 문구는 사진 위 여백(#ie-msg)에 잠깐 뜨는 칩으로 보낸다. */
    function say(text) {
      if (!text) return;
      const chip = el('div', { class: 'ie-say', role: 'status' });
      chip.textContent = text;
      msgEl.append(chip);
      setTimeout(() => chip.remove(), 2400);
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

    /* ------------------------------- frame -------------------------------- */

    /** 여백(사진 축소·회전·이동)이 실제로 걸려 있는지. 자르기 탭에서는 원본 판을 보여 준다. */
    function frameChanged() {
      const f = state.frame || {};
      return Math.abs(num(f.scale, 1) - 1) > 0.001
        || Math.abs(num(f.rotate, 0)) > 0.01
        || Math.abs(num(f.x, 0)) > 0.0005
        || Math.abs(num(f.y, 0)) > 0.0005
        || num(f.radius, 0) > 0
        || num(f.border, 0) > 0;
    }

    function frameActive() {
      return state.tab !== 'crop' && frameChanged();
    }

    /** 결과 판 좌표 → 여백 변환을 거친 화면 좌표. */
    function frameForward(point, outW, outH) {
      const f = state.frame;
      const scale = Math.max(0.05, num(f.scale, 1));
      const angle = (num(f.rotate, 0) * Math.PI) / 180;
      const dx = point.x - outW / 2;
      const dy = point.y - outH / 2;
      return {
        x: outW / 2 + num(f.x, 0) * outW + (dx * Math.cos(angle) - dy * Math.sin(angle)) * scale,
        y: outH / 2 + num(f.y, 0) * outH + (dx * Math.sin(angle) + dy * Math.cos(angle)) * scale,
      };
    }

    /** 화면 좌표 → 여백 변환 전 결과 판 좌표. */
    function frameBackward(point, outW, outH) {
      const f = state.frame;
      const scale = Math.max(0.05, num(f.scale, 1));
      const angle = (-num(f.rotate, 0) * Math.PI) / 180;
      const dx = point.x - outW / 2 - num(f.x, 0) * outW;
      const dy = point.y - outH / 2 - num(f.y, 0) * outH;
      return {
        x: outW / 2 + (dx * Math.cos(angle) - dy * Math.sin(angle)) / scale,
        y: outH / 2 + (dx * Math.sin(angle) + dy * Math.cos(angle)) / scale,
      };
    }

    function resetFrame() {
      state.frame = { ...state.frame, scale: 1, rotate: 0, x: 0, y: 0 };
      commit();
      paintSoon();
      renderBody();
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
      fitCanvasDisplay(outW, outH);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, outW, outH);
      ctx.imageSmoothingQuality = 'high';

      if (compare) {
        drawPhotoLayer(ctx, g, scale, outW, outH, true);
      } else {
        composeScene(ctx, g, scale, outW, outH, true);
      }

      overlay.hidden = state.tab !== 'crop';
      if (!overlay.hidden) drawCropOverlay(g, scale);

      hint.hidden = true;

      const fullW = Math.round(g.cropW);
      const fullH = Math.round(g.cropH);
      sizeEl.textContent = `${fullW}×${fullH}`;
      zoomBox.hidden = !sources.length;
      zoomValue.textContent = `${Math.round(view.scale * 100)}%`;
    }

    /** 사진을 스테이지에 꽉 차게 보여 준다(비율 유지, 잘리지 않게). 포인터 좌표도 이 크기를 쓴다. */
    function fitCanvasDisplay(outW, outH) {
      const stage = canvas.closest('.ie-stage');
      if (!stage) return;
      const maxW = Math.max(80, stage.clientWidth - 16);
      const maxH = Math.max(80, stage.clientHeight - 16);
      const ratio = outW / Math.max(1, outH);
      let dw = maxW;
      let dh = dw / ratio;
      if (dh > maxH) { dh = maxH; dw = dh * ratio; }
      canvas.style.width = `${Math.round(dw)}px`;
      canvas.style.height = `${Math.round(dh)}px`;
    }

    /** 합성 — 사진 판 + 꾸밈 → (여백이 있으면) 배경 위에 축소·회전해 놓는다.
     *  글자·사진 스티커·도형은 **화면(프레임) 좌표**에 놓아, 사진을 줄여도 읽을 수 있게 한다.
     *  펜·형광펜·모자이크는 사진 자체에 붙는다. */
    function composeScene(context, g, scale, outW, outH, selection) {
      const paintPhoto = (target) => {
        drawPhotoLayer(target, g, scale, outW, outH, false);
        drawStrokes(target, g, scale);
      };
      if (!frameActive()) {
        paintPhoto(context);
        drawOverlayDecor(context, outW, outH);
        if (selection) { drawSelection(context, outW, outH); drawGuides(context, outW, outH); }
        return;
      }
      photoCanvas.width = outW;
      photoCanvas.height = outH;
      const pctx = photoCanvas.getContext('2d');
      pctx.setTransform(1, 0, 0, 1, 0, 0);
      pctx.clearRect(0, 0, outW, outH);
      pctx.imageSmoothingQuality = 'high';
      paintPhoto(pctx);

      drawBackground(context, outW, outH);

      const f = state.frame;
      const radius = Math.max(0, num(f.radius, 0) * scale);
      const put = () => {
        context.translate(outW / 2 + num(f.x, 0) * outW, outH / 2 + num(f.y, 0) * outH);
        context.rotate((num(f.rotate, 0) * Math.PI) / 180);
        context.scale(Math.max(0.05, num(f.scale, 1)), Math.max(0.05, num(f.scale, 1)));
        context.translate(-outW / 2, -outH / 2);
      };
      context.save();
      put();
      if (radius > 0) { roundedPath(context, 0, 0, outW, outH, radius); context.clip(); }
      context.drawImage(photoCanvas, 0, 0);
      context.restore();

      const border = Math.max(0, num(f.border, 0) * scale);
      if (border > 0) {
        context.save();
        put();
        if (radius > 0) roundedPath(context, 0, 0, outW, outH, radius);
        else context.beginPath();
        context.strokeStyle = '#FFFFFF';
        context.lineWidth = border;
        context.stroke();
        context.restore();
      }

      drawOverlayDecor(context, outW, outH);
      if (selection) { drawSelection(context, outW, outH); drawGuides(context, outW, outH); }
    }

    /** 여백 배경 — 블러(원본 흐림)·화이트·블랙·그라데이션·단색. */
    function drawBackground(context, outW, outH) {
      const f = state.frame || {};
      const fill = f.bg || 'blur';
      if (fill === 'white' || fill === 'black' || fill === 'solid') {
        context.save();
        context.fillStyle = fill === 'white' ? '#FFFFFF' : (fill === 'black' ? '#000000' : (f.color || '#2E5E4E'));
        context.fillRect(0, 0, outW, outH);
        context.restore();
        return;
      }
      if (fill === 'gradient') {
        context.save();
        const gradient = context.createLinearGradient(0, 0, outW * 0.35, outH);
        gradient.addColorStop(0, '#244A3E');
        gradient.addColorStop(0.55, '#2E5E4E');
        gradient.addColorStop(1, '#8FB6A4');
        context.fillStyle = gradient;
        context.fillRect(0, 0, outW, outH);
        context.restore();
        return;
      }
      // 블러 — 사진을 아주 작게 줄였다가 두 단계로 키워 뭉갠다(iOS 사파리의 ctx.filter 없이 같게 보이게).
      const smallW = Math.max(8, Math.round(outW / 44));
      const smallH = Math.max(8, Math.round(outH / 44));
      if (photoCanvas.width && photoCanvas.height) {
        blurCanvas.width = smallW;
        blurCanvas.height = smallH;
        const bctx = blurCanvas.getContext('2d');
        bctx.imageSmoothingEnabled = true;
        bctx.imageSmoothingQuality = 'high';
        const cover = Math.max(smallW / photoCanvas.width, smallH / photoCanvas.height) * 1.08;
        const dw = photoCanvas.width * cover;
        const dh = photoCanvas.height * cover;
        bctx.clearRect(0, 0, smallW, smallH);
        bctx.drawImage(photoCanvas, (smallW - dw) / 2, (smallH - dh) / 2, dw, dh);
        const midW = Math.max(24, Math.round(outW / 9));
        const midH = Math.max(24, Math.round(outH / 9));
        previewCanvas.width = midW;
        previewCanvas.height = midH;
        const mctx = previewCanvas.getContext('2d');
        mctx.imageSmoothingEnabled = true;
        mctx.imageSmoothingQuality = 'high';
        mctx.clearRect(0, 0, midW, midH);
        mctx.drawImage(blurCanvas, 0, 0, midW, midH);
        context.save();
        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = 'high';
        context.drawImage(previewCanvas, 0, 0, outW, outH);
        context.fillStyle = 'rgba(0,0,0,0.14)';
        context.fillRect(0, 0, outW, outH);
        context.restore();
      } else {
        context.save();
        context.fillStyle = '#0B0C0C';
        context.fillRect(0, 0, outW, outH);
        context.restore();
      }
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

    /** 사진만 — 회전·반전·미세 각도·자르기, 색감, 선명도, 가리기. */
    function drawPhotoLayer(context, g, scale, outW, outH, original) {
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
    }

    /** 사진에 붙는 펜·형광펜(사진 좌표). */
    function drawStrokes(context, g, scale) {
      for (const stroke of state.strokes) drawStroke(context, stroke, g, scale);
    }

    /** 화면 위에 얹는 꾸밈 — 비네트, 사진 스티커, 도형, 글자(프레임 좌표). */
    function drawOverlayDecor(context, outW, outH) {
      const vignette = Math.max(0, Math.min(100, num(state.color.vignette, 0)));
      if (vignette > 0) {
        const gradient = context.createRadialGradient(outW / 2, outH / 2, Math.min(outW, outH) * 0.25, outW / 2, outH / 2, Math.max(outW, outH) * 0.72);
        gradient.addColorStop(0, 'rgba(0,0,0,0)');
        gradient.addColorStop(1, `rgba(0,0,0,${Math.min(0.7, vignette / 130)})`);
        context.fillStyle = gradient;
        context.fillRect(0, 0, outW, outH);
      }
      for (const sticker of state.photoStickers) drawPhotoSticker(context, sticker, outW, outH);
      for (const shape of state.shapes) drawShape(context, shape, outW);
      for (const text of state.texts) drawText(context, text, outW);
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

    function drawShape(context, shape, outW) {
      if (shape.sticker) { drawShapeSticker(context, shape, outW); return; }
      const g = viewGeometry();
      if (!g) return;
      const scale = context.canvas.width / g.cropW;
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

    /* ---------------------------- 사진 스티커 ---------------------------- */

    function photoStickerBox(sticker, outW, outH) {
      const layer = photoLayers.get(sticker.id);
      if (!layer) return null;
      const bw = Math.max(8, num(sticker.w, 0.46) * outW);
      const bh = bw * (layer.height / layer.width);
      return { bw, bh };
    }

    function drawPhotoSticker(context, sticker, outW, outH) {
      const layer = photoLayers.get(sticker.id);
      const box = photoStickerBox(sticker, outW, outH);
      if (!layer || !box) return;
      const { bw, bh } = box;
      const cx = num(sticker.x, 0.5) * outW;
      const cy = num(sticker.y, 0.5) * outH;
      const zoom = Math.max(1, Math.min(4, num(sticker.zoom, 1)));
      const cover = Math.max(bw / layer.width, bh / layer.height) * zoom;
      const dw = layer.width * cover;
      const dh = layer.height * cover;
      const dx = -dw / 2 + num(sticker.ox, 0) * bw;
      const dy = -dh / 2 + num(sticker.oy, 0) * bh;

      context.save();
      context.translate(cx, cy);
      context.rotate((num(sticker.rot, 0) * Math.PI) / 180);
      stickerPath(context, sticker.shape || 'rect', -bw / 2, -bh / 2, bw, bh);
      context.save();
      context.clip();
      context.imageSmoothingQuality = 'high';
      context.drawImage(layer.image, dx, dy, dw, dh);
      context.restore();
      if (sticker.border) {
        stickerPath(context, sticker.shape || 'rect', -bw / 2, -bh / 2, bw, bh);
        context.strokeStyle = '#FFFFFF';
        context.lineWidth = Math.max(2, Math.min(bw, bh) * 0.035);
        context.lineJoin = 'round';
        context.stroke();
      }
      context.restore();
    }

    function cyclePhotoShape(sticker) {
      const index = PHOTO_SHAPE_ORDER.indexOf(sticker.shape || 'rect');
      sticker.shape = PHOTO_SHAPE_ORDER[(index + 1) % PHOTO_SHAPE_ORDER.length];
      commit();
      renderBody();
      paintSoon();
      const label = (PHOTO_SHAPES.find((item) => item.id === sticker.shape) || {}).label || '';
      say(`모양: ${label}`);
    }

    /* ------------------------------ 도형 스티커 ---------------------------- */

    function shapeStickerBox(shape, outW) {
      const bw = Math.max(6, num(shape.w, 0.34) * outW);
      const bh = bw * Math.max(0.08, num(shape.ratio, 0.5));
      return { bw, bh };
    }

    function drawShapeSticker(context, shape, outW) {
      const p = { x: num(shape.x, 0.5) * outW, y: num(shape.y, 0.5) * (outW * (context.canvas.height / Math.max(1, context.canvas.width))) };
      const { bw, bh } = shapeStickerBox(shape, outW);
      const width = Math.max(1, num(shape.width, 6) * (outW / 1000));
      context.save();
      context.translate(p.x, p.y);
      context.rotate((num(shape.rot, 0) * Math.PI) / 180);
      context.strokeStyle = shape.color || '#FFFFFF';
      context.fillStyle = shape.color || '#FFFFFF';
      context.lineWidth = width;
      context.lineCap = 'round';
      context.lineJoin = 'round';
      const x = -bw / 2;
      const y = -bh / 2;
      if (shape.kind === 'circle') {
        context.beginPath();
        context.ellipse(0, 0, bw / 2, bh / 2, 0, 0, Math.PI * 2);
        context.stroke();
      } else if (shape.kind === 'arrow') {
        drawArrow(context, { x: x, y: 0 }, { x: x + bw, y: 0 }, width);
      } else if (shape.kind === 'bubble') {
        drawBubble(context, { x, y }, { x: x + bw, y: y + bh }, width);
      } else {
        context.strokeRect(x, y, bw, bh);
      }
      context.restore();
    }

    /* -------------------------------- text -------------------------------- */

    function fontOf(text) {
      if (text && text.font === 'emoji') return EMOJI_FONT;
      return FONTS.find((item) => item.id === text.font) || FONTS[0];
    }

    function fontCss(text, size) {
      const font = fontOf(text);
      return `${font.weight} ${Math.max(6, size)}px ${font.css}`;
    }

    /** 자간까지 반영한 한 줄 폭. */
    function measureLine(context, line, spacing) {
      if (!spacing) return context.measureText(line).width;
      const chars = Array.from(line);
      let width = 0;
      for (const ch of chars) width += context.measureText(ch).width;
      return width + spacing * Math.max(0, chars.length - 1);
    }

    /** 글자 한 덩어리의 크기 — 그리기와 누르기 판정이 같은 값을 쓴다.
     *  크기·자간은 프레임 폭 1000px 기준 비율이라 미리보기와 저장본이 같은 모양이 된다. */
    function textLayout(context, text, outW) {
      const unit = outW / 1000;
      const size = Math.max(8, num(text.size, 84) * unit);
      const spacing = num(text.spacing, 0) * unit;
      const align = text.align || 'center';
      const band = text.band || (text.bg && text.bg !== 'none' ? 'solid' : 'none');
      const padX = band === 'none' ? 0 : size * 0.32;
      const padY = band === 'none' ? 0 : size * 0.16;
      context.save();
      context.font = fontCss(text, size);
      const lines = String(text.text || '').split('\n');
      const widths = lines.map((line) => measureLine(context, line, spacing));
      context.restore();
      const maxW = Math.max(size * 0.4, ...widths);
      const lineHeight = size * 1.24;
      const left = align === 'left' ? 0 : (align === 'right' ? -maxW : -maxW / 2);
      return {
        size, spacing, lines, widths, maxW, lineHeight, left,
        padX, padY, band,
        h: lineHeight * lines.length,
        boxW: maxW + padX * 2,
        boxH: lineHeight * lines.length + padY * 2,
      };
    }

    function paintLine(context, line, x, y, spacing, mode) {
      if (!spacing) {
        if (mode === 'stroke') context.strokeText(line, x, y);
        else context.fillText(line, x, y);
        return;
      }
      let cursor = x;
      for (const ch of Array.from(line)) {
        if (mode === 'stroke') context.strokeText(ch, cursor, y);
        else context.fillText(ch, cursor, y);
        cursor += context.measureText(ch).width + spacing;
      }
    }

    function drawText(context, text, outW) {
      const outH = context.canvas.height;
      const p = { x: num(text.x, 0.5) * outW, y: num(text.y, 0.5) * outH };
      const layout = textLayout(context, text, outW);
      const effect = text.effect || 'none';
      const band = layout.band;
      const bgColor = text.bgColor || (text.bg && text.bg !== 'none' ? text.bg : '#2E5E4E');
      const color = text.color || '#FFFFFF';

      context.save();
      context.translate(p.x, p.y);
      if (num(text.rot, 0)) context.rotate((num(text.rot, 0) * Math.PI) / 180);
      context.font = fontCss(text, layout.size);
      context.textAlign = 'left';
      context.textBaseline = 'middle';
      context.lineJoin = 'round';

      layout.lines.forEach((line, index) => {
        const lineY = -layout.h / 2 + layout.lineHeight * (index + 0.5);
        const lineX = layout.left + (text.align === 'left' ? 0
          : text.align === 'right' ? layout.maxW - layout.widths[index]
            : (layout.maxW - layout.widths[index]) / 2);

        if (band !== 'none') {
          context.save();
          context.fillStyle = band === 'soft' ? 'rgba(0,0,0,0.42)' : bgColor;
          roundedPath(context, lineX - layout.padX, lineY - layout.size / 2 - layout.padY,
            layout.widths[index] + layout.padX * 2, layout.size + layout.padY * 2, layout.size * 0.2);
          context.fill();
          context.restore();
        }

        if (effect === 'marker') {
          context.save();
          context.fillStyle = 'rgba(255,226,84,0.55)';
          context.fillRect(lineX - layout.size * 0.08, lineY + layout.size * 0.08,
            layout.widths[index] + layout.size * 0.16, layout.size * 0.5);
          context.restore();
        }

        if (effect === 'outline') {
          context.save();
          // 글자색이 밝으면 검은 테두리, 어두우면 흰 테두리 — 어떤 사진 위에서도 읽힌다.
          const hex = /^#([0-9a-f]{6})$/i.exec(color);
          const luma = hex
            ? (parseInt(hex[1].slice(0, 2), 16) * 0.2126 + parseInt(hex[1].slice(2, 4), 16) * 0.7152 + parseInt(hex[1].slice(4, 6), 16) * 0.0722)
            : 255;
          context.strokeStyle = luma > 150 ? 'rgba(0,0,0,0.88)' : 'rgba(255,255,255,0.95)';
          context.lineWidth = Math.max(2, layout.size * 0.14);
          paintLine(context, line, lineX, lineY, layout.spacing, 'stroke');
          context.restore();
        }

        if (effect === 'shadow' || effect === 'neon') {
          context.save();
          if (effect === 'neon') {
            context.shadowColor = color;
            context.shadowBlur = layout.size * 0.6;
            context.fillStyle = color;
            paintLine(context, line, lineX, lineY, layout.spacing, 'fill');
            paintLine(context, line, lineX, lineY, layout.spacing, 'fill');
          } else {
            context.shadowColor = 'rgba(0,0,0,0.6)';
            context.shadowBlur = layout.size * 0.24;
            context.shadowOffsetY = layout.size * 0.06;
            context.fillStyle = color;
            paintLine(context, line, lineX, lineY, layout.spacing, 'fill');
          }
          context.restore();
        }

        context.fillStyle = color;
        paintLine(context, line, lineX, lineY, layout.spacing, 'fill');
      });
      context.restore();
    }

    /* ------------------------------ selection ----------------------------- */

    function drawSelection(context, outW, outH) {
      const unit = outW / 1000;
      context.save();
      context.strokeStyle = 'rgba(255,255,255,0.95)';
      context.lineWidth = Math.max(1.5, 2 * unit);
      context.setLineDash([6 * unit, 4 * unit]);

      const text = state.texts.find((item) => item.id === state.selectedText);
      if (text && ['text', 'sticker'].includes(state.tab)) {
        const p = { x: num(text.x, 0.5) * outW, y: num(text.y, 0.5) * outH };
        const layout = textLayout(context, text, outW);
        context.save();
        context.translate(p.x, p.y);
        if (num(text.rot, 0)) context.rotate((num(text.rot, 0) * Math.PI) / 180);
        context.strokeRect(layout.left - layout.padX, -layout.boxH / 2, layout.boxW, layout.boxH);
        context.restore();
      }

      const sticker = state.photoStickers.find((item) => item.id === state.selectedPhoto);
      if (sticker && state.tab === 'photo') {
        const box = photoStickerBox(sticker, outW, outH);
        if (box) {
          context.save();
          context.translate(num(sticker.x, 0.5) * outW, num(sticker.y, 0.5) * outH);
          context.rotate((num(sticker.rot, 0) * Math.PI) / 180);
          context.strokeRect(-box.bw / 2, -box.bh / 2, box.bw, box.bh);
          context.restore();
        }
      }

      const shape = state.shapes.find((item) => item.id === state.selectedShape);
      if (shape && shape.sticker && state.tab === 'sticker') {
        const p = { x: num(shape.x, 0.5) * outW, y: num(shape.y, 0.5) * outH };
        const box = shapeStickerBox(shape, outW);
        context.save();
        context.translate(p.x, p.y);
        context.rotate((num(shape.rot, 0) * Math.PI) / 180);
        context.strokeRect(-box.bw / 2, -box.bh / 2, box.bw, box.bh);
        context.restore();
      }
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

    /** 화면(캔버스) 좌표 → 사진 좌표 0~1. 여백 변환을 먼저 되돌린다. */
    function toPhoto(point) {
      const g = viewGeometry();
      if (!g) return { x: 0, y: 0 };
      const scale = canvas.width / g.cropW;
      const p = frameActive() ? frameBackward(point, canvas.width, canvas.height) : point;
      return unmapPoint(p.x / scale, p.y / scale, g);
    }

    function hitText(point) {
      if (!sources.length) return null;
      const outW = canvas.width;
      const outH = canvas.height;
      const probe = document.createElement('canvas').getContext('2d');
      for (let index = state.texts.length - 1; index >= 0; index -= 1) {
        const text = state.texts[index];
        const p = { x: num(text.x, 0.5) * outW, y: num(text.y, 0.5) * outH };
        const dx = point.x - p.x;
        const dy = point.y - p.y;
        const angle = (-num(text.rot, 0) * Math.PI) / 180;
        const lx = dx * Math.cos(angle) - dy * Math.sin(angle);
        const ly = dx * Math.sin(angle) + dy * Math.cos(angle);
        const layout = textLayout(probe, text, outW);
        if (lx > layout.left - layout.padX && lx < layout.left + layout.maxW + layout.padX
          && ly > -layout.boxH / 2 && ly < layout.boxH / 2) return text;
      }
      return null;
    }

    function hitPhotoSticker(point) {
      if (!sources.length) return null;
      for (let index = state.photoStickers.length - 1; index >= 0; index -= 1) {
        const sticker = state.photoStickers[index];
        const box = photoStickerBox(sticker, canvas.width, canvas.height);
        if (!box) continue;
        const cx = num(sticker.x, 0.5) * canvas.width;
        const cy = num(sticker.y, 0.5) * canvas.height;
        const dx = point.x - cx;
        const dy = point.y - cy;
        const angle = (-num(sticker.rot, 0) * Math.PI) / 180;
        const lx = dx * Math.cos(angle) - dy * Math.sin(angle);
        const ly = dx * Math.sin(angle) + dy * Math.cos(angle);
        if (Math.abs(lx) <= box.bw / 2 && Math.abs(ly) <= box.bh / 2) return sticker;
      }
      return null;
    }

    function hitShapeSticker(point) {
      if (!sources.length) return null;
      const outW = canvas.width;
      const outH = canvas.height;
      for (let index = state.shapes.length - 1; index >= 0; index -= 1) {
        const shape = state.shapes[index];
        if (!shape.sticker) continue;
        const p = { x: num(shape.x, 0.5) * outW, y: num(shape.y, 0.5) * outH };
        const box = shapeStickerBox(shape, outW);
        const dx = point.x - p.x;
        const dy = point.y - p.y;
        const angle = (-num(shape.rot, 0) * Math.PI) / 180;
        const lx = dx * Math.cos(angle) - dy * Math.sin(angle);
        const ly = dx * Math.sin(angle) + dy * Math.cos(angle);
        if (Math.abs(lx) <= box.bw / 2 && Math.abs(ly) <= box.bh / 2) return shape;
      }
      return null;
    }

    /** 글자·스티커를 화면 픽셀만큼 옮긴다(프레임 좌표 0~1). 가운데에 가까우면 자석처럼 붙인다. */
    function moveOnCanvas(item, dxPx, dyPx) {
      item.x = Math.max(-0.2, Math.min(1.2, num(item.x, 0.5) + dxPx / Math.max(1, canvas.width)));
      item.y = Math.max(-0.2, Math.min(1.2, num(item.y, 0.5) + dyPx / Math.max(1, canvas.height)));
      const snapX = Math.abs(num(item.x, 0.5) - 0.5) < SNAP;
      const snapY = Math.abs(num(item.y, 0.5) - 0.5) < SNAP;
      if (snapX) item.x = 0.5;
      if (snapY) item.y = 0.5;
      guides.v = snapX;
      guides.h = snapY;
    }

    /** 사진 틀도 가운데에 붙으면 정렬선을 보여 준다. */
    function snapFrame() {
      const snapX = Math.abs(num(state.frame.x, 0)) < SNAP;
      const snapY = Math.abs(num(state.frame.y, 0)) < SNAP;
      if (snapX) state.frame.x = 0;
      if (snapY) state.frame.y = 0;
      guides.v = snapX;
      guides.h = snapY;
    }

    /** 캔버스 가운데 수평·수직 점선. */
    function drawGuides(context, outW, outH) {
      if (!guides.v && !guides.h) return;
      const unit = outW / 1000;
      context.save();
      context.strokeStyle = 'rgba(0,0,0,0.55)';
      context.lineWidth = Math.max(2.5, 4 * unit);
      context.setLineDash([]);
      context.beginPath();
      if (guides.v) { context.moveTo(outW / 2, 0); context.lineTo(outW / 2, outH); }
      if (guides.h) { context.moveTo(0, outH / 2); context.lineTo(outW, outH / 2); }
      context.stroke();
      context.strokeStyle = 'rgba(255,255,255,0.95)';
      context.lineWidth = Math.max(1, 1.6 * unit);
      context.setLineDash([8 * unit, 6 * unit]);
      context.stroke();
      context.restore();
    }

    /* -------------------------- 그리기·지우개 -------------------------- */

    function eraseAt(photo) {
      if (!state.strokes.length) return false;
      const radius = Math.max(0.012, (num(state.widthPen, 6) * 1.6) / 900);
      const before = state.strokes.length;
      state.strokes = state.strokes.filter((stroke) => !(stroke.points || [])
        .some((point) => Math.hypot(point.x - photo.x, point.y - photo.y) < radius));
      return state.strokes.length !== before;
    }

    /* ----------------------------- pointers ------------------------------ */

    canvas.addEventListener('pointerdown', (event) => {
      if (event.button > 0 || !sources.length || pointers.size > 1) return;
      const point = canvasPoint(event);
      const tab = state.tab;

      if (tab === 'draw') {
        event.preventDefault();
        try { canvas.setPointerCapture(event.pointerId); } catch { /* ignore */ }
        const photo = toPhoto(point);
        if (state.tool === 'eraser') {
          erasing = { start: point, changed: eraseAt(photo) };
          paintSoon();
          return;
        }
        if (['pen', 'marker'].includes(state.tool)) {
          const entry = { points: [photo], color: state.colorPen, width: state.widthPen, mode: state.tool };
          state.strokes.push(entry);
          drawing = { kind: 'stroke', entry };
        }
        return;
      }
      if (tab === 'mask') {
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
      if (tab === 'collage' && usingCollage()) {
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
      if (tab === 'frame') {
        event.preventDefault();
        try { canvas.setPointerCapture(event.pointerId); } catch { /* ignore */ }
        frameDrag = { start: point, origin: { x: num(state.frame.x, 0), y: num(state.frame.y, 0) }, moved: false };
        return;
      }
      if (tab === 'photo') {
        const sticker = hitPhotoSticker(point);
        if (sticker) {
          event.preventDefault();
          try { canvas.setPointerCapture(event.pointerId); } catch { /* ignore */ }
          const already = state.selectedPhoto === sticker.id;
          state.selectedPhoto = sticker.id;
          photoDrag = { sticker, start: point, origin: { x: sticker.x, y: sticker.y }, moved: false, cycle: already };
          renderBody();
        } else {
          state.selectedPhoto = null;
          renderBody();
          paintSoon();
        }
        return;
      }
      if (tab === 'sticker') {
        const shape = hitShapeSticker(point);
        if (shape) {
          event.preventDefault();
          try { canvas.setPointerCapture(event.pointerId); } catch { /* ignore */ }
          state.selectedShape = shape.id;
          state.selectedText = null;
          shapeDrag = { shape, start: point, origin: { x: shape.x, y: shape.y }, moved: false };
          renderBody();
          return;
        }
        const text = hitText(point);
        if (text) {
          event.preventDefault();
          state.selectedText = text.id;
          state.selectedShape = null;
          textDrag = { text, start: point, origin: { x: text.x, y: text.y }, moved: false, focus: false };
          renderBody();
        }
        return;
      }
      if (tab === 'text') {
        const text = hitText(point);
        if (text) {
          event.preventDefault();
          try { canvas.setPointerCapture(event.pointerId); } catch { /* ignore */ }
          const already = state.selectedText === text.id;
          state.selectedText = text.id;
          textDrag = { text, start: point, origin: { x: text.x, y: text.y }, moved: false, focus: already };
          renderBody();
        } else if (state.selectedText) {
          state.selectedText = null;
          renderBody();
          paintSoon();
        }
        return;
      }
      if (['color', 'save'].includes(tab)) {
        const text = hitText(point);
        if (text) {
          event.preventDefault();
          state.selectedText = text.id;
          state.tab = 'text';
          renderBody();
          paintSoon();
        }
      }
    }, { signal });

    canvas.addEventListener('pointermove', (event) => {
      if (pointers.size > 1) return;
      if (erasing) {
        event.preventDefault();
        const changed = eraseAt(toPhoto(canvasPoint(event)));
        if (changed) { erasing.changed = true; paintSoon(); }
        return;
      }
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
      if (frameDrag) {
        event.preventDefault();
        const point = canvasPoint(event);
        const dx = point.x - frameDrag.start.x;
        const dy = point.y - frameDrag.start.y;
        if (Math.hypot(dx, dy) > 2) frameDrag.moved = true;
        state.frame.x = frameDrag.origin.x + dx / Math.max(1, canvas.width);
        state.frame.y = frameDrag.origin.y + dy / Math.max(1, canvas.height);
        snapFrame();
        paintSoon();
        return;
      }
      if (photoDrag) {
        event.preventDefault();
        const point = canvasPoint(event);
        const dx = point.x - photoDrag.start.x;
        const dy = point.y - photoDrag.start.y;
        if (Math.hypot(dx, dy) > 3) photoDrag.moved = true;
        moveOnCanvas(photoDrag.sticker, dx, dy);
        photoDrag.start = point;
        paintSoon();
        return;
      }
      if (shapeDrag) {
        event.preventDefault();
        const point = canvasPoint(event);
        const dx = point.x - shapeDrag.start.x;
        const dy = point.y - shapeDrag.start.y;
        if (Math.hypot(dx, dy) > 3) shapeDrag.moved = true;
        moveOnCanvas(shapeDrag.shape, dx, dy);
        shapeDrag.start = point;
        paintSoon();
        return;
      }
      if (textDrag) {
        event.preventDefault();
        const point = canvasPoint(event);
        const dx = point.x - textDrag.start.x;
        const dy = point.y - textDrag.start.y;
        if (Math.hypot(dx, dy) > 3) textDrag.moved = true;
        moveOnCanvas(textDrag.text, dx, dy);
        textDrag.start = point;
        paintSoon();
      }
    }, { signal });

    function endCanvasDrag() {
      if (pointers.size > 1) {
        drawing = null; collageDrag = null; textDrag = null; photoDrag = null; shapeDrag = null; frameDrag = null; erasing = null;
        return;
      }
      if (!drawing && !collageDrag && !textDrag && !photoDrag && !shapeDrag && !frameDrag && !erasing) return;
      if (drawing && drawing.kind === 'stroke') {
        if (drawing.entry.points.length < 2) state.strokes.pop();
      }
      if (drawing && drawing.kind === 'mask') {
        const mask = drawing.mask;
        const tooSmall = mask.shape === 'rect'
          ? Math.abs(mask.rect.x2 - mask.rect.x1) <= 0.01 || Math.abs(mask.rect.y2 - mask.rect.y1) <= 0.01
          : mask.points.length < 1;
        if (tooSmall) state.masks.pop();
      }
      drawing = null;
      guides.v = false;
      guides.h = false;
      if (collageDrag) { if (collageDrag.moved) commit(); collageDrag = null; }
      if (frameDrag) { if (frameDrag.moved) commit(); frameDrag = null; }
      if (photoDrag) {
        const drag = photoDrag;
        photoDrag = null;
        if (drag.moved) commit();
        else if (drag.cycle) cyclePhotoShape(drag.sticker);
      }
      if (shapeDrag) { if (shapeDrag.moved) commit(); shapeDrag = null; }
      if (textDrag) {
        const drag = textDrag;
        textDrag = null;
        if (drag.moved) commit();
        else if (drag.focus) {
          const field = body.querySelector('.ie-textarea');
          if (field) field.focus();
        }
      }
      if (erasing) { if (erasing.changed) commit(); erasing = null; }
      if (state.tab === 'draw' || state.tab === 'mask') commit();
      paintSoon();
      renderBody();
    }

    canvas.addEventListener('pointerup', endCanvasDrag, { signal });
    canvas.addEventListener('pointercancel', endCanvasDrag, { signal });
    canvas.addEventListener('lostpointercapture', () => { if (drawing || erasing) endCanvasDrag(); }, { signal });

    /* --------------------------- 두 손가락 핀치·이동 --------------------------- */

    /** 두 손가락이 잡은 대상 — 지금 탭과 고른 것에 따라 사진 틀·스티커·글자·미리보기. */
    function pinchTarget() {
      const center = pinchOf([...pointers.values()]);
      if (state.tab === 'frame') {
        return { kind: 'frame', scale: num(state.frame.scale, 1), rotate: num(state.frame.rotate, 0), x: num(state.frame.x, 0), y: num(state.frame.y, 0) };
      }
      if (state.tab === 'photo' && state.selectedPhoto) {
        const sticker = state.photoStickers.find((item) => item.id === state.selectedPhoto);
        if (sticker) return { kind: 'photo', sticker, w: num(sticker.w, 0.46), rot: num(sticker.rot, 0) };
      }
      if (state.tab === 'sticker' && state.selectedShape) {
        const shape = state.shapes.find((item) => item.id === state.selectedShape);
        if (shape && shape.sticker) return { kind: 'shape', shape, w: num(shape.w, 0.34), rot: num(shape.rot, 0) };
      }
      if (['text', 'sticker'].includes(state.tab) && state.selectedText) {
        const text = state.texts.find((item) => item.id === state.selectedText);
        if (text) return { kind: 'text', text, size: num(text.size, 84), rot: num(text.rot, 0) };
      }
      if (state.tab === 'collage' && usingCollage()) {
        const index = cellAtInView(center);
        if (index != null) {
          return {
            kind: 'cell',
            index,
            zoom: Math.max(1, num(state.collage.zoom[index], 1)),
            offset: { ...(state.collage.offset[index] || { x: 0, y: 0 }) },
          };
        }
      }
      return { kind: 'view' };
    }

    function startPinch() {
      const p = pinchOf([...pointers.values()]);
      pinchStart = {
        distance: p.distance,
        angle: p.angle,
        x: p.x,
        y: p.y,
        scale: view.scale,
        vx: view.x,
        vy: view.y,
        cell: null,
        target: null,
      };
      // 두 번째 손가락이 닿으면 그리던 획·자르기·콜라주 이동은 취소한다(그림이 찢어지지 않게).
      cropDrag = null;
      if (drawing) {
        if (drawing.kind === 'stroke') state.strokes.pop();
        else if (drawing.kind === 'mask') state.masks.pop();
        drawing = null;
      }
      collageDrag = null;
      textDrag = null;
      photoDrag = null;
      shapeDrag = null;
      frameDrag = null;
      erasing = null;

      const target = pinchTarget();
      if (target.kind === 'cell') {
        pinchStart.cell = {
          index: target.index,
          zoom: target.zoom,
          offset: target.offset,
        };
        state.selectedCell = target.index;
      } else {
        pinchStart.target = target;
      }
      wrapEl.classList.add('is-pinching');
    }

    function movePinch() {
      if (!pinchStart) return;
      const p = pinchOf([...pointers.values()]);
      const ratio = p.distance / Math.max(1, pinchStart.distance);
      const turn = ((p.angle - pinchStart.angle) * 180) / Math.PI;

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

      const target = pinchStart.target || { kind: 'view' };
      if (target.kind === 'frame') {
        state.frame.scale = Math.max(0.2, Math.min(6, target.scale * ratio));
        state.frame.rotate = Math.max(-180, Math.min(180, target.rotate + turn));
        state.frame.x = Math.max(-1, Math.min(1, target.x + (p.x - pinchStart.x) / Math.max(1, canvas.clientWidth || 1)));
        state.frame.y = Math.max(-1, Math.min(1, target.y + (p.y - pinchStart.y) / Math.max(1, canvas.clientHeight || 1)));
        paintSoon();
        return;
      }
      if (target.kind === 'photo') {
        target.sticker.w = Math.max(0.06, Math.min(1.6, target.w * ratio));
        target.sticker.rot = Math.max(-180, Math.min(180, target.rot + turn));
        paintSoon();
        return;
      }
      if (target.kind === 'shape') {
        target.shape.w = Math.max(0.04, Math.min(1.6, target.w * ratio));
        target.shape.rot = Math.max(-180, Math.min(180, target.rot + turn));
        paintSoon();
        return;
      }
      if (target.kind === 'text') {
        target.text.size = Math.max(10, Math.min(200, target.size * ratio));
        target.text.rot = Math.max(-180, Math.min(180, target.rot + turn));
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
        if (pinchStart && (pinchStart.cell || (pinchStart.target && pinchStart.target.kind !== 'view'))) {
          commit();
          renderBody();   // 슬라이더 값도 따라오게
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

    window.addEventListener('resize', () => { if (sources.length) paintSoon(); }, { signal });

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
      wrapEl.dataset.tab = state.tab;
      const painter = {
        crop: cropOptions,
        frame: frameOptions,
        color: colorOptions,
        mask: maskOptions,
        collage: collageOptions,
        photo: photoOptions,
        text: textOptions,
        draw: drawOptions,
        sticker: stickerOptions,
        save: saveOptions,
      }[state.tab] || cropOptions;
      const nodes = painter();
      (Array.isArray(nodes) ? nodes : [nodes]).filter(Boolean).forEach((node) => body.append(node));
      syncHistoryButtons();
    }

    /* v1.40.0 — 회전·반전 버튼의 글리프 문자(↺ ↻ ⇄ ⇅)를 인라인 SVG 로 바꿔, 아이콘 있는 버튼은
       모두 같은 규격(16px)으로 보이게 한다. */
    function iconBtn(text, ariaLabel, svg, onclick) {
      const button = el('button', { class: 'ie-btn ie-icon-btn', type: 'button', 'aria-label': ariaLabel });
      button.innerHTML = `<span class="ie-glyph" aria-hidden="true">${svg}</span><span>${text}</span>`;
      button.addEventListener('click', onclick);
      return button;
    }

    function seg(label, options, value, onPick, className = '') {
      const group = el('div', { class: `ie-seg ${className}`.trim(), role: 'radiogroup', 'aria-label': label });
      options.forEach(({ id, label: text }) => {
        const button = el('button', {
          class: `ie-seg-btn${value === id ? ' is-on' : ''}`,
          type: 'button',
          role: 'radio',
          'aria-checked': String(value === id),
          text,
          'data-value': id,
        });
        button.addEventListener('click', () => { onPick(id); });
        group.append(button);
      });
      return el('div', { class: 'ie-opt ie-field' }, [el('span', { class: 'ie-opt-label', text: label }), group]);
    }

    function rangeOpt(label, min, max, step, value, unit, onInput, onCommit) {
      controlId += 1;
      const readout = el('span', { class: 'ie-value', text: `${Math.round(Number(value))}${unit || ''}` });
      const range = el('input', {
        class: 'ie-range',
        type: 'range',
        min: String(min),
        max: String(max),
        step: String(step),
        value: String(value),
        'aria-label': label,
        'data-key': `ie-${controlId}`,
      });
      range.addEventListener('input', () => {
        readout.textContent = `${Math.round(Number(range.value))}${unit || ''}`;
        onInput(Number(range.value));
        paintSoon();
      });
      range.addEventListener('change', () => {
        if (onCommit) onCommit(Number(range.value));
        commit();
      });
      return el('div', { class: 'ie-opt ie-slider-row' }, [
        el('span', { class: 'ie-opt-label', text: label }),
        range,
        readout,
      ]);
    }

    function colorOpt(label, value, onInput) {
      const color = el('input', { class: 'ie-color', type: 'color', value, 'aria-label': label });
      color.addEventListener('input', () => { onInput(color.value); paintSoon(); });
      color.addEventListener('change', () => commit());
      return el('div', { class: 'ie-opt ie-field' }, [el('span', { class: 'ie-opt-label', text: label }), color]);
    }

    function actionOpt(text, onClick, className = '', id = '') {
      const button = el('button', { class: `ie-btn ${className}`.trim(), type: 'button', text, ...(id ? { id } : {}) });
      button.addEventListener('click', onClick);
      return el('div', { class: 'ie-opt' }, [button]);
    }

    function noteOpt(text) {
      return el('p', { class: 'ie-opt-note', text });
    }

    function selectedTextItem() {
      return state.texts.find((item) => item.id === state.selectedText) || null;
    }

    function selectedPhotoItem() {
      return state.photoStickers.find((item) => item.id === state.selectedPhoto) || null;
    }

    function selectedShapeItem() {
      return state.shapes.find((item) => item.sticker && item.id === state.selectedShape) || null;
    }

    /* ------------------------------ 탭 옵션 ------------------------------ */

    function cropOptions() {
      const nodes = [];
      nodes.push(seg('비율', ASPECTS, state.crop.aspect, (id) => {
        state.crop.aspect = id;
        fitCropToAspect();
        commit();
        paintSoon();
        renderBody();
      }));
      nodes.push(el('div', { class: 'ie-opt ie-inline' }, [
        iconBtn('90° 왼쪽', '왼쪽으로 90도 회전', icons.rotateLeft, () => rotate(-90)),
        iconBtn('90° 오른쪽', '오른쪽으로 90도 회전', icons.rotateRight, () => rotate(90)),
        iconBtn('좌우 반전', '좌우 반전', icons.flipH, () => flip('h')),
        iconBtn('상하 반전', '상하 반전', icons.flipV, () => flip('v')),
        el('button', { class: 'ie-btn', type: 'button', text: '초기화', onclick: () => { state.crop.rect = { x: 0, y: 0, w: 1, h: 1 }; state.crop.aspect = 'free'; commit(); paintSoon(); renderBody(); } }),
      ]));
      nodes.push(rangeOpt('미세 각도', -45, 45, 1, state.transform.angle || 0, '°', (value) => {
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
      nodes.push(noteOpt('사진에서 남길 부분을 끌어 정하세요. 여백을 만들려면 여백 탭을 쓰세요.'));
      return nodes;
    }

    function frameOptions() {
      const f = state.frame;
      const nodes = [];
      nodes.push(rangeOpt('사진 크기', 20, 600, 1, Math.round(num(f.scale, 1) * 100), '%', (value) => {
        state.frame.scale = value / 100;
      }));
      nodes.push(rangeOpt('회전', -180, 180, 1, num(f.rotate, 0), '°', (value) => {
        state.frame.rotate = value;
      }));
      nodes.push(seg('배경', BG_FILLS, f.bg || 'blur', (id) => {
        state.frame.bg = id;
        commit();
        paintSoon();
        renderBody();
      }));
      if ((f.bg || 'blur') === 'solid') {
        nodes.push(colorOpt('배경색', f.color || '#2E5E4E', (value) => { state.frame.color = value; }));
      }
      nodes.push(rangeOpt('모서리', 0, 160, 2, num(f.radius, 0), '', (value) => { state.frame.radius = value; }));
      nodes.push(rangeOpt('테두리', 0, 40, 1, num(f.border, 0), '', (value) => { state.frame.border = value; }));
      nodes.push(actionOpt('위치·크기 초기화', resetFrame));
      nodes.push(noteOpt('사진을 줄이면 뒤에 배경이 보입니다. 사진을 끌어 옮기고, 두 손가락으로 크기와 각도를 바꾸세요.'));
      return nodes;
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

    function colorOptions() {
      const nodes = [];
      nodes.push(seg('프리셋', PRESETS.map(({ id, label }) => ({ id, label })), state.preset, (id) => {
        const preset = PRESETS.find((item) => item.id === id);
        state.color = { brightness: 100, contrast: 100, saturation: 100, temperature: 0, sharpen: 0, vignette: 0, ...(preset.color || {}) };
        state.preset = id;
        commit();
        paintSoon();
        renderBody();
      }));
      nodes.push(rangeOpt('밝기', 50, 160, 1, state.color.brightness, '', (value) => { state.color.brightness = value; state.preset = 'custom'; }));
      nodes.push(rangeOpt('대비', 50, 160, 1, state.color.contrast, '', (value) => { state.color.contrast = value; state.preset = 'custom'; }));
      nodes.push(rangeOpt('채도', 0, 200, 1, state.color.saturation, '', (value) => { state.color.saturation = value; state.preset = 'custom'; }));
      nodes.push(rangeOpt('색온도', -40, 40, 1, state.color.temperature, '', (value) => { state.color.temperature = value; state.preset = 'custom'; }));
      nodes.push(rangeOpt('선명도', 0, 100, 1, state.color.sharpen, '', (value) => { state.color.sharpen = value; state.preset = 'custom'; }));
      nodes.push(rangeOpt('비네트', 0, 100, 1, state.color.vignette, '', (value) => { state.color.vignette = value; state.preset = 'custom'; }));
      nodes.push(actionOpt('색감 초기화', () => {
        state.color = { brightness: 100, contrast: 100, saturation: 100, temperature: 0, sharpen: 0, vignette: 0 };
        state.preset = 'original';
        commit();
        paintSoon();
        renderBody();
      }));
      return nodes;
    }

    function maskOptions() {
      const nodes = [];
      nodes.push(seg('방식', [{ id: 'mosaic', label: '모자이크' }, { id: 'blur', label: '블러' }], state.maskTool || 'mosaic', (id) => { state.maskTool = id; renderBody(); }));
      nodes.push(seg('모양', [{ id: 'brush', label: '붓' }, { id: 'rect', label: '사각' }], state.maskShape || 'brush', (id) => { state.maskShape = id; renderBody(); }));
      nodes.push(rangeOpt('강도', 2, 24, 1, state.maskStrength || 8, '', (value) => { state.maskStrength = value; }));
      if ((state.maskShape || 'brush') === 'brush') {
        nodes.push(rangeOpt('붓 크기', 8, 120, 2, state.maskSize || 34, '', (value) => { state.maskSize = value; }));
      }
      nodes.push(actionOpt('가리기 모두 지우기', () => { state.masks = []; commit(); paintSoon(); renderBody(); }, 'ie-danger'));

      // 사진 정보(EXIF) — 저장할 때 다시 인코딩하므로 결과물에는 남지 않는다.
      const meta = primaryMeta;
      const card = el('details', { class: 'ie-card ie-opt-card' });
      card.append(el('summary', { class: 'ie-card-title', text: '사진 정보 (EXIF)' }));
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
      nodes.push(card);
      nodes.push(noteOpt('사진 위를 끌어 가릴 곳을 칠하거나 사각형으로 그리세요.'));
      return nodes;
    }

    function collageOptions() {
      const nodes = [];
      if (sources.length < 2) {
        nodes.push(noteOpt('사진을 2장 이상 열면 콜라주를 만들 수 있습니다. [＋ 사진 추가]로 넣으세요.'));
        nodes.push(actionOpt('＋ 사진 추가', () => { inputMode = 'append'; input.multiple = true; input.click(); }));
        return nodes;
      }
      nodes.push(seg('배치', TEMPLATES.map(({ id, label }) => ({ id, label })), state.collage.template, (id) => {
        state.collage.template = id;
        commit();
        paintSoon();
        renderBody();
      }));
      const thumbs = el('div', { class: 'ie-opt ie-cell-list' });
      const template = templateOf(state.collage.template);
      for (let index = 0; index < template.count; index += 1) {
        const src = sources[index];
        const button = el('button', {
          class: `ie-cell${state.selectedCell === index ? ' is-on' : ''}`,
          type: 'button',
          'data-cell': String(index),
          text: src ? `${index + 1}` : `${index + 1}·빈칸`,
          title: src ? src.name : '빈 칸',
        });
        button.addEventListener('click', () => { state.selectedCell = index; renderBody(); });
        thumbs.append(button);
      }
      nodes.push(thumbs);
      const cell = state.selectedCell;
      if (sources[cell]) {
        const zoom = Math.max(1, Number(state.collage.zoom[cell]) || 1);
        nodes.push(rangeOpt(`${cell + 1}번 확대`, 100, 260, 1, Math.round(zoom * 100), '%', (value) => {
          state.collage.zoom[cell] = value / 100;
        }));
        const offset = state.collage.offset[cell] || { x: 0, y: 0 };
        nodes.push(rangeOpt(`${cell + 1}번 가로`, -50, 50, 1, Math.round(offset.x * 100), '', (value) => {
          state.collage.offset[cell] = { ...(state.collage.offset[cell] || { x: 0, y: 0 }), x: value / 100 };
        }));
        nodes.push(rangeOpt(`${cell + 1}번 세로`, -50, 50, 1, Math.round(offset.y * 100), '', (value) => {
          state.collage.offset[cell] = { ...(state.collage.offset[cell] || { x: 0, y: 0 }), y: value / 100 };
        }));
      }
      nodes.push(rangeOpt('여백', 0, 40, 1, state.collage.gap, 'px', (value) => { state.collage.gap = value; }));
      nodes.push(rangeOpt('모서리', 0, 120, 2, state.collage.radius, 'px', (value) => { state.collage.radius = value; }));
      nodes.push(colorOpt('배경색', state.collage.bg || '#FFFFFF', (value) => { state.collage.bg = value; }));
      return nodes;
    }

    function photoOptions() {
      const nodes = [];
      nodes.push(actionOpt('＋ 사진 얹기', () => { inputMode = 'photo'; input.multiple = false; input.click(); }, 'ie-btn-primary', 'ie-photo-add'));
      const sticker = selectedPhotoItem();
      if (!sticker) {
        nodes.push(noteOpt('앨범 사진을 메인 사진 위에 얹습니다. 얹은 사진을 누를 때마다 사각→둥근사각→원형→하트→별로 모양이 바뀝니다.'));
        return nodes;
      }
      nodes.push(seg('모양', PHOTO_SHAPES, sticker.shape || 'rect', (id) => {
        sticker.shape = id;
        commit();
        paintSoon();
        renderBody();
      }));
      nodes.push(rangeOpt('크기', 6, 160, 1, Math.round(num(sticker.w, 0.46) * 100), '%', (value) => { sticker.w = value / 100; }));
      nodes.push(rangeOpt('사진 확대', 100, 400, 1, Math.round(num(sticker.zoom, 1) * 100), '%', (value) => { sticker.zoom = value / 100; }));
      nodes.push(rangeOpt('사진 가로', -50, 50, 1, Math.round(num(sticker.ox, 0) * 100), '', (value) => { sticker.ox = value / 100; }));
      nodes.push(rangeOpt('사진 세로', -50, 50, 1, Math.round(num(sticker.oy, 0) * 100), '', (value) => { sticker.oy = value / 100; }));
      nodes.push(rangeOpt('회전', -180, 180, 1, num(sticker.rot, 0), '°', (value) => { sticker.rot = value; }));
      nodes.push(seg('테두리', [{ id: 'white', label: '흰 테두리' }, { id: 'none', label: '없음' }], sticker.border ? 'white' : 'none', (id) => {
        sticker.border = id === 'white';
        commit();
        paintSoon();
      }));
      nodes.push(el('div', { class: 'ie-opt ie-inline' }, [
        el('button', {
          class: 'ie-btn', type: 'button', text: '앞으로',
          onclick: () => {
            const index = state.photoStickers.indexOf(sticker);
            if (index < state.photoStickers.length - 1) {
              state.photoStickers.splice(index, 1);
              state.photoStickers.push(sticker);
              commit(); paintSoon(); renderBody();
            }
          },
        }),
        el('button', {
          class: 'ie-btn ie-danger', type: 'button', text: '이 사진 지우기',
          onclick: () => {
            state.photoStickers = state.photoStickers.filter((item) => item.id !== sticker.id);
            state.selectedPhoto = null;
            commit(); paintSoon(); renderBody();
          },
        }),
      ]));
      nodes.push(noteOpt('얹은 사진을 끌어 옮기고, 두 손가락으로 크기와 각도를 바꾸세요. 한 번 더 누르면 모양이 바뀝니다.'));
      return nodes;
    }

    function textOptions() {
      const nodes = [];
      nodes.push(actionOpt('글자 넣기', () => {
        const text = {
          id: `t-${Date.now()}`,
          text: '글자를 입력하세요',
          x: 0.5, y: 0.6,
          size: 84,
          color: '#FFFFFF',
          band: 'none',
          bgColor: '#2E5E4E',
          font: 'sans',
          align: 'center',
          spacing: 0,
          effect: 'shadow',
          rot: 0,
        };
        state.texts.push(text);
        state.selectedText = text.id;
        commit();
        paintSoon();
        renderBody();
        const field = body.querySelector('.ie-textarea');
        if (field) { field.focus(); field.select(); }
      }, 'ie-btn-primary'));

      const text = selectedTextItem();
      if (!text) {
        nodes.push(noteOpt('사진을 눌러 글자를 넣고, 글자를 끌어 옮기세요. 두 손가락으로 크기와 각도를 바꿉니다.'));
        return nodes;
      }
      controlId += 1;
      const field = el('textarea', { class: 'ie-textarea', 'aria-label': '글자 내용', rows: '2' });
      field.value = text.text;
      field.addEventListener('input', () => { text.text = field.value; paintSoon(); });
      field.addEventListener('change', () => commit());
      nodes.push(el('div', { class: 'ie-opt ie-text-opt' }, [field]));

      const chips = el('div', { class: 'ie-seg ie-fonts', role: 'radiogroup', 'aria-label': '글꼴' });
      FONTS.forEach((font) => {
        const button = el('button', {
          class: `ie-seg-btn ie-font-chip${(text.font || 'sans') === font.id ? ' is-on' : ''}`,
          type: 'button',
          role: 'radio',
          'aria-checked': String((text.font || 'sans') === font.id),
          text: font.label,
          'data-value': font.id,
          style: `font-family:${font.css}`,
        });
        button.addEventListener('click', () => {
          text.font = font.id;
          commit();
          paintSoon();
          renderBody();
        });
        chips.append(button);
      });
      nodes.push(el('div', { class: 'ie-opt ie-field' }, [el('span', { class: 'ie-opt-label', text: '글꼴' }), chips]));
      nodes.push(seg('배경', BANDS, text.band || 'none', (id) => { text.band = id; commit(); paintSoon(); renderBody(); }));
      nodes.push(seg('효과', EFFECTS, text.effect || 'none', (id) => { text.effect = id; commit(); paintSoon(); renderBody(); }));
      nodes.push(colorOpt('글자 색', /^#/.test(text.color) ? text.color : '#FFFFFF', (value) => { text.color = value; }));
      if ((text.band || 'none') !== 'none') {
        nodes.push(colorOpt('배경 색', /^#/.test(text.bgColor) ? text.bgColor : '#2E5E4E', (value) => { text.bgColor = value; }));
      }
      nodes.push(rangeOpt('크기', 12, 200, 1, num(text.size, 84), '', (value) => { text.size = value; }));
      nodes.push(rangeOpt('자간', -5, 30, 1, num(text.spacing, 0), '', (value) => { text.spacing = value; }));
      nodes.push(seg('정렬', [{ id: 'left', label: '왼쪽' }, { id: 'center', label: '가운데' }, { id: 'right', label: '오른쪽' }], text.align || 'center', (id) => {
        text.align = id;
        commit();
        paintSoon();
      }));
      nodes.push(actionOpt('이 글자 지우기', () => {
        state.texts = state.texts.filter((item) => item.id !== text.id);
        state.selectedText = null;
        commit();
        paintSoon();
        renderBody();
      }, 'ie-danger'));
      return nodes;
    }

    function drawOptions() {
      const nodes = [];
      nodes.push(seg('도구', [
        { id: 'pen', label: '펜' }, { id: 'marker', label: '형광펜' }, { id: 'eraser', label: '지우개' },
      ], state.tool === 'eraser' ? 'eraser' : state.tool, (id) => {
        state.tool = id;
        renderBody();
      }));
      nodes.push(rangeOpt('굵기', 1, 40, 1, state.widthPen, '', (value) => { state.widthPen = value; }));
      if (state.tool !== 'eraser') nodes.push(colorOpt('색', state.colorPen, (value) => { state.colorPen = value; }));
      nodes.push(actionOpt('모두 지우기', () => {
        state.strokes = [];
        commit();
        paintSoon();
        renderBody();
      }, 'ie-danger'));
      nodes.push(noteOpt('사진 위에 바로 그립니다. 지우개는 문지른 획을 지웁니다.'));
      return nodes;
    }

    function addShapeSticker(kind) {
      const entry = {
        id: `s-${Date.now()}-${state.shapes.length}`,
        kind,
        sticker: true,
        x: 0.5,
        y: 0.5,
        w: 0.34,
        ratio: kind === 'arrow' ? 0.22 : 0.5,
        rot: 0,
        color: state.colorPen,
        width: Math.max(4, state.widthPen),
      };
      state.shapes.push(entry);
      state.selectedShape = entry.id;
      state.selectedText = null;
      state.tab = 'sticker';
      commit();
      paintSoon();
      renderBody();
    }

    function stickerOptions() {
      const nodes = [];
      const emojiRow = el('div', { class: 'ie-seg ie-emoji' });
      EMOJIS.forEach((emoji) => {
        const button = el('button', { class: 'ie-seg-btn ie-emoji-btn', type: 'button', text: emoji, 'aria-label': `이모지 ${emoji}` });
        button.addEventListener('click', () => {
          addTextSticker(emoji, { size: 90, font: 'emoji', effect: 'shadow' });
        });
        emojiRow.append(button);
      });
      nodes.push(el('div', { class: 'ie-opt ie-field' }, [el('span', { class: 'ie-opt-label', text: '이모지' }), emojiRow]));

      nodes.push(el('div', { class: 'ie-opt ie-inline' }, [
        el('button', { class: 'ie-btn', type: 'button', text: '📍 위치', onclick: () => addTextSticker('📍 위치', { size: 44, font: 'round', effect: 'shadow', band: 'soft', edit: true }) }),
        el('button', { class: 'ie-btn', type: 'button', text: '📅 날짜', onclick: () => addTextSticker(`📅 ${todayLabel()}`, { size: 40, font: 'round', effect: 'shadow', band: 'soft', edit: true }) }),
      ]));

      nodes.push(seg('도형', STICKER_SHAPES, '', (id) => addShapeSticker(id)));

      const shape = selectedShapeItem();
      if (shape) {
        nodes.push(rangeOpt('도형 크기', 4, 160, 1, Math.round(num(shape.w, 0.34) * 100), '%', (value) => { shape.w = value / 100; }));
        nodes.push(rangeOpt('도형 회전', -180, 180, 1, num(shape.rot, 0), '°', (value) => { shape.rot = value; }));
        nodes.push(colorOpt('도형 색', /^#/.test(shape.color) ? shape.color : '#FFFFFF', (value) => { shape.color = value; }));
        nodes.push(actionOpt('이 도형 지우기', () => {
          state.shapes = state.shapes.filter((item) => item.id !== shape.id);
          state.selectedShape = null;
          commit();
          paintSoon();
          renderBody();
        }, 'ie-danger'));
      }
      nodes.push(noteOpt('이모지·태그·도형을 사진 위에 얹고 끌어 옮기세요. 도형은 두 손가락으로 크기·각도를 바꿉니다.'));
      return nodes;
    }

    function addTextSticker(value, opts = {}) {
      const text = {
        id: `t-${Date.now()}-${state.texts.length}`,
        text: value,
        x: 0.5,
        y: 0.55,
        size: opts.size || 64,
        color: '#FFFFFF',
        band: opts.band || 'none',
        bgColor: '#2E5E4E',
        font: opts.font || 'round',
        align: 'center',
        spacing: 0,
        effect: opts.effect || 'shadow',
        rot: 0,
        sticker: true,
      };
      state.texts.push(text);
      state.selectedText = text.id;
      state.selectedShape = null;
      // 위치·날짜 태그는 바로 고쳐 쓸 수 있게 글자 탭으로 넘긴다.
      if (opts.edit) state.tab = 'text';
      commit();
      paintSoon();
      renderBody();
    }

    function todayLabel() {
      const now = new Date();
      return `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}`;
    }

    function saveOptions() {
      const nodes = [];
      nodes.push(seg('형식', [
        { id: 'jpeg', label: 'JPEG' }, { id: 'png', label: 'PNG' }, { id: 'webp', label: 'WebP' },
      ], state.format, (id) => { state.format = id; renderBody(); }));
      if (state.format !== 'png') {
        nodes.push(rangeOpt('화질', 40, 100, 1, state.quality, '%', (value) => { state.quality = value; }));
      }
      const name = outputName();
      nodes.push(noteOpt(`파일 이름: ${name}`));
      nodes.push(actionOpt('이미지 저장', save, 'ie-btn-primary ie-save-big'));
      nodes.push(noteOpt('저장할 때 사진을 다시 인코딩하므로 촬영 기기·시간·위치 같은 EXIF 정보가 모두 지워집니다.'));
      return nodes;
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
      clearTimeout(sayTimer);
      msgEl.innerHTML = '';
      try {
        const g = geometry();
        if (!g) throw new Error('사진이 없습니다');
        const scale = Math.min(1, EXPORT_MAX / Math.max(g.cropW, g.cropH));
        const out = document.createElement('canvas');
        out.width = Math.max(1, Math.round(g.cropW * scale));
        out.height = Math.max(1, Math.round(g.cropH * scale));
        const octx2 = out.getContext('2d');
        if (state.format === 'jpeg' && !frameActive()) {
          octx2.fillStyle = '#FFFFFF';
          octx2.fillRect(0, 0, out.width, out.height);
        }
        composeScene(octx2, g, scale, out.width, out.height, false);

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
        const close = el('button', { class: 'ie-saved-close', type: 'button', 'aria-label': '저장 안내 닫기', html: icons.close });
        close.addEventListener('click', () => { msgEl.innerHTML = ''; });
        card.append(close);
        card.append(el('p', { class: 'ie-saved-title', text: `저장했습니다: ${name}` }));
        card.append(el('p', { class: 'ie-note', text: `${out.width}×${out.height}px · ${formatBytes(bytes.length)} · ${state.format.toUpperCase()}` }));
        card.append(el('p', { class: 'ie-note', text: `저장 전 촬영 정보 ${before.count || 0}개${before.gps ? ' (위치 포함)' : ''} → 저장 후 ${after.count || 0}개${after.gps ? ' (위치 남음)' : ''}` }));
        card.append(el('p', { class: `ie-verdict${(after.count || 0) === 0 && !after.gps ? ' good' : ' bad'}`, text: (after.count || 0) === 0 && !after.gps ? '촬영 정보와 위치 정보가 하나도 남지 않았습니다.' : '촬영 정보가 남아 있습니다. 다시 저장해 주세요.' }));
        msgEl.append(card);
        say(filesNote(name));
      } catch (error) {
        console.error('[TIP image-editor]', error);
        msgEl.innerHTML = '';
        msgEl.append(note('저장하지 못했습니다', String((error && error.message) || error)));
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = btn.classList.contains('ie-save-big') ? '이미지 저장' : '저장'; }
      }
    }

    function filesNote(name) {
      return `${name}${josa(name, 'eul')} 저장했습니다`;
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
      if (!mod) return;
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

    loadFonts();

    // 처음에는 비어 있는 화면
    renderBody();
    syncHistoryButtons();

    return () => {
      controller.abort();
      sources.forEach((src) => { if (typeof src.image?.close === 'function') src.image.close(); });
      photoLayers.forEach((layer) => { if (typeof layer.image?.close === 'function') layer.image.close(); });
      photoLayers.clear();
    };
  },
};

export default module;
