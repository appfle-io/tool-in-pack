/* TIP · 패널 공통 텍스트 단축키 — ⌘A/⌘C/⌘V/⌘X/⌘Z (v1.36.2)
 *
 * 왜 필요한가
 *   macOS 앱은 메인 창을 닫으면 활성화 정책을 Accessory(메뉴 막대·Dock 이 없는 에이전트)로 바꾸고,
 *   빠른 메모·빠른 실행 검색·노치·메뉴 막대 팝오버는 NonactivatingPanel(NSPanel)로 띄운다.
 *   두 가지 때문에 macOS 앱 메뉴의 '편집(실행 취소·잘라내기·복사·붙여넣기·전체 선택)' 키 이퀄라이저가
 *   그 창에는 닿지 않아, 입력칸에서 ⌘A·⌘C·⌘V·⌘X·⌘Z 가 아무 일도 하지 않았다(유동규 님 제보).
 *   v1.36.2 에서 Rust 가 앱 메뉴를 명시적으로 등록했지만(lib.rs), 메뉴가 닿지 않는 창을 위해
 *   웹뷰 안에서 같은 일을 한 번 더 한다 — 이중 안전장치.
 *
 * 지키는 선
 *   · 포커스가 INPUT(글자 계열)·TEXTAREA·contentEditable 일 때만 손댄다.
 *     타임라인·캔버스처럼 글자가 아닌 곳의 ⌘C·⌘V·⌘Z 는 절대 가로채지 않는다.
 *   · ⌘⌥ 조합, 한글 조합 중(isComposing), ⌘⇧Z(다시 실행) 밖의 Shift 조합에는 끼어들지 않는다.
 *   · 한글 입력 상태에서 ⌘C 를 누르면 event.key 가 'ㅊ' 처럼 자모로 올 수 있다. 그때만 자리(event.code)로
 *     되짚어 같은 키로 본다(다른 배열 사용자의 글자는 건드리지 않는다).
 *   · 이 파일은 패널 창(sticky·search·notch·menubar·clipboard)에만 붙인다. 메인 창·모듈 창에는
 *     붙이지 않는다 — 영상 편집 타임라인의 ⌘C/⌘V, 이미지 편집의 ⌘Z 는 지금 그대로 둔다.
 *
 * 실행 취소(⌘Z)
 *   브라우저 기본 되돌리기는 메뉴가 닿지 않는 창에서 함께 죽는다. 그래서 입력칸의 값을 단계별로
 *   남겨 두고(같은 동작이 0.6초 안에 이어지면 한 단계로 묶는다) ⌘Z·⌘⇧Z 로 그 자리로 돌아간다.
 *   contentEditable 은 HTML 을 되돌려야 하므로 웹뷰의 기본 되돌리기(execCommand)를 쓴다.
 *
 * 클립보드
 *   Mac 앱은 Rust(arboard)로 읽고 쓴다(copy_text · read_clipboard_text) — 권한 창도, 실패도 적다.
 *   웹(PWA)은 navigator.clipboard, 그것도 안 되면 execCommand('copy') 순서로 내려간다.
 */

const TAURI = !!(window.__TAURI__ && window.__TAURI__.core);
const CORE = TAURI ? window.__TAURI__.core : null;

/* macOS 에서는 ⌘ 만. 그 밖(윈도·리눅스 브라우저)에서는 Ctrl 도 같은 뜻으로 받는다. */
const IS_MAC = /^(Mac|iPhone|iPad)/.test(navigator.platform || '')
  || /Mac OS X/.test(navigator.userAgent || '');

/* 입력칸의 한 단계 되돌리기를 묶는 시간(ms) — 이 안에 이어 치면 한 번에 되돌린다. */
const COALESCE_MS = 600;
/* 한 단계로 묶는 입력의 종류 — 글자를 이어 치거나 이어 지우는 것만. 붙여넣기·잘라내기는 따로 선다. */
const TYPING_TYPES = new Set(['insertText', 'insertCompositionText', 'deleteContentBackward', 'deleteContentForward', 'insertReplacementText']);
/* 입력칸 하나가 기억하는 단계 수 — 긴 메모에서도 메모리를 조금만 쓴다. */
const MAX_STATES = 120;

