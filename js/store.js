/* Persisted shell settings (modules, theme, accent). */

const KEY = 'tip.settings.v1';

const defaults = { modules: {} };

let cache = null;

/* 다른 창(노치 아일랜드)에 설정이 바뀌었음을 알린다. (v1.12.2)
   Tauri 의 창은 localStorage 가 같아도 storage 이벤트가 늘 닿지 않는다. 그래서 값을 바꾼 쪽이
   직접 tip://notch-refresh 를 보내고, 노치 창은 그때 테마·색·위젯 목록을 다시 읽어 그린다.
   웹(PWA) 브라우저에서는 알릴 다른 창이 없으니 조용히 넘어간다. */
function notifyWindows() {
  try {
    const tauri = window.__TAURI__;
    if (!tauri || !tauri.event) return;
    const send = () => {
      if (typeof tauri.event.emitTo === 'function') return tauri.event.emitTo('notch', 'tip://notch-refresh', null);
      if (typeof tauri.event.emit === 'function') return tauri.event.emit('tip://notch-refresh');
      return null;
    };
    Promise.resolve().then(send).catch(() => { /* 못 알려도 값은 저장됐다 */ });
  } catch { /* Tauri 가 아니면 알릴 창도 없다 */ }
}

function read() {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    cache = parsed && typeof parsed === 'object' ? { ...defaults, ...parsed } : { ...defaults };
    if (!cache.modules || typeof cache.modules !== 'object') cache.modules = {};
  } catch {
    cache = { ...defaults, modules: {} };
  }
  return cache;
}

function write() {
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    /* private mode / quota — settings simply do not persist */
  }
  notifyWindows();
}

export function moduleState(module) {
  // v1.30.0 — 사진 모자이크가 이미지 편집으로 합쳐졌다. 예전에 끄거나 고정해 둔 값은 새 모듈이 이어받는다.
  // v1.31.0 — 영상 2종(GIF·모자이크)은 영상 편집으로, 텍스트 2종은 텍스트 도구로 합쳐졌다.
  const settings = read().modules;
  const legacy = LEGACY_MODULE_IDS[module.id];
  const saved = settings[module.id] || (legacy ? firstSaved(settings, legacy) : null) || {};
  return {
    enabled: typeof saved.enabled === 'boolean' ? saved.enabled : module.defaultEnabled !== false,
    pinned: typeof saved.pinned === 'boolean' ? saved.pinned : module.defaultPinned === true,
  };
}

/** 통합된 모듈의 예전 id → 새 id (여러 개면 앞의 것을 먼저 본다). */
const LEGACY_MODULE_IDS = {
  'image-editor': ['photo-privacy'],
  'video-editor': ['video-gif', 'video-mosaic'],
  'text-tools': ['text-counter', 'text-diff'],
};

function firstSaved(settings, ids) {
  for (const id of ids) {
    if (settings[id]) return settings[id];
  }
  return null;
}

export function setModuleState(id, patch) {
  const settings = read();
  const current = settings.modules[id] || {};
  settings.modules[id] = { ...current, ...patch };
  write();
  return settings.modules[id];
}

export function resetSettings() {
  cache = { ...defaults, modules: {} };
  write();
}

/* 홈 카드 순서 — 섹션별 module id 배열. (v1.8.0, v1.12.2 섹션 개편)
   { pinned: [...], document: [...], media: [...], dev: [...], utility: [...], online: [...] }
   배열에 없는 모듈(새로 추가된 모듈)은 원래(레지스트리) 순서대로 뒤에 붙는다. */

const ORDER_KEY = 'tip.order.v1';
/* 홈 섹션 id — modules/registry.js 의 CATEGORIES 순서와 같아야 한다.
   v1.16.0 — 여섯 묶음(docs·media·file·calc·dev·mac)으로 개편했다.
   예전 저장값(tip.order.v1 = { document: [...], utility: [...], online: [...] })은
   읽을 때 새 분류로 옮겨 담는다 — 핀과 모듈별 순서가 그대로 남는다. */
export const ORDER_SECTIONS = ['pinned', 'docs', 'media', 'file', 'calc', 'dev', 'game', 'mac'];

/* v1.16.0 이전 섹션 id → 지금 id. (이름만 바뀐 것) */
const ORDER_SECTION_ALIASES = { docs: 'docs', document: 'docs', media: 'media', dev: 'dev' };

