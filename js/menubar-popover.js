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
import { listSnippets, snippetPreview } from './snippets.js';
import {
  timerState, remainingSeconds, formatClock, startTimer, pauseTimer, resumeTimer, resetTimer,
  subscribeTimer, TIMER_PRESETS,
} from './timer-store.js';
import {
  getMonitorBar, setMonitorBar, MONITOR_ITEMS, setMenubarIcon, SHELF_SUMMARY_KEY,
} from './menubar.js';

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
    if (state.mode === 'month') {
      const first = new Date(selected.getFullYear(), selected.getMonth(), 1);
      const start = weekStart(first);
      return [start, addDays(start, 42)];
    }
    if (state.mode === 'week') {
      const start = weekStart(selected);
      return [start, addDays(start, 7)];
    }
    const start = midnight(selected);
    return [start, addDays(start, 1)];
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
      const classes = ['mb-day'];
      if (key === todayKey) classes.push('is-today');
      if (key === selectedKey) classes.push('is-sel');
      const cell = el('button', {
        class: classes.join(' '),
        type: 'button',
        'aria-label': `${date.getMonth() + 1}월 ${date.getDate()}일 ${CAL_DOW[index]}요일`,
      }, [
        el('span', { text: CAL_DOW[index] }),
        el('span', { text: String(date.getDate()) }),
      ]);
      cell.addEventListener('click', () => {
        state.selected = midnight(date);
        state.mode = 'day';
        load();
      });
      box.append(cell);
    }
    return box;
  }

  function list() {
    if (state.mode === 'week') return null;
    const events = eventsOn(state.selected);
    const when = `${state.selected.getMonth() + 1}월 ${state.selected.getDate()}일 (${CAL_DOW[state.selected.getDay()]})`;
    const listEl = el('ul', { class: 'mb-list' });
    if (state.error) {
      listEl.append(el('li', { class: 'mb-empty mb-error', text: state.error }));
      return listEl;
    }
    if (!events.length) {
      listEl.append(el('li', {
        class: 'mb-empty',
        text: state.loading ? '일정을 불러오는 중…' : `${when}에는 일정이 없습니다`,
      }));
      return listEl;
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
      const events = eventsOn(state.selected);
      wrap.append(el('div', { class: 'mb-cal-dayhead' }, [
        el('span', { text: `${state.selected.getMonth() + 1}월 ${state.selected.getDate()}일 (${CAL_DOW[state.selected.getDay()]})` }),
        el('span', { text: events.length ? `${events.length}개` : '일정 없음' }),
      ]));
      wrap.append(listEl);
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

async function mountMonitor(host) {
  const history = { cpu: [], down: [], up: [] };
  let metrics = null;
  let error = '';
  let busy = false;

  const wrap = el('div', { class: 'mb-section' });
  host.append(wrap);

  function bar(percent) {
    const value = Math.max(0, Math.min(100, Number(percent) || 0));
    const box = el('div', { class: `mb-bar${value >= 90 ? ' is-bad' : value >= 70 ? ' is-warn' : ''}` });
    const fill = el('span');
    fill.style.width = `${value.toFixed(1)}%`;
    box.append(fill);
    return box;
  }

  function card(label, valueText, subText, percent, spark) {
    const box = el('div', { class: 'mb-metric' }, [
      el('div', { class: 'mb-metric-head' }, [
        el('span', { class: 'mb-metric-label', text: label }),
        el('span', { class: 'mb-metric-value', text: valueText }),
      ]),
    ]);
    if (subText) box.append(el('div', { class: 'mb-metric-sub', text: subText }));
    if (percent != null) box.append(bar(percent));
    if (spark) box.append(el('div', { class: 'mb-spark-wrap', html: sparkline(spark) }));
    return box;
  }

  function toggles() {
    const saved = getMonitorBar();
    const box = el('div', { class: 'mb-section' }, [
      el('p', { class: 'mb-note', text: '메뉴 막대 아이콘 옆에 표시할 항목' }),
      el('div', { class: 'mb-toggles' }),
    ]);
    const list = box.querySelector('.mb-toggles');
    MONITOR_ITEMS.forEach((item) => {
      const input = el('input', { type: 'checkbox', 'aria-label': `메뉴 막대에 ${item.label} 표시` });
      input.checked = saved[item.id] === true;
      input.addEventListener('change', () => {
        setMonitorBar({ [item.id]: input.checked });
        setStatus(input.checked ? `메뉴 막대에 ${item.label} 표시` : `메뉴 막대에서 ${item.label} 뺌`);
      });
      list.append(el('label', { class: 'mb-toggle-row' }, [input, el('span', { text: item.label }), el('em', { text: item.hint })]));
    });
    return box;
  }

  function render() {
    wrap.innerHTML = '';
    if (error) {
      wrap.append(el('p', { class: 'mb-empty mb-error', text: error }));
    } else if (!metrics) {
      wrap.append(el('p', { class: 'mb-empty', text: '지표를 읽는 중…' }));
    } else {
      const m = metrics;
      const ramUsed = formatBytes(m.ramUsed || 0);
      const ramTotal = formatBytes(m.ramTotal || 0);
      const diskUsed = formatBytes(m.diskUsed || 0);
      const diskTotal = formatBytes(m.diskTotal || 0);
      wrap.append(el('div', { class: 'mb-mon' }, [
        card('CPU', `${(m.cpuPercent || 0).toFixed(1)}%`, m.loadText || '', m.cpuPercent, history.cpu),
        card('RAM', `${(m.ramPercent || 0).toFixed(1)}%`, `${ramUsed} / ${ramTotal}`, m.ramPercent),
        card('SSD', `${(m.diskPercent || 0).toFixed(1)}%`, `${diskUsed} / ${diskTotal}`, m.diskPercent),
        card('네트워크', `↓ ${formatRate(m.netDown)}`, `↑ ${formatRate(m.netUp)}`, null, history.down),
        batteryCard(m),
      ]));
      setLive(m.cpuPercent != null ? `CPU ${(m.cpuPercent || 0).toFixed(0)}%` : '');
    }
    wrap.append(toggles());
  }

  function batteryCard(m) {
    if (m.batteryPercent == null) {
      return card('배터리', '없음', '전원 연결 데스크톱', null);
    }
    const parts = [];
    if (m.batteryState) parts.push(String(m.batteryState));
    if (m.batteryCycles != null) parts.push(`사이클 ${m.batteryCycles}`);
    if (m.batteryHealth != null) parts.push(`최대 성능 ${m.batteryHealth}%`);
    return card('배터리', `${m.batteryPercent}%`, parts.join(' · '), m.batteryPercent);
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
        history.up.push(Number(metrics.netUp) || 0);
        if (history.cpu.length > 40) history.cpu.shift();
        if (history.down.length > 40) history.down.shift();
        if (history.up.length > 40) history.up.shift();
      }
    } catch (err) {
      error = String((err && err.message) || err || '시스템 지표를 읽지 못했습니다');
    } finally {
      busy = false;
      render();
    }
  }

  render();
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

async function mountShelf(host) {
  const wrap = el('div', { class: 'mb-section' });
  host.append(wrap);
  let memo = '';
  try { memo = localStorage.getItem(MEMO_KEY) || ''; } catch { memo = ''; }
  let saveTimer = 0;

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
      emit('tip://shelf-changed', null);
      setStatus('메모를 저장했습니다', 1200);
    }, 350);
  });

  const chips = el('div', { class: 'mb-chips' });
  const dropHint = el('div', { class: 'mb-drop-hint', text: 'Finder 에서 파일을 이 패널로 끌어다 놓으면 임시 보관함에 담깁니다' });

  function files() {
    try {
      const parsed = JSON.parse(localStorage.getItem(SHELF_SUMMARY_KEY) || 'null');
      return Array.isArray(parsed) ? parsed.filter((item) => item && item.name) : [];
    } catch {
      return [];
    }
  }

  function render() {
    wrap.innerHTML = '';
    wrap.append(el('p', { class: 'mb-note', text: '빠른 메모' }), memoBox);
    const list = files();
    wrap.append(el('p', { class: 'mb-note', text: list.length ? `보관한 파일 ${list.length}개` : '보관한 파일이 없습니다' }));
    chips.innerHTML = '';
    list.forEach((file) => {
      const remove = el('button', { type: 'button', 'aria-label': `${file.name} 빼기`, title: '빼기' , html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>' });
      remove.addEventListener('click', () => {
        emit('tip://shelf-remove', { name: file.name });
        setStatus(`${file.name} 뺐습니다`);
        setTimeout(render, 120);
      });
      const chip = el('span', { class: 'mb-chip' }, [
        el('b', { text: file.name }),
        el('span', { text: formatBytes(Number(file.size) || 0) }),
        remove,
      ]);
      chips.append(chip);
    });
    if (!list.length) chips.append(dropHint);
    wrap.append(chips);

    if (list.length) {
      const clear = el('button', { class: 'mb-btn', type: 'button', text: '모두 비우기' });
      clear.addEventListener('click', () => {
        emit('tip://shelf-clear', null);
        setStatus('보관함을 비웠습니다');
        setTimeout(render, 120);
      });
      wrap.append(el('div', { class: 'mb-links' }, [clear]));
    }
    setLive(list.length ? `${list.length}개` : '');
  }

  render();

  const offChanged = listen('tip://shelf-changed', () => render());
  const offDrag = listen('tip://shelf-drag', (event) => {
    dropHint.classList.toggle('is-over', !!(event && event.payload));
  });
  const offDrop = listen('tip://shelf-drop', () => setTimeout(render, 400));
  const interval = setInterval(() => {
    // 다른 창(노치)에서 바뀐 요약을 따라간다.
    const key = `${localStorage.getItem(SHELF_SUMMARY_KEY) || ''}`;
    if (key !== render.last) { render.last = key; render(); }
  }, 1500);
  render.last = `${localStorage.getItem(SHELF_SUMMARY_KEY) || ''}`;
  return () => {
    clearTimeout(saveTimer);
    offChanged();
    offDrag();
    offDrop();
    clearInterval(interval);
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

const initial = new URLSearchParams(location.search).get('module') || 'calendar';
open(initial);

if (EVENT && typeof EVENT.listen === 'function') {
  // 아이콘을 다시 누를 때마다 그 화면을 새로 그린다 — 클립보드·캘린더 값이 낡지 않게.
  EVENT.listen('tip://popover-show', (event) => {
    const module = event && event.payload && event.payload.module;
    if (module) open(module);
  }).catch(() => {});
}