const TEXT_TYPES = new Set(['text', 'search', 'url', 'tel', 'email', 'password', '']);
/* 이 파일이 맡는 다섯 키 — 나머지 키는 그대로 흘려보낸다. */
const ACTIONS = new Set(['a', 'c', 'v', 'x', 'z']);
const HANGUL_JAMO = /^[ㄱ-ㅎㅏ-ㅣ]$/;
const histories = new WeakMap();
let restoring = false;

/* ------------------------------ 입력칸 판별 ------------------------------ */

/** 글자를 넣고 고를 수 있는 칸인가. (select·checkbox·number/date 는 선택 범위가 없어 제외) */
function isEditable(el) {
  if (!el || el.nodeType !== 1) return false;
  if (el.isContentEditable) return true;
  if (el.disabled || el.readOnly) return false;
  if (el.tagName === 'TEXTAREA') return true;
  if (el.tagName !== 'INPUT') return false;
  const type = (el.getAttribute('type') || 'text').toLowerCase();
  return TEXT_TYPES.has(type);
}

/** 선택 범위를 다룰 수 있는 칸인가(input[type=number]·date·time 은 selectionStart 가 null). */
function hasRange(el) {
  return !el.isContentEditable && typeof el.selectionStart === 'number' && typeof el.selectionEnd === 'number';
}

function selectedText(el) {
  if (el.isContentEditable) {
    const selection = window.getSelection();
    return selection ? String(selection) : '';
  }
  if (!hasRange(el)) return '';
  return String(el.value).slice(el.selectionStart, el.selectionEnd);
}

/* ------------------------------ 입력 알림 ------------------------------ */

/** 값을 코드로 바꾼 뒤 화면(자동 저장·검색 결과)이 알아채도록 input 이벤트를 직접 쏜다. */
function fireInput(el, inputType, data) {
  let event;
  try {
    event = new InputEvent('input', { bubbles: true, inputType, data: data == null ? null : data });
  } catch {
    event = new Event('input', { bubbles: true });
  }
  el.dispatchEvent(event);
}

/* ------------------------------ 되돌리기 기록 ------------------------------ */

function snapshotOf(el) {
  return {
    value: String(el.value == null ? '' : el.value),
    start: hasRange(el) ? el.selectionStart : 0,
    end: hasRange(el) ? el.selectionEnd : 0,
  };
}

function historyFor(el) {
  let history = histories.get(el);
  if (!history) {
    history = { states: [snapshotOf(el)], pos: 0, at: 0, type: '' };
    histories.set(el, history);
  }
  return history;
}

/** 밖에서 값이 바뀌었으면(불러오기·초기화) 그 값부터 새로 기록한다 — 엉뚱한 글로 되돌아가지 않게. */
function syncBaseline(el) {
  const history = histories.get(el);
  if (!history) {
    historyFor(el);
    return;
  }
  if (history.states[history.pos].value !== String(el.value == null ? '' : el.value)) {
    history.states = [snapshotOf(el)];
    history.pos = 0;
    history.at = 0;
    history.type = '';
  }
}

function record(el, inputType) {
  const history = historyFor(el);
  const current = snapshotOf(el);
  const type = String(inputType || '');
  if (history.states[history.pos].value === current.value) {
    // 선택만 옮긴 경우 — 지금 단계의 커서 위치만 새로 적는다.
    history.states[history.pos] = current;
    return;
  }
  const together = Date.now() - history.at < COALESCE_MS
    && history.type === type
    && TYPING_TYPES.has(type)
    && history.pos > 0;
  if (together) {
    history.states[history.pos] = current;
  } else {
    history.states.length = history.pos + 1;    // 되돌린 뒤 새로 치면 다시 실행 기록은 버린다
    history.states.push(current);
    if (history.states.length > MAX_STATES) history.states.shift();
    history.pos = history.states.length - 1;
  }
  history.at = Date.now();
  history.type = type;
}