/* 옛 분류에 섞여 있던 모듈이 새 분류에서 찾아갈 자리.
   'utility' 와 'online' 은 여러 새 분류로 흩어졌기 때문에 모듈 id 로 하나씩 정한다.
   표에 없는 id 는 default 로 간다. */
const LEGACY_ORDER_TARGETS = {
  document: { default: 'docs' },
  media: { default: 'media' },
  dev: { default: 'dev', 'text-diff': 'docs', 'icon-gen': 'media' },
  utility: {
    default: 'calc',
    'clipboard-history': 'mac',
    'qr-gen': 'media',
    'file-compress': 'file',
    'ocr-reader': 'docs',
    'drag-ocr': 'docs',
    'sticky-notes': 'mac',
    snippets: 'dev',
    'screen-picker': 'mac',
    'window-snap': 'mac',
    'bulk-rename': 'file',
    timer: 'calc',
    'unit-converter': 'calc',
  },
  online: { default: 'calc' },
};

let orderCache = null;

function readOrder() {
  if (orderCache) return orderCache;
  let parsed = null;
  try {
    parsed = JSON.parse(localStorage.getItem(ORDER_KEY) || 'null');
  } catch {
    parsed = null;
  }
  const next = {};
  ORDER_SECTIONS.forEach((section) => {
    const list = parsed && Array.isArray(parsed[section]) ? parsed[section] : [];
    next[section] = [...new Set(list.filter((id) => typeof id === 'string'))];
  });
  // 옛 이름으로 저장된 순서는 비어 있지 않을 때만 새 이름으로 가져온다.
  Object.entries(ORDER_SECTION_ALIASES).forEach(([oldId, newId]) => {
    const list = parsed && Array.isArray(parsed[oldId]) ? parsed[oldId] : [];
    if (!list.length) return;
    const merged = [...next[newId]];
    list.forEach((id) => {
      if (typeof id === 'string' && !merged.includes(id)) merged.push(id);
    });
    next[newId] = merged;
  });
  // v1.16.0 — 옛 'utility'·'online'·'dev' 목록을 모듈별 새 분류로 나눠 담는다.
  Object.entries(LEGACY_ORDER_TARGETS).forEach(([oldId, table]) => {
    const list = parsed && Array.isArray(parsed[oldId]) ? parsed[oldId] : [];
    if (!list.length) return;
    list.forEach((rawId) => {
      if (typeof rawId !== 'string') return;
      const id = rawId === 'drag-ocr' ? 'ocr-reader' : rawId;
      const target = table[id] || table.default;
      if (!next[target] || next[target].includes(id)) return;
      next[target].push(id);
    });
  });
  // v1.31.0 — 통합된 모듈의 예전 id 는 새 id 자리로 옮긴다(순서·고정이 그대로 이어진다).
  const MERGED_ORDER = { 'video-gif': 'video-editor', 'video-mosaic': 'video-editor', 'text-counter': 'text-tools', 'text-diff': 'text-tools', 'photo-privacy': 'image-editor' };
  ORDER_SECTIONS.forEach((section) => {
    const seen = new Set();
    next[section] = next[section]
      .map((id) => MERGED_ORDER[id] || id)
      .filter((id) => (seen.has(id) ? false : (seen.add(id), true)));
  });
  orderCache = next;
  return orderCache;
}

export function getSectionOrder(sectionId) {
  const list = readOrder()[sectionId];
  return list ? list.slice() : [];
}

export function setSectionOrder(sectionId, ids) {
  if (!ORDER_SECTIONS.includes(sectionId) || !Array.isArray(ids)) return;
  const order = readOrder();
  order[sectionId] = [...new Set(ids.filter((id) => typeof id === 'string'))];
  writeOrder(order);
}

export function hasSectionOrder() {
  return Object.values(readOrder()).some((list) => list.length > 0);
}

export function resetSectionOrder() {
  orderCache = {};
  ORDER_SECTIONS.forEach((section) => { orderCache[section] = []; });
  try {
    localStorage.removeItem(ORDER_KEY);
  } catch { /* 저장소를 못 쓰면 순서도 저장되지 않는다 */ }
  notifyWindows();
}

