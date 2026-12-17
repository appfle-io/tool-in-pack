/* TIP · 엣지 독 (A안) — 화면 베젤에 붙는 물방울 독 (v1.41.0, macOS 앱 전용)
 *
 * 화면 오른쪽(또는 왼쪽) 베젤에 세로 원형 진행률 링(CPU·메모리·SSD·배터리 + 설정)이 붙어 있다.
 * 링에 마우스를 올리거나 링을 눌러 고정하면, 그 옆으로 카드가 오목 필렛(물방울)으로 이어져 나온다.
 * 도형은 js/bubble-geom.js 가 한 붓 SVG 패스로 계산하고, 이 파일은 수치·내용·창 크기를 맡는다.
 *
 * 창은 Rust(mac/src-tauri/src/edge_dock.rs)가 만든다.
 *   · 자리 — 화면 베젤에 밀착하고 세로 가운데. 화면에 붙는 쪽(좌/우)은 환경설정 값(tip.edgeDock.v1).
 *   · 크기 — 이 화면이 잰 기둥 폭/높이(닫힘) 또는 기둥+카드(열림)를 bash 없이 그대로 알린다
 *            (edge_dock_resize). Rust 는 받은 값을 그대로 쓰고 위치만 다시 잡는다.
 *   · 자동 숨김 — 켜 두면 Rust 가 커서를 살피다가 베젤에 닿으면 창을 보이고(`tip://edge-dock-peek`),
 *                 커서가 기둥 밖으로 나가면(=이 화면이 edge_dock_peek(false) 를 부르면) 창을 숨긴다.
 *
 * macOS 가 아닌 곳(브라우저 미리보기)에서는 표본 수치로 같은 화면을 그린다 — 모양 확인용이다.
 */

import { getEdgeDockSettings, syncStore } from './store.js';
import { dockBubblePath } from './bubble-geom.js';

const TAURI = !!(window.__TAURI__ && window.__TAURI__.core);

const dockEl = document.getElementById('dock');
const stripEl = document.getElementById('dock-strip');
const bubbleEl = document.getElementById('dock-bubble');
const pathEl = document.getElementById('dock-path');
const shapeEl = document.getElementById('dock-shape');
const titleEl = document.getElementById('bubble-title');
const figuresEl = document.getElementById('bubble-figures');
const noteEl = document.getElementById('bubble-note');
const toolsEl = document.getElementById('bubble-tools');
const pinEl = document.getElementById('bubble-pin');
const pinLabelEl = document.getElementById('bubble-pin-label');

const RING_IDS = ['cpu', 'ram', 'disk', 'battery'];
/** 링 원 둘레 — r=19 (css/edge-dock.css 의 svg viewBox 44 기준). */
const RING_CIRCUMFERENCE = 2 * Math.PI * 19;

let metrics = null;
let pollTimer = null;
let pollBusy = false;
let polledOnce = false;
let visible = !getEdgeDockSettings().autoHide;
let active = null;          // 열린 카드의 종류('cpu'|'ram'|'disk'|'battery')
let pinned = false;         // 📌 고정 — 마우스가 떠나도 카드를 남긴다
let openTimer = null;
let closeTimer = null;

/** 브라우저 미리보기용 표본 수치 — macOS 가 아니면 이 값으로 화면을 그린다. */
const SAMPLE = {
  cpuPercent: 26,
  cpuCount: 8,
  loadText: '부하 1.84 1.72 1.61',
  ramUsed: 10.9 * 1024 ** 3,
  ramTotal: 16 * 1024 ** 3,
  ramPercent: 68,
  diskUsed: 252 * 1024 ** 3,
  diskTotal: 494 * 1024 ** 3,
  diskPercent: 52,
  batteryPercent: 84,
  batteryState: '충전 중',
  batteryRemaining: '4:12',
  batteryCharging: true,
  batteryCycles: 132,
  batteryHealth: 96,
  thermalLimit: 0,
};

function invoke(command, args) {
  if (!TAURI) return Promise.resolve(null);
  return window.__TAURI__.core.invoke(command, args || {});
}

