/* TIP · 메뉴 막대 모듈 아이콘 다리 (v1.33.0, Mac 앱 전용)
 *
 * 설정에서 켠 모듈 7종을 상단 메뉴 막대 아이콘으로 붙이고, 그 아이콘의 드롭다운 메뉴에
 * 무엇을 넣을지 정한다. 그리는 일은 Rust(mac/src-tauri/src/menubar.rs)가 하고, 이 파일은
 *  · 아이콘 On/Off 와 메뉴 내용을 `menubar_sync` 로 밀어 주고,
 *  · 메뉴 항목을 눌렀을 때 오는 `tip://menubar` 를 받아 실제 일(복사·열기·타이머·녹음)을 한다.
 *
 * 값을 읽는 곳은 원래 저장소 그대로다 — 클립보드는 Rust, 스니펫·임시 보관함은 localStorage,
 * 타이머는 js/timer-store.js, 캘린더는 EventKit. 새로 저장하는 것은 아이콘 On/Off 뿐이다.
 */

import { listSnippets, snippetPreview } from './snippets.js';
// v1.35.1 — 임시 보관함 요약(메뉴 항목)은 저장소 목록에서 만든다.
import { listShelf as listShelfItems, publishShelfSummary } from './shelf-store.js';
import { timerState, remainingSeconds, startTimer, pauseTimer, resumeTimer, resetTimer, subscribeTimer } from './timer-store.js';
import { snapShortcutLabel } from './feature-settings.js';
import { josa } from './josa.js';
import { SNAP_ACTIONS, SNAP_GROUPS } from './snap-actions.js';

const TAURI = !!(window.__TAURI__ && window.__TAURI__.core);
const ICONS_KEY = 'tip.menubarIcons.v1';
export const SHELF_SUMMARY_KEY = 'tip.shelf.summary.v1';
const MEMO_KEY = 'tip.quickMemo.v1';

/** 설정 화면에 그대로 쓰는 목록 — 순서가 메뉴 막대에 붙는 순서다. */
export const MENUBAR_MODULES = [
  { id: 'window-snap', label: '화면 분할', hint: '분할 배치 목록과 단축키 힌트. 누르면 앞 창이 바로 옮겨집니다' },
  { id: 'system-monitor', label: '시스템 모니터', hint: '고른 지표(CPU·RAM·SSD·배터리·네트워크)를 아이콘 옆에 표시합니다' },
  { id: 'calendar', label: '캘린더', hint: '오늘·예정 일정 요약. 누르면 노치 캘린더가 열립니다' },
  { id: 'clipboard-history', label: '클립보드', hint: '최근 복사한 항목 12개. 누르면 그 값이 클립보드로' },
  { id: 'snippets', label: '스니펫', hint: '저장한 문구. 누르면 바로 복사됩니다' },
  { id: 'timer', label: '타이머', hint: '아이콘 옆에 남은 시간이 1초마다 줄어듭니다' },
  { id: 'voice-recorder', label: '녹음', hint: '녹음 중에는 REC 가 붙습니다. 누르면 바로 시작·중지' },
  { id: 'shelf', label: '임시 보관함', hint: '빠른 메모와 보관한 파일 목록' },
];

/** v1.34.0 — 시스템 모니터가 메뉴 막대에 표시할 지표 5종. */
export const MONITOR_ITEMS = [
  { id: 'cpu', label: 'CPU', hint: '프로세서 사용률 %' },
  { id: 'ram', label: 'RAM', hint: '메모리 사용률 %' },
  { id: 'disk', label: 'SSD', hint: '저장 공간 사용률 %' },
  { id: 'battery', label: '배터리', hint: '잔량 % (충전 중이면 ⚡)' },
  { id: 'net', label: '네트워크', hint: '초당 내려받기·올리기 속도' },
];

const MONITOR_KEY = 'tip.monitorBar.v1';

const DEFAULTS = Object.fromEntries(MENUBAR_MODULES.map((item) => [item.id, false]));

