/**
 * TIP · 원형 퀵 런처 (radial) — v1.30.0, 카테고리 2단 가지치기 v1.38.0
 *
 * 마우스 커서 자리에 8조각 원형 메뉴를 띄운다. 조각은 여백(gap)으로 나뉜 둥근 부채꼴이고,
 * 칸마다 모듈 아이콘과 짧은 이름이 함께 있다. 고른(호버·키보드) 조각은 딥그린(#2E5E4E)으로
 * 밝아지고 흰 아이콘·글자가 되며, 가운데 허브가 그 모듈의 이름과 'Enter 열기 · Esc 닫기'를 보여 준다.
 *
 * v1.38.0 — 칸에 모듈뿐 아니라 **분류**도 둘 수 있다(tip.radialFavorites.v1 의 'cat:<id>').
 *   · 분류 칸은 옅은 틴트 + '›' 로 구분한다.
 *   · 분류 칸에 마우스를 올리면(또는 방향키로 고르면) 바깥 동심원(SUB_INNER~SUB_OUTER)에
 *     그 분류에서 켜 둔 모듈들이 가지치기처럼 펼쳐진다. 하위 칸을 누르거나 Enter 로 실행한다.
 *   · 창은 640×640 이고 가운데 380px 원형 링은 그대로다(바깥은 투명). Rust 의 RADIAL_W·H 도 640.
 *
 * 닫히는 때 — 마우스가 원(반지름 177pt) 밖으로 나갈 때 · Esc · 빈 곳 클릭 · 다른 앱 클릭.
 *   2단 메뉴가 펼쳐진 동안에는 바깥 반지름(SUB_OUTER + 14)까지 허용한다(JS 판정 + Rust 감시 둘 다).
 *   '다른 앱 클릭'은 Rust 가 커서·앞 앱을 70ms 마다 보며 처리한다(패널이 비활성이라
 *   포커스 이벤트가 오지 않는다).
 *
 * 즐겨찾기 8칸은 환경설정 → 메뉴·노치에서 정하고(localStorage tip.radialFavorites.v1),
 * 비어 있는 칸은 홈에 보이는 모듈이 시계 방향으로 채운다.
 */

import { listModules, getModule, visibleCategories } from '../modules/registry.js';
import { moduleState, getRadialFavorites, RADIAL_SLOTS, RADIAL_CATEGORY_PREFIX } from './store.js';

/* 창(640×640)과 같은 좌표계 — 가운데 380px 링이 그대로 보이도록 반지름은 그대로 둔다. */
const SIZE = 640;
const CENTER = SIZE / 2;
const OUTER = 177;
const INNER = 74;
const GAP_DEG = 5;
const CORNER = 12;
/* 2단 하위 메뉴 — 바깥 동심원 부채꼴. */
const SUB_INNER = 190;
const SUB_OUTER = 300;
const SUB_GAP_DEG = 2.2;
const SUB_CORNER = 8;
const SUB_MIN_SPAN = 62;
const SUB_MAX_SPAN = 200;
const SUB_STEP_SPAN = 30;
const HUB_HINT = 'Enter 열기 · Esc 닫기';
const HUB_CAT_HINT = '→ 하위 메뉴 · Esc 닫기';
const TIP_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="4" y="4" width="7" height="7" rx="1.6"/><rect x="13" y="4" width="7" height="7" rx="1.6"/><rect x="4" y="13" width="7" height="7" rx="1.6"/><rect x="13" y="13" width="7" height="7" rx="1.6"/></svg>';
const EMPTY_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 6v12M6 12h12"/></svg>';
const CAT_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M3.5 7.5A2 2 0 0 1 5.5 5.5h3.4l1.8 2.2h7.3a2 2 0 0 1 2 2v7.3a2 2 0 0 1-2 2h-12a2 2 0 0 1-2-2z"/></svg>';

const host = document.getElementById('radial');
const doc = window.__TAURI__ && window.__TAURI__.core ? window.__TAURI__.core : null;