/* ------------------------------ 수치 ------------------------------ */

/** 바이트 → "10.9 GB". 소수 첫째 자리까지(용량은 반올림해도 오해가 없다). */
function gb(bytes) {
  const value = Number(bytes) || 0;
  if (value <= 0) return '0';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let index = 0;
  let size = value;
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024;
    index += 1;
  }
  const digits = index >= 3 ? 1 : 0;
  return `${size.toFixed(digits)} ${units[index]}`;
}

/** 채움 정도에 따른 색 단계 — 75% 부터 주의, 90% 부터 위험. */
function toneOf(percent) {
  if (percent >= 90) return 'high';
  if (percent >= 75) return 'warn';
  return 'normal';
}

function paintRing(id, percent, text) {
  const ringEl = document.getElementById(`ring-${id}`);
  const arcEl = document.getElementById(`ring-${id}-arc`);
  const valueEl = document.getElementById(`ring-${id}-value`);
  if (!ringEl || !arcEl || !valueEl) return;
  const clamped = Math.max(0, Math.min(100, Number(percent) || 0));
  arcEl.setAttribute('stroke-dasharray', RING_CIRCUMFERENCE.toFixed(2));
  arcEl.setAttribute('stroke-dashoffset', (RING_CIRCUMFERENCE * (1 - clamped / 100)).toFixed(2));
  // 배터리는 '많을수록 나음'이라 색 기준이 반대다(잔량이 적을 때 주의·위험).
  ringEl.dataset.tone = id === 'battery' ? toneOf(100 - clamped) : toneOf(clamped);
  valueEl.textContent = text;
  ringEl.setAttribute('aria-label', `${ringEl.querySelector('.ring-label').textContent} ${text}`);
}

/** 지금 설정에서 보일 링 목록 — 꺼 둔 링과 값이 없는 배터리는 빼고, 위에서 아래로 그린다. */
function visibleRings() {
  const { rings } = getEdgeDockSettings();
  return RING_IDS.filter((id) => {
    if (!rings[id]) return false;
    if (id === 'battery') return !!(metrics && metrics.batteryPercent !== null && metrics.batteryPercent !== undefined);
    return true;
  });
}

function paint() {
  if (!metrics) return;
  paintRing('cpu', metrics.cpuPercent, `${Math.round(metrics.cpuPercent)}%`);
  paintRing('ram', metrics.ramPercent, `${Math.round(metrics.ramPercent)}%`);
  paintRing('disk', metrics.diskPercent, `${Math.round(metrics.diskPercent)}%`);
  if (metrics.batteryPercent !== null && metrics.batteryPercent !== undefined) {
    paintRing('battery', metrics.batteryPercent, `${Math.round(metrics.batteryPercent)}%`);
  }

  RING_IDS.forEach((id) => {
    const ringEl = document.getElementById(`ring-${id}`);
    if (!ringEl) return;
    const shown = visibleRings().includes(id);
    // 배터리가 없는 맥(데스크톱)에서는 숨긴다 — 0% 로 보이면 고장처럼 읽힌다.
    ringEl.hidden = !shown;
  });
  document.getElementById('dock-settings').hidden = false;

  if (active) paintBubble(active);
  layout();
}

async function poll() {
  if (pollBusy) return;
  if (!TAURI) {
    metrics = { ...SAMPLE };
    paint();
    return;
  }
  // 자동 숨김으로 창이 가려져 있어도 첫 한 번은 읽는다 — 커서를 대자마자 0% 가 아니라 진짜 값이 보이게.
  if (!visible && !active && polledOnce) return;
  pollBusy = true;
  try {
    const next = await invoke('sysmon_snapshot');
    if (next && typeof next === 'object') {
      metrics = next;
      polledOnce = true;
      paint();
    }
  } catch (error) {
    console.warn('[TIP edge-dock] sysmon:', error);
  } finally {
    pollBusy = false;
  }
}

/**
 * 2.5초마다 수치를 새로 읽는다. 숨은 동안(자동 숨김 + 커서 없음)에는 쉰다 —
 * 보이지 않는 창이 top(1초짜리 명령)을 계속 돌리면 배터리만 축낸다.
 */