function writeOrder(order) {
  try {
    localStorage.setItem(ORDER_KEY, JSON.stringify(order));
  } catch {
    /* private mode / quota — 순서는 저장되지 않는다 */
  }
  notifyWindows();
}

/* 홈 분류(섹션) 순서 — 편집 모드에서 위/아래로 옮긴 순서. (v1.30.0)
   값: 분류 id 배열(예: ['media', 'docs', ...]). 배열에 없는 분류는 원래 순서대로 뒤에 붙는다.
   '고정됨'·'최근 사용'·'꺼진 모듈' 은 분류가 아니므로 여기에 넣지 않는다. */

const CATEGORY_ORDER_KEY = 'tip.categoryOrder.v1';

/** 이 기기에 저장된 분류 순서 — 모르는 값은 버린다. */
export function getCategoryOrder() {
  let parsed = null;
  try {
    parsed = JSON.parse(localStorage.getItem(CATEGORY_ORDER_KEY) || 'null');
  } catch {
    parsed = null;
  }
  if (!Array.isArray(parsed)) return [];
  return [...new Set(parsed.filter((id) => typeof id === 'string' && id.length < 24))];
}

export function setCategoryOrder(ids) {
  if (!Array.isArray(ids)) return;
  const next = [...new Set(ids.filter((id) => typeof id === 'string' && id.length < 24))];
  try {
    localStorage.setItem(CATEGORY_ORDER_KEY, JSON.stringify(next));
  } catch { /* 저장하지 못하면 이번에만 적용된다 */ }
  notifyWindows();
}

/** 저장된 분류 순서를 지운다 — registry 의 원래 순서로. */
export function resetCategoryOrder() {
  try {
    localStorage.removeItem(CATEGORY_ORDER_KEY);
  } catch { /* 지울 것이 없을 수도 있다 */ }
  notifyWindows();
}

export function hasCategoryOrder() {
  return getCategoryOrder().length > 0;
}

/* 반원 퀵바(메뉴 막대) 순서 — 카테고리와 무관한 module id 배열. (v1.9.0)
   값이 없으면 메인 화면 순서(고정됨 → 문서 → 미디어 → 유틸리티)를 따른다.
   꺼 둔 모듈의 id 도 배열에 남겨 두어, 다시 켰을 때 원래 자리로 돌아온다. */

const RADIAL_ORDER_KEY = 'tip.radialOrder.v1';

export function getRadialOrder() {
  let parsed = null;
  try {
    parsed = JSON.parse(localStorage.getItem(RADIAL_ORDER_KEY) || 'null');
  } catch {
    parsed = null;
  }
  if (!Array.isArray(parsed)) return [];
  return [...new Set(parsed.filter((id) => typeof id === 'string'))];
}

export function setRadialOrder(ids) {
  if (!Array.isArray(ids)) return;
  const next = [...new Set(ids.filter((id) => typeof id === 'string'))];
  try {
    localStorage.setItem(RADIAL_ORDER_KEY, JSON.stringify(next));
  } catch {
    /* 저장소를 못 쓰면 순서도 저장되지 않는다 */
  }
  notifyWindows();
}

export function hasRadialOrder() {
  return getRadialOrder().length > 0;
}

export function resetRadialOrder() {
  try {
    localStorage.removeItem(RADIAL_ORDER_KEY);
  } catch { /* 저장소를 못 쓰면 지울 것도 없다 */ }
  notifyWindows();
}

/* 반원 퀵바 순서 모드 — 'custom'(직접 정한 순서) | 'asc'(이름 오름차순) | 'desc'(내림차순).
   기본값 'custom' = 지금까지의 동작(메인 순서 또는 사용자가 바꾼 순서). (v1.10.0) */

const RADIAL_MODE_KEY = 'tip.radialOrderMode.v1';
export const RADIAL_MODES = ['custom', 'asc', 'desc'];

export function getRadialOrderMode() {
  try {
    const value = localStorage.getItem(RADIAL_MODE_KEY);
    return RADIAL_MODES.includes(value) ? value : 'custom';
  } catch {
    return 'custom';
  }
}

export function setRadialOrderMode(mode) {
  if (!RADIAL_MODES.includes(mode)) return;
  try {
    localStorage.setItem(RADIAL_MODE_KEY, mode);
  } catch { /* 저장하지 못하면 이번에만 적용된다 */ }
  notifyWindows();
}