function invoke(command, args) {
  if (!doc) return Promise.resolve(null);
  return doc.invoke(command, args || {}).catch((error) => {
    console.warn('[TIP radial]', command, error);
    return null;
  });
}

function hide() {
  setSubOpen(false);
  invoke('hide_radial');
}

let slots = [];
let hoverIndex = -1;      // 가운데 링에서 고른 칸
let activeCat = -1;       // 하위 메뉴가 펼쳐진 분류 칸(없으면 -1)
let subHot = -1;          // 하위 칸에서 고른 자리
let subModules = [];      // 펼쳐진 분류의 모듈 목록
let subSlider = null;     // <g> — 지우고 다시 그린다
let subItemsEl = null;    // <div> — 하위 칸의 아이콘·이름
let subOpenSent = false;

const rad = (deg) => (deg * Math.PI) / 180;
const point = (radius, deg) => [CENTER + radius * Math.cos(rad(deg)), CENTER + radius * Math.sin(rad(deg))];
const round = (value) => Number(value.toFixed(2));

/** 시계 방향 8조각 — 12시 방향에서 시작한다. */
function sectorAngles(index) {
  const step = 360 / RADIAL_SLOTS;
  return {
    start: -90 + index * step + GAP_DEG / 2,
    end: -90 + (index + 1) * step - GAP_DEG / 2,
    mid: -90 + index * step + step / 2,
  };
}

/**
 * 둥근 모서리 부채꼴(v1.36.1) — 바깥·안쪽 호의 네 모서리를 반지름 corner 로 깎는다.
 * 각 모서리에서 들어오는/나가는 방향으로 corner 만큼 물러난 뒤 2차 베지어로 잇는다.
 * v1.38.0 — 반지름·각도를 받게 넓혀 2단 하위 부채꼴에도 같은 모양을 쓴다.
 */
function arcPath(start, end, inner, outer, corner) {
  const [ox1, oy1] = point(outer, start);
  const [ox2, oy2] = point(outer, end);
  const [ix2, iy2] = point(inner, end);
  const [ix1, iy1] = point(inner, start);

  // 모서리별 단위 방향 — 안쪽으로 들어오는 방향(in), 바깥으로 나가는 방향(out).
  const inOuterStart = [Math.cos(rad(start)), Math.sin(rad(start))];
  const outOuterStart = [-Math.sin(rad(start)), Math.cos(rad(start))];
  const inOuterEnd = [-Math.sin(rad(end)), Math.cos(rad(end))];
  const outOuterEnd = [-Math.cos(rad(end)), -Math.sin(rad(end))];
  const inInnerEnd = [-Math.cos(rad(end)), -Math.sin(rad(end))];
  const outInnerEnd = [Math.sin(rad(end)), -Math.cos(rad(end))];
  const inInnerStart = [Math.sin(rad(start)), -Math.cos(rad(start))];
  const outInnerStart = [Math.cos(rad(start)), Math.sin(rad(start))];

  const shift = ([x, y], [dx, dy], sign) => [round(x + dx * corner * sign), round(y + dy * corner * sign)];
  const [sx, sy] = shift([ox1, oy1], outOuterStart, 1);
  const [oxe, oye] = shift([ox2, oy2], inOuterEnd, -1);
  const [oxa, oya] = shift([ox2, oy2], outOuterEnd, 1);
  const [iex, iey] = shift([ix2, iy2], inInnerEnd, -1);
  const [ixa, iya] = shift([ix2, iy2], outInnerEnd, 1);
  const [isx, isy] = shift([ix1, iy1], inInnerStart, -1);
  const [isa, isaY] = shift([ix1, iy1], outInnerStart, 1);
  const [oex, oey] = shift([ox1, oy1], inOuterStart, -1);

  return [
    `M ${sx} ${sy}`,
    `A ${outer} ${outer} 0 0 1 ${oxe} ${oye}`,
    `Q ${round(ox2)} ${round(oy2)} ${oxa} ${oya}`,
    `L ${iex} ${iey}`,
    `Q ${round(ix2)} ${round(iy2)} ${ixa} ${iya}`,
    `A ${inner} ${inner} 0 0 0 ${isx} ${isy}`,
    `Q ${round(ix1)} ${round(iy1)} ${isa} ${isaY}`,
    `L ${oex} ${oey}`,
    `Q ${round(ox1)} ${round(oy1)} ${sx} ${sy}`,
    'Z',
  ].join(' ');
}