function startPolling() {
  clearInterval(pollTimer);
  pollTimer = setInterval(() => {
    if (!visible && !active) return;
    poll();
  }, 2500);
}

/* ------------------------------ 카드 내용 ------------------------------ */

function figure(value, unit, label) {
  const box = document.createElement('div');
  box.className = 'bubble-figure';
  const big = document.createElement('b');
  big.textContent = value;
  if (unit) {
    const small = document.createElement('small');
    small.textContent = ` ${unit}`;
    big.append(small);
  }
  const caption = document.createElement('span');
  caption.textContent = label;
  box.append(big, caption);
  return box;
}

function toolButton(text, onClick, primary = false) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = primary ? 'bubble-tool primary' : 'bubble-tool';
  button.textContent = text;
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    onClick();
  });
  return button;
}

function openModule(id, title) {
  invoke('open_tool', { id, title: title || '' }).catch(() => {});
}

function bubbleContent(kind) {
  if (!metrics) return { title: '', figures: [], note: '', tools: [] };
  if (kind === 'cpu') {
    return {
      title: 'CPU',
      figures: [
        figure(`${Math.round(metrics.cpuPercent)}`, '%', '지금 사용'),
        figure(`${metrics.cpuCount || 0}`, '코어', '논리 코어'),
      ],
      note: metrics.loadText || '부하 값을 읽지 못했습니다.',
      tools: [
        toolButton('시스템 모니터', () => openModule('system-monitor', '시스템 모니터'), true),
        toolButton('활성 상태 보기', () => invoke('open_system_pane', { kind: 'activity' }).catch(() => {})),
      ],
    };
  }
  if (kind === 'ram') {
    const total = metrics.ramTotal || 0;
    const used = metrics.ramUsed || 0;
    return {
      title: '메모리 (RAM)',
      figures: [
        figure(gb(used), '', '사용 중'),
        figure(gb(Math.max(0, total - used)), '', '여유 공간'),
      ],
      note: `전체 ${gb(total)} · ${Math.round(metrics.ramPercent)}% 사용`,
      tools: [
        toolButton('시스템 모니터', () => openModule('system-monitor', '시스템 모니터'), true),
        toolButton('활성 상태 보기', () => invoke('open_system_pane', { kind: 'activity' }).catch(() => {})),
      ],
    };
  }
  if (kind === 'disk') {
    const total = metrics.diskTotal || 0;
    const used = metrics.diskUsed || 0;
    return {
      title: '저장 공간 (SSD)',
      figures: [
        figure(gb(used), '', '사용 중'),
        figure(gb(Math.max(0, total - used)), '', '여유 공간'),
      ],
      note: `전체 ${gb(total)} · ${Math.round(metrics.diskPercent)}% 사용`,
      tools: [
        toolButton('맥 청소기', () => openModule('mac-cleaner', '맥 청소기'), true),
        toolButton('저장 공간 설정', () => invoke('open_system_pane', { kind: 'storage' }).catch(() => {})),
      ],
    };
  }
  const charging = metrics.batteryCharging ? '충전 중' : '충전 중 아님';
  const remaining = metrics.batteryRemaining && metrics.batteryRemaining !== '0:00'
    ? ` · 남은 시간 ${metrics.batteryRemaining}`
    : '';
  const cycles = Number.isFinite(metrics.batteryCycles) ? ` · 사이클 ${metrics.batteryCycles}회` : '';
  return {
    title: '배터리',
    figures: [
      figure(`${Math.round(metrics.batteryPercent ?? 0)}`, '%', '남은 잔량'),
      figure(metrics.batteryState || charging, '', charging),
    ],
    note: `${charging}${remaining}${cycles}`.trim(),
    tools: [
      toolButton('배터리 설정', () => invoke('open_system_pane', { kind: 'battery' }).catch(() => {}), true),
    ],
  };
}