/** 다른 창(반원 퀵바)에서 바뀐 설정을 다시 읽도록 캐시를 비운다. */
export function syncStore() {
  cache = null;
  orderCache = null;
  // v1.12.2 — 노치 위젯 설정 캐시도 버린다. 이걸 빼먹어서 환경설정에서 위젯을 꺼도
  // 노치 창은 예전 목록을 그대로 그리고 있었다(모듈 실행이 사라지지 않던 원인).
  notchCache = null;
  // v1.41.0 — 엣지 독 설정도 같은 이유로 함께 버린다(위치를 바꿔도 옛 자리에 남던 문제).
  edgeDockCache = null;
}

/* 메뉴 막대에 표시 — Mac 앱의 트레이 아이콘을 보일지. 기본값 ON. (v1.10.0) */

const MENUBAR_KEY = 'tip.menuBarVisible.v1';

export function getMenuBarVisible() {
  try {
    const saved = localStorage.getItem(MENUBAR_KEY);
    return saved === null ? true : saved === '1';
  } catch {
    return true;
  }
}

export function setMenuBarVisible(visible) {
  try {
    localStorage.setItem(MENUBAR_KEY, visible ? '1' : '0');
  } catch { /* 저장하지 못하면 이번 실행에만 적용된다 */ }
}

/* 반원 배경 불투명도 — 노치 반원·전체 보기 판 배경의 불투명도(%), 70~100. 기본 92. (v1.11.0)
   v1.17.0 — 최솟값을 35 → 70 으로 올린다. 그보다 낮으면 바탕화면이 비쳐 글자 대비가 4.5:1 아래로
   떨어졌다. 예전에 70 미만으로 저장한 값은 읽을 때 70 으로 올라간다(키 이름은 그대로 둔다). */

const QUICKBAR_OPACITY_KEY = 'tip.quickbarOpacity.v1';
export const QUICKBAR_OPACITY_MIN = 70;
export const QUICKBAR_OPACITY_MAX = 100;
export const QUICKBAR_OPACITY_DEFAULT = 92;

/** 저장된 값을 70~100 정수로 맞춰 돌려준다. 값이 없거나 이상하면 92. */
export function getQuickbarOpacity() {
  try {
    const saved = localStorage.getItem(QUICKBAR_OPACITY_KEY);
    if (saved === null) return QUICKBAR_OPACITY_DEFAULT;
    const value = Number(saved);
    if (!Number.isFinite(value)) return QUICKBAR_OPACITY_DEFAULT;
    return Math.round(Math.min(QUICKBAR_OPACITY_MAX, Math.max(QUICKBAR_OPACITY_MIN, value)));
  } catch {
    return QUICKBAR_OPACITY_DEFAULT;
  }
}

export function setQuickbarOpacity(percent) {
  const value = Number(percent);
  if (!Number.isFinite(value)) return;
  const clamped = Math.round(Math.min(QUICKBAR_OPACITY_MAX, Math.max(QUICKBAR_OPACITY_MIN, value)));
  try {
    localStorage.setItem(QUICKBAR_OPACITY_KEY, String(clamped));
  } catch { /* 저장하지 못하면 이번에만 적용된다 */ }
  notifyWindows();   // v1.17.0 — 열려 있는 노치 판에도 바로 반영(예전 반원 창은 700ms 폴링)
}

/* 노치 아일랜드 — macOS 앱 전용. 노치 자체와 위젯별 표시를 따로 켜고 끈다. (v1.12.1)
   값: { enabled, hoverOpen, startView, rotation, pillActivity,
         widgets: { media, calendar, shelf, timer, memo, recent, mirror, launcher } }
   기본값: 노치 자체와 '미디어·캘린더·웹캠 거울' 위젯은 OFF. 미디어·캘린더는 osascript 와
   macOS 권한(TCC)을 부르고 거울은 카메라를 열기 때문에, 사용자가 환경설정에서 켰을 때만
   동작한다. 나머지(임시 보관함·타이머·빠른 메모·최근 사용·켜 둔 모듈)는 권한 없이 가볍게 돌아 기본 ON.

   v1.17.0 — 반원 퀵바 창을 노치 창 안의 '간단히 보기'로 옮기면서 세 값을 더한다.
     startView    : 'simple'(반원, 기본) | 'full'(전체 보기) — 노치를 열 때 처음 보이는 화면
     rotation     : 'loop'(계속 회전, 기본) | 'bounded'(처음과 끝에서 멈춤) — 반원과 '켜 둔 모듈' 한 줄
     pillActivity : true(기본) — 닫힌 알약에 노래(이퀄라이저)·타이머(남은 시간)를 보인다
   예전 값에는 이 키가 없으므로 기본값이 곧 지금까지의 동작(메뉴 막대 클릭 → 반원, 계속 회전)이다. */