function sectorPath(index) {
  const { start, end } = sectorAngles(index);
  return arcPath(start, end, INNER, OUTER, CORNER);
}

/** 2단 메뉴의 각도 — 분류 조각의 가운데를 중심으로 모듈 수만큼 넓게 편다. */
function subAngles(catIndex, index, count) {
  const { mid } = sectorAngles(catIndex);
  const span = Math.min(SUB_MAX_SPAN, Math.max(SUB_MIN_SPAN, count * SUB_STEP_SPAN));
  const step = span / count;
  const start = mid - span / 2 + index * step;
  return {
    start: start + SUB_GAP_DEG / 2,
    end: start + step - SUB_GAP_DEG / 2,
    mid: start + step / 2,
  };
}

/** 아이콘·이름을 놓을 자리 — 같은 반지름 위, 조각 가운데 방향. */
function itemPoint(index, radius) {
  const { mid } = sectorAngles(index);
  const [x, y] = point(radius, mid);
  return { left: (x / SIZE) * 100, top: (y / SIZE) * 100 };
}

function subItemPoint(catIndex, index, count, radius) {
  const { mid } = subAngles(catIndex, index, count);
  const [x, y] = point(radius, mid);
  return { left: (x / SIZE) * 100, top: (y / SIZE) * 100 };
}

function shortName(mod) {
  const text = String((mod && (mod.shortName || mod.name)) || '');
  return text.length > 6 ? `${text.slice(0, 5)}…` : text;
}

/** 분류 이름 — 좁은 조각에 맞춘 짧은 이름. */
const CATEGORY_SHORT = { mac: 'Mac 도구', media: '사진·영상', calc: '계산·조회', dev: '개발·디자인' };
function categoryShort(cat) {
  return CATEGORY_SHORT[cat.id] || cat.label;
}

/** 칸의 저장값 하나를 해석한다 — 모듈 id · 'cat:<id>' · 빈 칸. */
function parseSlot(value) {
  if (!value || typeof value !== 'string') return null;
  if (value.startsWith(RADIAL_CATEGORY_PREFIX)) {
    const id = value.slice(RADIAL_CATEGORY_PREFIX.length);
    const cat = visibleCategories().find((entry) => entry.id === id);
    return cat ? { kind: 'category', id: value, cat } : null;
  }
  const mod = getModule(value);
  return mod ? { kind: 'module', id: value, mod } : null;
}

/** 분류 안에서 켜 둔 모듈 — 홈(레지스트리) 순서. */
function categoryModules(cat) {
  return listModules().filter((mod) => mod.category === cat.id && moduleState(mod).enabled);
}

/** 즐겨찾기 8칸을 지금 켜 둔 모듈로 채운다 — 빈 칸은 홈 순서대로. */
function resolveSlots() {
  const favorites = getRadialFavorites();
  const enabled = listModules().filter((mod) => moduleState(mod).enabled);
  const used = new Set();
  const out = new Array(RADIAL_SLOTS).fill(null);

  favorites.forEach((value, index) => {
    const slot = parseSlot(value);
    if (!slot) return;
    if (slot.kind === 'module' && !moduleState(slot.mod).enabled) return;
    if (slot.kind === 'category' && !categoryModules(slot.cat).length) return;
    out[index] = slot;
    used.add(slot.id);
  });

  const filler = enabled.filter((mod) => !used.has(mod.id));
  let cursor = 0;
  for (let index = 0; index < RADIAL_SLOTS; index += 1) {
    if (out[index]) continue;
    while (cursor < filler.length && used.has(filler[cursor].id)) cursor += 1;
    const next = filler[cursor] || null;
    if (next) {
      used.add(next.id);
      cursor += 1;
      out[index] = { kind: 'module', id: next.id, mod: next };
    }
  }
  return out;
}