function paintBubble(kind) {
  const content = bubbleContent(kind);
  titleEl.textContent = content.title;
  figuresEl.replaceChildren(...content.figures);
  noteEl.textContent = content.note || '';
  noteEl.hidden = !content.note;
  toolsEl.replaceChildren(...content.tools);
  pinEl.setAttribute('aria-pressed', String(pinned && active === kind));
  pinLabelEl.textContent = pinned && active === kind ? '고정됨' : '고정';
}

/* ------------------------------ 크기·도형 ------------------------------ */

/** 지금 화면이 필요한 창 크기 — 기둥만(닫힘) 또는 기둥+카드(열림). */
function measure() {
  const stripW = Math.round(stripEl.getBoundingClientRect().width) || 72;
  const stripH = Math.round(stripEl.getBoundingClientRect().height) || 320;
  if (!active) return { open: false, width: stripW, height: stripH, stripW, stripH, bubbleW: 0, bubbleH: 0 };

  // 카드는 창 폭 밖으로 밀려 있어도 offsetWidth/scrollHeight 로 필요 크기를 잰다.
  const bubbleW = Math.round(bubbleEl.offsetWidth) || 292;
  const bubbleH = Math.min(Math.round(bubbleEl.scrollHeight), Math.round(window.innerHeight) - 16) || 160;
  return {
    open: true,
    width: stripW + bubbleW,
    height: Math.max(stripH, bubbleH),
    stripW,
    stripH,
    bubbleW,
    bubbleH,
  };
}

let layoutFrame = 0;
let lastSent = '';

/** 크기를 재서 창에 알리고, 기둥+카드를 잇는 물방울 패스를 새로 그린다. */
function layout() {
  cancelAnimationFrame(layoutFrame);
  layoutFrame = requestAnimationFrame(() => {
    const side = getEdgeDockSettings().side;
    // 상태를 먼저 바꿔야 카드가 화면에 올라온 뒤 실제 크기를 잴 수 있다(CSS 가 idle 일 때 숨긴다).
    dockEl.dataset.side = side;
    dockEl.dataset.state = active ? 'open' : 'idle';
    bubbleEl.hidden = !active;
    const size = measure();

    if (size.open) {
      shapeEl.setAttribute('viewBox', `0 0 ${size.width} ${size.height}`);
      pathEl.setAttribute('d', dockBubblePath({
        width: size.width,
        height: size.height,
        stripW: size.stripW,
        stripH: size.stripH,
        bubbleW: size.bubbleW,
        bubbleH: size.bubbleH,
        fillet: 18,
        radius: 18,
        side,
      }));
    } else {
      pathEl.setAttribute('d', '');
    }

    const signature = `${size.open ? 1 : 0}:${size.width}x${size.height}:${side}`;
    if (signature === lastSent) return;
    lastSent = signature;
    invoke('edge_dock_resize', {
      open: size.open,
      width: size.width,
      height: size.height,
    }).catch(() => { /* 창이 아직 없으면 다음 layout 이 다시 알린다 */ });
  });
}

/* ------------------------------ 열기·닫기 ------------------------------ */

function openBubble(kind, { pin = false } = {}) {
  clearTimeout(openTimer);
  clearTimeout(closeTimer);
  if (pin) pinned = true;
  active = kind;
  RING_IDS.forEach((id) => {
    const ringEl = document.getElementById(`ring-${id}`);
    if (ringEl) ringEl.classList.toggle('is-on', id === kind);
  });
  paintBubble(kind);
  bubbleEl.hidden = false;
  layout();
}

function closeBubble({ force = false } = {}) {
  clearTimeout(closeTimer);
  if (pinned && !force) return;
  if (force) pinned = false;
  active = null;
  RING_IDS.forEach((id) => {
    const ringEl = document.getElementById(`ring-${id}`);
    if (ringEl) ringEl.classList.remove('is-on');
  });
  bubbleEl.hidden = true;
  pinEl.setAttribute('aria-pressed', 'false');
  pinLabelEl.textContent = '고정';
  layout();
}

/* ------------------------------ 이벤트 ------------------------------ */