export function getMenubarIcons() {
  let saved = {};
  try {
    const parsed = JSON.parse(localStorage.getItem(ICONS_KEY) || 'null');
    if (parsed && typeof parsed === 'object') saved = parsed;
  } catch { saved = {}; }
  const next = {};
  MENUBAR_MODULES.forEach(({ id }) => {
    next[id] = typeof saved[id] === 'boolean' ? saved[id] : DEFAULTS[id];
  });
  return next;
}

export function setMenubarIcon(id, on) {
  const next = { ...getMenubarIcons(), [id]: !!on };
  try {
    localStorage.setItem(ICONS_KEY, JSON.stringify(next));
  } catch { /* 저장하지 못하면 이번에만 */ }
  return next;
}

/** 켜 둔 아이콘 개수 — 설정 요약 문구에 쓴다. */
export function menubarIconCount() {
  return Object.values(getMenubarIcons()).filter(Boolean).length;
}

/* ------------------------- 시스템 모니터 메뉴 막대 (v1.34.0) ------------------------- */

/** 메뉴 막대에 표시할 시스템 모니터 지표 — id → true/false. 기본은 모두 꺼짐. */
export function getMonitorBar() {
  let saved = {};
  try {
    const parsed = JSON.parse(localStorage.getItem(MONITOR_KEY) || 'null');
    if (parsed && typeof parsed === 'object') saved = parsed;
  } catch { saved = {}; }
  const next = {};
  MONITOR_ITEMS.forEach(({ id }) => {
    next[id] = typeof saved[id] === 'boolean' ? saved[id] : false;
  });
  return next;
}

/** 켜 둔 지표 id 목록 — Rust 로 보낼 값. */
export function monitorBarItems() {
  const state = getMonitorBar();
  return MONITOR_ITEMS.filter((item) => state[item.id]).map((item) => item.id);
}

/** 값을 저장하고 Rust 에 바로 밀어 아이콘 옆 글자를 바꿔 준다(재시작 없음). */
export function setMonitorBar(next) {
  const merged = { ...getMonitorBar() };
  MONITOR_ITEMS.forEach(({ id }) => {
    if (next && typeof next[id] === 'boolean') merged[id] = next[id];
  });
  try {
    localStorage.setItem(MONITOR_KEY, JSON.stringify(merged));
  } catch { /* 저장하지 못하면 이번에만 */ }
  pushMonitorBar();
  return merged;
}

/** 지금 켜 둔 지표를 Rust(mac/src-tauri/src/menubar.rs)에 알린다. */
export function pushMonitorBar() {
  if (!TAURI) return;
  window.__TAURI__.core.invoke('monitor_bar', { items: monitorBarItems() }).catch(() => {});
}

/* ------------------------------ 메뉴 만들기 ------------------------------ */

function clip(text, limit) {
  const line = String(text || '').replace(/\s+/g, ' ').trim();
  return line.length > limit ? `${line.slice(0, limit - 1)}…` : line;
}