const NOTCH_KEY = 'tip.notch.v1';

export const NOTCH_START_VIEWS = ['simple', 'full'];
export const NOTCH_ROTATIONS = ['loop', 'bounded'];

/* hint 는 환경설정에 그대로 보인다 — 반원(간단히 보기)과 전체 보기 중 어디에 나오는지. */
export const NOTCH_WIDGETS = [
  { id: 'media', label: '미디어', hint: '반원에는 곡 제목, 전체 보기에서 재생 조절' },
  { id: 'calendar', label: '캘린더', hint: '반원에는 달력 아이콘, 전체 보기에는 다가오는 일정' },
  { id: 'shelf', label: '임시 보관함', hint: '반원에는 파일 개수, 전체 보기에는 파일 목록' },
  { id: 'timer', label: '타이머', hint: '반원에는 남은 시간, 전체 보기에서 타이머 조절' },
  { id: 'memo', label: '빠른 메모', hint: '전체 보기' },
  { id: 'recent', label: '최근 사용', hint: '전체 보기' },
  { id: 'mirror', label: '웹캠 거울', hint: '전체 보기' },
  { id: 'launcher', label: '켜 둔 모듈', hint: '전체 보기 아래 한 줄(반원 다이얼은 늘 보입니다)' },
];

let notchCache = null;

/* 위젯 기본값 — 권한이 필요한 미디어·캘린더·거울만 OFF. (v1.12.1) */
const NOTCH_WIDGET_DEFAULTS = {
  media: false,
  calendar: false,
  shelf: true,
  timer: true,
  memo: true,
  recent: true,
  mirror: false,
  launcher: true,
};

export function getNotchSettings() {
  if (notchCache) return notchCache;
  let parsed = null;
  try {
    parsed = JSON.parse(localStorage.getItem(NOTCH_KEY) || 'null');
  } catch {
    parsed = null;
  }
  const saved = parsed && typeof parsed === 'object' ? parsed : {};
  const widgets = {};
  NOTCH_WIDGETS.forEach(({ id }) => {
    const value = saved.widgets ? saved.widgets[id] : undefined;
    widgets[id] = typeof value === 'boolean' ? value : NOTCH_WIDGET_DEFAULTS[id] !== false;
  });
  notchCache = {
    enabled: saved.enabled === true,
    hoverOpen: saved.hoverOpen === true,
    // v1.17.0 — 모르는 값('abc', 숫자 등)은 기본값으로 돌린다.
    startView: NOTCH_START_VIEWS.includes(saved.startView) ? saved.startView : 'simple',
    rotation: NOTCH_ROTATIONS.includes(saved.rotation) ? saved.rotation : 'loop',
    pillActivity: saved.pillActivity !== false,
    widgets,
  };
  return notchCache;
}

function writeNotch(next) {
  notchCache = next;
  try {
    localStorage.setItem(NOTCH_KEY, JSON.stringify(next));
  } catch { /* 저장하지 못하면 이번 실행에만 적용된다 */ }
  notifyWindows();
}

export function setNotchEnabled(enabled) {
  const current = getNotchSettings();
  writeNotch({ ...current, enabled: !!enabled });
}

export function setNotchWidget(id, on) {
  if (!NOTCH_WIDGETS.some((widget) => widget.id === id)) return;
  const current = getNotchSettings();
  writeNotch({ ...current, widgets: { ...current.widgets, [id]: !!on } });
}

/* 마우스를 올려서 열기 — 기본 OFF(v1.12.3). 다른 앱을 쓰다 지나가듯 올려도 화면을 가리지 않게
   펼침은 클릭으로만 두고, 원하는 사람만 켜서 쓴다. */