function applySnapshot(el, state) {
  restoring = true;
  try {
    if (el.value !== state.value) {
      el.value = state.value;
      fireInput(el, 'historyUndo', null);
    }
    if (hasRange(el)) {
      const end = Math.min(state.end, el.value.length);
      const start = Math.min(state.start, end);
      try { el.setSelectionRange(start, end); } catch { /* 범위를 못 옮기면 커서만 둔다 */ }
    }
  } finally {
    restoring = false;
  }
}

function undo(el) {
  if (el.isContentEditable) return editableCommand('undo');
  const history = historyFor(el);
  if (history.states[history.pos].value !== String(el.value == null ? '' : el.value)) {
    syncBaseline(el);      // 밖에서 바뀐 값 — 여기서부터 되돌린다
    return true;
  }
  if (history.pos <= 0) return true;
  history.pos -= 1;
  history.at = 0;
  applySnapshot(el, history.states[history.pos]);
  return true;
}

function redo(el) {
  if (el.isContentEditable) return editableCommand('redo');
  const history = historyFor(el);
  if (history.states[history.pos].value !== String(el.value == null ? '' : el.value)) {
    syncBaseline(el);
    return true;
  }
  if (history.pos >= history.states.length - 1) return true;
  history.pos += 1;
  history.at = 0;
  applySnapshot(el, history.states[history.pos]);
  return true;
}

function editableCommand(command, value) {
  try {
    return document.execCommand(command, false, value == null ? null : value) !== false;
  } catch {
    return false;
  }
}

/* ------------------------------ 클립보드 ------------------------------ */

async function writeClipboard(text) {
  // 웹 표준 — 키를 누른 동작 안이라 브라우저가 허용한다(PWA·웹뷰 공통).
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* 권한·포커스가 없으면 아래로 */ }
  // Mac 앱 — Rust 가 시스템 클립보드에 직접 쓴다.
  if (CORE) {
    try {
      await CORE.invoke('copy_text', { text });
      return true;
    } catch { /* 아래 마지막 수단으로 */ }
  }
  // 마지막 수단 — 화면 밖 textarea 를 골라 복사한다.
  try {
    const helper = document.createElement('textarea');
    helper.value = text;
    helper.setAttribute('readonly', '');
    helper.style.position = 'fixed';
    helper.style.top = '-1000px';
    helper.style.opacity = '0';
    document.body.append(helper);
    helper.select();
    const ok = document.execCommand('copy');
    helper.remove();
    return ok !== false;
  } catch {
    return false;
  }
}

async function readClipboard() {
  // Mac 앱 — Rust 가 시스템 클립보드를 읽는다(글자만. 이미지·파일은 빈 문자열).
  if (CORE) {
    try {
      const text = await CORE.invoke('read_clipboard_text');
      if (typeof text === 'string') return text;
    } catch { /* 아래로 */ }
  }
  try {
    if (navigator.clipboard && navigator.clipboard.readText) {
      const text = await navigator.clipboard.readText();
      if (typeof text === 'string') return text;
    }
  } catch { /* 권한이 없으면 붙여넣을 것이 없다 */ }
  return '';
}

/* ------------------------------ 값 넣기·지우기 ------------------------------ */

function replaceRange(el, text, inputType) {
  const start = el.selectionStart;
  const end = el.selectionEnd;
  el.value = el.value.slice(0, start) + text + el.value.slice(end);
  const caret = start + text.length;
  try { el.setSelectionRange(caret, caret); } catch { /* 커서를 못 옮기면 그대로 */ }
  fireInput(el, inputType, text);
}