function timeLabel(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/** 화면 분할 — 23가지 배치를 묶음별로. 힌트는 지금 설정의 단축키. */
function snapMenu() {
  const entries = [];
  SNAP_GROUPS.forEach((group, index) => {
    const items = SNAP_ACTIONS.filter((action) => action.group === group.id);
    if (!items.length) return;
    if (index > 0) entries.push({ separator: true });
    items.forEach((action) => {
      entries.push({
        id: action.id,
        label: action.label,
        hint: snapShortcutLabel(action.id),
      });
    });
  });
  entries.push({ separator: true });
  entries.push({ id: 'settings', label: '단축키 설정…' });
  return entries;
}

function monitorMenu() {
  const state = getMonitorBar();
  const entries = MONITOR_ITEMS.map((item) => ({
    id: `bar:${item.id}`,
    label: item.label,
    checked: state[item.id] === true,
  }));
  entries.push({ separator: true });
  entries.push({ id: 'open', label: '시스템 모니터 열기' });
  return entries;
}

let calendarCache = { at: 0, entries: [] };

async function calendarMenu(force) {
  const invoke = window.__TAURI__.core.invoke;
  const now = Date.now();
  if (!force && now - calendarCache.at < 60_000 && calendarCache.entries.length) {
    return calendarCache.entries;
  }
  try {
    const events = await invoke('calendar_today');
    const list = Array.isArray(events) ? events : [];
    const entries = list.slice(0, 6).map((event, index) => ({
      id: `event:${index}`,
      label: `${event.all_day ? '종일' : timeLabel(event.start)}  ${clip(event.title, 30)}`,
      disabled: true,
    }));
    if (!entries.length) entries.push({ id: 'none', label: '오늘 일정이 없습니다', disabled: true });
    const upcoming = list.length > 6 ? [{ id: 'more', label: `외 ${list.length - 6}개 더`, disabled: true }] : [];
    entries.push({ separator: true });
    entries.push(...upcoming);
    entries.push({ id: 'open', label: '캘린더 열기' });
    calendarCache = { at: now, entries };
    return entries;
  } catch (error) {
    return [
      { id: 'none', label: '일정을 불러오지 못했습니다', disabled: true },
      { separator: true },
      { id: 'open', label: '캘린더 열기' },
    ];
  }
}

async function clipboardMenu() {
  const invoke = window.__TAURI__.core.invoke;
  try {
    const items = await invoke('clipboard_list');
    const list = (Array.isArray(items) ? items : []).slice(0, 12);
    const entries = list.map((item) => ({
      id: `copy:${item.id}`,
      label: item.kind === 'image'
        ? `🖼 이미지 ${item.w || 0}×${item.h || 0}`
        : clip(item.text, 40),
    }));
    if (!entries.length) entries.push({ id: 'none', label: '복사한 항목이 없습니다', disabled: true });
    entries.push({ separator: true });
    entries.push({ id: 'open', label: '전체 보기' });
    return entries;
  } catch {
    return [
      { id: 'none', label: '클립보드를 읽지 못했습니다', disabled: true },
      { separator: true },
      { id: 'open', label: '전체 보기' },
    ];
  }
}

function snippetsMenu() {
  const snippets = listSnippets().slice(0, 12);
  const entries = snippets.map((snippet) => ({
    id: `copy:${snippet.id}`,
    label: snippet.alias ? `${clip(snippet.alias, 12)} · ${clip(snippetPreview(snippet), 26)}` : clip(snippetPreview(snippet), 34),
  }));
  if (!entries.length) entries.push({ id: 'none', label: '저장한 스니펫이 없습니다', disabled: true });
  entries.push({ separator: true });
  entries.push({ id: 'open', label: '스니펫 관리' });
  return entries;
}

function shelfMenu() {
  const entries = [];
  let memo = '';
  try { memo = localStorage.getItem(MEMO_KEY) || ''; } catch { memo = ''; }
  if (memo.trim()) entries.push({ id: 'copy-memo', label: `📝 ${clip(memo, 34)}` });

  let files = [];
  try {
    const parsed = JSON.parse(localStorage.getItem(SHELF_SUMMARY_KEY) || 'null');
    if (Array.isArray(parsed)) files = parsed;
  } catch { files = []; }
  files.slice(0, 7).forEach((file, index) => {
    entries.push({ id: `open-file:${index}`, label: `📄 ${clip(file && file.name, 30)}` });
  });

  if (!entries.length) entries.push({ id: 'none', label: '보관함이 비어 있습니다', disabled: true });
  entries.push({ separator: true });
  entries.push({ id: 'open', label: '임시 보관함 열기' });
  return entries;
}

function timerMenu() {
  const state = timerState();
  const running = state.status === 'running';
  const paused = state.status === 'paused';
  const entries = [];
  if (running) entries.push({ id: 'pause', label: '일시정지', checked: true });
  else if (paused) entries.push({ id: 'resume', label: '이어서 시작' });
  else entries.push({ id: 'start:300', label: '5분 시작' });
  entries.push({ id: 'reset', label: '초기화' });
  entries.push({ separator: true });
  [5, 15, 25].forEach((minutes) => {
    entries.push({ id: `start:${minutes * 60}`, label: `${minutes}분` });
  });
  entries.push({ separator: true });
  entries.push({ id: 'open', label: '타이머 열기' });
  return entries;
}

function voiceMenu(mode) {
  // v1.34.0 — 녹음 중인 **모드**에 ✓를 붙인다. 예전에는 불리언만 받아 늘 '일반 녹음'에 붙었다.
  const current = recording ? (mode || 'normal') : '';
  return [
    { id: 'toggle:normal', label: '일반 녹음 시작 / 중지', checked: current === 'normal' },
    { id: 'toggle:inperson', label: '대면 회의 녹음 시작 / 중지', checked: current === 'inperson' },
    { id: 'toggle:online', label: '화상 회의 녹음 시작 / 중지', checked: current === 'online' },
    { separator: true },
    { id: 'open', label: '녹음 목록 열기' },
  ];
}

/* ------------------------------ 상태 밀어 주기 ------------------------------ */

let pushTimer = null;
let lastPushAt = 0;
let recording = false;
/** 지금 녹음 중인 모드 — normal | inperson | online (v1.34.0). */
let voiceMode = 'normal';

/** Rust 가 주는 상태에서 모드를 읽는다 — 메뉴 ✓가 정확히 그 항목에 붙게. */
function voiceModeOf(state) {
  const mode = state && state.mode;
  return mode === 'inperson' || mode === 'online' ? mode : 'normal';
}

function schedulePush(delay = 400) {
  if (!TAURI) return;
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => { pushTimer = null; refreshMenubar(); }, delay);
}