export function setNotchHoverOpen(on) {
  const current = getNotchSettings();
  writeNotch({ ...current, hoverOpen: !!on });
}

/* v1.17.0 — 노치 시작 화면 · 모듈 회전 방식 · 닫힌 알약 표시 */
export function setNotchStartView(view) {
  if (!NOTCH_START_VIEWS.includes(view)) return;
  const current = getNotchSettings();
  writeNotch({ ...current, startView: view });
}

export function setNotchRotation(rotation) {
  if (!NOTCH_ROTATIONS.includes(rotation)) return;
  const current = getNotchSettings();
  writeNotch({ ...current, rotation });
}

export function setNotchPillActivity(on) {
  const current = getNotchSettings();
  writeNotch({ ...current, pillActivity: !!on });
}

/* 엣지 독 — 화면 베젤에 붙는 물방울 독(v1.41.0). macOS 앱 전용.
   값: { enabled, side: 'right'|'left', autoHide, rings: { cpu, ram, disk, battery } }
   · enabled  기본 ON — 이 기능을 달라고 해서 만든 판이라, 업데이트하면 바로 오른쪽 베젤에 붙는다.
   · side     'right'(오른쪽, 기본) | 'left'(왼쪽). 왼쪽이면 카드가 오른쪽으로 뻗는다.
   · autoHide 기본 ON — 평소에는 베젤에 붙은 얇은 기둥만 두고, 끄면 늘 보인다.
              (기둥은 폭 72px 이라 늘 떠 있어도 화면을 거의 가리지 않는다.)
   · rings    어떤 링을 보일지. 배터리는 배터리가 있는 맥에서만 값이 오므로 없으면 숨긴다. */

const EDGE_DOCK_KEY = 'tip.edgeDock.v1';

export const EDGE_DOCK_SIDES = ['right', 'left'];
export const EDGE_DOCK_RINGS = [
  { id: 'cpu', label: 'CPU' },
  { id: 'ram', label: '메모리' },
  { id: 'disk', label: '저장 공간' },
  { id: 'battery', label: '배터리' },
];

const EDGE_DOCK_DEFAULTS = {
  enabled: true,
  side: 'right',
  autoHide: true,
  rings: { cpu: true, ram: true, disk: true, battery: true },
};

let edgeDockCache = null;

export function getEdgeDockSettings() {
  if (edgeDockCache) return edgeDockCache;
  let parsed = null;
  try {
    parsed = JSON.parse(localStorage.getItem(EDGE_DOCK_KEY) || 'null');
  } catch {
    parsed = null;
  }
  const saved = parsed && typeof parsed === 'object' ? parsed : {};
  const rings = {};
  EDGE_DOCK_RINGS.forEach(({ id }) => {
    const value = saved.rings ? saved.rings[id] : undefined;
    rings[id] = typeof value === 'boolean' ? value : EDGE_DOCK_DEFAULTS.rings[id];
  });
  edgeDockCache = {
    enabled: typeof saved.enabled === 'boolean' ? saved.enabled : EDGE_DOCK_DEFAULTS.enabled,
    side: EDGE_DOCK_SIDES.includes(saved.side) ? saved.side : EDGE_DOCK_DEFAULTS.side,
    autoHide: typeof saved.autoHide === 'boolean' ? saved.autoHide : EDGE_DOCK_DEFAULTS.autoHide,
    rings,
  };
  return edgeDockCache;
}

/** 엣지 독 창에 '설정이 바뀌었다'고 알린다 — 그 창은 다시 읽어 기둥·카드를 새로 그린다. */
function notifyEdgeDock() {
  try {
    const tauri = window.__TAURI__;
    if (!tauri || !tauri.event || typeof tauri.event.emitTo !== 'function') return;
    Promise.resolve()
      .then(() => tauri.event.emitTo('edge-dock', 'tip://edge-dock-refresh', null))
      .catch(() => { /* 못 알려도 값은 저장됐다 */ });
  } catch { /* Tauri 가 아니면 알릴 창도 없다 */ }
}

function writeEdgeDock(next) {
  edgeDockCache = next;
  try {
    localStorage.setItem(EDGE_DOCK_KEY, JSON.stringify(next));
  } catch { /* 저장하지 못하면 이번 실행에만 적용된다 */ }
  notifyEdgeDock();
}

