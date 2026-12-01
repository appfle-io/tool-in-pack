/**
 * TIP · PDF 합치기 · 페이지 추출 (pdf-tools)
 * PDF 여러 개를 순서대로 합치거나, 한 PDF에서 원하는 페이지만 뽑아 새 PDF로 저장한다.
 * 100% 클라이언트 사이드 — pdf-lib(vendor/pdf-lib)로 기기 안에서만 처리한다.
 */

import { formatBytes, icons } from '../../js/ui.js';
import { appendContinueBar } from '../../js/continue.js';

const ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7z"/><path d="M14 3v4h4"/><path d="M9.5 12.5h5M9.5 16h3"/><path d="M3 8v8"/><path d="M21 8v8"/></svg>`;

const ACCEPT = 'application/pdf,.pdf';

const UP = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 14l6-6 6 6"/></svg>';
const DOWN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 10l6 6 6-6"/></svg>';

/* -------------------------------- helpers ------------------------------- */

function pdfLib() {
  const lib = window.PDFLib;
  if (!lib || !lib.PDFDocument) {
    throw new Error('PDF 엔진(pdf-lib)을 불러오지 못했습니다. 새로고침 후 다시 시도하세요.');
  }
  return lib;
}

function baseName(name) {
  return (name || 'document').replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]+/g, '_') || 'document';
}

function isPdf(file) {
  return /\.pdf$/i.test(file.name || '') || file.type === 'application/pdf';
}

function uniqueName(name, used) {
  let out = name;
  let n = 2;
  while (used.has(out)) {
    out = name.replace(/(\.[^.]+)$/, `-${n}$1`);
    n += 1;
  }
  used.add(out);
  return out;
}

async function openDoc(file) {
  const { PDFDocument } = pdfLib();
  const bytes = new Uint8Array(await file.arrayBuffer());
  try {
    const doc = await PDFDocument.load(bytes);
    return { doc, encrypted: false };
  } catch (error) {
    const message = String((error && error.message) || error);
    if (/encrypt|password/i.test(message)) {
      // 열기만 암호화된 PDF는 페이지 복사가 가능한 경우가 많다.
      const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
      return { doc, encrypted: true };
    }
    throw error;
  }
}

/** "1, 3-5" → [1,3,4,5] (1-based, 문서 범위 밖은 bad로 모은다) */
function parseRange(text, total) {
  const tokens = String(text || '').split(/[,\s·]+/).map((t) => t.trim()).filter(Boolean);
  const picked = new Set();
  const bad = [];
  for (const token of tokens) {
    const span = /^(\d+)\s*[-~]\s*(\d+)$/.exec(token);
    if (span) {
      let a = Number(span[1]);
      let b = Number(span[2]);
      if (a > b) [a, b] = [b, a];
      if (a < 1 || b > total) { bad.push(token); continue; }
      for (let i = a; i <= b; i += 1) picked.add(i);
      continue;
    }
    const single = /^(\d+)$/.exec(token);
    if (single) {
      const value = Number(single[1]);
      if (value >= 1 && value <= total) picked.add(value);
      else bad.push(token);
      continue;
    }
    bad.push(token);
  }
  return { pages: [...picked].sort((a, b) => a - b), bad };
}

/** [1,2,3,5,7,8] → "1-3, 5, 7-8" */
function formatRanges(pages) {
  if (!pages.length) return '';
  const sorted = [...pages].sort((a, b) => a - b);
  const parts = [];
  let start = sorted[0];
  let prev = sorted[0];
  for (let i = 1; i < sorted.length; i += 1) {
    const value = sorted[i];
    if (value === prev + 1) { prev = value; continue; }
    parts.push(start === prev ? String(start) : `${start}-${prev}`);
    start = value;
    prev = value;
  }
  parts.push(start === prev ? String(start) : `${start}-${prev}`);
  return parts.join(', ');
}

function noticeBox(kind, title, body) {
  const glyph = { warn: '⚠', bad: '✕', info: 'ℹ' }[kind] || 'ℹ';
  const box = document.createElement('div');
  box.className = `notice${kind === 'info' ? '' : ` ${kind}`}`;
  box.innerHTML = `<span class="n-icon">${glyph}</span>
    <div class="n-body"><div class="n-title"></div><div class="n-text"></div></div>`;
  box.querySelector('.n-title').textContent = title;
  box.querySelector('.n-text').textContent = body;
  return box;
}