function slotName(slot) {
  if (!slot) return '';
  if (slot.kind === 'category') return `${categoryShort(slot.cat)} ›`;
  return slot.mod.name;
}

function slotIcon(slot) {
  if (!slot) return EMPTY_ICON;
  return slot.kind === 'category' ? CAT_ICON : (slot.mod.icon || EMPTY_ICON);
}

/** 2단 메뉴가 펼쳐졌는지 Rust 에도 알린다 — 커서 감시의 바깥 반지름이 함께 넓어진다. */
function setSubOpen(open) {
  if (open === subOpenSent) return;
  subOpenSent = open;
  invoke('radial_submenu', { open });
}

function setCenter(slot, hint) {
  const icon = host.querySelector('.radial-center-icon');
  const name = host.querySelector('.radial-center-name');
  const hintEl = host.querySelector('.radial-center-hint');
  if (!icon || !name || !hintEl) return;
  if (slot) {
    icon.innerHTML = slotIcon(slot);
    name.textContent = slotName(slot);
  } else {
    icon.innerHTML = TIP_ICON;
    name.textContent = 'TIP';
  }
  hintEl.textContent = hint || HUB_HINT;
}

function setHot(index) {
  if (index === hoverIndex) return;
  hoverIndex = index;
  host.querySelectorAll('.radial-sector').forEach((node) => {
    if (node.closest('.radial-sub-group')) return;
    node.classList.toggle('is-hot', Number(node.dataset.index) === index);
  });
  host.querySelectorAll('.radial-item').forEach((node) => {
    if (node.dataset.sub !== undefined) return;
    node.classList.toggle('is-hot', Number(node.dataset.index) === index);
  });
  const slot = index >= 0 ? slots[index] : null;
  if (!slot || slot.kind !== 'category') {
    paintSubmenu(-1);
    setCenter(slot, null);
    return;
  }
  paintSubmenu(index);
  const count = subModules.length;
  setCenter(slot, count ? HUB_CAT_HINT : '켜 둔 모듈 없음');
}

function setSubHot(index) {
  if (index === subHot) return;
  subHot = index;
  host.querySelectorAll('[data-sub]').forEach((node) => {
    node.classList.toggle('is-hot', Number(node.dataset.sub) === index);
  });
  const mod = index >= 0 ? subModules[index] : null;
  if (mod) setCenter({ kind: 'module', mod }, HUB_HINT);
  else if (activeCat >= 0 && slots[activeCat]) setCenter(slots[activeCat], HUB_CAT_HINT);
}