export function setEdgeDockEnabled(on) {
  const current = getEdgeDockSettings();
  writeEdgeDock({ ...current, enabled: !!on });
}

export function setEdgeDockSide(side) {
  if (!EDGE_DOCK_SIDES.includes(side)) return;
  const current = getEdgeDockSettings();
  writeEdgeDock({ ...current, side });
}

export function setEdgeDockAutoHide(on) {
  const current = getEdgeDockSettings();
  writeEdgeDock({ ...current, autoHide: !!on });
}

export function setEdgeDockRing(id, on) {
  if (!EDGE_DOCK_RINGS.some((ring) => ring.id === id)) return;
  const current = getEdgeDockSettings();
  writeEdgeDock({ ...current, rings: { ...current.rings, [id]: !!on } });
}

/* 전역 빠른 실행 검색 단축키 — macOS 앱이 이 값을 그대로 등록한다. (v1.12.0)
   표기: 'Alt+Space' · 'CmdOrCtrl+Shift+K' 같은 Tauri accelerator 문자열. */

const SEARCH_SHORTCUT_KEY = 'tip.searchShortcut.v1';
export const SEARCH_SHORTCUT_DEFAULT = 'Alt+Space';

export function getSearchShortcut() {
  try {
    const saved = localStorage.getItem(SEARCH_SHORTCUT_KEY);
    return saved && saved.trim() ? saved.trim() : SEARCH_SHORTCUT_DEFAULT;
  } catch {
    return SEARCH_SHORTCUT_DEFAULT;
  }
}

export function setSearchShortcut(accelerator) {
  const value = String(accelerator || '').trim();
  if (!value) return;
  try {
    localStorage.setItem(SEARCH_SHORTCUT_KEY, value);
  } catch { /* 저장하지 못하면 이번 실행에만 적용된다 */ }
}

/* 다른 탭·창에서 설정을 바꾸면 이 창도 새 값을 읽는다. */
try {
  window.addEventListener('storage', (event) => {
    if (!event.key || event.key === KEY || event.key === ORDER_KEY || event.key === CATEGORY_ORDER_KEY || event.key === RADIAL_ORDER_KEY || event.key === MENUBAR_KEY || event.key === RADIAL_MODE_KEY || event.key === QUICKBAR_OPACITY_KEY || event.key === NOTCH_KEY || event.key === EDGE_DOCK_KEY) {
      cache = null;
      orderCache = null;
      notchCache = null;
      edgeDockCache = null;
    }
  });
} catch { /* window 가 없는 환경 */ }

/* ---------------------- 원형 퀵 런처 (v1.30.0) ---------------------- */
// 맥 앱 전용. 마우스 커서 자리에 8조각 원형 메뉴를 띄워 즐겨찾기 모듈을 바로 연다.
//   favorites : module id 8칸(빈 칸은 null). 값의 주인은 화면이고 Rust 는 창만 띄운다.
//   shortcut  : 전역 단축키(기본 Control+Shift+Space). 검색 단축키와 같은 accelerator 표기.

export const RADIAL_SLOTS = 8;
export const RADIAL_SHORTCUT_DEFAULT = 'Control+Shift+Space';
/* v1.38.0 — 칸에 모듈 대신 분류를 둘 수 있다. 저장값은 'cat:<categoryId>' (예: 'cat:media').
   예전에 저장한 모듈 id 배열은 그대로 읽히므로 하위 호환이 유지된다. */
export const RADIAL_CATEGORY_PREFIX = 'cat:';

/** 저장값이 분류 칸이면 분류 id, 모듈 칸이면 null. */
export function radialCategoryId(value) {
  if (typeof value !== 'string' || !value.startsWith(RADIAL_CATEGORY_PREFIX)) return null;
  const id = value.slice(RADIAL_CATEGORY_PREFIX.length).trim();
  return id || null;
}

/** 분류 id → 칸 저장값. */
export function radialCategorySlot(categoryId) {
  return `${RADIAL_CATEGORY_PREFIX}${categoryId}`;
}
const RADIAL_FAVORITES_KEY = 'tip.radialFavorites.v1';
const RADIAL_SHORTCUT_KEY = 'tip.radialShortcut.v1';

