/* TIP · 메뉴 막대 팝오버 (v1.35.0, Mac 앱 전용)
 *
 * 상단 메뉴 막대의 모듈 아이콘 7종을 누르면 그 아이콘 바로 아래에 뜨는 전용 패널의 화면.
 * 한 창(menubar.html)을 7가지 화면이 나눠 쓰고, Rust 가 `tip://popover-show` 로 어느 모듈인지 알린다.
 *
 *   · Rust(mac/src-tauri/src/menubar.rs) — 창 만들기·아이콘 아래 배치·바깥 클릭에 숨기기·아이콘 숨기기.
 *   · 이 파일 — 화면 그리기와, 이미 있는 값(EventKit·시스템 지표·클립보드·스니펫·타이머·녹음·보관함) 읽기.
 *   · 새로 저장하는 것은 없다. 아이콘 On/Off 는 js/menubar.js 와 같은 localStorage 열쇠를 쓴다.
 */

import { el, escapeHtml, formatBytes } from './ui.js';
import { josa } from './josa.js';
// v1.36.2 — 팝오버 입력칸의 ⌘A·⌘C·⌘V·⌘X·⌘Z 를 웹뷰 안에서 직접 처리한다.
import { installPanelEditKeys } from './panel-edit.js';
import { listSnippets, snippetPreview } from './snippets.js';
import {
  timerState, remainingSeconds, formatClock, startTimer, pauseTimer, resumeTimer, resetTimer,
  subscribeTimer, TIMER_PRESETS,
} from './timer-store.js';
import {
  getMonitorBar, setMonitorBar, MONITOR_ITEMS, setMenubarIcon,
} from './menubar.js';
// v1.35.1 — 임시 보관함은 Rust 저장소가 주인이다(노치·팝오버·반원이 같은 목록).
import {
  addShelfPaths, clearShelf, copyShelf, listShelf, openShelf, pickShelfFiles,
  publishShelfSummary, readShelfText, removeShelf, revealShelf, shelfAssetUrl, subscribeShelf,
} from './shelf-store.js';

const TAURI = !!(window.__TAURI__ && window.__TAURI__.core);
const CORE = TAURI ? window.__TAURI__.core : null;
const EVENT = TAURI && window.__TAURI__.event ? window.__TAURI__.event : null;

function invoke(command, args) {
  if (!CORE) return Promise.reject(new Error('Mac 앱에서만 됩니다'));
  return CORE.invoke(command, args || {});
}

function listen(name, handler) {
  if (!EVENT || typeof EVENT.listen !== 'function') return () => {};
  let off = null;
  Promise.resolve(EVENT.listen(name, handler)).then((fn) => { off = fn; }).catch(() => {});
  return () => { try { if (typeof off === 'function') off(); } catch { /* 이미 정리됨 */ } };
}

function emit(name, payload) {
  if (!EVENT || typeof EVENT.emit !== 'function') return;
  Promise.resolve(EVENT.emit(name, payload)).catch(() => {});
}

/* ------------------------------ 공통 ------------------------------ */

const META = {
  calendar: { title: '캘린더', mount: mountCalendar },
  'system-monitor': { title: '시스템 모니터', mount: mountMonitor },
  'clipboard-history': { title: '클립보드', mount: mountClipboard },
  snippets: { title: '스니펫', mount: mountSnippets },
  timer: { title: '타이머', mount: mountTimer },
  'voice-recorder': { title: '녹음', mount: mountRecorder },
  shelf: { title: '임시 보관함', mount: mountShelf },
};

const root = document.getElementById('mb-pop');
const viewEl = document.getElementById('mb-view');
const titleEl = document.getElementById('mb-title');
const liveEl = document.getElementById('mb-live');
const statusEl = document.getElementById('mb-status');
const hideBtn = document.getElementById('mb-hide');
const closeBtn = document.getElementById('mb-close');

let current = null;
let cleanup = null;
let statusTimer = 0;

function setLive(text) {
  liveEl.textContent = text || '';
}

function setStatus(text, ms = 2400) {
  statusEl.textContent = text || '';
  clearTimeout(statusTimer);
  if (text) statusTimer = setTimeout(() => { statusEl.textContent = ''; }, ms);
}

async function closePopover() {
  try { await invoke('hide_menubar_popover'); } catch { /* 무시 */ }
}

/** [아이콘 숨기기] — 저장하고, Rust 가 그 아이콘을 즉시 빼고 팝오버를 닫는다. */
async function hideIcon() {
  if (!current) return;
  setMenubarIcon(current, false);
  setStatus('아이콘을 숨겼습니다');
  try {
    await invoke('menubar_hide_icon', { module: current });
  } catch (error) {
    console.error('[TIP popover] 아이콘 숨기기', error);
    setStatus('아이콘을 숨기지 못했습니다');
  }
}

async function open(module) {
  if (!META[module]) module = 'calendar';
  if (cleanup) {
    try { cleanup(); } catch { /* 정리 실패는 무시 */ }
    cleanup = null;
  }
  current = module;
  root.dataset.module = module;
  titleEl.textContent = META[module].title;
  document.title = `TIP · ${META[module].title}`;
  viewEl.innerHTML = '';
  viewEl.scrollTop = 0;
  setLive('');
  statusEl.textContent = '';
  try {
    cleanup = (await META[module].mount(viewEl)) || null;
  } catch (error) {
    console.error('[TIP popover]', module, error);
    viewEl.append(el('p', { class: 'mb-empty mb-error', text: '화면을 열지 못했습니다' }));
  }
}

/* ------------------------------ 캘린더 ------------------------------ */

const CAL_SELECTED_KEY = 'tip.calendar.selectedIds.v1';
const CAL_DOW = ['일', '월', '화', '수', '목', '금', '토'];
const CAL_FALLBACK = '#2E5E4E';

const pad2 = (value) => String(value).padStart(2, '0');

function midnight(value) {
  const date = new Date(value);
  date.setHours(0, 0, 0, 0);
  return date;
}

function addDays(value, days) {
  const date = new Date(value);
  date.setDate(date.getDate() + days);
  return date;
}

