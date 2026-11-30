/**
 * TIP · 원형 퀵 런처 (radial) — v1.30.0, 디자인 개편 v1.36.1
 *
 * 마우스 커서 자리에 8조각 원형 메뉴를 띄운다. 조각은 여백(gap)으로 나뉜 둥근 부채꼴이고,
 * 칸마다 모듈 아이콘과 짧은 이름이 함께 있다. 고른(호버·키보드) 조각은 딥그린(#2E5E4E)으로
 * 밝아지고 흰 아이콘·글자가 되며, 가운데 허브가 그 모듈의 이름과 'Enter 열기 · Esc 닫기'를 보여 준다.
 * 누르면 Rust 의 open_tool 로 그 모듈이 전체화면 앱 위에서 열리고, 창은 hide 만 한다(절대 닫지 않는다).
 *
 * 닫히는 때 — 마우스가 원(반지름 176pt) 밖으로 나갈 때 · Esc · 빈 곳 클릭 · 다른 앱 클릭.
 * 마지막 둘 중 '다른 앱 클릭'은 Rust 가 커서·앞 앱을 70ms 마다 보며 처리한다(패널이 비활성이라
 * 포커스 이벤트가 오지 않는다).
 *
 * 즐겨찾기 8칸은 환경설정 → 메뉴·노치에서 정하고(localStorage tip.radialFavorites.v1),
 * 비어 있는 칸은 홈에 보이는 모듈이 시계 방향으로 채운다.
 */

import { listModules, getModule } from '../modules/registry.js';
import { moduleState, getRadialFavorites, RADIAL_SLOTS } from './store.js';

const SIZE = 380;
const CENTER = SIZE / 2;
const OUTER = 177;
const INNER = 74;
const GAP_DEG = 5;
const CORNER = 12;
const HUB_HINT = 'Enter 열기 · Esc 닫기';
const TIP_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="4" y="4" width="7" height="7" rx="1.6"/><rect x="13" y="4" width="7" height="7" rx="1.6"/><rect x="4" y="13" width="7" height="7" rx="1.6"/><rect x="13" y="13" width="7" height="7" rx="1.6"/></svg>';
const EMPTY_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 6v12M6 12h12"/></svg>';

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
  invoke('hide_radial');
}

let slots = [];
let hoverIndex = -1;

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
 * 둥근 모서리 부채꼴(v1.36.1) — 바깥·안쪽 호의 네 모서리를 반지름 CORNER 로 깎는다.
 * 각 모서리에서 들어오는/나가는 방향으로 CORNER 만큼 물러난 뒤 2차 베지어로 잇는다.
 */
function sectorPath(index) {
  const { start, end } = sectorAngles(index);
  const [ox1, oy1] = point(OUTER, start);
  const [ox2, oy2] = point(OUTER, end);
  const [ix2, iy2] = point(INNER, end);
  const [ix1, iy1] = point(INNER, start);

  // 모서리별 단위 방향 — 안쪽으로 들어오는 방향(in), 바깥으로 나가는 방향(out).
  const inOuterStart = [Math.cos(rad(start)), Math.sin(rad(start))];
  const outOuterStart = [-Math.sin(rad(start)), Math.cos(rad(start))];
  const inOuterEnd = [-Math.sin(rad(end)), Math.cos(rad(end))];
  const outOuterEnd = [-Math.cos(rad(end)), -Math.sin(rad(end))];
  const inInnerEnd = [-Math.cos(rad(end)), -Math.sin(rad(end))];
  const outInnerEnd = [Math.sin(rad(end)), -Math.cos(rad(end))];
  const inInnerStart = [Math.sin(rad(start)), -Math.cos(rad(start))];
  const outInnerStart = [Math.cos(rad(start)), Math.sin(rad(start))];

  const shift = ([x, y], [dx, dy], sign) => [round(x + dx * CORNER * sign), round(y + dy * CORNER * sign)];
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
    `A ${OUTER} ${OUTER} 0 0 1 ${oxe} ${oye}`,
    `Q ${round(ox2)} ${round(oy2)} ${oxa} ${oya}`,
    `L ${iex} ${iey}`,
    `Q ${round(ix2)} ${round(iy2)} ${ixa} ${iya}`,
    `A ${INNER} ${INNER} 0 0 0 ${isx} ${isy}`,
    `Q ${round(ix1)} ${round(iy1)} ${isa} ${isaY}`,
    `L ${oex} ${oey}`,
    `Q ${round(ox1)} ${round(oy1)} ${sx} ${sy}`,
    'Z',
  ].join(' ');
}

/** 아이콘·이름을 놓을 자리 — 같은 반지름 위, 조각 가운데 방향. */
function itemPoint(index, radius) {
  const { mid } = sectorAngles(index);
  const [x, y] = point(radius, mid);
  return { left: (x / SIZE) * 100, top: (y / SIZE) * 100 };
}