async function buildState() {
  const invoke = window.__TAURI__.core.invoke;
  const icons = getMenubarIcons();
  const menus = [];
  const on = (id) => icons[id] === true;

  if (on('window-snap')) menus.push({ module: 'window-snap', entries: snapMenu() });
  if (on('system-monitor')) menus.push({ module: 'system-monitor', entries: monitorMenu() });
  if (on('calendar')) menus.push({ module: 'calendar', entries: await calendarMenu(false) });
  if (on('clipboard-history')) menus.push({ module: 'clipboard-history', entries: await clipboardMenu() });
  if (on('snippets')) menus.push({ module: 'snippets', entries: snippetsMenu() });
  if (on('timer')) menus.push({ module: 'timer', entries: timerMenu() });
  if (on('voice-recorder')) menus.push({ module: 'voice-recorder', entries: voiceMenu(voiceMode) });
  if (on('shelf')) menus.push({ module: 'shelf', entries: shelfMenu() });

  return {
    icons: MENUBAR_MODULES.filter((item) => on(item.id)).map((item) => item.id),
    menus,
    snap_tooltip: 'TIP · 창 분할',
  };
}

let pushing = false;
let pushAgain = false;

/** 지금 값으로 아이콘과 메뉴를 다시 그린다 — 재시작 없이 바로 반영된다. */
export async function refreshMenubar() {
  if (!TAURI) return [];
  if (pushing) { pushAgain = true; return []; }
  pushing = true;
  lastPushAt = Date.now();
  try {
    const state = await buildState();
    const failures = await window.__TAURI__.core.invoke('menubar_sync', { state });
    return Array.isArray(failures) ? failures : [];
  } catch (error) {
    console.warn('[TIP] 메뉴 막대를 그리지 못했습니다', error);
    return [];
  } finally {
    pushing = false;
    if (pushAgain) {
      pushAgain = false;
      schedulePush(60);
    }
    // v1.34.0 — 시스템 모니터 아이콘을 켜거나 끌 때 아이콘 옆 글자도 함께 맞춘다.
    pushMonitorBar();
  }
}

/** 타이머 남은 시간을 Rust 에 알린다 — 아이콘 옆 글자는 Rust 가 1초마다 줄여 쓴다. */
export function pushTimerState() {
  if (!TAURI) return;
  const state = timerState();
  const remaining = remainingSeconds(state);
  window.__TAURI__.core.invoke('menubar_timer', {
    status: state.status,
    endsAt: state.endsAt || 0,
    remaining: Number.isFinite(remaining) ? remaining : 0,
  }).catch(() => {});
}

/* ------------------------------ 누른 뒤 할 일 ------------------------------ */

