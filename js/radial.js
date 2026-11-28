/**
 * TIP · 원형 퀵 런처 (radial) — v1.30.0
 *
 * 마우스 커서 자리에 8조각 원형 메뉴를 띄운다. 조각 위에 마우스를 올리면 딥그린(#2E5E4E)으로
 * 밝아지고 가운데에 모듈 이름이 뜬다. 누르면 Rust 의 open_tool 로 그 모듈이 전체화면 앱 위에서
 * 열리고, 창은 hide 만 한다(절대 닫지 않는다).
 *
 * 닫히는 때 — 마우스가 원(반지름 170pt) 밖으로 나갈 때 · Esc · 빈 곳 클릭 · 다른 앱 클릭.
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
const OUTER = 170;
const INNER = 62;
const GAP_DEG = 1.6;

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

/** 시계 방향 8조각 — 12시 방향에서 시작한다. */
function sectorPath(index) {
  const step = 360 / RADIAL_SLOTS;
  const start = -90 + index * step + GAP_DEG / 2;
  const end = -90 + (index + 1) * step - GAP_DEG / 2;
  const rad = (deg) => (deg * Math.PI) / 180;
  const p = (radius, deg) => [CENTER + radius * Math.cos(rad(deg)), CENTER + radius * Math.sin(rad(deg))];
  const [x1, y1] = p(OUTER, start);
  const [x2, y2] = p(OUTER, end);
  const [x3, y3] = p(INNER, end);
  const [x4, y4] = p(INNER, start);
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${OUTER} ${OUTER} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)} `
    + `L ${x3.toFixed(2)} ${y3.toFixed(2)} A ${INNER} ${INNER} 0 0 0 ${x4.toFixed(2)} ${y4.toFixed(2)} Z`;
}

function sectorLabelPoint(index) {
  const step = 360 / RADIAL_SLOTS;
  const mid = -90 + index * step + step / 2;
  const radius = (OUTER + INNER) / 2 + 4;
  const rad = (mid * Math.PI) / 180;
  return { x: CENTER + radius * Math.cos(rad), y: CENTER + radius * Math.sin(rad) };
}

function shortName(name) {
  const text = String(name || '');
  return text.length > 7 ? `${text.slice(0, 6)}…` : text;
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
    icon.innerHTML = mod.icon || '';
    name.textContent = mod.name;
    hint.textContent = '누르면 열립니다';
  } else {
    icon.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="4" y="4" width="7" height="7" rx="1.6"/><rect x="13" y="4" width="7" height="7" rx="1.6"/><rect x="4" y="13" width="7" height="7" rx="1.6"/><rect x="13" y="13" width="7" height="7" rx="1.6"/></svg>';
    name.textContent = 'TIP';
    hint.textContent = '8개 즐겨찾기';
  }
}

function setHot(index) {
  if (index === hoverIndex) return;
  hoverIndex = index;
  host.querySelectorAll('.radial-sector').forEach((node) => {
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

  const ring = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  ring.setAttribute('class', 'radial-ring');
  ring.setAttribute('cx', String(CENTER));
  ring.setAttribute('cy', String(CENTER));
  ring.setAttribute('r', String(OUTER));
  svg.append(ring);

  slots.forEach((mod, index) => {
    const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    group.setAttribute('class', `radial-sector${mod ? '' : ' is-empty'}`);
    group.dataset.index = String(index);
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', sectorPath(index));
    group.append(path);

    const label = sectorLabelPoint(index);
    const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    text.setAttribute('x', label.x.toFixed(1));
    text.setAttribute('y', label.y.toFixed(1));
    text.setAttribute('text-anchor', 'middle');
    text.setAttribute('dominant-baseline', 'central');
    text.textContent = mod ? shortName(mod.name) : '빈 칸';
    group.append(text);

    group.addEventListener('pointerenter', () => setHot(index));
    group.addEventListener('pointerleave', () => { if (hoverIndex === index) setHot(-1); });
    group.addEventListener('click', (event) => {
      event.stopPropagation();
      openSlot(index);
    });
    svg.append(group);
  });

  host.append(svg);

  const center = document.createElement('div');
  center.className = 'radial-center';
  center.innerHTML = '<div class="radial-center-icon"></div><div class="radial-center-name"></div><div class="radial-center-hint"></div>';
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