function download(bytes, name) {
  const blob = bytes instanceof Blob ? bytes : new Blob([bytes], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function pdfErrorHint(error) {
  const message = String((error && error.message) || error);
  if (/encrypt|password/i.test(message)) {
    return '암호가 걸린 PDF입니다. 암호를 푼 뒤 다시 시도해 주세요.';
  }
  if (/Invalid PDF|No PDF header|Failed to parse/i.test(message)) {
    return 'PDF 구조를 읽지 못했습니다. 파일이 손상되었거나 PDF가 아닐 수 있습니다.';
  }
  return message || 'PDF를 처리하지 못했습니다.';
}

/* -------------------------------- module ------------------------------- */

const module = {
  id: 'pdf-tools',
  accepts: ['application/pdf', '.pdf'],
  name: 'PDF 도구',
  shortName: 'PDF',
  kind: 'tool',
  category: 'docs',
  version: '1.31.0',
  width: 'work',
  subtitle: '합치기, 사진, 서명과 도장',
  description: '여러 PDF를 합치거나 페이지만 뽑고, 사진을 한 PDF로 묶고, 손글씨 서명과 이름 도장을 PDF 위 원하는 자리에 찍어 저장합니다. 전부 기기 안에서 처리합니다.',
  icon: ICON,
  defaultEnabled: true,
  defaultPinned: false,

  mount(root, ctx) {
    const controller = new AbortController();
    const { signal } = controller;

    /** @type {{id:number,file:File,pages:number|null,error:string|null}[]} */
    let mergeFiles = [];
    let mergeSeq = 0;
    let mode = 'merge';

    /* extract state */
    let xFile = null;
    let xTotal = 0;
    let xPages = new Set();

    /* image → pdf state (v1.16.0) */
    /** @type {{id:number,file:File}[]} */
    let imageFiles = [];
    let imageSeq = 0;
    let imageFit = 'a4';

    root.innerHTML = `
      <div class="pt">
        <div class="tip-tabs pt-tabs" role="tablist" aria-label="PDF 도구">
          <button class="tip-tab pt-tab" type="button" role="tab" data-mode="merge" aria-selected="true">합치기·추출</button>
          <button class="tip-tab pt-tab" type="button" role="tab" data-mode="image" aria-selected="false">사진→PDF</button>
          <button class="tip-tab pt-tab" type="button" role="tab" data-mode="sign" aria-selected="false">서명·도장</button>
        </div>

        <!-- 합치기 · 페이지 추출 -->
        <div class="pt-merge-wrap" id="pt-merge-wrap">
          <div class="ic-segment pt-modes is-radio" role="radiogroup" aria-label="합치기 또는 페이지 추출">
            <span class="pt-modes-label" aria-hidden="true">모드</span>
            <button class="ic-seg is-radio" type="button" role="radio" data-sub="merge" aria-checked="true">PDF 합치기</button>
            <button class="ic-seg is-radio" type="button" role="radio" data-sub="extract" aria-checked="false">페이지 추출</button>
          </div>

        <!-- 합치기 -->
        <section class="pt-pane" id="pt-merge" aria-label="PDF 합치기">
          <div class="dz dr-empty" id="pt-m-empty">
            <div class="dz-icon">${ICON}</div>
            <p class="dz-title">파일을 끌어다 놓거나 눌러서 고르세요</p>
            <div class="dz-actions"><button class="primary-btn" type="button" id="pt-m-browse">${icons.upload} PDF 선택</button></div>
            <p class="dz-hint">PDF 2개 이상 · 순서는 합친 뒤에도 바꿀 수 있습니다</p>
          </div>
          <input type="file" id="pt-m-input" class="sr-only" accept="${ACCEPT}" multiple>
          <div id="pt-m-body" hidden>
            <div class="pt-files" id="pt-m-files"></div>
            <div class="ic-actions pt-actions">
              <button class="primary-btn ghost" type="button" id="pt-m-add">${icons.plus} PDF 추가</button>
              <button class="primary-btn" type="button" id="pt-m-run">합치기</button>
              <button class="primary-btn ghost" type="button" id="pt-m-clear">비우기</button>
            </div>
            <div id="pt-m-result"></div>
          </div>
        </section>

        <!-- 페이지 추출 -->
        <section class="pt-pane" id="pt-x" aria-label="페이지 추출" hidden>
          <div class="dz dr-empty" id="pt-x-empty">
            <div class="dz-icon">${ICON}</div>
            <p class="dz-title">파일을 끌어다 놓거나 눌러서 고르세요</p>
            <div class="dz-actions"><button class="primary-btn" type="button" id="pt-x-browse">${icons.upload} PDF 선택</button></div>
            <p class="dz-hint">PDF 1개 · 총 페이지를 읽고 원하는 페이지만 뽑습니다</p>
          </div>
          <input type="file" id="pt-x-input" class="sr-only" accept="${ACCEPT}">
          <div id="pt-x-body" hidden>
            <div class="filebar">
              <span class="f-icon">PDF</span>
              <div class="f-info">
                <div class="f-name" id="pt-x-name"></div>
                <div class="f-meta" id="pt-x-meta"></div>
              </div>
              <button class="icon-btn" type="button" id="pt-x-remove" aria-label="파일 제거">${icons.close}</button>
            </div>
            <div class="ic-options">
              <div class="ic-row">
                <span class="ic-label">범위</span>
                <input type="text" id="pt-x-range" class="pt-input" inputmode="text"
                       placeholder="예: 1, 3-5" aria-label="페이지 범위">
                <span class="ic-hint" id="pt-x-count">0페이지 선택</span>
              </div>
              <div class="pt-chips" id="pt-x-chips" role="group" aria-label="페이지 선택"></div>
            </div>
            <div class="ic-actions pt-actions">
              <button class="primary-btn" type="button" id="pt-x-run">선택 페이지 추출</button>
              <button class="primary-btn ghost" type="button" id="pt-x-all">전체 선택</button>
            </div>
            <div id="pt-x-result"></div>
          </div>
        </section>
        </div>

        <!-- 사진을 PDF로 -->
        <section class="pt-pane" id="pt-i" aria-label="사진을 PDF로" hidden>
          <div class="dz dr-empty" id="pt-i-empty">
            <div class="dz-icon">${ICON}</div>
            <p class="dz-title">파일을 끌어다 놓거나 눌러서 고르세요</p>
            <div class="dz-actions"><button class="primary-btn" type="button" id="pt-i-browse">${icons.upload} 사진 선택</button></div>
            <p class="dz-hint">JPG·PNG·WebP 사진을 순서대로 한 PDF 로 묶습니다</p>
          </div>
          <input type="file" id="pt-i-input" class="sr-only" accept="image/*" multiple>
          <div id="pt-i-body" hidden>
            <div class="pt-files" id="pt-i-files"></div>
            <div class="ic-options">
              <div class="ic-row">
                <span class="ic-label">쪽 크기</span>
                <div class="ic-segment" id="pt-i-fit" role="radiogroup" aria-label="쪽 크기">
                  <button class="ic-seg" type="button" role="radio" data-fit="a4" aria-checked="true">A4 맞춤</button>
                  <button class="ic-seg" type="button" role="radio" data-fit="original" aria-checked="false">원본 크기</button>
                </div>
              </div>
            </div>
            <div class="ic-actions pt-actions">
              <button class="primary-btn ghost" type="button" id="pt-i-add">${icons.plus} 사진 추가</button>
              <button class="primary-btn" type="button" id="pt-i-run">PDF 만들기</button>
              <button class="primary-btn ghost" type="button" id="pt-i-clear">비우기</button>
            </div>
            <div id="pt-i-result"></div>
          </div>
        </section>

        <!-- 서명 · 도장 -->
        <section class="pt-pane pt-sign" id="pt-s" aria-label="서명과 도장" hidden>
          <div class="pt-sign-tabs" role="group" aria-label="서명 또는 도장">
            <button class="pt-sub" type="button" data-ink="sign" aria-pressed="true">손글씨 서명</button>
            <button class="pt-sub" type="button" data-ink="stamp" aria-pressed="false">이름 도장</button>
          </div>

          <div class="pt-ink" id="pt-ink-sign">
            <p class="pt-hint">손가락이나 마우스로 이름을 쓰세요. 쓸수록 진하게 보입니다.</p>
            <div class="pt-draw-wrap">
              <canvas id="pt-sign-canvas" class="pt-draw" aria-label="서명 그리기"></canvas>
            </div>
            <div class="ic-actions pt-actions">
              <button class="pt-btn" type="button" id="pt-sign-undo">한 획 지우기</button>
              <button class="pt-btn" type="button" id="pt-sign-clear">모두 지우기</button>
              <button class="primary-btn" type="button" id="pt-sign-save">서명 PNG 저장</button>
            </div>
          </div>

          <div class="pt-ink" id="pt-ink-stamp" hidden>
            <p class="pt-hint">이름과 모양을 그리면 막도장을 만들어 줍니다. 만든 도장은 PNG로도 저장할 수 있습니다.</p>
            <div class="ic-row">
              <span class="ic-label">이름</span>
              <input type="text" id="pt-stamp-name" class="pt-input" maxlength="10" placeholder="예: 유동규" aria-label="도장 이름">
            </div>
            <div class="ic-row">
              <span class="ic-label">모양</span>
              <div class="ic-segment" id="pt-stamp-shape" role="group" aria-label="도장 모양">
                <button class="ic-seg" type="button" data-shape="circle" aria-pressed="true">원형</button>
                <button class="ic-seg" type="button" data-shape="square" aria-pressed="false">사각</button>
              </div>
            </div>
            <div class="ic-actions pt-actions">
              <button class="primary-btn" type="button" id="pt-stamp-make">도장 만들기</button>
              <button class="pt-btn" type="button" id="pt-stamp-save">도장 PNG 저장</button>
            </div>
            <div class="pt-ink-preview" id="pt-stamp-preview" hidden></div>
          </div>

          <div class="pt-place-head">
            <h3 class="pt-h3">PDF 위에 올리기</h3>
            <span class="ic-hint" id="pt-place-meta">서명이나 도장을 먼저 만들어 주세요</span>
          </div>
          <div class="dz dr-empty pt-pdf-pick" id="pt-s-empty">
            <div class="dz-icon">${ICON}</div>
            <p class="dz-title">서명할 PDF를 골라 주세요</p>
            <div class="dz-actions"><button class="primary-btn" type="button" id="pt-s-browse">${icons.upload} PDF 선택</button></div>
            <p class="dz-hint">서명·도장은 이 기기 안에서만 그려지고 저장됩니다</p>
          </div>
          <input type="file" id="pt-s-input" class="sr-only" accept="${ACCEPT}">
          <div class="pt-place" id="pt-s-body" hidden>
            <div class="filebar">
              <span class="f-icon">PDF</span>
              <div class="f-info">
                <div class="f-name" id="pt-s-name"></div>
                <div class="f-meta" id="pt-s-page-meta"></div>
              </div>
              <button class="icon-btn" type="button" id="pt-s-remove" aria-label="PDF 빼기">${icons.close}</button>
            </div>
            <div class="pt-page-nav">
              <button class="pt-btn" type="button" id="pt-s-prev" aria-label="이전 페이지">←</button>
              <span class="pt-page-now" id="pt-s-page">1 / 1</span>
              <button class="pt-btn" type="button" id="pt-s-next" aria-label="다음 페이지">→</button>
            </div>
            <div class="pt-stage" id="pt-s-stage">
              <canvas id="pt-s-canvas" aria-label="PDF 페이지"></canvas>
              <img id="pt-s-mark" class="pt-mark" alt="올린 서명" hidden draggable="false">
              <div class="pt-mark-hint" id="pt-s-hint" hidden>끌어서 옮기고, 아래 막대로 크기를 바꾸세요</div>
            </div>
            <div class="pt-size">
              <span class="ic-label">크기</span>
              <input type="range" id="pt-s-size" min="8" max="70" step="1" value="30" aria-label="서명 크기">
              <span class="ic-hint" id="pt-s-size-value">30%</span>
            </div>
            <div class="ic-actions pt-actions">
              <button class="primary-btn" type="button" id="pt-s-run">서명 넣어 PDF 저장</button>
              <button class="pt-btn" type="button" id="pt-s-drop">서명 빼기</button>
            </div>
            <div id="pt-s-result"></div>
          </div>
        </section>

        <div id="pt-msg"></div>
      </div>`;

    const $ = (sel) => root.querySelector(sel);
    const msgEl = $('#pt-msg');
    const tabsEl = $('.pt-tabs');
    const subEl = $('.pt-modes');

    const mEmpty = $('#pt-m-empty');
    const mBody = $('#pt-m-body');
    const mInput = $('#pt-m-input');
    const mFilesEl = $('#pt-m-files');
    const mResultEl = $('#pt-m-result');
    const mRunBtn = $('#pt-m-run');

    const xEmpty = $('#pt-x-empty');
    const xBody = $('#pt-x-body');
    const xInput = $('#pt-x-input');
    const xName = $('#pt-x-name');
    const xMeta = $('#pt-x-meta');
    const xRange = $('#pt-x-range');
    const xCount = $('#pt-x-count');
    const xChips = $('#pt-x-chips');
    const xResultEl = $('#pt-x-result');
    const xRunBtn = $('#pt-x-run');

    const iEmpty = $('#pt-i-empty');
    const iBody = $('#pt-i-body');
    const iInput = $('#pt-i-input');
    const iFilesEl = $('#pt-i-files');
    const iResultEl = $('#pt-i-result');
    const iRunBtn = $('#pt-i-run');

    /** 'merge' | 'extract' | 'image' | 'sign' — 상단 탭(합치기·추출 / 사진→PDF / 서명·도장)과 안쪽 모드 */
    function setMode(next) {
      mode = ['merge', 'extract', 'image', 'sign'].includes(next) ? next : 'merge';
      const panel = mode === 'extract' ? 'merge' : mode;
      const sub = mode === 'extract' ? 'extract' : 'merge';
      tabsEl.querySelectorAll('.pt-tab').forEach((btn) => {
        btn.setAttribute('aria-selected', String(btn.dataset.mode === panel));
      });
      subEl.querySelectorAll('.ic-seg').forEach((btn) => {
        btn.setAttribute('aria-checked', String(btn.dataset.sub === sub));
        btn.classList.toggle('is-on', btn.dataset.sub === sub);
      });
      $('#pt-merge-wrap').hidden = panel !== 'merge';
      $('#pt-merge').hidden = sub !== 'merge';
      $('#pt-x').hidden = sub !== 'extract';
      $('#pt-i').hidden = panel !== 'image';
      $('#pt-s').hidden = panel !== 'sign';
      if (panel === 'sign') refreshSignPreview();
    }

    tabsEl.addEventListener('click', (event) => {
      const btn = event.target.closest('.pt-tab');
      if (btn && btn.dataset.mode) setMode(btn.dataset.mode);
    }, { signal });

    subEl.addEventListener('click', (event) => {
      const btn = event.target.closest('.ic-seg');
      if (btn && btn.dataset.sub) setMode(btn.dataset.sub);
    }, { signal });

    /* ------------------------------ 합치기 ------------------------------ */

    $('#pt-m-browse').addEventListener('click', () => mInput.click(), { signal });
    $('#pt-m-add').addEventListener('click', () => mInput.click(), { signal });
    mInput.addEventListener('change', () => {
      addMergeFiles(mInput.files);
      mInput.value = '';
    }, { signal });

    $('#pt-m-clear').addEventListener('click', () => {
      mergeFiles = [];
      mResultEl.innerHTML = '';
      renderMerge();
    }, { signal });

    mRunBtn.addEventListener('click', runMerge, { signal });

    function addMergeFiles(list) {
      const incoming = Array.from(list || []);
      if (!incoming.length) return;
      const rejected = [];
      for (const file of incoming) {
        if (!isPdf(file)) { rejected.push(file.name); continue; }
        mergeFiles.push({ id: (mergeSeq += 1), file, pages: null, error: null });
      }
      if (rejected.length) {
        msgEl.innerHTML = '';
        msgEl.append(noticeBox('warn', 'PDF만 넣을 수 있습니다', `${rejected.length}개 파일은 건너뛰었습니다.`));
      }
      mResultEl.innerHTML = '';
      renderMerge();
      mergeFiles.filter((entry) => entry.pages === null && !entry.error).forEach(probePages);
    }

    async function probePages(entry) {
      try {
        const { doc } = await openDoc(entry.file);
        entry.pages = doc.getPageCount();
      } catch (error) {
        entry.error = pdfErrorHint(error);
        console.error('[TIP pdf-tools]', error);
      }
      if (root.isConnected) renderMerge();
    }

    function renderMerge() {
      mEmpty.hidden = mergeFiles.length > 0;
      mBody.hidden = mergeFiles.length === 0;
      mFilesEl.innerHTML = '';

      mergeFiles.forEach((entry, index) => {
        const row = document.createElement('div');
        row.className = `pt-row${entry.error ? ' is-bad' : ''}`;

        const meta = entry.error
          ? entry.error
          : `${entry.pages === null ? '페이지 확인 중…' : `${entry.pages}페이지`}, ${formatBytes(entry.file.size)}`;

        row.innerHTML = `
          <span class="pt-order">${index + 1}</span>
          <div class="f-info">
            <div class="f-name"></div>
            <div class="f-meta"></div>
          </div>
          <div class="pt-row-btns">
            <button class="tool-btn" type="button" data-act="up" aria-label="위로" ${index === 0 ? 'disabled' : ''}>${UP}</button>
            <button class="tool-btn" type="button" data-act="down" aria-label="아래로" ${index === mergeFiles.length - 1 ? 'disabled' : ''}>${DOWN}</button>
            <button class="tool-btn" type="button" data-act="del" aria-label="목록에서 제거">${icons.close}</button>
          </div>`;
        row.querySelector('.f-name').textContent = entry.file.name;
        row.querySelector('.f-name').title = entry.file.name;
        row.querySelector('.f-meta').textContent = meta;

        row.addEventListener('click', (event) => {
          const btn = event.target.closest('[data-act]');
          if (!btn || btn.disabled) return;
          const act = btn.dataset.act;
          if (act === 'del') mergeFiles.splice(index, 1);
          if (act === 'up' && index > 0) [mergeFiles[index - 1], mergeFiles[index]] = [mergeFiles[index], mergeFiles[index - 1]];
          if (act === 'down' && index < mergeFiles.length - 1) [mergeFiles[index + 1], mergeFiles[index]] = [mergeFiles[index], mergeFiles[index + 1]];
          mResultEl.innerHTML = '';
          renderMerge();
        }, { signal });

        mFilesEl.append(row);
      });

      const ready = mergeFiles.filter((entry) => !entry.error);
      mRunBtn.disabled = ready.length < 2;
      mRunBtn.title = ready.length < 2 ? 'PDF 2개 이상 필요합니다' : '';
    }

    async function runMerge() {
      const ready = mergeFiles.filter((entry) => !entry.error);
      if (ready.length < 2) {
        msgEl.innerHTML = '';
        msgEl.append(noticeBox('warn', 'PDF가 부족합니다', '합치려면 사용 가능한 PDF가 2개 이상 필요합니다.'));
        return;
      }
      mRunBtn.disabled = true;
      mRunBtn.textContent = '합치는 중…';
      mResultEl.innerHTML = '';
      msgEl.innerHTML = '';
      const usedNames = new Set();

      try {
        const { PDFDocument } = pdfLib();
        const out = await PDFDocument.create();
        let encrypted = 0;
        for (const entry of ready) {
          const { doc, encrypted: enc } = await openDoc(entry.file);
          if (enc) encrypted += 1;
          const pages = await out.copyPages(doc, doc.getPageIndices());
          pages.forEach((page) => out.addPage(page));
        }
        const bytes = await out.save();
        const totalPages = out.getPageCount();
        const name = uniqueName(`${baseName(ready[0].file.name)}_merged.pdf`, usedNames);

        renderResult(mResultEl, { name, bytes, pages: totalPages, note: `${ready.length}개 PDF 병합` });
        if (encrypted) {
          msgEl.append(noticeBox('warn', '암호가 걸린 PDF 포함', `${encrypted}개 파일은 암호화된 상태로 열었습니다. 결과에 빈 페이지가 있으면 암호를 푼 PDF로 다시 시도해 주세요.`));
        }
      } catch (error) {
        console.error('[TIP pdf-tools]', error);
        mResultEl.append(noticeBox('bad', '합치지 못했습니다', pdfErrorHint(error)));
      } finally {
        mRunBtn.disabled = mergeFiles.filter((entry) => !entry.error).length < 2;
        mRunBtn.textContent = '합치기';
      }
    }

    function renderResult(container, { name, bytes, pages, note }) {
      const card = document.createElement('div');
      card.className = 'pt-result';
      card.innerHTML = `
        <div class="pt-result-icon">PDF</div>
        <div class="f-info">
          <div class="f-name"></div>
          <div class="f-meta"></div>
        </div>
        <button class="primary-btn" type="button">저장</button>`;
      card.querySelector('.f-name').textContent = name;
      card.querySelector('.f-meta').textContent =
        `${pages}페이지, ${formatBytes(bytes.length)}${note ? `, ${note}` : ''}`;
      card.querySelector('button').addEventListener('click', () => download(bytes, name), { signal });
      container.innerHTML = '';
      container.append(card);
      // v1.16.0 — 만든 PDF 를 파일 압축으로 이어 보낸다.
      appendContinueBar(container, ctx, [
        { id: 'file-compress', label: '파일 압축으로', payload: { files: [new File([bytes], name, { type: 'application/pdf' })] } },
      ]);
      return card;
    }

    /* --------------------------- 이미지를 PDF로 --------------------------- */

    $('#pt-i-browse').addEventListener('click', () => iInput.click(), { signal });
    $('#pt-i-add').addEventListener('click', () => iInput.click(), { signal });
    iInput.addEventListener('change', () => {
      addImages(iInput.files);
      iInput.value = '';
    }, { signal });

    $('#pt-i-clear').addEventListener('click', () => {
      imageFiles = [];
      iResultEl.innerHTML = '';
      renderImages();
    }, { signal });

    $('#pt-i-fit').addEventListener('click', (event) => {
      const btn = event.target.closest('.ic-seg');
      if (!btn || !btn.dataset.fit) return;
      imageFit = btn.dataset.fit;
      $('#pt-i-fit').querySelectorAll('.ic-seg').forEach((seg) => {
        seg.setAttribute('aria-checked', String(seg.dataset.fit === imageFit));
      });
    }, { signal });

    iRunBtn.addEventListener('click', runImages, { signal });

    function addImages(list) {
      const incoming = Array.from(list || []);
      if (!incoming.length) return;
      const bad = [];
      incoming.forEach((file) => {
        if (!/^image\//.test(file.type) && !/\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(file.name)) {
          bad.push(file.name);
          return;
        }
        imageFiles.push({ id: (imageSeq += 1), file });
      });
      msgEl.innerHTML = '';
      if (bad.length) msgEl.append(noticeBox('warn', '이미지만 넣을 수 있습니다', `${bad.length}개 파일은 건너뛰었습니다.`));
      iResultEl.innerHTML = '';
      renderImages();
    }

    function moveImage(id, delta) {
      const index = imageFiles.findIndex((entry) => entry.id === id);
      const target = index + delta;
      if (index < 0 || target < 0 || target >= imageFiles.length) return;
      const [entry] = imageFiles.splice(index, 1);
      imageFiles.splice(target, 0, entry);
      iResultEl.innerHTML = '';
      renderImages();
    }

    function renderImages() {
      iFilesEl.innerHTML = '';
      const has = imageFiles.length > 0;
      iEmpty.hidden = has;
      iBody.hidden = !has;
      iRunBtn.disabled = !has;
      imageFiles.forEach((entry, index) => {
        const row = document.createElement('div');
        row.className = 'pt-file';
        row.innerHTML = `
          <span class="pt-num">${index + 1}</span>
          <div class="f-info">
            <div class="f-name"></div>
            <div class="f-meta"></div>
          </div>
          <button class="icon-btn" type="button" data-move="up" aria-label="앞으로">${UP}</button>
          <button class="icon-btn" type="button" data-move="down" aria-label="뒤로">${DOWN}</button>
          <button class="icon-btn" type="button" data-remove aria-label="빼기">${icons.close}</button>`;
        row.querySelector('.f-name').textContent = entry.file.name;
        row.querySelector('.f-meta').textContent = formatBytes(entry.file.size);
        row.querySelector('[data-move="up"]').addEventListener('click', () => moveImage(entry.id, -1), { signal });
        row.querySelector('[data-move="down"]').addEventListener('click', () => moveImage(entry.id, 1), { signal });
        row.querySelector('[data-remove]').addEventListener('click', () => {
          imageFiles = imageFiles.filter((item) => item.id !== entry.id);
          iResultEl.innerHTML = '';
          renderImages();
        }, { signal });
        iFilesEl.append(row);
      });
    }

    /** 사진을 PDF 에 넣을 수 있는 JPEG/PNG 바이트로 만든다 — 나머지는 캔버스로 JPEG 변환. */
    async function imageBytes(file) {
      const isPng = /png$/i.test(file.type) || /\.png$/i.test(file.name);
      const isJpg = /jpe?g$/i.test(file.type) || /\.jpe?g$/i.test(file.name);
      if (isPng || isJpg) {
        return { kind: isPng ? 'png' : 'jpg', bytes: new Uint8Array(await file.arrayBuffer()) };
      }
      const url = URL.createObjectURL(file);
      try {
        const image = new Image();
        const loaded = new Promise((resolve, reject) => {
          image.onload = () => resolve();
          image.onerror = () => reject(new Error('그림을 읽지 못했습니다'));
        });
        image.src = url;
        await loaded;
        const canvas = document.createElement('canvas');
        canvas.width = image.naturalWidth || image.width;
        canvas.height = image.naturalHeight || image.height;
        canvas.getContext('2d').drawImage(image, 0, 0);
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
        if (!blob) throw new Error('그림을 변환하지 못했습니다');
        return { kind: 'jpg', bytes: new Uint8Array(await blob.arrayBuffer()) };
      } finally {
        URL.revokeObjectURL(url);
      }
    }

    async function runImages() {
      if (!imageFiles.length) return;
      iRunBtn.disabled = true;
      iRunBtn.textContent = '만드는 중…';
      iResultEl.innerHTML = '';
      try {
        const { PDFDocument } = pdfLib();
        const doc = await PDFDocument.create();
        const A4 = [595.28, 841.89];
        const margin = 24;
        for (const entry of imageFiles) {
          const prepared = await imageBytes(entry.file);
          const image = prepared.kind === 'png' ? await doc.embedPng(prepared.bytes) : await doc.embedJpg(prepared.bytes);
          if (imageFit === 'a4') {
            const page = doc.addPage(A4);
            const maxW = A4[0] - margin * 2;
            const maxH = A4[1] - margin * 2;
            const scale = Math.min(maxW / image.width, maxH / image.height);
            const width = image.width * scale;
            const height = image.height * scale;
            page.drawImage(image, {
              x: (A4[0] - width) / 2,
              y: (A4[1] - height) / 2,
              width,
              height,
            });
          } else {
            const page = doc.addPage([image.width, image.height]);
            page.drawImage(image, { x: 0, y: 0, width: image.width, height: image.height });
          }
        }
        const bytes = await doc.save();
        const name = imageFiles.length === 1
          ? `${baseName(imageFiles[0].file.name)}.pdf`
          : `images-${imageFiles.length}.pdf`;
        const card = document.createElement('div');
        card.className = 'pt-result';
        card.innerHTML = `
          <div class="pt-result-icon">PDF</div>
          <div class="f-info">
            <div class="f-name"></div>
            <div class="f-meta"></div>
          </div>
          <button class="primary-btn" type="button">저장</button>`;
        card.querySelector('.f-name').textContent = name;
        card.querySelector('.f-meta').textContent =
          `${imageFiles.length}장, ${imageFit === 'a4' ? 'A4 맞춤' : '원본 크기'}, ${formatBytes(bytes.length)}`;
        card.querySelector('button').addEventListener('click', () => download(bytes, name), { signal });
        iResultEl.append(card);
        appendContinueBar(iResultEl, ctx, [
          { id: 'file-compress', label: '파일 압축으로', payload: { files: [new File([bytes], name, { type: 'application/pdf' })] } },
        ]);
      } catch (error) {
        console.error('[TIP pdf-tools]', error);
        iResultEl.append(noticeBox('bad', 'PDF 를 만들지 못했습니다', pdfErrorHint(error)));
      } finally {
        iRunBtn.disabled = imageFiles.length === 0;
        iRunBtn.textContent = 'PDF 만들기';
      }
    }

    /* ---------------------------- 페이지 추출 --------------------------- */

    $('#pt-x-browse').addEventListener('click', () => xInput.click(), { signal });
    xInput.addEventListener('change', () => {
      const file = xInput.files && xInput.files[0];
      if (file) openExtract(file);
      xInput.value = '';
    }, { signal });

    $('#pt-x-remove').addEventListener('click', () => {
      xFile = null;
      xTotal = 0;
      xPages = new Set();
      xRange.value = '';
      xResultEl.innerHTML = '';
      msgEl.innerHTML = '';
      xEmpty.hidden = false;
      xBody.hidden = true;
    }, { signal });

    xRange.addEventListener('input', () => {
      if (!xTotal) return;
      const { pages } = parseRange(xRange.value, xTotal);
      xPages = new Set(pages);
      syncChips();
      updateCount();
      xResultEl.innerHTML = '';
    }, { signal });

    $('#pt-x-all').addEventListener('click', () => {
      if (!xTotal) return;
      xPages = xPages.size === xTotal ? new Set() : new Set(Array.from({ length: xTotal }, (_, i) => i + 1));
      xRange.value = xPages.size === xTotal ? (xTotal ? `1-${xTotal}` : '') : formatRanges([...xPages]);
      syncChips();
      updateCount();
      xResultEl.innerHTML = '';
    }, { signal });

    xRunBtn.addEventListener('click', runExtract, { signal });

    async function openExtract(file) {
      msgEl.innerHTML = '';
      xResultEl.innerHTML = '';
      if (!isPdf(file)) {
        msgEl.append(noticeBox('warn', 'PDF가 아닙니다', '페이지 추출은 PDF 파일 하나로 진행합니다.'));
        return;
      }
      xFile = null;
      xTotal = 0;
      xPages = new Set();
      xRange.value = '';
      xName.textContent = file.name;
      xName.title = file.name;
      xMeta.textContent = `${formatBytes(file.size)}, 페이지 확인 중…`;
      xEmpty.hidden = true;
      xBody.hidden = false;
      xChips.innerHTML = '';
      xRunBtn.disabled = true;
      xCount.textContent = '불러오는 중…';

      try {
        const { doc } = await openDoc(file);
        xFile = file;
        xTotal = doc.getPageCount();
        xMeta.textContent = `${xTotal}페이지, ${formatBytes(file.size)}`;
        if (!xTotal) throw new Error('페이지가 없는 PDF입니다.');
        xRange.value = `1-${xTotal}`;
        xPages = new Set(Array.from({ length: xTotal }, (_, i) => i + 1));
        buildChips();
        updateCount();
        xRunBtn.disabled = false;
      } catch (error) {
        console.error('[TIP pdf-tools]', error);
        xMeta.textContent = `${formatBytes(file.size)}, 읽지 못함`;
        xRunBtn.disabled = true;
        xCount.textContent = '0페이지 선택';
        msgEl.append(noticeBox('bad', 'PDF를 열지 못했습니다', pdfErrorHint(error)));
      }
    }

    function buildChips() {
      xChips.innerHTML = '';
      const frag = document.createDocumentFragment();
      for (let i = 1; i <= xTotal; i += 1) {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'pt-chip';
        chip.textContent = String(i);
        chip.dataset.page = String(i);
        chip.setAttribute('aria-pressed', 'true');
        chip.addEventListener('click', () => {
          const page = Number(chip.dataset.page);
          if (xPages.has(page)) xPages.delete(page);
          else xPages.add(page);
          xRange.value = formatRanges([...xPages]);
          syncChips();
          updateCount();
          xResultEl.innerHTML = '';
        }, { signal });
        frag.append(chip);
      }
      xChips.append(frag);
    }

    function syncChips() {
      xChips.querySelectorAll('.pt-chip').forEach((chip) => {
        chip.setAttribute('aria-pressed', String(xPages.has(Number(chip.dataset.page))));
      });
    }

    function updateCount() {
      xCount.textContent = `${xPages.size}페이지 선택`;
      xRunBtn.disabled = xPages.size === 0;
    }

    async function runExtract() {
      if (!xFile || !xPages.size) return;
      const pages = [...xPages].sort((a, b) => a - b);
      xRunBtn.disabled = true;
      xRunBtn.textContent = '추출 중…';
      xResultEl.innerHTML = '';
      msgEl.innerHTML = '';
      try {
        const { PDFDocument } = pdfLib();
        const { doc, encrypted } = await openDoc(xFile);
        const out = await PDFDocument.create();
        const copied = await out.copyPages(doc, pages.map((page) => page - 1));
        copied.forEach((page) => out.addPage(page));
        const bytes = await out.save();
        const name = `${baseName(xFile.name)}_extract${pages.length}p.pdf`;
        renderResult(xResultEl, {
          name,
          bytes,
          pages: out.getPageCount(),
          note: `원본 ${xTotal}페이지 중 ${formatRanges(pages)}`,
        });
        if (encrypted) {
          msgEl.append(noticeBox('warn', '암호가 걸린 PDF', '암호화된 PDF로 열었습니다. 빈 페이지가 나오면 암호를 푼 파일로 다시 시도해 주세요.'));
        }
      } catch (error) {
        console.error('[TIP pdf-tools]', error);
        xResultEl.innerHTML = '';
        xResultEl.append(noticeBox('bad', '추출하지 못했습니다', pdfErrorHint(error)));
      } finally {
        xRunBtn.textContent = '선택 페이지 추출';
        xRunBtn.disabled = xPages.size === 0;
      }
    }

    /* ------------------------- 서명 · 도장 (v1.31.0) ------------------------- */

    const INK_COLOR = '#B3261E';
    const SIGN_W = 900;
    const SIGN_H = 320;
    const signCanvas = $('#pt-sign-canvas');
    const sctx = signCanvas.getContext('2d');
    signCanvas.width = SIGN_W;
    signCanvas.height = SIGN_H;
    let signStrokes = [];
    let signStroke = null;
    let inkKind = 'sign';
    /** 지금 올릴 그림 — { dataUrl, width, height, label } */
    let ink = null;
    let stampShape = 'circle';

    function signPoint(event) {
      const rect = signCanvas.getBoundingClientRect();
      return {
        x: ((event.clientX - rect.left) / Math.max(1, rect.width)) * SIGN_W,
        y: ((event.clientY - rect.top) / Math.max(1, rect.height)) * SIGN_H,
      };
    }

    function paintSign() {
      sctx.setTransform(1, 0, 0, 1, 0, 0);
      sctx.clearRect(0, 0, SIGN_W, SIGN_H);
      sctx.lineCap = 'round';
      sctx.lineJoin = 'round';
      sctx.strokeStyle = '#111827';
      sctx.lineWidth = 7;
      for (const stroke of signStrokes) {
        if (stroke.length < 2) {
          if (stroke.length === 1) {
            sctx.beginPath();
            sctx.arc(stroke[0].x, stroke[0].y, 3.5, 0, Math.PI * 2);
            sctx.fillStyle = '#111827';
            sctx.fill();
          }
          continue;
        }
        sctx.beginPath();
        stroke.forEach((point, index) => {
          if (index === 0) sctx.moveTo(point.x, point.y);
          else sctx.lineTo(point.x, point.y);
        });
        sctx.stroke();
      }
    }

    signCanvas.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      try { signCanvas.setPointerCapture(event.pointerId); } catch { /* ignore */ }
      signStroke = [signPoint(event)];
      signStrokes.push(signStroke);
      paintSign();
    }, { signal });
    signCanvas.addEventListener('pointermove', (event) => {
      if (!signStroke) return;
      event.preventDefault();
      const point = signPoint(event);
      const last = signStroke[signStroke.length - 1];
      if (last && Math.hypot(point.x - last.x, point.y - last.y) < 2) return;
      signStroke.push(point);
      paintSign();
    }, { signal });
    const endSignStroke = () => { signStroke = null; };
    signCanvas.addEventListener('pointerup', endSignStroke, { signal });
    signCanvas.addEventListener('pointercancel', endSignStroke, { signal });

    $('#pt-sign-undo').addEventListener('click', () => {
      signStrokes.pop();
      paintSign();
    }, { signal });
    $('#pt-sign-clear').addEventListener('click', () => {
      signStrokes = [];
      paintSign();
    }, { signal });

    /** 캔버스의 잉크 부분만 잘라 PNG dataURL 로 — 여백을 없애 PDF 위에 놓기 좋게. */
    function trimmedDataUrl(context, width, height) {
      const image = context.getImageData(0, 0, width, height);
      let minX = width; let minY = height; let maxX = -1; let maxY = -1;
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          if (image.data[(y * width + x) * 4 + 3] < 8) continue;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
      if (maxX < 0 || maxY < 0) return null;
      const pad = 8;
      minX = Math.max(0, minX - pad);
      minY = Math.max(0, minY - pad);
      maxX = Math.min(width - 1, maxX + pad);
      maxY = Math.min(height - 1, maxY + pad);
      const out = document.createElement('canvas');
      out.width = maxX - minX + 1;
      out.height = maxY - minY + 1;
      out.getContext('2d').drawImage(context.canvas, minX, minY, out.width, out.height, 0, 0, out.width, out.height);
      return { dataUrl: out.toDataURL('image/png'), width: out.width, height: out.height };
    }

    async function useInk(dataUrl, width, height, label) {
      ink = { dataUrl, width, height, label };
      mark.x = 0.62;
      mark.y = 0.78;
      mark.w = inkKind === 'stamp' ? 0.22 : 0.3;
      $('#pt-s-size').value = String(Math.round(mark.w * 100));
      $('#pt-s-size-value').textContent = `${Math.round(mark.w * 100)}%`;
      refreshSignPreview();
    }

    function saveBlob(dataUrl, name) {
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = name;
      document.body.append(link);
      link.click();
      link.remove();
    }

    $('#pt-sign-save').addEventListener('click', async () => {
      const trimmed = trimmedDataUrl(sctx, SIGN_W, SIGN_H);
      if (!trimmed) {
        msgEl.innerHTML = '';
        msgEl.append(noticeBox('warn', '서명이 비어 있습니다', '캔버스에 이름을 먼저 써 주세요.'));
        return;
      }
      inkKind = 'sign';
      await useInk(trimmed.dataUrl, trimmed.width, trimmed.height, '서명');
      saveBlob(trimmed.dataUrl, '서명.png');
      msgEl.innerHTML = '';
      msgEl.append(noticeBox('info', '서명을 만들었습니다', '아래에서 PDF를 골라 원하는 자리에 올려 저장하세요.'));
    }, { signal });

    // 도장 — 이름과 모양으로 막도장을 그린다.
    $('#pt-stamp-shape').addEventListener('click', (event) => {
      const btn = event.target.closest('.ic-seg');
      if (!btn) return;
      stampShape = btn.dataset.shape || 'circle';
      $('#pt-stamp-shape').querySelectorAll('.ic-seg').forEach((node) => {
        node.setAttribute('aria-pressed', String(node.dataset.shape === stampShape));
      });
    }, { signal });

    function drawStamp(name) {
      const size = 420;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const context = canvas.getContext('2d');
      context.clearRect(0, 0, size, size);
      context.strokeStyle = INK_COLOR;
      context.fillStyle = INK_COLOR;
      context.lineJoin = 'round';
      if (stampShape === 'circle') {
        context.lineWidth = 16;
        context.beginPath();
        context.arc(size / 2, size / 2, size / 2 - 16, 0, Math.PI * 2);
        context.stroke();
      } else {
        context.lineWidth = 16;
        context.strokeRect(14, 14, size - 28, size - 28);
        context.lineWidth = 4;
        context.strokeRect(34, 34, size - 68, size - 68);
      }
      const text = String(name || '').trim().slice(0, 6) || '이름';
      // 두 글자씩 두 줄로 — 도장처럼 네모나게 놓는다.
      const rows = text.length > 2 ? [text.slice(0, Math.ceil(text.length / 2)), text.slice(Math.ceil(text.length / 2))] : [text];
      const fontSize = rows.length > 1 ? Math.floor(size * 0.26) : Math.floor(size * 0.34);
      context.font = `700 ${fontSize}px "Pretendard", "Apple SD Gothic Neo", sans-serif`;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      const lineHeight = fontSize * 1.12;
      const startY = size / 2 - ((rows.length - 1) * lineHeight) / 2;
      rows.forEach((row, index) => context.fillText(row, size / 2, startY + index * lineHeight));
      return canvas;
    }

    $('#pt-stamp-make').addEventListener('click', () => {
      const name = $('#pt-stamp-name').value;
      const canvas = drawStamp(name);
      const dataUrl = canvas.toDataURL('image/png');
      $('#pt-stamp-preview').hidden = false;
      $('#pt-stamp-preview').innerHTML = '';
      const img = document.createElement('img');
      img.src = dataUrl;
      img.alt = '만든 도장';
      $('#pt-stamp-preview').append(img);
      $('#pt-stamp-preview').dataset.dataUrl = dataUrl;
      inkKind = 'stamp';
      useInk(dataUrl, canvas.width, canvas.height, `${name.trim() || '이름'} 도장`);
      msgEl.innerHTML = '';
      msgEl.append(noticeBox('info', '도장을 만들었습니다', '아래에서 PDF를 골라 원하는 자리에 찍어 저장하세요.'));
    }, { signal });

    $('#pt-stamp-save').addEventListener('click', () => {
      const dataUrl = $('#pt-stamp-preview').dataset.dataUrl || drawStamp($('#pt-stamp-name').value).toDataURL('image/png');
      saveBlob(dataUrl, '도장.png');
    }, { signal });

    $('.pt-sign-tabs').addEventListener('click', (event) => {
      const btn = event.target.closest('.pt-sub');
      if (!btn) return;
      inkKind = btn.dataset.ink === 'stamp' ? 'stamp' : 'sign';
      $('.pt-sign-tabs').querySelectorAll('.pt-sub').forEach((node) => {
        node.setAttribute('aria-pressed', String(node.dataset.ink === inkKind));
      });
      $('#pt-ink-sign').hidden = inkKind !== 'sign';
      $('#pt-ink-stamp').hidden = inkKind !== 'stamp';
      refreshSignPreview();
    }, { signal });

    /* ----- PDF 페이지 위에 서명·도장 놓기 ----- */

    let signFile = null;
    let signDoc = null;
    let signPage = 1;
    let signTotal = 1;
    let signRenderTask = null;
    const mark = { x: 0.62, y: 0.78, w: 0.3 };
    const markEl = $('#pt-s-mark');
    const stage = $('#pt-s-stage');
    const pageCanvas = $('#pt-s-canvas');
    const pageCtx = pageCanvas.getContext('2d');

    function refreshSignPreview() {
      const box = $('#pt-stamp-preview');
      if (ink) {
        markEl.src = ink.dataUrl;
        markEl.hidden = false;
        $('#pt-s-hint').hidden = false;
        $('#pt-s-size').value = String(Math.round(mark.w * 100));
        $('#pt-s-size-value').textContent = `${Math.round(mark.w * 100)}%`;
        $('#pt-place-meta').textContent = `${ink.label} · PDF를 고르면 올릴 수 있습니다`;
      } else {
        markEl.hidden = true;
        $('#pt-s-hint').hidden = true;
        $('#pt-place-meta').textContent = '서명이나 도장을 먼저 만들어 주세요';
      }
      applyMark();
      if (box && !box.dataset.dataUrl) box.hidden = true;
    }

    function applyMark() {
      const width = Math.max(8, Math.min(70, mark.w * 100));
      markEl.style.width = `${width}%`;
      markEl.style.left = `${mark.x * 100}%`;
      markEl.style.top = `${mark.y * 100}%`;
    }

    let markDrag = null;
    let markPointers = new Map();
    let markPinch = null;

    markEl.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      markPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (markPointers.size === 2) {
        const [a, b] = [...markPointers.values()];
        markPinch = { distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), w: mark.w };
        markDrag = null;
        return;
      }
      markDrag = { x: event.clientX, y: event.clientY, mx: mark.x, my: mark.y, moved: false };
      markEl.setPointerCapture?.(event.pointerId);
    }, { signal });

    markEl.addEventListener('pointermove', (event) => {
      if (!markPointers.has(event.pointerId)) return;
      markPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (markPointers.size >= 2 && markPinch) {
        event.preventDefault();
        const [a, b] = [...markPointers.values()];
        const distance = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
        mark.w = Math.max(0.08, Math.min(0.7, markPinch.w * (distance / markPinch.distance)));
        $('#pt-s-size').value = String(Math.round(mark.w * 100));
        $('#pt-s-size-value').textContent = `${Math.round(mark.w * 100)}%`;
        applyMark();
        return;
      }
      if (!markDrag) return;
      event.preventDefault();
      const rect = stage.getBoundingClientRect();
      mark.x = Math.max(0, Math.min(1, markDrag.mx + (event.clientX - markDrag.x) / Math.max(1, rect.width)));
      mark.y = Math.max(0, Math.min(1, markDrag.my + (event.clientY - markDrag.y) / Math.max(1, rect.height)));
      markDrag.moved = true;
      applyMark();
    }, { signal });

    const endMarkDrag = (event) => {
      markPointers.delete(event.pointerId);
      if (markPointers.size < 2) markPinch = null;
      markDrag = null;
    };
    markEl.addEventListener('pointerup', endMarkDrag, { signal });
    markEl.addEventListener('pointercancel', endMarkDrag, { signal });

    $('#pt-s-size').addEventListener('input', () => {
      mark.w = Math.max(0.08, Math.min(0.7, Number($('#pt-s-size').value) / 100));
      $('#pt-s-size-value').textContent = `${Math.round(mark.w * 100)}%`;
      applyMark();
    }, { signal });

    $('#pt-s-browse').addEventListener('click', () => $('#pt-s-input').click(), { signal });
    $('#pt-s-input').addEventListener('change', () => {
      const file = $('#pt-s-input').files && $('#pt-s-input').files[0];
      $('#pt-s-input').value = '';
      if (file) openSignPdf(file);
    }, { signal });

    $('#pt-s-remove').addEventListener('click', () => {
      signFile = null;
      signDoc = null;
      signPage = 1;
      signTotal = 1;
      $('#pt-s-body').hidden = true;
      $('#pt-s-empty').hidden = false;
      $('#pt-s-result').innerHTML = '';
      if (signRenderTask) { try { signRenderTask.cancel(); } catch { /* noop */ } }
    }, { signal });

    $('#pt-s-prev').addEventListener('click', () => { if (signPage > 1) { signPage -= 1; renderSignPage(); } }, { signal });
    $('#pt-s-next').addEventListener('click', () => { if (signPage < signTotal) { signPage += 1; renderSignPage(); } }, { signal });
    $('#pt-s-drop').addEventListener('click', () => {
      ink = null;
      refreshSignPreview();
    }, { signal });
    $('#pt-s-run').addEventListener('click', saveSignedPdf, { signal });

    function pdfjsReady() {
      const lib = window.pdfjsLib;
      if (!lib) throw new Error('PDF 미리보기 엔진(pdf.js)을 불러오지 못했습니다. 새로고침 후 다시 시도하세요.');
      lib.GlobalWorkerOptions.workerSrc = './vendor/pdfjs/pdf.worker.min.js';
      return lib;
    }

    async function openSignPdf(file) {
      msgEl.innerHTML = '';
      $('#pt-s-result').innerHTML = '';
      if (!isPdf(file)) {
        msgEl.append(noticeBox('warn', 'PDF가 아닙니다', '서명·도장은 PDF 파일 하나에 올립니다.'));
        return;
      }
      try {
        const data = await file.arrayBuffer();
        const lib = pdfjsReady();
        signDoc = await lib.getDocument({ data, isEvalSupported: false }).promise;
        signFile = file;
        signTotal = signDoc.numPages;
        signPage = 1;
        $('#pt-s-name').textContent = file.name;
        $('#pt-s-name').title = file.name;
        $('#pt-s-empty').hidden = true;
        $('#pt-s-body').hidden = false;
        await renderSignPage();
      } catch (error) {
        console.error('[TIP pdf-tools]', error);
        msgEl.append(noticeBox('bad', 'PDF를 열지 못했습니다', pdfErrorHint(error)));
      }
    }

    async function renderSignPage() {
      if (!signDoc) return;
      const page = await signDoc.getPage(signPage);
      const base = page.getViewport({ scale: 1 });
      const cssWidth = Math.max(220, Math.min(900, stage.clientWidth || 520));
      const scale = cssWidth / base.width;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const viewport = page.getViewport({ scale: scale * dpr });
      pageCanvas.width = Math.floor(viewport.width);
      pageCanvas.height = Math.floor(viewport.height);
      pageCanvas.style.width = `${Math.floor(viewport.width / dpr)}px`;
      pageCanvas.style.height = `${Math.floor(viewport.height / dpr)}px`;
      if (signRenderTask) { try { signRenderTask.cancel(); } catch { /* noop */ } }
      signRenderTask = page.render({ canvasContext: pageCtx, viewport });
      await signRenderTask.promise;
      $('#pt-s-page').textContent = `${signPage} / ${signTotal}`;
      $('#pt-s-page-meta').textContent = `${signTotal}페이지 · ${Math.round(base.width)}×${Math.round(base.height)} pt`;
      $('#pt-s-prev').disabled = signPage <= 1;
      $('#pt-s-next').disabled = signPage >= signTotal;
      applyMark();
    }

    function dataUrlBytes(dataUrl) {
      const base64 = String(dataUrl).split(',')[1] || '';
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
      return bytes;
    }

    async function saveSignedPdf() {
      if (!signFile || !signDoc) {
        msgEl.innerHTML = '';
        msgEl.append(noticeBox('warn', 'PDF가 없습니다', '서명을 올릴 PDF를 먼저 골라 주세요.'));
        return;
      }
      if (!ink) {
        msgEl.innerHTML = '';
        msgEl.append(noticeBox('warn', '서명이 없습니다', '손글씨 서명을 쓰거나 이름 도장을 먼저 만들어 주세요.'));
        return;
      }
      const run = $('#pt-s-run');
      run.disabled = true;
      run.textContent = '저장하는 중…';
      $('#pt-s-result').innerHTML = '';
      try {
        const { PDFDocument } = pdfLib();
        const bytes = new Uint8Array(await signFile.arrayBuffer());
        let doc;
        try {
          doc = await PDFDocument.load(bytes);
        } catch (error) {
          if (/encrypt|password/i.test(String(error && error.message))) doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
          else throw error;
        }
        const pages = doc.getPages();
        const page = pages[Math.min(pages.length, signPage) - 1];
        if (!page) throw new Error('페이지를 찾지 못했습니다.');
        const pw = page.getWidth();
        const ph = page.getHeight();
        const png = await doc.embedPng(dataUrlBytes(ink.dataUrl));
        const drawW = mark.w * pw;
        const drawH = drawW * (png.height / Math.max(1, png.width));
        const x = mark.x * pw - drawW / 2;
        const y = ph - (mark.y * ph) - drawH / 2;
        page.drawImage(png, { x, y, width: drawW, height: drawH });
        const out = await doc.save();
        const name = `${baseName(signFile.name)}_signed.pdf`;
        download(out, name);
        const card = document.createElement('div');
        card.className = 'pt-result';
        card.innerHTML = `
          <div class="pt-result-icon">PDF</div>
          <div class="f-info">
            <div class="f-name"></div>
            <div class="f-meta"></div>
          </div>
          <button class="primary-btn" type="button">저장</button>`;
        card.querySelector('.f-name').textContent = name;
        card.querySelector('.f-meta').textContent = `${signPage}페이지에 ${ink.label} · ${doc.getPageCount()}페이지 · ${formatBytes(out.length)}`;
        card.querySelector('button').addEventListener('click', () => download(out, name), { signal });
        $('#pt-s-result').append(card);
        appendContinueBar($('#pt-s-result'), ctx, [
          { id: 'file-compress', label: '파일 압축으로', payload: { files: [new File([out], name, { type: 'application/pdf' })] } },
        ]);
      } catch (error) {
        console.error('[TIP pdf-tools]', error);
        $('#pt-s-result').append(noticeBox('bad', '서명을 넣지 못했습니다', pdfErrorHint(error)));
      } finally {
        run.disabled = false;
        run.textContent = '서명 넣어 PDF 저장';
      }
    }

    /* ---------------------------- drag & drop --------------------------- */

    ['dragenter', 'dragover'].forEach((type) =>
      root.addEventListener(type, (event) => {
        if (!event.dataTransfer || !Array.from(event.dataTransfer.types || []).includes('Files')) return;
        event.preventDefault();
        root.classList.add('dr-over');
      }, { signal }));

    ['dragleave', 'drop'].forEach((type) =>
      root.addEventListener(type, (event) => {
        event.preventDefault();
        root.classList.remove('dr-over');
      }, { signal }));

    root.addEventListener('drop', (event) => {
      const files = Array.from(event.dataTransfer?.files || []);
      if (!files.length) return;
      if (mode === 'image') {
        addImages(files);
        return;
      }
      if (mode === 'sign') {
        const first = files.find(isPdf);
        if (first) openSignPdf(first);
        else {
          msgEl.innerHTML = '';
          msgEl.append(noticeBox('warn', 'PDF가 아닙니다', '서명·도장은 PDF 파일 하나에 올립니다.'));
        }
        return;
      }
      if (mode === 'merge') {
        addMergeFiles(files);
        return;
      }
      const first = files.find(isPdf);
      if (first) openExtract(first);
      else {
        msgEl.innerHTML = '';
        msgEl.append(noticeBox('warn', 'PDF가 아닙니다', 'PDF 파일을 끌어다 놓아 주세요.'));
      }
    }, { signal });

    // v1.16.0 — '이어서 하기'로 넘어온 파일을 알맞은 모드에 넣는다(PDF 는 합치기, 사진은 이미지를 PDF로).
    const continued = ctx?.takeContinue ? ctx.takeContinue() : null;
    const continuedFiles = continued && Array.isArray(continued.files) ? continued.files : [];
    const continuedPdfs = continuedFiles.filter((file) => isPdf(file));
    const continuedImages = continuedFiles.filter((file) => /^image\//.test(file.type) || /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(file.name || ''));
    if (continuedPdfs.length) {
      setMode('merge');
      addMergeFiles(continuedPdfs);
    } else if (continuedImages.length) {
      setMode('image');
      addImages(continuedImages);
    }

    setMode('merge');

    return () => controller.abort();
  },
};

export default module;