/** 하위 칸(2단)을 그리고, 지난 것은 지운다. index < 0 이면 접는다. */
function paintSubmenu(catIndex) {
  if (catIndex === activeCat) {
    // 같은 분류 — 목록만 최신으로 맞춘다(설정이 바뀌었을 수 있다).
    return;
  }
  activeCat = catIndex;
  subHot = -1;
  subModules = [];
  if (subSlider) {
    subSlider.remove();
    subSlider = null;
  }
  if (subItemsEl) {
    subItemsEl.remove();
    subItemsEl = null;
  }
  if (catIndex < 0) {
    setSubOpen(false);
    return;
  }
  const slot = slots[catIndex];
  if (!slot || slot.kind !== 'category') {
    setSubOpen(false);
    return;
  }
  subModules = categoryModules(slot.cat);
  if (!subModules.length) {
    setSubOpen(false);
    return;
  }

  const svg = host.querySelector('svg');
  const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  group.setAttribute('class', 'radial-sub-group');
  subModules.forEach((mod, index) => {
    const angles = subAngles(catIndex, index, subModules.length);
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', arcPath(angles.start, angles.end, SUB_INNER, SUB_OUTER, SUB_CORNER));
    path.dataset.sub = String(index);
    path.setAttribute('class', 'radial-sub');
    path.addEventListener('pointerenter', () => setSubHot(index));
    path.addEventListener('click', (event) => {
      event.stopPropagation();
      runModule(mod);
    });
    group.append(path);
  });
  svg.append(group);
  subSlider = group;

  const items = document.createElement('div');
  items.className = 'radial-sub-items';
  subModules.forEach((mod, index) => {
    const item = document.createElement('div');
    item.className = 'radial-sub-item';
    item.dataset.sub = String(index);
    item.style.pointerEvents = 'none';
    const pos = subItemPoint(catIndex, index, subModules.length, (SUB_INNER + SUB_OUTER) / 2);
    item.style.left = `${pos.left}%`;
    item.style.top = `${pos.top}%`;
    const icon = document.createElement('span');
    icon.className = 'radial-item-icon';
    icon.innerHTML = mod.icon || EMPTY_ICON;
    const name = document.createElement('span');
    name.className = 'radial-item-name';
    name.textContent = shortName(mod);
    item.append(icon, name);
    items.append(item);
  });
  host.append(items);
  subItemsEl = items;
  setSubOpen(true);
}

function runModule(mod) {
  if (!mod) return;
  hide();
  invoke('open_tool', { id: mod.id, title: mod.name });
}

function runSlot(index) {
  const slot = slots[index];
  if (!slot) return;
  if (slot.kind === 'category') {
    // 분류 칸 누름 = 하위 메뉴 열기(첫 칸 선택). 실행은 하위 칸 클릭이나 Enter 로 한다.
    if (activeCat !== index) setHot(index);
    if (subModules.length) setSubHot(0);
    return;
  }
  runModule(slot.mod);
}