function insertInto(el, text) {
  if (el.isContentEditable) {
    el.focus({ preventScroll: true });
    if (editableCommand('insertText', text)) return true;
    const selection = window.getSelection();
    if (!selection || !selection.rangeCount) return false;
    const range = selection.getRangeAt(0);
    range.deleteContents();
    const node = document.createTextNode(text);
    range.insertNode(node);
    range.setStartAfter(node);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
    fireInput(el, 'insertFromPaste', text);
    return true;
  }
  if (!hasRange(el)) return false;
  replaceRange(el, text, 'insertFromPaste');
  return true;
}

function removeSelection(el) {
  if (el.isContentEditable) return editableCommand('delete');
  if (!hasRange(el)) return false;
  if (el.selectionStart === el.selectionEnd) return false;
  replaceRange(el, '', 'deleteByCut');
  return true;
}

function selectAllIn(el) {
  if (el.isContentEditable) {
    const range = document.createRange();
    range.selectNodeContents(el);
    const selection = window.getSelection();
    if (!selection) return false;
    selection.removeAllRanges();
    selection.addRange(range);
    return true;
  }
  try {
    el.select();
    return true;
  } catch {
    try {
      el.setSelectionRange(0, el.value.length);
      return true;
    } catch {
      return false;
    }
  }
}

/* ------------------------------ 키 처리 ------------------------------ */

function take(event) {
  event.preventDefault();
  event.stopPropagation();
}

/** 어느 키인가 — 한글 입력 상태에서 글자가 자모로 와도 자리(event.code)로 되짚는다. */
function actionKey(event) {
  const key = String(event.key || '').toLowerCase();
  if (ACTIONS.has(key)) return key;
  if (HANGUL_JAMO.test(String(event.key || ''))) {
    const code = String(event.code || '');
    if (code.startsWith('Key')) return code.slice(3).toLowerCase();
  }
  return '';
}

function onKeyDown(event) {
  if (event.defaultPrevented) return;
  if (event.isComposing || event.keyCode === 229) return;   // 한글 조합 중
  const el = event.target;
  if (!isEditable(el)) return;
  const mod = event.metaKey || (!IS_MAC && event.ctrlKey);
  if (!mod || event.altKey) return;
  const key = actionKey(event);
  if (!key) return;

  if (key === 'a') {
    if (selectAllIn(el)) take(event);
    return;
  }
  if (key === 'z') {
    if (event.shiftKey) {
      take(event);
      redo(el);
    } else {
      take(event);
      undo(el);
    }
    return;
  }
  if (key === 'c') {
    const text = selectedText(el);
    if (!text) return;               // 고른 것이 없으면 기본 동작에 맡긴다
    take(event);
    void writeClipboard(text);
    return;
  }
  if (key === 'x') {
    const text = selectedText(el);
    if (!text) return;
    take(event);
    void writeClipboard(text).then((ok) => {
      if (ok) removeSelection(el);
    });
    return;
  }
  if (key === 'v') {
    if (!el.isContentEditable && !hasRange(el)) return;   // 숫자·날짜 칸은 브라우저에 맡긴다
    take(event);
    void readClipboard().then((text) => {
      if (!text) return;
      // 읽는 사이에 포커스가 떠났으면(창이 닫혔다면) 아무 데도 넣지 않는다.
      if (document.activeElement !== el || !el.isConnected) return;
      insertInto(el, text);
    });
  }
}

/** 패널 화면이 부팅할 때 한 번 부른다. 두 번 불러도 리스너는 하나만 붙는다. */
export function installPanelEditKeys() {
  if (window.__TIP_PANEL_EDIT__) return;
  window.__TIP_PANEL_EDIT__ = true;

  document.addEventListener('keydown', onKeyDown, true);

  // 값이 바뀌기 직전에 그 값을 기준점으로 남긴다 — 첫 글자부터 되돌릴 수 있게.
  document.addEventListener('beforeinput', (event) => {
    if (isEditable(event.target)) syncBaseline(event.target);
  }, true);
  document.addEventListener('focusin', (event) => {
    if (isEditable(event.target)) syncBaseline(event.target);
  }, true);
  document.addEventListener('input', (event) => {
    if (restoring) return;
    if (isEditable(event.target)) record(event.target, event.inputType);
  }, true);
}