RING_IDS.forEach((id) => {
  const ringEl = document.getElementById(`ring-${id}`);
  if (!ringEl) return;
  ringEl.addEventListener('mouseenter', () => {
    clearTimeout(closeTimer);
    clearTimeout(openTimer);
    openTimer = setTimeout(() => openBubble(id), 90);
  });
  ringEl.addEventListener('mouseleave', () => {
    clearTimeout(openTimer);
    clearTimeout(closeTimer);
    closeTimer = setTimeout(() => closeBubble(), 260);
  });
  ringEl.addEventListener('click', (event) => {
    event.stopPropagation();
    if (active === id && pinned) {
      closeBubble({ force: true });
      return;
    }
    openBubble(id, { pin: true });
  });
  ringEl.addEventListener('focus', () => {
    clearTimeout(closeTimer);
    openBubble(id);
  });
});

bubbleEl.addEventListener('mouseenter', () => clearTimeout(closeTimer));
bubbleEl.addEventListener('mouseleave', () => {
  clearTimeout(closeTimer);
  closeTimer = setTimeout(() => closeBubble(), 260);
});

pinEl.addEventListener('click', (event) => {
  event.stopPropagation();
  if (pinned) {
    closeBubble({ force: true });
  } else if (active) {
    pinned = true;
    paintBubble(active);
  }
});

document.getElementById('dock-settings').addEventListener('click', () => {
  invoke('open_main', { module: null, settings: true }).catch(() => {});
});

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  if (active) closeBubble({ force: true });
});

/* 커서가 기둥 밖으로 나가면 창을 숨긴다 — 자동 숨김일 때만. Rust 가 창을 숨긴다. */
dockEl.addEventListener('mouseleave', () => {
  if (!getEdgeDockSettings().autoHide || active || pinned) return;
  visible = false;
  clearInterval(pollTimer);
  invoke('edge_dock_peek', { inside: false }).catch(() => {});
});

/** 설정을 다시 읽어 기둥·카드를 맞춘다(환경설정에서 바꾸면 바로). */
function applySettings() {
  // 다른 창(환경설정)이 값을 바꿨다 — 이 창의 저장값 캐시를 버리고 다시 읽는다.
  syncStore();
  const { enabled, side, autoHide, rings } = getEdgeDockSettings();
  dockEl.dataset.side = side;
  dockEl.dataset.hidden = enabled ? '0' : '1';
  RING_IDS.forEach((id) => {
    const ringEl = document.getElementById(`ring-${id}`);
    if (!ringEl) return;
    if (!rings[id]) ringEl.hidden = true;
  });
  if (!enabled) {
    closeBubble({ force: true });
    return;
  }
  visible = !autoHide;
  if (autoHide) startPolling();
  paint();
  layout();
}

/* 다른 창(환경설정)이 값을 바꾸면 새로 그린다. */
if (TAURI) {
  window.__TAURI__.event.listen('tip://edge-dock-refresh', () => applySettings());
  // 자동 숨김 — Rust 가 베젤에 커서가 닿았을 때 창을 보이며 보낸다.
  window.__TAURI__.event.listen('tip://edge-dock-peek', (event) => {
    visible = !(event && event.payload === false);
    if (visible) {
      poll();
      startPolling();
    } else {
      clearInterval(pollTimer);
      if (!pinned) closeBubble({ force: true });
    }
  });
  // 테마가 바뀌면 도형 색(변수)이 따라 바뀐다 — 다시 재기만 하면 된다.
  window.__TAURI__.event.listen('tip://notch-refresh', () => applySettings());
}

window.addEventListener('resize', () => layout());

// 카드 내용(수치·글자)이 바뀌어 높이가 달라지면 도형과 창 크기를 다시 맞춘다.
if (typeof ResizeObserver === 'function') {
  let lastHeight = 0;
  const observer = new ResizeObserver(() => {
    if (!active) return;
    const height = Math.round(bubbleEl.scrollHeight);
    if (Math.abs(height - lastHeight) < 1) return;
    lastHeight = height;
    layout();
  });
  observer.observe(bubbleEl);
}

/* 시작 */
if (!TAURI) document.body.dataset.preview = '1';
applySettings();
poll();
startPolling();