function shortName(mod) {
  const text = String((mod && (mod.shortName || mod.name)) || '');
  return text.length > 6 ? `${text.slice(0, 5)}…` : text;
}

/** 즐겨찾기 8칸을 지금 켜 둔 모듈로 채운다 — 빈 칸은 홈 순서대로. */
function resolveSlots() {
  const favorites = getRadialFavorites();
  const enabled = listModules().filter((mod) => moduleState(mod).enabled);
  const used = new Set(favorites.filter(Boolean));
  const filler = enabled.filter((mod) => !used.has(mod.id));
  let cursor = 0;
  return favorites.map((id) => {
    const mod = id ? getModule(id) : null;
    if (mod && moduleState(mod).enabled) return mod;
    while (cursor < filler.length && used.has(filler[cursor].id)) cursor += 1;
    const next = filler[cursor] || null;
    if (next) {
      used.add(next.id);
      cursor += 1;
    }
    return next;
  });
}

function setCenter(mod) {
  const icon = host.querySelector('.radial-center-icon');
  const name = host.querySelector('.radial-center-name');
  const hint = host.querySelector('.radial-center-hint');
  if (mod) {
    icon.innerHTML = mod.icon || EMPTY_ICON;
    name.textContent = mod.name;
  } else {
    icon.innerHTML = TIP_ICON;
    name.textContent = 'TIP';
  }
  hint.textContent = HUB_HINT;
}

function setHot(index) {
  if (index === hoverIndex) return;
  hoverIndex = index;
  host.querySelectorAll('.radial-sector').forEach((node) => {
    node.classList.toggle('is-hot', Number(node.dataset.index) === index);
  });
  host.querySelectorAll('.radial-item').forEach((node) => {
    node.classList.toggle('is-hot', Number(node.dataset.index) === index);
  });
  setCenter(index >= 0 ? slots[index] : null);
}

function openSlot(index) {
  const mod = slots[index];
  if (!mod) return;
  hide();
  invoke('open_tool', { id: mod.id, title: mod.name });
}

function render() {
  slots = resolveSlots();
  host.innerHTML = '';

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${SIZE} ${SIZE}`);
  svg.setAttribute('aria-hidden', 'true');

  slots.forEach((mod, index) => {
    const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    group.setAttribute('class', `radial-sector${mod ? '' : ' is-empty'}`);
    group.dataset.index = String(index);
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', sectorPath(index));
    group.append(path);

    group.addEventListener('pointerenter', () => setHot(index));
    group.addEventListener('pointerleave', () => { if (hoverIndex === index) setHot(-1); });
    group.addEventListener('click', (event) => {
      event.stopPropagation();
      openSlot(index);
    });
    svg.append(group);
  });

  host.append(svg);

  // 조각 위 아이콘 + 이름 — SVG 좌표를 %로 옮겨 창 크기가 달라도 같은 자리에 놓는다.
  slots.forEach((mod, index) => {
    const item = document.createElement('div');
    item.className = `radial-item${mod ? '' : ' is-empty'}`;
    item.dataset.index = String(index);
    item.setAttribute('role', 'menuitem');
    item.setAttribute('aria-label', mod ? mod.name : '빈 칸');
    const iconPos = itemPoint(index, (OUTER + INNER) / 2 + 2);
    item.style.left = `${iconPos.left}%`;
    item.style.top = `${iconPos.top}%`;

    const icon = document.createElement('span');
    icon.className = 'radial-item-icon';
    icon.innerHTML = mod ? (mod.icon || EMPTY_ICON) : EMPTY_ICON;
    const name = document.createElement('span');
    name.className = 'radial-item-name';
    name.textContent = mod ? shortName(mod) : '빈 칸';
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

document.addEventListener('pointermove', (event) => {
  if (distanceFromCenter(event) > OUTER + 14) hide();
}, true);

// 창 안이지만 원 밖(투명한 모서리)을 누르면 닫는다.
host.addEventListener('click', (event) => {
  if (distanceFromCenter(event) > OUTER) hide();
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    event.preventDefault();
    hide();
    return;
  }
  if (event.key === 'Enter') {
    event.preventDefault();
    openSlot(hoverIndex >= 0 ? hoverIndex : 0);
    return;
  }
  // 방향키로 조각을 옮겨 고른다(↔ 은 시계 방향 8칸).
  if (event.key === 'ArrowRight' || event.key === 'ArrowDown'
    || event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
    event.preventDefault();
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
    const next = hoverIndex < 0 ? (step > 0 ? 0 : RADIAL_SLOTS - 1)
      : (hoverIndex + step + RADIAL_SLOTS) % RADIAL_SLOTS;
    setHot(next);
    return;
  }
  // 1~8 로도 고를 수 있다.
  const number = Number(event.key);
  if (Number.isInteger(number) && number >= 1 && number <= RADIAL_SLOTS) {
    event.preventDefault();
    openSlot(number - 1);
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