function dayKey(value) {
  const date = new Date(value);
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function weekStart(value) {
  const date = midnight(value);
  date.setDate(date.getDate() - date.getDay());
  return date;
}

function clockOf(ms) {
  const date = new Date(ms);
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

function safeColor(value) {
  return /^#[0-9A-Fa-f]{6}$/.test(String(value || '')) ? String(value) : CAL_FALLBACK;
}

function storedCalendarIds() {
  try {
    const raw = localStorage.getItem(CAL_SELECTED_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : null;
  } catch {
    return null;
  }
}

async function mountCalendar(host) {
  const state = {
    mode: 'month',
    selected: midnight(new Date()),
    events: [],
    loading: false,
    error: '',
    form: false,
    saving: false,
    req: 0,
  };

  const wrap = el('div', { class: 'mb-section mb-cal' });
  host.append(wrap);

  function range() {
    const selected = state.selected;
    // v1.37.1 — 선택한 날이 비면 다음 +1일~+7일 일정을 보여 주므로 그만큼은 늘 읽는다.
    const upcomingEnd = addDays(midnight(selected), 8);
    if (state.mode === 'month') {
      const first = new Date(selected.getFullYear(), selected.getMonth(), 1);
      const start = weekStart(first);
      const gridEnd = addDays(start, 42);
      // 월말을 골라도 다음 7일이 끊기지 않게 격자 끝과 견준다.
      return [start, gridEnd.getTime() > upcomingEnd.getTime() ? gridEnd : upcomingEnd];
    }
    if (state.mode === 'week') {
      const start = weekStart(selected);
      return [start, addDays(start, 7)];
    }
    return [midnight(selected), upcomingEnd];
  }

  function normalize(event) {
    if (!event) return null;
    const start = Number(event.start);
    if (!Number.isFinite(start)) return null;
    const end = Number(event.end);
    return {
      title: String(event.title || '(제목 없음)'),
      start,
      end: Number.isFinite(end) && end >= start ? end : start,
      allDay: !!event.allDay,
      calendar: String(event.calendar || ''),
      color: safeColor(event.color),
    };
  }

  function eventsOn(date) {
    const from = midnight(date).getTime();
    const to = addDays(midnight(date), 1).getTime();
    return state.events
      .filter((event) => event.start < to && Math.max(event.end, event.start + 1) > from)
      .sort((a, b) => (Number(b.allDay) - Number(a.allDay)) || (a.start - b.start));
  }

  function byDay() {
    const map = new Map();
    state.events.forEach((event) => {
      let cursor = midnight(event.start);
      const last = midnight(Math.max(event.start, event.end - 1));
      let guard = 0;
      while (cursor.getTime() <= last.getTime() && guard < 62) {
        const key = dayKey(cursor);
        if (!map.has(key)) map.set(key, []);
        map.get(key).push(event);
        cursor = addDays(cursor, 1);
        guard += 1;
      }
    });
    return map;
  }

  /** 선택한 날 다음 +1일~+7일 사이 일정을 날짜별로 묶는다. (v1.37.1) */
  function upcomingDays() {
    const base = midnight(state.selected);
    const groups = [];
    for (let offset = 1; offset <= 7; offset += 1) {
      const date = addDays(base, offset);
      const events = eventsOn(date);
      if (events.length) groups.push({ date, events });
    }
    return groups;
  }

  /** 선택한 날이 비었을 때 보여 주는 '다음 7일 예정 일정' 묶음. */
  function upcomingBox() {
    const box = el('div', { class: 'mb-upcoming' });
    const groups = upcomingDays();
    if (!groups.length) {
      box.append(el('p', { class: 'mb-empty', text: '앞으로 7일간 예정된 일정이 없습니다' }));
      return box;
    }
    box.append(el('p', { class: 'mb-upcoming-title', text: '다음 7일 예정 일정' }));
    groups.forEach(({ date, events }) => {
      const group = el('section', { class: 'mb-week-group' });
      group.append(el('h2', { class: 'mb-week-day', text: `${date.getMonth() + 1}월 ${date.getDate()}일 ${CAL_DOW[date.getDay()]}` }));
      const rows = el('ul', { class: 'mb-week-list' });
      events.forEach((event) => rows.append(eventRow(event)));
      group.append(rows);
      box.append(group);
    });
    return box;
  }

  /** 주 보기 — 이번 주 일정을 요일별 그룹(날짜 헤더 + 색상 바 + 시간 + 제목 + 캘린더)으로. */
  function eventRow(event) {
    const bar = el('span', { class: 'mb-event-bar' });
    bar.style.background = event.color;
    const time = event.allDay ? '종일' : `${clockOf(event.start)} – ${clockOf(event.end)}`;
    return el('li', { class: 'mb-event' }, [
      bar,
      el('span', { class: 'mb-event-time', text: time }),
      el('span', { class: 'mb-event-text' }, [
        el('b', { text: event.title }),
        el('span', { text: event.calendar || '' }),
      ]),
    ]);
  }

  function weekGroups() {
    const box = el('div', { class: 'mb-week-groups' });
    if (state.error) {
      box.append(el('p', { class: 'mb-empty mb-error', text: state.error }));
      return box;
    }
    const start = weekStart(state.selected);
    const map = byDay();
    const selectedKey = dayKey(state.selected);
    let count = 0;
    for (let index = 0; index < 7; index += 1) {
      const date = addDays(start, index);
      const key = dayKey(date);
      const events = (map.get(key) || [])
        .slice()
        .sort((a, b) => (Number(b.allDay) - Number(a.allDay)) || (a.start - b.start));
      if (!events.length) continue;
      count += events.length;
      const group = el('section', { class: `mb-week-group${key === selectedKey ? ' is-focus' : ''}` });
      group.dataset.weekDay = key;
      group.append(el('h2', { class: 'mb-week-day', text: `${date.getMonth() + 1}월 ${date.getDate()}일 ${CAL_DOW[date.getDay()]}` }));
      const rows = el('ul', { class: 'mb-week-list' });
      events.forEach((event) => rows.append(eventRow(event)));
      group.append(rows);
      box.append(group);
    }
    if (!count) {
      box.append(el('p', {
        class: 'mb-empty',
        text: state.loading ? '일정을 불러오는 중…' : '이번 주에는 일정이 없습니다',
      }));
    }
    return box;
  }

  function title() {
    const selected = state.selected;
    if (state.mode === 'month') return `${selected.getFullYear()}년 ${selected.getMonth() + 1}월`;
    if (state.mode === 'week') {
      const start = weekStart(selected);
      const end = addDays(start, 6);
      return start.getMonth() === end.getMonth()
        ? `${start.getMonth() + 1}월 ${start.getDate()}–${end.getDate()}일`
        : `${start.getMonth() + 1}월 ${start.getDate()}일–${end.getMonth() + 1}월 ${end.getDate()}일`;
    }
    return `${selected.getMonth() + 1}월 ${selected.getDate()}일 (${CAL_DOW[selected.getDay()]})`;
  }

  function shift(direction) {
    const selected = state.selected;
    if (state.mode === 'month') {
      state.selected = new Date(selected.getFullYear(), selected.getMonth() + direction, 1);
    } else if (state.mode === 'week') {
      state.selected = addDays(selected, 7 * direction);
    } else {
      state.selected = addDays(selected, direction);
    }
    load();
  }

  async function load() {
    const request = ++state.req;
    state.loading = true;
    state.error = '';
    render();
    if (!TAURI) {
      state.loading = false;
      state.error = '캘린더는 Mac 앱에서 열립니다';
      render();
      return;
    }
    try {
      const [start, end] = range();
      const ids = storedCalendarIds();
      const events = await invoke('calendar_events', {
        startMs: start.getTime(),
        endMs: end.getTime(),
        calendarIds: ids === null ? null : ids,
      });
      if (request !== state.req) return;
      state.events = (Array.isArray(events) ? events : []).map(normalize).filter(Boolean);
    } catch (error) {
      if (request !== state.req) return;
      state.events = [];
      state.error = String((error && error.message) || error || '캘린더를 읽지 못했습니다');
    } finally {
      if (request === state.req) {
        state.loading = false;
        render();
      }
    }
  }

  function segment() {
    const seg = el('div', { class: 'mb-seg', role: 'tablist', 'aria-label': '캘린더 보기' });
    [['day', '일'], ['week', '주'], ['month', '월']].forEach(([id, label]) => {
      const on = state.mode === id;
      const button = el('button', {
        class: on ? 'is-on' : '',
        type: 'button',
        role: 'tab',
        'aria-selected': on ? 'true' : 'false',
        text: label,
      });
      button.addEventListener('click', () => {
        if (state.mode === id) return;
        state.mode = id;
        load();
      });
      seg.append(button);
    });
    return seg;
  }

  function grid() {
    if (state.mode === 'day') return null;
    const selectedKey = dayKey(state.selected);
    const todayKey = dayKey(new Date());
    const map = byDay();
    const box = el('div', { class: state.mode === 'month' ? 'mb-cal-grid' : 'mb-week' });
    if (state.mode === 'month') {
      CAL_DOW.forEach((label) => box.append(el('span', { class: 'mb-dow', text: label })));
      const start = weekStart(new Date(state.selected.getFullYear(), state.selected.getMonth(), 1));
      for (let index = 0; index < 42; index += 1) {
        const date = addDays(start, index);
        const key = dayKey(date);
        const dotted = (map.get(key) || []).slice(0, 3);
        const classes = ['mb-day'];
        if (date.getMonth() !== state.selected.getMonth()) classes.push('is-out');
        if (key === todayKey) classes.push('is-today');
        if (key === selectedKey) classes.push('is-sel');
        const cell = el('button', {
          class: classes.join(' '),
          type: 'button',
          'aria-label': `${date.getMonth() + 1}월 ${date.getDate()}일${dotted.length ? `, 일정 ${dotted.length}개` : ''}`,
        }, [
          el('span', { text: String(date.getDate()) }),
          el('span', { class: 'mb-dots', 'aria-hidden': 'true' }, dotted.map((event) => {
            const dot = el('span', { class: 'mb-dotmark' });
            dot.style.background = event.color;
            return dot;
          })),
        ]);
        cell.addEventListener('click', () => {
          state.selected = midnight(date);
          load();
        });
        box.append(cell);
      }
      return box;
    }
    const start = weekStart(state.selected);
    for (let index = 0; index < 7; index += 1) {
      const date = addDays(start, index);
      const key = dayKey(date);
      const dotted = (map.get(key) || []).slice(0, 3);
      const classes = ['mb-day'];
      if (key === todayKey) classes.push('is-today');
      if (key === selectedKey) classes.push('is-sel');
      const cell = el('button', {
        class: classes.join(' '),
        type: 'button',
        'aria-label': `${date.getMonth() + 1}월 ${date.getDate()}일 ${CAL_DOW[index]}요일${dotted.length ? `, 일정 ${dotted.length}개` : ''}`,
      }, [
        el('span', { class: 'mb-week-dow', text: CAL_DOW[index] }),
        el('span', { class: 'mb-week-num', text: String(date.getDate()) }),
        el('span', { class: 'mb-dots', 'aria-hidden': 'true' }, dotted.map((event) => {
          const dot = el('span', { class: 'mb-dotmark' });
          dot.style.background = event.color;
          return dot;
        })),
      ]);
      cell.dataset.day = key;
      cell.addEventListener('click', () => {
        // v1.35.1 — 주 보기에서 날짜를 눌러도 '일' 보기로 넘어가지 않는다.
        // 그 날짜를 강조하고, 아래 요일별 일정에서 그 그룹으로 시선을 옮긴다.
        state.selected = midnight(date);
        render();
        const group = wrap.querySelector(`[data-week-day="${key}"]`);
        if (group) group.scrollIntoView({ block: 'nearest' });
      });
      box.append(cell);
    }
    return box;
  }

  function list() {
    if (state.mode === 'week') return weekGroups();
    const events = eventsOn(state.selected);
    const listEl = el('ul', { class: 'mb-list' });
    if (state.error) {
      listEl.append(el('li', { class: 'mb-empty mb-error', text: state.error }));
      return listEl;
    }
    if (!events.length) {
      // v1.37.1 — 그날이 비면 다음 7일 안의 예정 일정을 날짜별로 보여 준다(일·월 모두).
      const box = el('div', { class: 'mb-upcoming-box' });
      if (state.loading) box.append(el('p', { class: 'mb-empty', text: '일정을 불러오는 중…' }));
      else box.append(upcomingBox());
      return box;
    }
    events.forEach((event) => {
      const bar = el('span', { class: 'mb-event-bar' });
      bar.style.background = event.color;
      listEl.append(el('li', { class: 'mb-event' }, [
        bar,
        el('span', { class: 'mb-event-time', text: event.allDay ? '종일' : clockOf(event.start) }),
        el('span', { class: 'mb-event-text' }, [
          el('b', { text: event.title }),
          el('span', { text: [event.calendar, event.allDay ? '' : `${clockOf(event.start)}–${clockOf(event.end)}`].filter(Boolean).join(' · ') }),
        ]),
      ]));
    });
    return listEl;
  }

  function form() {
    const selected = state.selected;
    const isToday = dayKey(selected) === dayKey(new Date());
    const startHour = isToday ? Math.min(23, new Date().getHours() + 1) : 9;
    const titleInput = el('input', {
      class: 'mb-form-title',
      type: 'text',
      placeholder: '새 일정 제목',
      'aria-label': '새 일정 제목',
      maxlength: '120',
    });
    const timeInput = el('input', { type: 'time', value: `${pad2(startHour)}:00`, 'aria-label': '시작 시각' });
    const save = el('button', { class: 'mb-btn mb-btn-primary', type: 'button', text: state.saving ? '저장 중…' : '저장' });
    const cancel = el('button', { class: 'mb-btn', type: 'button', text: '취소' });
    save.disabled = state.saving;
    cancel.addEventListener('click', () => { state.form = false; render(); });
    save.addEventListener('click', async () => {
      const text = titleInput.value.trim();
      if (!text) { titleInput.focus(); setStatus('제목을 넣어 주세요'); return; }
      const [hours, minutes] = String(timeInput.value || '09:00').split(':').map(Number);
      const start = new Date(selected);
      start.setHours(Number.isFinite(hours) ? hours : 9, Number.isFinite(minutes) ? minutes : 0, 0, 0);
      const end = new Date(start.getTime() + 60 * 60 * 1000);
      state.saving = true;
      render();
      try {
        await invoke('calendar_create', {
          title: text,
          startMs: start.getTime(),
          endMs: end.getTime(),
          allDay: false,
          calendarId: null,
        });
        setStatus('일정을 더했습니다');
        state.form = false;
        state.saving = false;
        await load();
      } catch (error) {
        state.saving = false;
        setStatus(String((error && error.message) || error || '일정을 저장하지 못했습니다'), 3600);
        render();
      }
    });
    const box = el('div', { class: 'mb-form' }, [
      titleInput,
      timeInput,
      el('div', { class: 'mb-form-actions' }, [cancel, save]),
    ]);
    setTimeout(() => titleInput.focus(), 30);
    return box;
  }

  function render() {
    wrap.innerHTML = '';
    const prev = el('button', { class: 'mb-icon-btn', type: 'button', 'aria-label': '이전' , html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m14.5 6-6 6 6 6"/></svg>' });
    prev.addEventListener('click', () => shift(-1));
    const next = el('button', { class: 'mb-icon-btn', type: 'button', 'aria-label': '다음', html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9.5 6 6 6-6 6"/></svg>' });
    next.addEventListener('click', () => shift(1));
    const today = el('button', { class: 'mb-btn', type: 'button', text: '오늘' });
    today.addEventListener('click', () => {
      state.selected = midnight(new Date());
      load();
    });

    // 한 줄에 다 넣으면 제목이 눌린다. 위: 이동·오늘·새 일정, 아래: 일·주·월(같은 폭).
    const add = el('button', { class: 'mb-btn mb-btn-add', type: 'button', text: '+ 일정', 'aria-label': '새 일정' });
    add.addEventListener('click', () => { state.form = true; render(); });
    wrap.append(el('div', { class: 'mb-cal-top' }, [
      prev,
      el('span', { class: 'mb-cal-title', text: title() }),
      next,
      el('span', { class: 'mb-spacer' }),
      today,
      add,
    ]));
    wrap.append(segment());

    const gridEl = grid();
    if (gridEl) wrap.append(gridEl);
    const listEl = list();
    if (listEl) {
      if (state.mode === 'week') {
        // v1.35.1 — 주 보기: 스트립 아래에 요일별 그룹.
        // v1.37.1 — 맨 아래 [캘린더 앱 열기] 버튼은 뺐다(일·월 보기와 같게).
        wrap.append(listEl);
      } else {
        const events = eventsOn(state.selected);
        wrap.append(el('div', { class: 'mb-cal-dayhead' }, [
          el('span', { text: `${state.selected.getMonth() + 1}월 ${state.selected.getDate()}일 (${CAL_DOW[state.selected.getDay()]})` }),
          el('span', { text: events.length ? `${events.length}개` : '일정 없음' }),
        ]));
        wrap.append(listEl);
      }
    }

    if (state.form) wrap.append(form());

    setLive(state.loading ? '불러오는 중…' : '');
  }

  render();
  load();
}

/* ------------------------------ 시스템 모니터 ------------------------------ */

function formatRate(bytes) {
  const value = Number(bytes) || 0;
  if (value >= 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MB/s`;
  if (value >= 1024) return `${Math.round(value / 1024)} KB/s`;
  return `${Math.round(value)} B/s`;
}

function sparkline(values) {
  const series = values.length ? values.slice(-40) : [0, 0];
  const top = Math.max(1, ...series);
  const step = 100 / Math.max(1, series.length - 1);
  const points = series.map((value, index) => `${(index * step).toFixed(1)},${(34 - (Math.max(0, value) / top) * 32 - 1).toFixed(1)}`);
  return `<svg class="mb-spark" viewBox="0 0 100 34" preserveAspectRatio="none" aria-hidden="true"><polyline points="${points.join(' ')}"/></svg>`;
}

const MON_ICONS = {
  cpu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="7" width="10" height="10" rx="2"/><path d="M10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4"/></svg>',
  ram: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="8" width="19" height="8" rx="2"/><path d="M6 16v3M10 16v3M14 16v3M18 16v3M7 11.5h2M11 11.5h2M15 11.5h2"/></svg>',
  disk: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 13h18"/><circle cx="8" cy="16" r="1"/></svg>',
  net: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 9a15 15 0 0 1 19 0"/><path d="M6 12.5a10 10 0 0 1 12 0"/><path d="M9.5 16a5 5 0 0 1 5 0"/><circle cx="12" cy="19.5" r="1"/></svg>',
  battery: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="8" width="17" height="9" rx="2.5"/><path d="M21 11v3"/><rect x="5" y="11" width="8" height="3" rx="1" fill="currentColor" stroke="none"/></svg>',
};

const MON_CARDS = [
  { kind: 'cpu', label: 'CPU', icon: MON_ICONS.cpu },
  { kind: 'ram', label: 'RAM', icon: MON_ICONS.ram },
  { kind: 'disk', label: 'SSD', icon: MON_ICONS.disk },
  { kind: 'net', label: '네트워크', icon: MON_ICONS.net },
  { kind: 'battery', label: '배터리', icon: MON_ICONS.battery },
];

function gbText(bytes) {
  const value = Math.max(0, Number(bytes) || 0);
  if (value >= 1e9) {
    const number = value / 1e9;
    return `${number >= 100 ? number.toFixed(0) : number.toFixed(1)}GB`;
  }
  if (value >= 1e6) return `${Math.round(value / 1e6)}MB`;
  if (value >= 1e3) return `${Math.round(value / 1e3)}KB`;
  return `${Math.round(value)}B`;
}

async function mountMonitor(host) {
  const history = { cpu: [], down: [] };
  const open = new Set();      // 펼쳐 둔 카드 — 1.5초 갱신에도 그대로 둔다.
  const details = new Map();   // kind → { at, data } (3초 캐시)
  const fetching = new Set();
  const cards = new Map();
  let metrics = null;
  let error = '';
  let busy = false;

  const note = el('p', { class: 'mb-note' });
  const wrap = el('div', { class: 'mb-section mb-mon' });
  const togglesBox = el('div', { class: 'mb-section' });
  host.append(wrap, togglesBox);

  /* ---- 카드 만들기 (한 번만 만들고 값만 바꾼다 — 갱신에 포커스·스크롤이 풀리지 않게) ---- */

  function buildCard(def) {
    const head = el('button', { class: 'mb-card-head', type: 'button', 'aria-expanded': 'false' });
    const value = el('span', { class: 'mb-card-value', text: '-' });
    const arrow = el('span', { class: 'mb-card-arrow', 'aria-hidden': 'true', text: '▾' });
    head.append(
      el('span', { class: 'mb-card-icon', html: def.icon }),
      el('span', { class: 'mb-card-label', text: def.label }),
      value,
      arrow,
    );
    const sub = el('div', { class: 'mb-card-sub' });
    const barFill = el('span');
    const barBox = el('div', { class: 'mb-bar' }, [barFill]);
    const sparkWrap = el('div', { class: 'mb-spark-wrap' });
    const body = el('div', { class: 'mb-card-body' });
    body.hidden = true;
    const card = el('section', { class: 'mb-card' }, [head, sub, barBox, sparkWrap, body]);
    card.dataset.kind = def.kind;
    head.addEventListener('click', () => toggleCard(def.kind));
    const entry = { def, card, head, value, sub, barBox, barFill, sparkWrap, body, arrow };
    cards.set(def.kind, entry);
    wrap.append(card);
    return entry;
  }

  MON_CARDS.forEach(buildCard);
  wrap.prepend(note);

  /* ---- 상세(드릴다운) ---- */

  function toggleCard(kind) {
    const entry = cards.get(kind);
    if (!entry) return;
    if (open.has(kind)) {
      open.delete(kind);
      entry.body.hidden = true;
      entry.head.setAttribute('aria-expanded', 'false');
      entry.arrow.textContent = '▾';
      return;
    }
    open.add(kind);
    entry.body.hidden = false;
    entry.head.setAttribute('aria-expanded', 'true');
    entry.arrow.textContent = '▴';
    paintBody(kind, true);
  }

  async function paintBody(kind, force) {
    const entry = cards.get(kind);
    if (!entry || !open.has(kind)) return;
    const cached = details.get(kind);
    if (!force && cached && Date.now() - cached.at < 3000) {
      renderBody(entry, cached.data);
      return;
    }
    if (fetching.has(kind)) return;
    fetching.add(kind);
    if (!cached) entry.body.replaceChildren(el('p', { class: 'mb-empty', text: '자세히 읽는 중…' }));
    try {
      const data = await invoke('sysmon_details', { kind });
      details.set(kind, { at: Date.now(), data });
      if (open.has(kind)) renderBody(entry, data);
    } catch (err) {
      const data = { kind, error: String((err && err.message) || err || '상세를 읽지 못했습니다') };
      details.set(kind, { at: Date.now(), data });
      if (open.has(kind)) renderBody(entry, data);
    } finally {
      fetching.delete(kind);
    }
  }

  function detailButton(text, kind) {
    const button = el('button', { class: 'mb-card-link', type: 'button', text });
    button.addEventListener('click', async () => {
      try {
        await invoke('open_system_pane', { kind });
        setStatus(`${text.replace(' 열기', '')}를 열었습니다`, 1800);
      } catch (err) {
        setStatus(String((err && err.message) || err || '열지 못했습니다'), 3600);
      }
    });
    return button;
  }

  function facts(rows) {
    const list = el('dl', { class: 'mb-facts' });
    rows.forEach(([label, text]) => {
      list.append(el('dt', { text: label }), el('dd', { text }));
    });
    return list;
  }

  function renderBody(entry, data) {
    const kind = entry.def.kind;
    const body = entry.body;
    body.replaceChildren();
    if (data && data.error) {
      body.append(el('p', { class: 'mb-empty mb-error', text: data.error }));
      return;
    }
    if (kind === 'cpu' || kind === 'ram') {
      const rows = Array.isArray(data && data.procs) ? data.procs : [];
      body.append(el('p', { class: 'mb-card-caption', text: kind === 'cpu' ? 'TOP 5 프로세스' : '메모리 사용 TOP 5' }));
      if (!rows.length) {
        body.append(el('p', { class: 'mb-empty', text: '프로세스를 읽지 못했습니다' }));
      } else {
        const list = el('ul', { class: 'mb-procs' });
        rows.forEach((row) => {
          list.append(el('li', {}, [
            el('span', { class: 'mb-proc-name', text: String(row.name || '없음') }),
            el('span', { class: 'mb-proc-value', text: String(row.text || '') }),
          ]));
        });
        body.append(list);
      }
      if (kind === 'ram' && data && data.ram) {
        body.append(el('p', {
          class: 'mb-card-note',
          text: [
            ['활성', data.ram.active], ['와이어', data.ram.wired],
            ['압축', data.ram.compressed], ['여유', data.ram.free],
          ].map(([label, value]) => `${label} ${gbText(value)}`).join(' · '),
        }));
      }
      body.append(detailButton('활성 상태 보기 열기', 'activity'));
      return;
    }
    if (kind === 'disk') {
      const volumes = Array.isArray(data && data.volumes) ? data.volumes : [];
      if (!volumes.length) body.append(el('p', { class: 'mb-empty', text: '볼륨을 읽지 못했습니다' }));
      volumes.forEach((volume) => {
        const percent = Math.max(0, Math.min(100, Number(volume.percent) || 0));
        const fill = el('span');
        fill.style.width = `${percent.toFixed(1)}%`;
        const track = el('div', { class: `mb-bar${percent >= 90 ? ' is-bad' : percent >= 75 ? ' is-warn' : ''}` }, [fill]);
        body.append(el('div', { class: 'mb-volume' }, [
          el('div', { class: 'mb-volume-head' }, [
            el('span', { class: 'mb-volume-name', text: String(volume.name || volume.mount || '볼륨') }),
            el('span', { class: 'mb-volume-size', text: `${gbText(volume.used)} / ${gbText(volume.total)} 사용` }),
          ]),
          track,
          el('p', { class: 'mb-card-note', text: `여유 ${gbText(volume.free)}` }),
        ]));
      });
      body.append(detailButton('시스템 설정 · 저장공간 열기', 'storage'));
      return;
    }
    if (kind === 'net') {
      const net = (data && data.net) || {};
      const name = [net.interface, net.label].filter(Boolean).join(' · ');
      body.append(facts([
        ['인터페이스', name || '없음'],
        ['사설 IP', net.ip || '없음'],
        ['누적', `↓ ${gbText(net.received)} · ↑ ${gbText(net.sent)}`],
        ['지금', `↓ ${formatRate(net.down)} · ↑ ${formatRate(net.up)}`],
      ]));
      body.append(detailButton('네트워크 설정 열기', 'network'));
      return;
    }
    if (kind === 'battery') {
      const battery = (data && data.battery) || {};
      if (!battery.installed) {
        body.append(el('p', { class: 'mb-empty', text: '배터리가 없는 Mac 입니다(전원 연결 데스크톱)' }));
        body.append(detailButton('배터리 설정 열기', 'battery'));
        return;
      }
      body.append(facts([
        ['남은 시간', battery.remaining || battery.state || '없음'],
        ['사이클', battery.cycles == null ? '없음' : `${battery.cycles}회`],
        ['최대 성능', battery.health == null ? '없음' : `${battery.health}%`],
        ['열 제한', battery.thermal || '정상'],
      ]));
      body.append(detailButton('배터리 설정 열기', 'battery'));
    }
  }

  /* ---- 값 칠하기 ---- */

  function setCard(kind, valueText, subText, percent, spark) {
    const entry = cards.get(kind);
    if (!entry) return;
    entry.value.textContent = valueText;
    entry.sub.textContent = subText || '';
    entry.sub.hidden = !subText;
    if (percent == null) {
      entry.barBox.hidden = true;
    } else {
      const value = Math.max(0, Math.min(100, Number(percent) || 0));
      entry.barBox.hidden = false;
      entry.barBox.classList.toggle('is-warn', value >= 70 && value < 90);
      entry.barBox.classList.toggle('is-bad', value >= 90);
      entry.barFill.style.width = `${value.toFixed(1)}%`;
    }
    if (spark && spark.length > 1) {
      entry.sparkWrap.hidden = false;
      entry.sparkWrap.innerHTML = sparkline(spark);
    } else {
      entry.sparkWrap.hidden = true;
      entry.sparkWrap.innerHTML = '';
    }
  }

  function paint() {
    note.textContent = error;
    note.hidden = !error;
    const m = metrics;
    if (!m) {
      MON_CARDS.forEach((card) => setCard(card.kind, '-', '', null, null));
      return;
    }
    setCard('cpu', `${(Number(m.cpuPercent) || 0).toFixed(1)}%`, m.loadText || '', null, history.cpu);
    setCard('ram', `${(Number(m.ramPercent) || 0).toFixed(1)}%`, `${formatBytes(m.ramUsed || 0)} / ${formatBytes(m.ramTotal || 0)}`, m.ramPercent, null);
    setCard('disk', `${(Number(m.diskPercent) || 0).toFixed(1)}%`, `${formatBytes(m.diskUsed || 0)} / ${formatBytes(m.diskTotal || 0)}`, m.diskPercent, null);
    setCard('net', `↓ ${formatRate(m.netDown)}`, `↑ ${formatRate(m.netUp)}`, null, history.down);
    if (m.batteryPercent == null) {
      setCard('battery', '없음', '전원 연결 데스크톱', null, null);
    } else {
      const parts = [];
      if (m.batteryState) parts.push(String(m.batteryState));
      if (m.batteryCycles != null) parts.push(`사이클 ${m.batteryCycles}`);
      if (m.batteryHealth != null) parts.push(`최대 성능 ${m.batteryHealth}%`);
      // 배터리는 높을수록 좋다 — 경고색 막대를 붙이지 않는다(잔량은 숫자로만).
      setCard('battery', `${m.batteryPercent}%`, parts.join(' · '), null, null);
    }
    setLive(m.cpuPercent != null ? `CPU ${(Number(m.cpuPercent) || 0).toFixed(0)}%` : '');
  }

  function toggles() {
    const saved = getMonitorBar();
    togglesBox.append(
      el('p', { class: 'mb-note', text: '메뉴 막대 아이콘 옆에 표시할 항목' }),
      el('div', { class: 'mb-toggles' }),
    );
    const list = togglesBox.querySelector('.mb-toggles');
    MONITOR_ITEMS.forEach((item) => {
      const input = el('input', { type: 'checkbox', 'aria-label': `메뉴 막대에 ${item.label} 표시` });
      input.checked = saved[item.id] === true;
      input.addEventListener('change', () => {
        setMonitorBar({ [item.id]: input.checked });
        setStatus(input.checked ? `메뉴 막대에 ${item.label} 표시` : `메뉴 막대에서 ${item.label} 뺌`);
      });
      list.append(el('label', { class: 'mb-toggle-row' }, [input, el('span', { text: item.label }), el('em', { text: item.hint })]));
    });
  }

  async function tick() {
    if (busy) return;
    if (document.visibilityState === 'hidden') return;   // 창이 숨어 있으면 top 을 돌리지 않는다
    busy = true;
    try {
      const next = await invoke('sysmon_snapshot');
      metrics = next || null;
      error = '';
      if (metrics) {
        history.cpu.push(Number(metrics.cpuPercent) || 0);
        history.down.push(Number(metrics.netDown) || 0);
        if (history.cpu.length > 40) history.cpu.shift();
        if (history.down.length > 40) history.down.shift();
      }
    } catch (err) {
      error = String((err && err.message) || err || '시스템 지표를 읽지 못했습니다');
    } finally {
      busy = false;
      paint();
      // 펼쳐 둔 카드의 상세만 3초마다 새로 — 아코디언이 닫히거나 값이 풀리지 않는다.
      open.forEach((kind) => { paintBody(kind, false); });
    }
  }

  toggles();
  paint();
  tick();
  const interval = setInterval(tick, 1500);
  return () => clearInterval(interval);
}

/* ------------------------------ 클립보드 ------------------------------ */

function clipText(item) {
  if (!item) return '';
  if (item.kind === 'image') return `이미지 ${item.w || ''}×${item.h || ''}`.trim();
  return String(item.text || '').replace(/\s+/g, ' ').trim();
}

async function mountClipboard(host) {
  let items = [];
  let query = '';
  let selectedId = '';
  let error = '';

  const wrap = el('div', { class: 'mb-section' });
  host.append(wrap);

  async function load() {
    try {
      const list = await invoke('clipboard_list');
      items = (Array.isArray(list) ? list : []).filter((item) => item && item.id);
      error = '';
      if (!items.some((item) => item.id === selectedId)) selectedId = items.length ? items[0].id : '';
    } catch (err) {
      items = [];
      error = String((err && err.message) || err || '클립보드를 읽지 못했습니다');
    }
    render();
  }

  async function paste(id) {
    if (!id) return;
    try {
      await invoke('clipboard_copy', { id });
      setStatus('클립보드에 넣었습니다');
      await closePopover();
    } catch (err) {
      setStatus('복사하지 못했습니다');
    }
  }

  function render() {
    wrap.innerHTML = '';
    const search = el('input', {
      class: 'mb-search',
      type: 'search',
      placeholder: '복사한 내용 찾기',
      'aria-label': '클립보드 기록 찾기',
      value: query,
    });
    search.addEventListener('input', () => { query = search.value; render(); setTimeout(() => search.focus(), 0); });
    search.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') { event.preventDefault(); paste(selectedId); }
    });
    wrap.append(search);

    if (error) {
      wrap.append(el('p', { class: 'mb-empty mb-error', text: error }));
      return;
    }

    const q = query.trim().toLowerCase();
    const list = items.filter((item) => !q || clipText(item).toLowerCase().includes(q));
    if (!list.length) {
      wrap.append(el('p', { class: 'mb-empty', text: items.length ? '찾는 기록이 없습니다' : '아직 복사한 기록이 없습니다' }));
    } else {
      const rows = el('ul', { class: 'mb-rows' });
      list.forEach((item) => {
        const row = el('button', {
          class: `mb-row${item.id === selectedId ? ' is-on' : ''}`,
          type: 'button',
          'aria-label': clipText(item) || '항목',
        });
        if (item.kind === 'image' && item.png) {
          row.append(el('img', { class: 'mb-row-thumb', src: `data:image/png;base64,${item.png}`, alt: '' }));
        } else {
          row.append(el('span', { class: 'mb-row-icon', text: 'T' }));
        }
        row.append(el('span', { class: 'mb-row-text' }, [
          el('b', { text: clipText(item) || '빈 항목' }),
          el('span', { text: item.kind === 'image' ? '이미지' : '글' }),
        ]));
        row.addEventListener('click', () => { selectedId = item.id; render(); });
        row.addEventListener('dblclick', () => paste(item.id));
        rows.append(el('li', {}, [row]));
      });
      wrap.append(rows);
    }

    const pasteBtn = el('button', { class: 'mb-btn mb-btn-primary', type: 'button', text: '붙여넣기' });
    pasteBtn.disabled = !selectedId;
    pasteBtn.addEventListener('click', () => paste(selectedId));
    const openAll = el('button', { class: 'mb-btn', type: 'button', text: '전체 열기' });
    openAll.addEventListener('click', async () => {
      try { await invoke('open_clipboard'); await closePopover(); } catch { setStatus('열지 못했습니다'); }
    });
    wrap.append(el('div', { class: 'mb-links' }, [pasteBtn, openAll]));
    setLive(list.length ? `${list.length}개` : '');
  }

  render();
  load();
}

/* ------------------------------ 스니펫 ------------------------------ */

async function mountSnippets(host) {
  let query = '';
  const wrap = el('div', { class: 'mb-section' });
  host.append(wrap);

  async function copy(snippet) {
    if (!snippet) return;
    try {
      await invoke('copy_text', { text: String(snippet.body || '') });
      setStatus('스니펫을 복사했습니다');
      await closePopover();
    } catch (error) {
      setStatus('복사하지 못했습니다');
    }
  }

  function render() {
    wrap.innerHTML = '';
    const search = el('input', {
      class: 'mb-search',
      type: 'search',
      placeholder: '스니펫 찾기',
      'aria-label': '스니펫 찾기',
      value: query,
    });
    search.addEventListener('input', () => { query = search.value; render(); setTimeout(() => search.focus(), 0); });
    wrap.append(search);

    const q = query.trim().toLowerCase();
    const all = listSnippets();
    const list = all.filter((snippet) => !q
      || String(snippet.label || '').toLowerCase().includes(q)
      || String(snippet.alias || '').toLowerCase().includes(q)
      || String(snippet.body || '').toLowerCase().includes(q));

    if (!list.length) {
      wrap.append(el('p', { class: 'mb-empty', text: all.length ? '찾는 스니펫이 없습니다' : '저장한 스니펫이 없습니다. 관리에서 더하세요' }));
    } else {
      const rows = el('ul', { class: 'mb-rows' });
      list.slice(0, 30).forEach((snippet) => {
        const row = el('li', { class: 'mb-row' });
        if (snippet.alias) row.append(el('span', { class: 'mb-tag', text: snippet.alias }));
        row.append(el('span', { class: 'mb-row-text' }, [
          el('b', { text: snippet.label || snippetPreview(snippet) || '(내용 없음)' }),
          el('span', { text: snippetPreview(snippet) }),
        ]));
        const doCopy = el('button', { class: 'mb-row-do', type: 'button', text: '복사', 'aria-label': `${snippet.label || '스니펫'} 복사` });
        doCopy.addEventListener('click', (event) => { event.stopPropagation(); copy(snippet); });
        row.append(doCopy);
        row.addEventListener('click', () => copy(snippet));
        rows.append(row);
      });
      wrap.append(rows);
    }

    const manage = el('button', { class: 'mb-btn', type: 'button', text: '관리' });
    manage.addEventListener('click', async () => {
      try {
        await invoke('open_tool', { id: 'snippets', title: '스니펫' });
        await closePopover();
      } catch {
        setStatus('스니펫 관리 화면을 열지 못했습니다');
      }
    });
    wrap.append(el('div', { class: 'mb-links' }, [manage]));
    setLive(list.length ? `${list.length}개` : '');
  }

  render();
}

/* ------------------------------ 타이머 ------------------------------ */

async function mountTimer(host) {
  const wrap = el('div', { class: 'mb-section' });
  host.append(wrap);
  let state = timerState();

  const clock = el('div', { class: 'mb-clock', role: 'timer', 'aria-live': 'off', text: formatClock(remainingSeconds(state)) });
  const presets = el('div', { class: 'mb-presets' });
  const actions = el('div', { class: 'mb-timer-actions' });
  wrap.append(el('div', { class: 'mb-timer' }, [clock, presets, actions]));

  function paint() {
    state = timerState();
    const left = remainingSeconds(state);
    clock.textContent = formatClock(left);
    clock.classList.toggle('is-done', state.status === 'done');
    clock.setAttribute('aria-label', `남은 시간 ${formatClock(left)}`);
    actions.innerHTML = '';
    if (state.status === 'running') {
      const pause = el('button', { class: 'mb-btn mb-btn-primary', type: 'button', text: '일시정지' });
      pause.addEventListener('click', () => { pauseTimer(); setStatus('타이머를 멈췄습니다'); });
      actions.append(pause);
    } else if (state.status === 'paused') {
      const resume = el('button', { class: 'mb-btn mb-btn-primary', type: 'button', text: '이어서' });
      resume.addEventListener('click', () => { resumeTimer(); });
      actions.append(resume);
    } else {
      const duration = state.duration || 5 * 60;
      const start = el('button', {
        class: 'mb-btn mb-btn-primary',
        type: 'button',
        text: state.status === 'done' ? '다시 시작' : `${Math.round(duration / 60)}분 시작`,
      });
      start.addEventListener('click', () => {
        startTimer(duration);
        setStatus(`${Math.round(duration / 60)}분 타이머를 시작했습니다`);
      });
      actions.append(start);
    }
    const reset = el('button', { class: 'mb-btn', type: 'button', text: '초기화' });
    reset.addEventListener('click', () => { resetTimer(); setStatus('초기화했습니다'); });
    actions.append(reset);
  }

  [5, 10, 25].forEach((minutes) => {
    const button = el('button', { class: 'mb-btn', type: 'button', text: `${minutes}분` });
    button.addEventListener('click', () => {
      startTimer(minutes * 60);
      setStatus(`${minutes}분 타이머를 시작했습니다`);
      paint();
    });
    presets.append(button);
  });

  paint();
  const offTimer = subscribeTimer(() => paint());
  const interval = setInterval(() => {
    if (timerState().status === 'running') paint();
  }, 250);
  return () => { offTimer(); clearInterval(interval); };
}

/* ------------------------------ 녹음 ------------------------------ */

const REC_MODES = [
  { id: 'normal', label: '일반' },
  { id: 'inperson', label: '대면' },
  { id: 'online', label: '화상' },
];

async function mountRecorder(host) {
  const wrap = el('div', { class: 'mb-section' });
  host.append(wrap);
  let mode = 'normal';
  let voice = { status: 'idle' };
  let busy = false;

  const modes = el('div', { class: 'mb-modes mb-seg', role: 'tablist', 'aria-label': '녹음 모드' });
  const big = el('button', { class: 'mb-btn mb-btn-primary mb-rec-toggle', type: 'button', text: '녹음 시작' });
  const dot = el('span', { class: 'mb-rec-dot', 'aria-hidden': 'true' });
  const timeEl = el('span', { class: 'mb-rec-time', text: '00:00' });
  const fill = el('span', { class: 'mb-level-fill' });
  const level = el('div', { class: 'mb-level' }, [dot, el('div', { class: 'mb-level-track' }, [fill]), timeEl]);

  function recording() {
    return voice && voice.status && voice.status !== 'idle' && voice.status !== 'stopped';
  }

  function paint() {
    modes.innerHTML = '';
    REC_MODES.forEach((item) => {
      const on = mode === item.id;
      const button = el('button', {
        class: on ? 'is-on' : '',
        type: 'button',
        role: 'tab',
        'aria-selected': on ? 'true' : 'false',
        text: item.label,
      });
      button.addEventListener('click', () => {
        if (recording()) { setStatus('녹음 중에는 모드를 바꿀 수 없습니다'); return; }
        mode = item.id;
        paint();
      });
      modes.append(button);
    });
    big.textContent = recording() ? '녹음 중지' : '녹음 시작';
    big.classList.toggle('is-recording', recording());
    dot.hidden = !recording();
    const seconds = Math.max(0, Math.round((Number(voice && voice.elapsedMs) || 0) / 1000));
    timeEl.textContent = `${pad2(Math.floor(seconds / 60))}:${pad2(seconds % 60)}`;
    if (!recording()) fill.style.width = '0%';
    setLive(recording() ? '녹음 중' : '');
  }

  big.addEventListener('click', async () => {
    if (busy) return;
    busy = true;
    big.disabled = true;
    try {
      const next = await invoke('voice_toggle', { mode });
      voice = next || voice;
      setStatus(recording() ? '녹음을 시작했습니다' : '녹음을 저장했습니다');
      paint();
    } catch (error) {
      setStatus(String((error && error.message) || error || '녹음을 시작하지 못했습니다'), 3600);
    } finally {
      busy = false;
      big.disabled = false;
    }
  });

  wrap.append(el('div', { class: 'mb-modes-row' }, [modes]));
  wrap.append(level);
  wrap.append(el('div', { class: 'mb-rec-main' }, [big]));
  wrap.append(el('p', { class: 'mb-note', text: '녹음은 TIP 안에서 저장되고, Mac 앱의 녹음 목록에 쌓입니다.' }));

  try {
    const status = await invoke('voice_status');
    if (status) voice = status;
    mode = ['inperson', 'online'].includes(voice && voice.mode) ? voice.mode : 'normal';
  } catch { /* 상태를 못 읽으면 기본값 */ }
  paint();

  const offState = listen('tip://voice-state', (event) => {
    if (event && event.payload) { voice = event.payload; paint(); }
  });
  const offLevel = listen('tip://voice-level', (event) => {
    const value = Number(event && event.payload);
    fill.style.width = `${Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0)) * 100}%`;
  });
  // 경과 시간은 Rust(voice.rs)가 주인이다 — 1초마다 voice_status 로 읽어 왼쪽으로 튀지 않게.
  const tick = setInterval(() => {
    if (!recording()) return;
    invoke('voice_status').then((status) => {
      if (status) { voice = status; paint(); }
    }).catch(() => {});
  }, 1000);
  return () => { offState(); offLevel(); clearInterval(tick); };
}

/* ------------------------------ 임시 보관함 ------------------------------ */

const MEMO_KEY = 'tip.quickMemo.v1';
/** 지금 화면(임시 보관함)이 드래그 상태를 받는다 — 화면이 바뀌면 null. */
let shelfDragSink = null;
/** 지금 화면(임시 보관함)이 새 목록을 받는다 — 끌어다 놓은 직후 바로 그린다. */
let shelfItemsSink = null;

function shelfExt(name) {
  const text = String(name || '');
  const dot = text.lastIndexOf('.');
  const ext = dot > 0 ? text.slice(dot + 1) : '';
  return (ext || '파일').slice(0, 4).toUpperCase();
}

function shelfIsImage(item) {
  return /^image\//.test(item.kind) || /\.(png|jpe?g|gif|webp|heic|heif|bmp|avif|tiff?)$/i.test(item.name);
}

function shelfIsText(item) {
  return /^text\//.test(item.kind)
    || item.kind === 'application/json'
    || item.kind === 'application/xml'
    || /\.(txt|md|json|csv|log|srt|vtt|html?|ya?ml)$/i.test(item.name);
}

function shelfIsPdf(item) {
  return item.kind === 'application/pdf' || /\.pdf$/i.test(item.name);
}

async function mountShelf(host) {
  const wrap = el('div', { class: 'mb-section mb-shelf' });
  host.append(wrap);

  let memo = '';
  try { memo = localStorage.getItem(MEMO_KEY) || ''; } catch { memo = ''; }
  let saveTimer = 0;
  let items = [];
  let openId = '';
  let preview = null;
  let dragOver = false;
  let busy = false;

  const memoBox = el('textarea', {
    class: 'mb-memo',
    placeholder: '빠른 메모. 여기 적으면 임시 보관함에 남습니다',
    'aria-label': '빠른 메모',
    rows: '3',
  });
  memoBox.value = memo;
  memoBox.addEventListener('input', () => {
    memo = memoBox.value;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try { localStorage.setItem(MEMO_KEY, memo); } catch { /* 저장 못 하면 이번만 */ }
      setStatus('메모를 저장했습니다', 1200);
    }, 350);
  });

  const countEl = el('span', { class: 'mb-shelf-count' });
  const addBtn = el('button', { class: 'mb-btn mb-btn-small', type: 'button', text: '+ 파일' });
  const rowsBox = el('div', { class: 'mb-shelf-rows' });
  const hint = el('div', { class: 'mb-drop-hint', text: 'Finder 에서 파일을 이 창으로 끌어다 놓거나 [+ 파일]로 고르세요' });
  const foot = el('div', { class: 'mb-links' });

  wrap.append(el('p', { class: 'mb-note', text: '빠른 메모' }), memoBox);
  wrap.append(el('div', { class: 'mb-shelf-head' }, [countEl, addBtn]));
  wrap.append(rowsBox, hint, foot);

  /* ---- 담기 ---- */

  async function pick() {
    if (busy) return;
    busy = true;
    try {
      const result = await pickShelfFiles();
      if (result.items) setItems(result.items);
      if (result.added) setStatus(`파일 ${result.added}개를 담았습니다`);
      else if (result.problem) setStatus(result.problem, 3600);
    } finally {
      busy = false;
    }
  }
  addBtn.addEventListener('click', pick);

  /* ---- 빼기·복사·미리보기 ---- */

  async function remove(item) {
    const next = await removeShelf(item.id);
    if (openId === item.id) { openId = ''; preview = null; }
    setItems(next);
    setStatus(`${item.name} 뺐습니다`);
  }

  async function copy(item) {
    try {
      await copyShelf(item.id);
      setStatus(`${item.name}${josa(item.name, 'eul')} 클립보드에 넣었습니다`);
    } catch (error) {
      setStatus(String((error && error.message) || error || '복사하지 못했습니다'), 3600);
    }
  }

  async function copyText(item) {
    try {
      const text = await readShelfText(item.id);
      if (window.__TAURI__ && window.__TAURI__.core) await invoke('copy_text', { text });
      setStatus('글자를 복사했습니다');
    } catch (error) {
      setStatus(String((error && error.message) || error || '복사하지 못했습니다'), 3600);
    }
  }

  async function togglePreview(item) {
    if (openId === item.id) {
      openId = '';
      preview = null;
      render();
      return;
    }
    openId = item.id;
    preview = { kind: 'loading' };
    render();
    try {
      if (shelfIsImage(item)) {
        preview = { kind: 'image', url: shelfAssetUrl(item.path) };
      } else if (shelfIsText(item)) {
        const text = await readShelfText(item.id);
        preview = { kind: 'text', text: String(text || '').slice(0, 4000) };
      } else if (shelfIsPdf(item)) {
        preview = { kind: 'pdf' };
      } else {
        preview = { kind: 'none' };
      }
    } catch (error) {
      preview = { kind: 'none', error: String((error && error.message) || error || '미리보기를 열지 못했습니다') };
    }
    if (openId === item.id) render();
  }

  function previewBox(item) {
    const box = el('div', { class: 'mb-preview' });
    if (!preview || preview.kind === 'loading') {
      box.append(el('p', { class: 'mb-empty', text: '미리보기를 여는 중…' }));
    } else if (preview.kind === 'image') {
      if (preview.url) box.append(el('img', { class: 'mb-preview-img', src: preview.url, alt: item.name }));
      else box.append(el('p', { class: 'mb-empty', text: '그림 미리보기를 만들지 못했습니다' }));
    } else if (preview.kind === 'text') {
      box.append(el('pre', { class: 'mb-preview-text', text: preview.text || '(빈 파일)' }));
    } else if (preview.kind === 'pdf') {
      box.append(el('p', { class: 'mb-empty', text: 'PDF 문서입니다. [열기]로 미리보기 앱에서 봅니다' }));
    } else {
      box.append(el('p', { class: 'mb-empty', text: preview.error || '이 형식은 미리보기를 지원하지 않습니다' }));
    }

    const actions = el('div', { class: 'mb-preview-actions' });
    if (preview && preview.kind === 'text') {
      const textCopy = el('button', { class: 'mb-btn mb-btn-small', type: 'button', text: '텍스트 복사' });
      textCopy.addEventListener('click', () => copyText(item));
      actions.append(textCopy);
    }
    const open = el('button', { class: 'mb-btn mb-btn-small', type: 'button', text: '열기' });
    open.addEventListener('click', async () => {
      try { await openShelf(item.id); } catch (error) { setStatus('열지 못했습니다', 2400); }
    });
    const reveal = el('button', { class: 'mb-btn mb-btn-small', type: 'button', text: 'Finder에서 보기' });
    reveal.addEventListener('click', async () => {
      try { await revealShelf(item.id); } catch (error) { setStatus('Finder 를 열지 못했습니다', 2400); }
    });
    actions.append(open, reveal);
    box.append(actions);
    return box;
  }

  function rowFor(item) {
    const main = el('button', {
      class: 'mb-shelf-main',
      type: 'button',
      'aria-expanded': openId === item.id ? 'true' : 'false',
      'aria-label': `${item.name} 미리보기`,
    });
    if (shelfIsImage(item)) {
      main.append(el('img', { class: 'mb-shelf-thumb', src: shelfAssetUrl(item.path), alt: '' }));
    } else {
      main.append(el('span', { class: 'mb-row-icon', text: shelfExt(item.name) }));
    }
    main.append(el('span', { class: 'mb-row-text' }, [
      el('b', { text: item.name }),
      el('span', { text: `${formatBytes(item.size)}${shelfIsPdf(item) ? ' · PDF' : shelfIsImage(item) ? ' · 그림' : ''}` }),
    ]));
    main.addEventListener('click', () => { togglePreview(item); });

    const copyBtn = el('button', { class: 'mb-row-do', type: 'button', text: '복사', 'aria-label': `${item.name} 복사` });
    copyBtn.addEventListener('click', (event) => { event.stopPropagation(); copy(item); });

    const removeBtn = el('button', {
      class: 'mb-shelf-x',
      type: 'button',
      'aria-label': `${item.name} 빼기`,
      title: '빼기',
      html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    });
    removeBtn.addEventListener('click', (event) => { event.stopPropagation(); remove(item); });

    const row = el('div', { class: `mb-shelf-row${openId === item.id ? ' is-open' : ''}` }, [
      el('div', { class: 'mb-shelf-line' }, [main, copyBtn, removeBtn]),
    ]);
    if (openId === item.id) row.append(previewBox(item));
    return row;
  }

  function render() {
    countEl.textContent = items.length ? `보관한 파일 ${items.length}개` : '보관한 파일 없음';
    hint.classList.toggle('is-over', dragOver);
    rowsBox.replaceChildren();
    if (!items.length) {
      rowsBox.append(el('p', { class: 'mb-empty', text: '아직 담은 파일이 없습니다. 8개까지 보관합니다' }));
    } else {
      items.forEach((item) => rowsBox.append(rowFor(item)));
    }
    foot.replaceChildren();
    if (items.length) {
      const clear = el('button', { class: 'mb-btn', type: 'button', text: '모두 비우기' });
      clear.addEventListener('click', async () => {
        await clearShelf();
        openId = '';
        preview = null;
        setItems([]);
        setStatus('보관함을 비웠습니다');
      });
      foot.append(clear);
    }
    setLive(items.length ? `${items.length}개` : '');
  }

  function setItems(next) {
    items = Array.isArray(next) ? next : [];
    if (openId && !items.some((item) => item.id === openId)) { openId = ''; preview = null; }
    publishShelfSummary(items);
    render();
  }

  render();
  listShelf().then((next) => { if (Array.isArray(next)) setItems(next); }).catch(() => {});

  // 다른 창(노치)에서 담거나 빼면 여기도 따라온다 — Rust 가 tip://shelf-changed 를 보낸다.
  const stop = subscribeShelf((next) => setItems(next));
  shelfDragSink = (on) => { dragOver = !!on && current === 'shelf'; render(); };
  shelfItemsSink = (next) => setItems(next);
  return () => {
    stop();
    clearTimeout(saveTimer);
    shelfDragSink = null;
    shelfItemsSink = null;
  };
}

/* ------------------------------ 시작 ------------------------------ */

hideBtn.addEventListener('click', () => { hideIcon(); });
closeBtn.addEventListener('click', () => { closePopover(); });
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    event.preventDefault();
    closePopover();
  }
});

/* -------------------- Finder 드래그 앤 드롭 (v1.35.1) -------------------- */
// Rust(menubar.rs)가 팝오버 자신에게 알린다 — 노치 창이 없어도 임시 보관함에 담긴다.
listen('tip://shelf-drag', (event) => {
  document.body.classList.toggle('is-drag', !!(event && event.payload));
  if (shelfDragSink) shelfDragSink(!!(event && event.payload));
});
listen('tip://shelf-drop', async (event) => {
  document.body.classList.remove('is-drag');
  if (shelfDragSink) shelfDragSink(false);
  const paths = Array.isArray(event && event.payload) ? event.payload : [];
  if (!paths.length) return;
  const result = await addShelfPaths(paths);
  publishShelfSummary(result.items);
  if (shelfItemsSink) shelfItemsSink(result.items);
  if (result.added) setStatus(`파일 ${result.added}개를 보관함에 담았습니다`);
  else setStatus(result.problem || '파일을 담지 못했습니다', 3600);
});

// v1.36.2 — 패널 공통 텍스트 단축키(⌘A·⌘C·⌘V·⌘X·⌘Z).
installPanelEditKeys();

const initial = new URLSearchParams(location.search).get('module') || 'calendar';
open(initial);

if (EVENT && typeof EVENT.listen === 'function') {
  // 아이콘을 다시 누를 때마다 그 화면을 새로 그린다 — 클립보드·캘린더 값이 낡지 않게.
  EVENT.listen('tip://popover-show', (event) => {
    const module = event && event.payload && event.payload.module;
    if (module) open(module);
  }).catch(() => {});
}