/** 저장된 즐겨찾기 — 길이 8, 각 칸은 문자열 id 또는 null. */
export function getRadialFavorites() {
  let parsed = null;
  try {
    parsed = JSON.parse(localStorage.getItem(RADIAL_FAVORITES_KEY) || 'null');
  } catch {
    parsed = null;
  }
  const list = Array.isArray(parsed) ? parsed : [];
  const out = [];
  for (let index = 0; index < RADIAL_SLOTS; index += 1) {
    const value = list[index];
    out.push(typeof value === 'string' && value && value.length < 40 ? value : null);
  }
  return out;
}

/** 즐겨찾기 한 칸을 바꾼다. 같은 모듈이 다른 칸에 있으면 그 칸은 비운다. */
export function setRadialFavorite(slot, moduleId) {
  const index = Number(slot);
  if (!Number.isInteger(index) || index < 0 || index >= RADIAL_SLOTS) return getRadialFavorites();
  const next = getRadialFavorites().map((id) => (id === moduleId ? null : id));
  next[index] = moduleId || null;
  try {
    localStorage.setItem(RADIAL_FAVORITES_KEY, JSON.stringify(next));
  } catch { /* 저장하지 못하면 이번에만 */ }
  notifyWindows();
  return next;
}

/** 즐겨찾기를 통째로 바꾼다(백업 되돌리기 등). */
export function setRadialFavorites(list) {
  const next = [];
  for (let index = 0; index < RADIAL_SLOTS; index += 1) {
    const value = Array.isArray(list) ? list[index] : null;
    next.push(typeof value === 'string' && value && value.length < 40 ? value : null);
  }
  try {
    localStorage.setItem(RADIAL_FAVORITES_KEY, JSON.stringify(next));
  } catch { /* 저장하지 못하면 이번에만 */ }
  notifyWindows();
  return next;
}

export function getRadialShortcut() {
  try {
    const saved = localStorage.getItem(RADIAL_SHORTCUT_KEY);
    return saved && saved.trim() ? saved.trim() : RADIAL_SHORTCUT_DEFAULT;
  } catch {
    return RADIAL_SHORTCUT_DEFAULT;
  }
}

export function setRadialShortcut(accelerator) {
  const value = String(accelerator || '').trim();
  if (!value) return;
  try {
    localStorage.setItem(RADIAL_SHORTCUT_KEY, value);
  } catch { /* 저장하지 못하면 이번에만 */ }
  notifyWindows();
}

/* theme: 'light' | 'dark' | null (= follow system) */

const THEME_KEY = 'tip.theme';
const ACCENT_KEY = 'tip.accent';

export const ACCENTS = [
  { id: 'green', label: '딥그린' },
  { id: 'blue', label: '블루' },
  { id: 'purple', label: '퍼플' },
  { id: 'orange', label: '오렌지' },
  { id: 'rose', label: '로즈' },
  { id: 'slate', label: '슬레이트' },
];

export function getAccent() {
  try {
    const saved = localStorage.getItem(ACCENT_KEY);
    return ACCENTS.some((a) => a.id === saved) ? saved : 'green';
  } catch {
    return 'green';
  }
}

export function setAccent(id) {
  const value = ACCENTS.some((a) => a.id === id) ? id : 'green';
  try {
    localStorage.setItem(ACCENT_KEY, value);
  } catch { /* persistence is best-effort */ }
  document.documentElement.setAttribute('data-accent', value);
  notifyWindows();
}

export function getTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === 'light' || saved === 'dark' ? saved : null;
  } catch {
    return null;
  }
}

export function setTheme(value) {
  try {
    if (value === 'light' || value === 'dark') localStorage.setItem(THEME_KEY, value);
    else localStorage.removeItem(THEME_KEY);
  } catch {
    /* storage unavailable — theme just won't persist */
  }
  applyTheme(value);
  notifyWindows();
}

export function currentDark() {
  const saved = getTheme();
  if (saved) return saved === 'dark';
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function applyTheme(value) {
  const dark = value ? value === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  /* theme-color 는 브랜드 딥그린(#2E5E4E) 고정 — index.html 의 meta 값을 그대로 둔다 */
  document.documentElement.setAttribute('data-accent', getAccent());
}