async function openTool(id, title) {
  try {
    await window.__TAURI__.core.invoke('open_tool', { id, title });
  } catch (error) {
    console.warn('[TIP] 모듈을 열지 못했습니다', error);
  }
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function makeHandler(ctx) {
  const invoke = window.__TAURI__.core.invoke;
  const toast = (ctx && ctx.toast) || (() => {});

  return async function handleMenuAction(module, action) {
    if (module === 'window-snap') {
      // 배치 실행은 Rust 가 직접 한다 — 여기로 오는 것은 설정 열기뿐이다.
      if (action === 'settings' && ctx && ctx.openSettings) ctx.openSettings('window-snap');
      return;
    }

    if (module === 'system-monitor') {
      if (action === 'open') { await openTool('system-monitor', '시스템 모니터'); return; }
      if (action.startsWith('bar:')) {
        const id = action.slice(4);
        const next = { ...getMonitorBar(), [id]: !(getMonitorBar()[id] === true) };
        setMonitorBar(next);
        const item = MONITOR_ITEMS.find((entry) => entry.id === id);
        if (item) toast(next[id] ? `메뉴 막대에 ${item.label}${josa(item.label, 'eul')} 표시합니다` : `메뉴 막대에서 ${item.label}${josa(item.label, 'eul')} 뺐습니다`);
        schedulePush(150);
      }
      return;
    }

    if (module === 'calendar') {
      if (action === 'open') {
        try {
          await invoke('notch_expand');
        } catch (error) {
          console.warn('[TIP] 노치를 열지 못했습니다', error);
        }
      }
      return;
    }

    if (module === 'clipboard-history') {
      if (action === 'open') { await invoke('open_clipboard').catch(() => {}); return; }
      if (action.startsWith('copy:')) {
        try {
          await invoke('clipboard_copy', { id: action.slice(5) });
          toast('클립보드에 복사했습니다');
        } catch (error) {
          toast('복사하지 못했습니다');
        }
      }
      return;
    }

    if (module === 'snippets') {
      if (action === 'open') { await openTool('snippets', '스니펫'); return; }
      if (action.startsWith('copy:')) {
        const snippet = listSnippets().find((item) => item.id === action.slice(5));
        if (!snippet) return;
        if (await copyText(snippet.body || snippet.text || '')) toast('스니펫을 복사했습니다');
        else toast('복사하지 못했습니다');
      }
      return;
    }

    if (module === 'timer') {
      if (action === 'open') { await openTool('timer', '타이머'); return; }
      if (action.startsWith('start:')) {
        const seconds = Number(action.slice(6));
        if (startTimer(seconds)) toast(`${Math.round(seconds / 60)}분 타이머를 시작했습니다`);
      } else if (action === 'pause') {
        if (pauseTimer()) toast('타이머를 멈췄습니다');
      } else if (action === 'resume') {
        if (resumeTimer()) toast('타이머를 이어 갑니다');
      } else if (action === 'reset') {
        resetTimer();
        toast('타이머를 초기화했습니다');
      }
      pushTimerState();
      schedulePush(200);
      return;
    }

    if (module === 'voice-recorder') {
      if (action === 'open') { await openTool('voice-recorder', '음성 녹음'); return; }
      if (action.startsWith('toggle:')) {
        const mode = action.slice(7);
        try {
          const state = await invoke('voice_toggle', { mode });
          // v1.33.1 — Rust VoiceState 는 status 로 보낸다(voice.js 와 같은 필드). phase 를 읽어
          //  체크(✓)가 늘 꺼져 있던 문제.
          // v1.34.0 — 어느 모드로 녹음 중인지(mode)도 읽어 그 항목에만 ✓를 붙인다.
          recording = !!(state && state.status && state.status !== 'idle');
          voiceMode = voiceModeOf(state);
          await invoke('menubar_refresh').catch(() => {});
          schedulePush(200);
        } catch (error) {
          toast('녹음을 시작하지 못했습니다');
        }
      }
      return;
    }

    if (module === 'shelf') {
      if (action === 'open' || action.startsWith('open-file:')) {
        try {
          await invoke('notch_expand');
        } catch (error) {
          console.warn('[TIP] 보관함을 열지 못했습니다', error);
        }
        return;
      }
      if (action === 'copy-memo') {
        let memo = '';
        try { memo = localStorage.getItem(MEMO_KEY) || ''; } catch { memo = ''; }
        if (await copyText(memo)) toast('빠른 메모를 복사했습니다');
        else toast('복사하지 못했습니다');
      }
    }
  };
}

/* ------------------------------ 시작 ------------------------------ */

let started = false;

/** 앱이 켜질 때 한 번 — 저장값을 Rust 에 밀고, 메뉴에서 오는 신호를 듣는다. */
export function startMenubar(ctx) {
  if (!TAURI || started) return;
  started = true;
  const handleMenuAction = makeHandler(ctx || {});
  const tauri = window.__TAURI__;

  if (tauri.event && typeof tauri.event.listen === 'function') {
    tauri.event.listen('tip://menubar', (event) => {
      const payload = event && event.payload;
      if (!payload || !payload.module) return;
      handleMenuAction(payload.module, payload.action || '').catch((error) => {
        console.warn('[TIP] 메뉴 막대 항목을 처리하지 못했습니다', error);
      });
    }).catch(() => {});

    // v1.35.0 — 팝오버의 [아이콘 숨기기]: 저장값을 내리고 아이콘·메뉴를 다시 그린다.
    tauri.event.listen('tip://menubar-icon-hidden', (event) => {
      const module = event && event.payload && event.payload.module;
      if (module) setMenubarIcon(module, false);
      refreshMenubar();
    }).catch(() => {});

    // 클립보드·보관함이 바뀌면 그 아이콘 메뉴만 새로 그린다.
    tauri.event.listen('tip://clipboard-changed', () => schedulePush(700)).catch(() => {});
    tauri.event.listen('tip://shelf-changed', () => schedulePush(300)).catch(() => {});
    tauri.event.listen('tip://voice-state', (event) => {
      const payload = event && event.payload;
      const status = payload && payload.status;
      const next = !!(status && status !== 'idle');
      const nextMode = voiceModeOf(payload);
      if (next !== recording || nextMode !== voiceMode) {
        recording = next;
        voiceMode = nextMode;
        schedulePush(150);
      }
    }).catch(() => {});
  }

  // 스니펫·메모 편집은 같은 창 안에서 일어나므로 storage 이벤트가 없다 — 주기적으로 확인한다.
  let lastSnippets = '';
  let lastShelf = '';
  setInterval(() => {
    let snippets = '';
    let shelf = '';
    try { snippets = localStorage.getItem('tip.snippets.v1') || ''; } catch { snippets = ''; }
    try { shelf = `${localStorage.getItem(MEMO_KEY) || ''}|${localStorage.getItem(SHELF_SUMMARY_KEY) || ''}`; } catch { shelf = ''; }
    if (snippets !== lastSnippets || shelf !== lastShelf) {
      lastSnippets = snippets;
      lastShelf = shelf;
      schedulePush(200);
    }
  }, 3000);

  // 캘린더는 10분마다, 타이머는 값이 바뀔 때마다.
  setInterval(() => {
    calendarCache = { at: 0, entries: [] };
    if (getMenubarIcons().calendar) schedulePush(100);
  }, 600_000);

  subscribeTimer(() => {
    pushTimerState();
    if (getMenubarIcons().timer) schedulePush(300);
  });

  // 녹음 상태는 Rust 가 1초마다 아이콘 글자를 맞춘다. 메뉴의 체크 표시만 가끔 맞춰 둔다.
  window.__TAURI__.core.invoke('voice_status')
    .then((state) => {
      recording = !!(state && state.status && state.status !== 'idle');
      voiceMode = voiceModeOf(state);
    })
    .catch(() => {});

  refreshMenubar();
  pushTimerState();
  pushMonitorBar();
  // v1.35.1 — 메뉴의 보관함 항목이 노치를 한 번도 열지 않아도 맞게: 목록을 읽어 요약을 남긴다.
  listShelfItems().then((items) => publishShelfSummary(items)).catch(() => {});
  window.addEventListener('beforeunload', () => { lastPushAt = 0; });
}

/** 설정 화면에서 아이콘을 켜고 끌 때 — 저장하고 바로 반영한다. */
export async function applyMenubarIcon(id, on) {
  const next = setMenubarIcon(id, on);
  schedulePush(0);
  return next;
}