function render() {
  slots = resolveSlots();
  host.innerHTML = '';
  activeCat = -1;
  subHot = -1;
  subSlider = null;
  subItemsEl = null;
  subModules = [];
  setSubOpen(false);

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${SIZE} ${SIZE}`);
  svg.setAttribute('aria-hidden', 'true');

  slots.forEach((slot, index) => {
    const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    group.setAttribute('class', `radial-sector${slot ? '' : ' is-empty'}${slot && slot.kind === 'category' ? ' is-cat' : ''}`);
    group.dataset.index = String(index);
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', sectorPath(index));
    group.append(path);

    group.addEventListener('pointerenter', () => {
      // 분류 칸으로 다시 들어오면 하위 선택을 놓는다(가운데 허브도 분류로 돌아간다).
      if (activeCat === index && subHot >= 0) setSubHot(-1);
      setHot(index);
    });
    group.addEventListener('click', (event) => {
      event.stopPropagation();
      runSlot(index);
    });
    svg.append(group);
  });

  host.append(svg);

  // 조각 위 아이콘 + 이름 — SVG 좌표를 %로 옮겨 창 크기가 달라도 같은 자리에 놓는다.
  slots.forEach((slot, index) => {
    const item = document.createElement('div');
    item.className = `radial-item${slot ? '' : ' is-empty'}${slot && slot.kind === 'category' ? ' is-cat' : ''}`;
    item.dataset.index = String(index);
    item.setAttribute('role', 'menuitem');
    item.setAttribute('aria-label', slot
      ? `${slotName(slot).replace(' ›', '')}${slot.kind === 'category' ? ' 분류, 하위 메뉴 열기' : ' 열기'}`
      : '빈 칸');
    const iconPos = itemPoint(index, (OUTER + INNER) / 2 + 2);
    item.style.left = `${iconPos.left}%`;
    item.style.top = `${iconPos.top}%`;

    const icon = document.createElement('span');
    icon.className = 'radial-item-icon';
    icon.innerHTML = slotIcon(slot);
    const name = document.createElement('span');
    name.className = 'radial-item-name';
    name.textContent = slot ? (slot.kind === 'category' ? slotName(slot) : shortName(slot.mod)) : '빈 칸';
    item.append(icon, name);
    host.append(item);
  });

  const center = document.createElement('div');
  center.className = 'radial-center';
  center.innerHTML = `<div class="radial-center-icon"></div><div class="radial-center-name"></div><div class="radial-center-hint">${HUB_HINT}</div>`;
  host.append(center);
  setCenter(null);
  hoverIndex = -1;
}

/* ------------------------------ 닫기 규칙 ------------------------------ */

function distanceFromCenter(event) {
  const rect = host.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  return Math.hypot(x - CENTER, y - CENTER);
}

/** 지금 허용하는 바깥 반지름 — 2단 메뉴가 펼쳐진 동안은 SUB_OUTER + 14 (Rust 감시와 같은 값). */
function outerLimit() {
  return activeCat >= 0 ? SUB_OUTER + 14 : OUTER + 14;
}

document.addEventListener('pointermove', (event) => {
  if (distanceFromCenter(event) > outerLimit()) hide();
}, true);

// 창 안이지만 원 밖(투명한 모서리)을 누르면 닫는다.
host.addEventListener('click', (event) => {
  if (distanceFromCenter(event) > (activeCat >= 0 ? SUB_OUTER : OUTER)) hide();
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    event.preventDefault();
    if (activeCat >= 0 && subHot >= 0) {
      setSubHot(-1);
      return;
    }
    hide();
    return;
  }
  if (event.key === 'Enter') {
    event.preventDefault();
    if (subHot >= 0 && subModules[subHot]) runModule(subModules[subHot]);
    else runSlot(hoverIndex >= 0 ? hoverIndex : 0);
    return;
  }
  // 방향키로 조각을 옮겨 고른다(↔ 은 시계 방향 8칸). 분류가 펼쳐져 있으면 하위 칸으로 들어간다.
  if (event.key === 'ArrowRight' || event.key === 'ArrowDown'
    || event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
    event.preventDefault();
    const forward = event.key === 'ArrowRight' || event.key === 'ArrowDown';
    if (activeCat >= 0 && subHot >= 0) {
      const next = subHot + (forward ? 1 : -1);
      if (next < 0) setSubHot(-1);
      else setSubHot(Math.min(next, subModules.length - 1));
      return;
    }
    if (activeCat >= 0 && forward && subModules.length) {
      setSubHot(0);
      return;
    }
    const step = forward ? 1 : -1;
    const next = hoverIndex < 0 ? (step > 0 ? 0 : RADIAL_SLOTS - 1)
      : (hoverIndex + step + RADIAL_SLOTS) % RADIAL_SLOTS;
    setHot(next);
    return;
  }
  // 1~8 로도 고를 수 있다.
  const number = Number(event.key);
  if (Number.isInteger(number) && number >= 1 && number <= RADIAL_SLOTS) {
    event.preventDefault();
    const index = number - 1;
    if (slots[index] && slots[index].kind === 'category') {
      setHot(index);
      if (subModules.length) setSubHot(0);
      return;
    }
    runSlot(index);
  }
});

// Rust 가 띄울 때마다 즐겨찾기를 다시 읽고 가운데를 비운다.
if (window.__TAURI__?.event?.listen) {
  window.__TAURI__.event.listen('tip://radial-show', () => {
    render();
  }).catch(() => { /* 이벤트를 못 들으면 처음 그린 상태로 둔다 */ });
}

// 다른 창(환경설정)에서 즐겨찾기를 바꾸면 다음에 띄울 때 반영된다 — 미리 다시 그려 둔다.
window.addEventListener('storage', (event) => {
  if (event.key === 'tip.radialFavorites.v1') render();
});

render();
