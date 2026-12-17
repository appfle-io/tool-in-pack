/* TIP app shell — hash routing, home hub, theme, PWA install/SW plumbing. */

import { listModules, getModule, visibleCategories, categoryOf } from '../modules/registry.js';
// v1.28.0 — 홈 상단 검색·분류 필터·접힌 분류의 상태(기기 저장)와 모듈 찾기 말뭉치
import { getHomeView, setHomeFilter, setHomeCollapsed, setHomeLayout } from './home-view.js';
import { scoreModuleQuery } from './module-keywords.js';
import {
  moduleState, setModuleState, getTheme, setTheme, applyTheme, getAccent, setAccent, ACCENTS,
  getSectionOrder, setSectionOrder, hasSectionOrder, resetSectionOrder, resetRadialOrder,
  getCategoryOrder, setCategoryOrder, hasCategoryOrder, resetCategoryOrder,
  getMenuBarVisible, setMenuBarVisible, getRadialOrderMode, setRadialOrderMode,
  getQuickbarOpacity, setQuickbarOpacity, QUICKBAR_OPACITY_MIN, QUICKBAR_OPACITY_MAX,
  QUICKBAR_OPACITY_DEFAULT, getNotchSettings, setNotchEnabled, setNotchWidget, NOTCH_WIDGETS,
  setNotchHoverOpen, setNotchStartView, setNotchRotation, setNotchPillActivity,
  getSearchShortcut, setSearchShortcut, SEARCH_SHORTCUT_DEFAULT,
  getRadialFavorites, setRadialFavorite, getRadialShortcut, setRadialShortcut, RADIAL_SHORTCUT_DEFAULT,
  radialCategorySlot, radialCategoryId,
  getEdgeDockSettings, setEdgeDockEnabled, setEdgeDockSide, setEdgeDockAutoHide, setEdgeDockRing,
  EDGE_DOCK_SIDES, EDGE_DOCK_RINGS,
} from './store.js';
import { quickOrderIds, customQuickOrderIds, saveQuickOrder } from './quickbar.js';
import {
  SEARCH_SCOPE_ITEMS, getSearchScope, setSearchScope, getShortcut, setShortcut, clearShortcut,
  syncShortcuts, actionsFor, valuesFor, getFeatureValue, setFeatureValue,
  getSystemCommandEnabled, setSystemCommandEnabled, syncSystemCommands,
  getShortcutPrefix, setShortcutPrefix, SHORTCUT_PREFIXES, DEFAULT_PREFIX,
  setShortcutLetter, letterForCode, getShortcutLetters, getShortcutExtras,
  applyModuleValues, filesNoticePending, markFilesNoticeShown, NOTCH_TOGGLE_KEY, NOTCH_TOGGLE_LETTER,
  // v1.34.1 — 단축키 키 이름 표시 · 충돌 검사 · 추천 글자
  shortcutParts, shortcutWords, normalizeAccelerator, shortcutOwner, SEARCH_OWNER, RADIAL_OWNER,
  shortcutConflict, SHORTCUT_PREFIX_NOTES, suggestShortcutLetters, acceleratorForLetter,
  // v1.37.0 — 단축키 표기 하나(칩·드롭다운·설명 글·모듈 목록)
  shortcutLabel, isMacShortcut,
} from './feature-settings.js';
import { listSnippets } from './snippets.js';
// v1.33.0 — 메뉴 막대 모듈별 아이콘 7종 + 창 분할 전용 단축키
import { startMenubar, getMenubarIcons, applyMenubarIcon, menubarIconCount, MENUBAR_MODULES, MONITOR_ITEMS, getMonitorBar, setMonitorBar } from './menubar.js';
import {
  SNAP_PREFIXES, getSnapPrefix, setSnapPrefix, getSnapKeys, setSnapKey, clearSnapKey,
  resetSnapShortcuts, snapShortcutLabel, prettyAccelerator,
} from './feature-settings.js';
import { SNAP_ACTIONS, SNAP_GROUPS } from './snap-actions.js';
import { tickTimer, alertTimerDone, timerState } from './timer-store.js';
import { recordRecent, recentIds, getRecentEnabled, setRecentEnabled, clearRecent, recordRecentFile, recentFiles } from './recent.js';
import { takeContinue } from './continue.js';
import {
  collectBackup, backupFileName, readBackup, describeBackup, applyBackup,
} from './backup.js';
// v1.22.0 — 설정 → 권한 탭의 마이크 상태·권한 요청
import { voiceMicStatus, voiceMicRequest } from './voice.js';
import { el, toast, icons, confirmDialog, formatBytes, hscrollHint } from './ui.js';
import { josa } from './josa.js';

/* Mac 앱(Tauri) 안에서 실행 중인지 — 메뉴 막대 퀵바와 창을 주고받는 데 쓴다. */
const TAURI = !!(window.__TAURI__ && window.__TAURI__.core);

const view = document.getElementById('view');

/* ------------------------------ home hub ------------------------------ */

/* v1.15.3 — 홈 편집 모드.
 * 카드는 기본적으로 '누르면 실행' 하나만 남기고, 순서 핸들·고정·켜기/끄기는
 * 상단 [편집] 을 눌렀을 때만 보인다. 모드를 나가면 다시 실행만 남는다. */
let homeEditing = false;

/* v1.28.0 — 홈 상단 모듈 검색 · 분류 필터 · 분류 접기/펼치기.
 *   · 분류 필터와 접힌 분류는 기기에 저장한다(js/home-view.js — localStorage + 쿠키).
 *   · 검색어는 저장하지 않는다. 새로 열면 저장된 필터·접힘 상태로 돌아온다.
 *   · 검색창과 필터 바는 한 번만 그리고, 입력할 때는 목록(home-sections)만 갈아 끼운다.
 *     그래야 한 글자 칠 때마다 포커스와 커서가 튀지 않는다. */
const savedHomeView = getHomeView();
let homeFilter = savedHomeView.filter;
let homeQuery = '';
let filterBeforeEdit = homeFilter;
const collapsedSections = new Set(savedHomeView.collapsed);

let homeSectionsEl = null;
let homeSearchInput = null;
let homeSearchClear = null;
let homeSearchLive = null;

/* v1.30.0 — 홈 보기 방식. 'list' 는 지금까지의 한 줄 카드, 'grid' 는 컴팩트 겸용 카드.
 *   기기에 저장한다(home-view.js — localStorage + 쿠키). */
let homeLayout = savedHomeView.view;

/** 저장된 분류 순서를 반영한 분류 목록 — 배열에 없는 분류는 원래 순서로 뒤에 붙는다. */
function orderedCategories() {
  const categories = visibleCategories();
  const saved = getCategoryOrder();
  if (!saved.length) return categories;
  const rank = new Map(saved.map((id, index) => [id, index]));
  return categories.slice().sort((a, b) => {
    const ai = rank.has(a.id) ? rank.get(a.id) : Number.MAX_SAFE_INTEGER;
    const bi = rank.has(b.id) ? rank.get(b.id) : Number.MAX_SAFE_INTEGER;
    return ai - bi;
  });
}

/* v1.35.0 — 홈을 떠나기 직전의 스크롤 위치.
 * 예전에는 renderModule 이 늘 window.scrollTo(0, 0) 을 불러, 모듈에 들어갔다 뒤로 오거나
 * 설정 시트를 닫고 홈으로 돌아오면 맨 위로 튀었다. 홈이 화면에 있는 동안 스크롤을 기억해 두고,
 * 홈을 다시 그릴 때(뒤로가기·설정 닫기·검색 지우기) 그 자리로 돌려 놓는다.
 * 새 모듈로 들어갈 때는 지금처럼 맨 위에서 시작한다(renderModule). */
let homeScrollY = 0;
let homeVisible = true;
window.addEventListener('scroll', () => {
  // 해시가 모듈로 바뀌면 브라우저가 먼저 문서 맨 위로 스크롤한다(그 조각이 없을 때).
  // 그 자동 스크롤(0)을 홈의 위치로 기억하면 돌아왔을 때 늘 맨 위가 된다. 홈 주소일 때만 적는다.
  if (!homeVisible) return;
  if ((location.hash || '#/').replace(/^#\/?/, '').replace(/\/+$/, '') !== '') return;
  homeScrollY = window.scrollY || 0;
}, { passive: true });

function restoreHomeScroll() {
  const top = Math.max(0, homeScrollY);
  // 홈을 그린 직후에는 높이가 아직 확정되지 않아, 한 프레임 뒤에 옮긴다.
  requestAnimationFrame(() => {
    if (!homeVisible) return;
    if (Math.abs(window.scrollY - top) > 1) window.scrollTo(0, top);
  });
}

function renderHome() {
  view.innerHTML = '';
  homeVisible = true;

  homeSectionsEl = el('div', { class: `home-sections${homeEditing ? ' is-editing' : ''}${homeLayout === 'grid' ? ' is-grid' : ''}` });
  const shell = el('div', { class: `home-shell${homeEditing ? ' is-editing' : ''}` }, [
    homeSearchBar(),
    homeFilterBar(),
    homeToolbar(),
  ]);

  view.append(shell, homeSectionsEl);
  renderHomeSections();
  syncEditButton();
  restoreHomeScroll();
}

/** 목록만 다시 그린다 — 검색·필터·접기의 결과가 바뀔 때. */
function renderHomeSections() {
  if (!homeSectionsEl) return;
  homeSectionsEl.className = `home-sections${homeEditing ? ' is-editing' : ''}${homeLayout === 'grid' ? ' is-grid' : ''}`;

  const mods = listModules().map((mod) => ({ mod, state: moduleState(mod) }));

  // 꺼진 모듈은 원래 묶음에서 빼고 맨 아래 '꺼진 모듈' 한 곳에 모은다.
  const enabled = mods.filter(({ state }) => state.enabled);
  const off = mods.filter(({ state }) => !state.enabled);

  const pinned = ordered(enabled.filter(({ state }) => state.pinned), 'pinned');
  const rest = enabled.filter(({ state }) => !state.pinned);

  const query = homeQuery.trim();
  const categories = visibleCategories();
  const nodes = [];

  if (query) {
    // 검색 중 — 접힌 분류도 결과에 넣는다. 필터를 골라 두었으면 그 분류 안에서만 찾는다.
    const scope = homeFilter === 'all' ? null : homeFilter;
    const scopeLabel = scope ? (categories.find(({ id }) => id === scope)?.label || '') : '';
    const hits = enabled
      // 이 환경에 없는 분류(웹의 Mac 도구)는 검색에도 올리지 않는다 — 홈에 자리가 없기 때문.
      .filter(({ mod }) => categories.some(({ id }) => id === categoryOf(mod)))
      .map((entry, index) => ({ entry, index, score: scope && categoryOf(entry.mod) !== scope ? 99 : scoreModuleQuery(entry.mod, query) }))
      .filter((item) => item.score < 99)
      .sort((a, b) => a.score - b.score || a.index - b.index)
      .map((item) => item.entry);
    if (homeSearchLive) {
      homeSearchLive.textContent = hits.length ? `${hits.length}개 모듈을 찾았습니다` : '맞는 모듈이 없습니다';
    }
    nodes.push(homeSection('search', scopeLabel ? `${scopeLabel} · 검색 결과` : '검색 결과', hits, {
      categoryTag: !scope,
      empty: `‘${query}’에 맞는 모듈이 없습니다`,
      emptyAction: clearHomeQuery,
    }));
  } else if (homeFilter === 'pinned') {
    // 고정해 둔 모듈만 — 탭 숫자와 아래 카드 수가 같아진다.
    if (pinned.length) nodes.push(homeSection('pinned', '고정됨', pinned, { sortable: true }));
  } else if (homeFilter !== 'all') {
    // 분류를 하나 골랐을 때 — 그 분류만 펼친 채로 보여 준다.
    // v1.31.0 — 고정된 모듈은 '고정됨' 섹션에 있으므로 여기서는 빼, 탭 숫자와 카드 수를 맞춘다.
    const category = categories.find(({ id }) => id === homeFilter);
    if (category) {
      const entries = ordered(enabled.filter(({ mod, state }) => categoryOf(mod) === category.id && !state.pinned), category.id);
      nodes.push(homeSection(category.id, category.label, entries, {
        empty: pinned.length ? '이 분류의 모듈은 모두 고정되어 위 고정됨에 있습니다' : '',
      }));
    }
  } else {
    // 고정된 모듈이 있을 때만 맨 위에 '고정됨' 섹션을 만든다.
    if (pinned.length) nodes.push(homeSection('pinned', '고정됨', pinned, { sortable: true }));

    // v1.16.0 — '고정됨' 아래 '최근 사용' 줄. 이미 고정된 모듈은 빼고 최대 6개.
    if (getRecentEnabled()) {
      const recent = recentIds(6)
        .map((id) => enabled.find(({ mod }) => mod.id === id))
        .filter((entry) => entry && !entry.state.pinned);
      if (recent.length) nodes.push(homeSection('recent', '최근 사용', recent, { showControls: false }));
    }

    // 나머지는 저장된 분류 순서(없으면 registry 의 CATEGORIES 순서)대로 묶는다. 웹(PWA)에는 'Mac 화면 도구' 섹션이 없다.
    orderedCategories().forEach(({ id, label }) => {
      const entries = ordered(rest.filter(({ mod }) => categoryOf(mod) === id), id);
      if (!entries.length) return;
      nodes.push(homeSection(id, label, entries, {
        collapsible: true,
        // v1.30.0 — 편집 중에는 분류 자체를 위/아래로 옮길 수 있게 방향 버튼을 단다.
        reorderable: homeEditing,
        // 편집 중에는 모두 펼친다 — 접힌 곳으로 카드를 끌어 옮길 수 없기 때문. 저장된 접힘은 건드리지 않는다.
        open: homeEditing || !collapsedSections.has(id),
      }));
    });

    // 꺼진 모듈이 1개 이상일 때만 맨 아래에 모은다. 스위치를 켜면 원래 묶음으로 돌아간다.
    if (off.length) nodes.push(homeSection('off', '꺼진 모듈', off, {
      collapsible: true,
      open: homeEditing || !collapsedSections.has('off'),
    }));
  }

  homeSectionsEl.replaceChildren(...nodes);
}

/* ------------------- v1.28.0 — 상단 모듈 검색 ------------------- */

function homeSearchBar() {
  homeSearchInput = el('input', {
    class: 'home-search-input',
    id: 'home-search',
    type: 'search',
    placeholder: '모듈 검색',
    'aria-label': '모듈 검색',
    autocomplete: 'off',
    autocapitalize: 'off',
    spellcheck: 'false',
    enterkeyhint: 'search',
  });
  homeSearchInput.value = homeQuery;
  homeSearchInput.addEventListener('input', () => {
    homeQuery = homeSearchInput.value;
    syncSearchClear();
    renderHomeSections();
  });
  // Esc 로 검색어를 비우면 저장된 필터·접힘 상태 그대로 돌아온다.
  homeSearchInput.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && homeQuery) {
      event.preventDefault();
      clearHomeQuery();
    }
  });

  homeSearchClear = el('button', {
    class: 'home-search-clear',
    type: 'button',
    'aria-label': '검색어 지우기',
    html: icons.close,
  });
  homeSearchClear.addEventListener('click', clearHomeQuery);
  syncSearchClear();

  // 검색 결과 개수를 화면 읽기 프로그램에 알리는 자리(보이지 않는다).
  homeSearchLive = el('span', { class: 'sr-only', id: 'home-search-live', role: 'status', 'aria-live': 'polite' });

  return el('div', { class: 'home-search' }, [
    el('span', { class: 'home-search-icon', html: icons.search, 'aria-hidden': 'true' }),
    homeSearchInput,
    homeSearchClear,
    homeSearchLive,
  ]);
}

function syncSearchClear() {
  if (homeSearchClear) homeSearchClear.hidden = !homeQuery;
  if (homeSearchLive && !homeQuery) homeSearchLive.textContent = '';
}

function clearHomeQuery() {
  homeQuery = '';
  if (homeSearchInput) homeSearchInput.value = '';
  syncSearchClear();
  renderHomeSections();
  if (homeSearchInput) homeSearchInput.focus({ preventScroll: true });
}

/* ------------------- v1.28.0 — 상단 분류 필터 ------------------- */

function homeFilterBar() {
  // 이 환경에 실제로 보이는 분류의 모듈만 센다 — 웹에는 'Mac 화면 도구' 섹션이 없다.
  const shownCategories = new Set(visibleCategories().map(({ id }) => id));
  const enabled = listModules()
    .filter((mod) => moduleState(mod).enabled && shownCategories.has(categoryOf(mod)));

  // 모듈이 다 꺼진 분류는 탭에서 뺀다(눌러도 빈 화면이라).
  // v1.31.0 — 숫자 기준을 하나로: 탭 숫자 = 그 탭을 눌렀을 때 보이는 카드 수.
  //   고정된 모듈은 '고정됨' 섹션(과 탭)에 따로 세므로 분류 탭에서는 뺀다.
  const pinned = enabled.filter((mod) => moduleState(mod).pinned);
  const pinnedIds = new Set(pinned.map((mod) => mod.id));
  const tabs = [{ id: 'all', label: '전체', count: enabled.length }];
  if (pinned.length) tabs.push({ id: 'pinned', label: '고정됨', count: pinned.length });
  orderedCategories().forEach(({ id, label }) => {
    const count = enabled.filter((mod) => categoryOf(mod) === id && !pinnedIds.has(mod.id)).length;
    if (count > 0) tabs.push({ id, label, count });
  });

  // 저장된 필터가 이 환경에 없으면(분류가 비거나 웹에서 Mac 분류) '전체'로 되돌린다.
  if (!tabs.some((tab) => tab.id === homeFilter)) {
    homeFilter = 'all';
    setHomeFilter('all');
  }

  const bar = el('div', { class: 'home-filters', role: 'group', 'aria-label': '모듈 분류' });
  tabs.forEach((tab) => {
    const button = el('button', {
      class: 'home-filter',
      type: 'button',
      'aria-pressed': String(homeFilter === tab.id),
      'data-filter': tab.id,
    }, [
      el('span', { class: 'home-filter-label', text: tab.label }),
      el('span', { class: 'home-filter-count', text: String(tab.count), 'aria-hidden': 'true' }),
    ]);
    button.addEventListener('click', () => {
      if (homeFilter === tab.id) return;
      homeFilter = tab.id;
      setHomeFilter(homeFilter);
      bar.querySelectorAll('.home-filter').forEach((node) => {
        node.setAttribute('aria-pressed', String(node.dataset.filter === homeFilter));
      });
      centerActiveFilter(bar);
      renderHomeSections();
    });
    bar.append(button);
  });

  // 진단 P0-2 — 390px 에서 8개 중 3개가 화면 밖이었다. 끝단 페이드로 '더 있다'를 보인다.
  hscrollHint(bar, { activeSelector: '.home-filter[aria-pressed="true"]' });
  requestAnimationFrame(() => centerActiveFilter(bar));
  return bar;
}

/** 고른 탭이 가로 스크롤 밖에 있으면 가운데로 당겨 온다. */
function centerActiveFilter(bar) {
  const active = bar.querySelector('.home-filter[aria-pressed="true"]');
  if (!active || bar.scrollWidth <= bar.clientWidth + 4) return;
  const barBox = bar.getBoundingClientRect();
  const box = active.getBoundingClientRect();
  bar.scrollLeft += (box.left - barBox.left) - (barBox.width - box.width) / 2;
}

/* ------------------- 홈 파일로 시작하기 · 끌어다 놓기 (v1.16.0) ------------------- */

/** 파일 종류별로 먼저 보여 줄 모듈 차례 — 레지스트리 순서와 별개로 추천 순서를 정한다. */
const DROP_PRIORITY = [
  'pdf-tools', 'doc-reader', 'img-converter', 'image-editor', 'doc-scanner', 'ocr-reader', 'icon-gen',
  'video-editor', 'text-tools', 'md-editor', 'typing-converter',
  'bulk-rename', 'file-compress', 'color-tools', 'screenshot-annotate',
];

const EXT_TYPES = {
  pdf: 'application/pdf',
  hwp: 'application/x-hwp',
  hwpx: 'application/vnd.hancom.hwpx',
  md: 'text/markdown',
  markdown: 'text/markdown',
  txt: 'text/plain',
  csv: 'text/csv',
  json: 'application/json',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
  gif: 'image/gif', heic: 'image/heic', heif: 'image/heif', bmp: 'image/bmp', svg: 'image/svg+xml',
  mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/x-m4v', webm: 'video/webm', avi: 'video/x-msvideo',
  zip: 'application/zip',
  // v1.26.0 — 문서 리더가 여는 형식(파인더에서 끌어다 놓으면 MIME 이 비어 있을 때가 많다)
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  xlsm: 'application/vnd.ms-excel.sheet.macroEnabled.12',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  tsv: 'text/tab-separated-values',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  doc: 'application/msword',
  odt: 'application/vnd.oasis.opendocument.text',
  rtf: 'application/rtf',
  epub: 'application/epub+zip',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  yaml: 'text/yaml',
  yml: 'text/yaml',
  xml: 'application/xml',
  log: 'text/plain',
};

function fileTypeOf(file) {
  if (file.type) return file.type;
  const ext = String(file.name || '').split('.').pop().toLowerCase();
  return EXT_TYPES[ext] || '';
}

function acceptsFile(mod, file) {
  const accepts = Array.isArray(mod.accepts) ? mod.accepts : [];
  if (!accepts.length) return false;
  const type = fileTypeOf(file);
  const ext = `.${String(file.name || '').split('.').pop().toLowerCase()}`;
  return accepts.some((pattern) => {
    if (pattern === '*/*') return true;
    if (pattern.startsWith('.')) return ext === pattern;
    if (pattern.endsWith('/*')) return type.startsWith(pattern.slice(0, -1));
    return type === pattern;
  });
}

/** 이 파일들을 받을 수 있는 모듈 — 모든 파일을 받을 수 있어야 후보가 된다. */
function dropCandidates(files) {
  if (!files.length) return [];
  const enabled = listModules().filter((mod) => moduleState(mod).enabled);
  return enabled
    .filter((mod) => mod.accepts && mod.accepts.length)
    .filter((mod) => (mod.acceptsMultiOnly ? files.length > 1 : true))
    .filter((mod) => files.every((file) => acceptsFile(mod, file)))
    .sort((a, b) => {
      const ai = DROP_PRIORITY.indexOf(a.id);
      const bi = DROP_PRIORITY.indexOf(b.id);
      return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
    });
}

function homeToolbar() {
  const LAYOUT_GRID_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"><rect x="3.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.6"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.6"/></svg>';
  const LAYOUT_LIST_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M4 6.5h16M4 12h16M4 17.5h16"/></svg>';
  const input = el('input', { type: 'file', id: 'home-file-input', class: 'sr-only', multiple: true });
  input.addEventListener('change', () => {
    const files = Array.from(input.files || []);
    input.value = '';
    showDropChooser(files);
  });
  const button = el('button', {
    class: 'v16-btn home-file-start',
    type: 'button',
    text: '파일로 시작하기',
    'aria-label': '파일로 시작하기. 파일을 골라 맞는 도구를 찾습니다',
  });
  button.addEventListener('click', () => input.click());

  // v1.30.0 — 리스트 ↔ 그리드 보기 전환. 아이콘 하나로 두고 상태를 기억한다.
  const grid = homeLayout === 'grid';
  const layoutBtn = el('button', {
    class: 'home-layout-btn',
    type: 'button',
    'aria-pressed': String(grid),
    'aria-label': grid ? '리스트로 보기' : '그리드로 보기',
    title: grid ? '리스트로 보기' : '그리드로 보기',
    'data-layout': grid ? 'grid' : 'list',
    html: grid ? LAYOUT_LIST_ICON : LAYOUT_GRID_ICON,
  });
  layoutBtn.addEventListener('click', () => {
    homeLayout = homeLayout === 'grid' ? 'list' : 'grid';
    setHomeLayout(homeLayout);
    homeSectionsEl?.classList.toggle('is-grid', homeLayout === 'grid');
    layoutBtn.dataset.layout = homeLayout;
    layoutBtn.setAttribute('aria-pressed', String(homeLayout === 'grid'));
    layoutBtn.setAttribute('aria-label', homeLayout === 'grid' ? '리스트로 보기' : '그리드로 보기');
    layoutBtn.title = homeLayout === 'grid' ? '리스트로 보기' : '그리드로 보기';
    layoutBtn.innerHTML = homeLayout === 'grid' ? LAYOUT_LIST_ICON : LAYOUT_GRID_ICON;
    renderHomeSections();
  });

  return el('div', { class: 'home-toolbar' }, [button, layoutBtn, input]);
}

/** 끌어다 놓은 파일을 잠시 들고 있는 곳 — 어느 모듈을 고를 때까지. */
let droppedFiles = [];

function announceDrop(text) {
  const live = document.getElementById('drop-live');
  if (live) live.textContent = text;
}

function closeDropChooser() {
  document.querySelector('.drop-overlay')?.remove();
  document.querySelector('.drop-panel')?.remove();
  document.body.classList.remove('is-drop-open');
  droppedFiles = [];
}

/** 파일을 놓으면 받을 수 있는 모듈을 골라 준다. 없으면 이유를 알린다. */
function showDropChooser(files) {
  const list = (files || []).filter((file) => file && file.name);
  closeDropChooser();
  if (!list.length) return;
  droppedFiles = list;

  const candidates = dropCandidates(list);
  if (!candidates.length) {
    const message = '이 파일을 열 수 있는 도구가 없어요';
    toast(message, 3200);
    announceDrop(message);
    droppedFiles = [];
    return;
  }

  const panel = el('div', {
    class: 'drop-panel',
    role: 'dialog',
    'aria-modal': 'true',
    'aria-label': '파일로 무엇을 할까요',
  });
  // v1.30.0 — 패널은 반드시 .drop-overlay 로 감싼다. 예전에는 .drop-panel 만 body 에 붙여,
  // closeDropChooser() 가 지우는 .drop-overlay 가 없어 닫기·배경 클릭·ESC 가 모두 먹지 않았다.
  const overlay = el('div', { class: 'drop-overlay' });
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) closeDropChooser();
  });
  const title = el('h2', { class: 'drop-title', text: '이 파일로 무엇을 할까요?' });
  const names = el('p', {
    class: 'drop-files',
    text: list.length > 1 ? `${list.length}개 파일: ${list.slice(0, 3).map((file) => file.name).join(', ')}${list.length > 3 ? ' 외' : ''}` : list[0].name,
  });
  const buttons = el('div', { class: 'drop-list' });

  candidates.forEach((mod) => {
    const button = el('button', { class: 'drop-item', type: 'button' }, [
      el('span', { class: 'drop-icon', html: mod.icon || '', 'aria-hidden': 'true' }),
      el('span', { class: 'drop-text' }, [
        el('b', { text: mod.name }),
        el('span', { text: mod.subtitle || '' }),
      ]),
      el('span', { class: 'sheet-menu-arrow', text: '›', 'aria-hidden': 'true' }),
    ]);
    button.addEventListener('click', () => {
      handoffFiles(mod.id, droppedFiles);
      closeDropChooser();
    });
    buttons.append(button);
  });

  const close = el('button', { class: 'v16-btn drop-close', type: 'button', text: '닫기' });
  close.addEventListener('click', closeDropChooser);
  panel.append(title, names, buttons, close);
  overlay.append(panel);
  document.body.append(overlay);
  document.body.classList.add('is-drop-open');
  announceDrop(`${list.length}개 파일을 받을 도구 ${candidates.length}개를 찾았습니다`);
  requestAnimationFrame(() => buttons.querySelector('button')?.focus({ preventScroll: true }));

  const onKey = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeDropChooser();
    }
  };
  document.addEventListener('keydown', onKey, true);
  const observer = new MutationObserver(() => {
    if (!document.body.contains(panel)) {
      document.removeEventListener('keydown', onKey, true);
      observer.disconnect();
      document.body.classList.remove('is-drop-open');
    }
  });
  observer.observe(document.body, { childList: true });
}

/** 고른 파일을 그 모듈로 넘기고 화면을 옮긴다.
 *  v1.30.0 — 큰 파일은 localStorage(5MB)에 넣지 않고 window.__tipHandoff 로 바로 건넨다.
 *  같은 화면 안에서 모듈을 열므로 메모리로 충분하고, 새로고침·다른 창으로 넘길 때만
 *  예전처럼 localStorage(작은 파일)를 fallback 으로 쓴다. */
async function handoffFiles(moduleId, files) {
  const MAX_TOTAL = 40 * 1024 * 1024;
  let total = 0;
  try {
    for (const file of files) {
      total += file.size;
      if (total > MAX_TOTAL) throw new Error('파일이 너무 큽니다');
    }
  } catch (error) {
    console.error('[TIP drop]', error);
    toast(files.length > 1 ? '파일이 너무 커서 한 번에 넘기지 못했습니다' : '파일을 읽지 못했습니다');
    return;
  }

  // 메모리 전달 — 저장소 한도와 상관없이 원본 File 을 그대로 넘긴다.
  window.__tipHandoff = { moduleId, files: files.slice(), created: Date.now() };
  try { localStorage.removeItem(HANDOFF_KEY); } catch { /* 지울 것이 없을 수도 있다 */ }
  location.hash = `#/${moduleId}`;
}

/* 홈에서 파일을 끌어다 놓으면 추천을 띄운다. 다른 화면에서는 모듈이 직접 받는다. */
function homeDropReady() {
  const hash = (location.hash || '#/').replace(/^#\/?/, '').replace(/\/+$/, '');
  return !hash;
}

let dropDepth = 0;
document.addEventListener('dragenter', (event) => {
  if (!homeDropReady() || !event.dataTransfer) return;
  if (!Array.from(event.dataTransfer.types || []).includes('Files')) return;
  event.preventDefault();
  dropDepth += 1;
  document.body.classList.add('is-file-drag');
});
document.addEventListener('dragover', (event) => {
  if (!homeDropReady() || !event.dataTransfer) return;
  if (!Array.from(event.dataTransfer.types || []).includes('Files')) return;
  event.preventDefault();
});
document.addEventListener('dragleave', () => {
  dropDepth = Math.max(0, dropDepth - 1);
  if (!dropDepth) document.body.classList.remove('is-file-drag');
});
document.addEventListener('drop', (event) => {
  document.body.classList.remove('is-file-drag');
  dropDepth = 0;
  if (!homeDropReady()) return;
  const files = Array.from(event.dataTransfer?.files || []);
  if (!files.length) return;
  event.preventDefault();
  showDropChooser(files);
});

/** 저장된 순서(tip.order.v1)대로 정렬한다. 목록에 없는 모듈은 원래 순서대로 뒤에 붙는다(안정 정렬). */
function ordered(entries, sectionId) {
  const saved = getSectionOrder(sectionId);
  if (!saved.length) return entries;
  const rank = new Map(saved.map((id, index) => [id, index]));
  const place = ({ mod }) => (rank.has(mod.id) ? rank.get(mod.id) : Number.MAX_SAFE_INTEGER);
  return entries.slice().sort((a, b) => place(a) - place(b));
}

function homeSection(id, label, entries, {
  collapsible = false,
  open = true,
  sortable = false,
  showControls = true,
  categoryTag = false,
  reorderable = false,
  empty = '',
  emptyAction = null,
} = {}) {
  const section = el('section', { class: 'home-section', 'data-section': id, 'aria-label': label });
  const count = el('span', { class: 'home-section-count', text: String(entries.length), 'aria-hidden': 'true' });

  if (collapsible) {
    // v1.28.0 — 분류 제목 줄이 접기/펼치기 버튼이 된다(화살표 + aria-expanded).
    // 버튼 안쪽을 한 줄(flex)로 — Chrome 이 button 에 넣는 기본 가운데 정렬을 피한다.
    const toggle = el('button', {
      class: 'section-toggle',
      type: 'button',
      'aria-expanded': String(open),
      'aria-controls': `home-body-${id}`,
      'data-toggle': id,
    }, el('span', { class: 'section-toggle-row' }, [
      el('span', { class: 'section-chevron', html: icons.chevron, 'aria-hidden': 'true' }),
      el('span', { class: 'section-label', text: label }),
      count,
    ]));
    toggle.addEventListener('click', () => toggleHomeSection(id, toggle));
    const head = el('div', { class: 'home-section-head' }, el('h2', { class: 'home-section-title' }, toggle));
    // v1.30.0 — 편집 중에는 분류 자체의 차례를 위/아래로 옮길 수 있다.
    if (reorderable) head.append(sectionMoveButtons(id, label));
    section.append(head);
  } else {
    section.append(el('h2', { class: 'home-section-title is-flat' }, [
      el('span', { class: 'section-label', text: label }),
      count,
    ]));
  }

  // 접힌 분류의 카드는 그리지 않는다(숨김만 하면 Tab 이 숨은 카드로 들어간다).
  const body = el('div', { class: 'home-section-body', id: `home-body-${id}` });
  if (collapsible && !open) {
    body.classList.add('is-collapsed');
    body.setAttribute('inert', '');
    body.setAttribute('aria-hidden', 'true');
  }

  if (entries.length) {
    const list = el('div', { class: 'module-list' });
    entries.forEach(({ mod, state }) => list.append(moduleRow(mod, state, { sectionId: id, sortable, showControls, categoryTag })));
    body.append(list);
  } else if (empty) {
    const box = el('div', { class: 'home-empty' }, el('p', { class: 'home-empty-text', text: empty }));
    if (emptyAction) {
      const clear = el('button', { class: 'v16-btn home-empty-btn', type: 'button', text: '검색어 지우기' });
      clear.addEventListener('click', emptyAction);
      box.append(clear);
    }
    body.append(box);
  }

  section.append(body);
  return section;
}

/* v1.30.0 — 편집 모드의 분류 순서 옮기기.
 * 카테곌리 제목 줄 오른쪽에 ↑↓ 버튼을 붙이고, 누를 때마다 지금 화면의 분류 차례를 저장한다.
 * 값은 tip.categoryOrder.v1 — 백업·복원에도 들어간다. */
function sectionMoveButtons(id, label) {
  const up = el('button', {
    class: 'section-move',
    type: 'button',
    'data-dir': 'up',
    'data-section-id': id,
    'aria-label': `${label} 분류 위로 옮기기`,
    title: '분류를 위로 옮기기',
    text: '↑',
  });
  const down = el('button', {
    class: 'section-move',
    type: 'button',
    'data-dir': 'down',
    'data-section-id': id,
    'aria-label': `${label} 분류 아래로 옮기기`,
    title: '분류를 아래로 옮기기',
    text: '↓',
  });
  up.addEventListener('click', (event) => {
    event.stopPropagation();
    moveCategory(id, -1);
  });
  down.addEventListener('click', (event) => {
    event.stopPropagation();
    moveCategory(id, 1);
  });
  return el('div', { class: 'section-moves' }, [up, down]);
}

function moveCategory(id, delta) {
  const ids = [...(homeSectionsEl?.querySelectorAll('section.home-section[data-section]') || [])]
    .map((node) => node.dataset.section)
    .filter((section) => visibleCategories().some((category) => category.id === section));
  const from = ids.indexOf(id);
  if (from < 0) return;
  const to = from + delta;
  if (to < 0 || to >= ids.length) {
    toast(delta < 0 ? '이미 첫 분류입니다' : '이미 마지막 분류입니다');
    return;
  }
  ids.splice(to, 0, ...ids.splice(from, 1));
  setCategoryOrder(ids);
  renderHome();
  const name = visibleCategories().find((category) => category.id === id)?.label || '분류';
  toast(`${name} 분류를 ${to + 1}번째로 옮겼습니다 (${to + 1}/${ids.length})`);
  const button = view.querySelector(`.section-move[data-section-id="${id}"][data-dir="${delta < 0 ? 'up' : 'down'}"]`);
  button?.focus({ preventScroll: true });
}

/** 분류 접기/펼치기 — 화면은 그대로 두고 몸통만 접는다(부드러운 전환은 CSS 가 맡는다). */function toggleHomeSection(id, toggle) {
  if (homeEditing) return;
  const next = toggle.getAttribute('aria-expanded') !== 'true';
  const body = document.getElementById(`home-body-${id}`);
  toggle.setAttribute('aria-expanded', String(next));
  if (body) {
    body.classList.toggle('is-collapsed', !next);
    if (next) {
      body.removeAttribute('inert');
      body.removeAttribute('aria-hidden');
    } else {
      body.setAttribute('inert', '');
      body.setAttribute('aria-hidden', 'true');
    }
  }
  if (next) collapsedSections.delete(id);
  else collapsedSections.add(id);
  setHomeCollapsed([...collapsedSections]);
}

function moduleRow(mod, state, { sectionId = null, sortable = false, showControls = true, categoryTag = false } = {}) {
  const row = el('article', {
    class: `module-card${state.enabled ? '' : ' is-off'}`,
    role: 'button',
    tabindex: '0',
    'aria-label': `${mod.name} 열기`,
    'data-module-id': mod.id,
  });

  // 카드 자체는 '누르면 실행'. 편집 중에는 실행하지 않는다(오른쪽 > 로 실행).
  const launch = () => {
    if (moduleState(mod).enabled) location.hash = `#/${mod.id}`;
    else toast(`${mod.name}${josa(mod.name, 'i')} 사용 중지되어 있습니다. 편집에서 스위치를 켠 뒤 실행하세요.`);
  };
  const open = () => {
    if (homeEditing) return;
    launch();
  };

  const toggle = el('button', {
    class: 'switch',
    type: 'button',
    'aria-pressed': String(state.enabled),
    'aria-label': `${mod.name} 사용 여부`,
    'data-module-id': mod.id,
    'data-control': 'switch',
  }, el('span', { class: 'switch-track' }, el('span', { class: 'switch-thumb' })));

  toggle.addEventListener('click', (event) => {
    event.stopPropagation();
    const next = !moduleState(mod).enabled;
    setModuleState(mod.id, { enabled: next });
    rerenderHome({ id: mod.id, control: 'switch' });
    toast(next ? `${mod.name} 사용 시작` : `${mod.name} 사용 중지`);
  });

  const pinBtn = el('button', {
    class: 'pin-btn',
    type: 'button',
    'aria-pressed': String(state.pinned),
    'aria-label': `${mod.name} ${state.pinned ? '상단 고정 해제' : '상단 고정'}`,
    'data-module-id': mod.id,
    'data-control': 'pin',
    // v1.15.4 — 고정된 것(채운 핀)과 아닌 것(선 핀)은 모양부터 다르게.
    html: state.pinned ? icons.pin : icons.pinOutline,
  });
  pinBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    const next = !moduleState(mod).pinned;
    setModuleState(mod.id, { pinned: next });
    rerenderHome({ id: mod.id, control: 'pin' });
    toast(next ? '상단에 고정했습니다' : '고정을 해제했습니다');
  });

  const openBtn = el('button', {
    class: 'open-btn module-open',
    type: 'button',
    // v1.12.4 — '실행' 글자 버튼 대신 > 아이콘. 읽어 주는 이름은 그대로 둔다.
    'aria-label': state.enabled ? `${mod.name} 실행` : `${mod.name} 사용 중지됨`,
    title: state.enabled ? `${mod.name} 실행` : '사용 중지된 모듈입니다',
    'aria-disabled': String(!state.enabled),
    html: icons.right,
  });
  openBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    launch();
  });

  if (sortable && homeEditing) {
    row.classList.add('has-drag');
    row.append(dragHandle(row, mod, sectionId));
  }

  row.append(
    el('div', { class: 'module-icon', html: mod.icon }),
    el('div', { class: 'module-title' }, [
      el('h2', {}, [
        el('span', { class: 'module-name', text: mod.name }),
        mod.badge ? el('span', { class: 'mac-badge', text: mod.badge, title: 'Mac 앱 전용 기능' }) : null,
      ]),
      // 검색 결과에서는 어느 분류의 모듈인지 바로 보이게 분류를 앞에 둔다(같은 이름이 여러 분류에 있을 수 있다).
      el('p', {}, categoryTag
        ? [el('span', { class: 'module-cat', text: visibleCategories().find(({ id }) => id === categoryOf(mod))?.label || '' }), ` · ${mod.subtitle}`]
        : [mod.subtitle]),
    ]),
  );
  // v1.16.0 — '최근 사용' 줄은 실행만 한다(같은 모듈의 핀·켜기가 두 번 보이지 않게).
  // append 에 null 을 넘기면 'null' 글자가 붙으므로 조건이 참일 때만 붙인다.
  // 최근 사용 줄에도 오른쪽 화살표는 둔다(카드를 눌러도 열리지만 모양을 맞춘다).
  row.append(el('div', { class: 'module-controls' }, showControls ? [pinBtn, toggle, openBtn] : [openBtn]));

  row.addEventListener('click', open);
  row.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      open();
    }
  });

  return row;
}

function rerenderHome(focus = null) {
  const hash = (location.hash || '#/').replace(/^#\/?/, '').replace(/\/+$/, '');
  if (hash) return;
  renderHome();
  if (!focus) return;

  // 카드가 다른 섹션으로 옮겨졌으니, 방금 누른 컨트롤로 초점을 따라가게 한다.
  const node = view.querySelector(`[data-module-id="${focus.id}"][data-control="${focus.control}"]`);
  if (!node) return;
  node.focus({ preventScroll: true });
  const rect = node.getBoundingClientRect();
  if (rect.top < 0 || rect.bottom > window.innerHeight) {
    node.scrollIntoView({ block: 'nearest' });
  }
}

/* ------------------------- 홈 편집 버튼 (v1.15.3) ------------------------- */

const editBtn = document.getElementById('edit-btn');

/** 홈에서만 [편집] 을 보인다. 모듈 화면에서는 숨기고, 편집 상태면 '완료' 로 바뀐다. */
function syncEditButton() {
  if (!editBtn) return;
  const hash = (location.hash || '#/').replace(/^#\/?/, '').replace(/\/+$/, '');
  editBtn.hidden = !!hash;
  editBtn.textContent = homeEditing ? '완료' : '편집';
  editBtn.setAttribute('aria-pressed', String(homeEditing));
  editBtn.setAttribute('aria-label', homeEditing ? '편집 마치기' : '홈 카드 편집');
}

if (editBtn) {
  editBtn.addEventListener('click', () => {
    homeEditing = !homeEditing;
    if (homeEditing) {
      // 편집은 목록 전체를 보며 한다 — 검색·분류 필터는 잠시 내려 두고, 나올 때 되돌린다.
      filterBeforeEdit = homeFilter;
      homeFilter = 'all';
      homeQuery = '';
    } else {
      homeFilter = filterBeforeEdit;
    }
    renderHome();
    if (!homeEditing) {
      toast('편집을 마쳤습니다');
      return;
    }
    toast('편집 모드입니다. 카드를 끌어 순서를 바꾸고, 고정과 켜기를 정하세요', 3200);
    view.querySelector('.module-card .drag-handle')?.focus({ preventScroll: true });
  });
}

/* ------------------------- drag to reorder (v1.8.0) ------------------------ */

let drag = null;

function columnCount(list) {
  const template = getComputedStyle(list).gridTemplateColumns;
  if (!template || template === 'none') return 1;
  const count = template.trim().split(/\s+/).filter(Boolean).length;
  return count > 0 ? count : 1;
}

function dragHandle(row, mod, sectionId) {
  const handle = el('button', {
    class: 'drag-handle',
    type: 'button',
    'aria-label': `${mod.name} 순서 바꾸기`,
    title: '끌거나 화살표 키로 순서 바꾸기',
    'data-module-id': mod.id,
    'data-control': 'drag',
    html: icons.grip,
  });

  // 핸들은 잡기만 한다. 카드 열기(클릭)로 번지지 않게 막는다.
  handle.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
  });
  handle.addEventListener('pointerdown', (event) => startDrag(event, row, handle, sectionId));
  handle.addEventListener('keydown', (event) => moveByKeyboard(event, row, handle, sectionId));
  return handle;
}

function startDrag(event, row, handle, sectionId) {
  if (drag) return;
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  const list = row.parentElement;
  if (!list) return;
  const cards = [...list.children].filter((node) => node.classList.contains('module-card'));
  if (cards.length < 2) return;

  event.preventDefault();
  event.stopPropagation();

  const rect = row.getBoundingClientRect();
  const placeholder = el('div', { class: 'drag-placeholder', 'aria-hidden': 'true' });
  placeholder.style.width = `${rect.width}px`;
  placeholder.style.height = `${rect.height}px`;
  row.before(placeholder);

  // 카드는 뷰포트에 고정해 손가락·마우스를 따라오게 하고, 원래 자리에는 점선 자리표시를 둔다.
  row.classList.add('is-dragging');
  row.style.width = `${rect.width}px`;
  row.style.height = `${rect.height}px`;
  row.style.left = `${rect.left}px`;
  row.style.top = `${rect.top}px`;
  document.body.append(row);
  list.classList.add('is-drag-active');
  document.body.classList.add('is-dragging');

  drag = {
    row,
    list,
    handle,
    placeholder,
    sectionId,
    pointerId: event.pointerId,
    grabX: event.clientX - rect.left,
    grabY: event.clientY - rect.top,
    startX: event.clientX,
    startY: event.clientY,
    lastX: event.clientX,
    lastY: event.clientY,
    cols: columnCount(list),
    width: rect.width,
    moved: false,
    startIds: cards.map((card) => card.dataset.moduleId),
    raf: 0,
  };

  try { handle.setPointerCapture(event.pointerId); } catch { /* 캡처가 안 되어도 포인터 이벤트는 들어온다 */ }
  handle.addEventListener('pointermove', onDragMove);
  handle.addEventListener('pointerup', onDragEnd);
  handle.addEventListener('pointercancel', onDragCancel);
  drag.raf = requestAnimationFrame(autoScroll);
}

function onDragMove(event) {
  if (!drag || event.pointerId !== drag.pointerId) return;
  event.preventDefault();
  drag.lastX = event.clientX;
  drag.lastY = event.clientY;

  if (!drag.moved) {
    if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 4) return;
    drag.moved = true;
    drag.row.classList.add('is-lifted');
  }

  drag.row.style.left = `${Math.max(Math.min(event.clientX - drag.grabX, window.innerWidth - drag.width - 6), 6)}px`;
  drag.row.style.top = `${event.clientY - drag.grabY}px`;
  placePlaceholder(event.clientX, event.clientY);
}

/** 포인터와 가장 가까운 카드 자리에 점선 자리표시를 옮긴다. (한 줄·여러 줄 그리드 모두) */
function placePlaceholder(px, py) {
  if (!drag) return;
  const { list, placeholder, cols } = drag;
  const items = [...list.children].filter((node) => node !== placeholder);
  if (!items.length) return;

  const rects = items.map((node) => node.getBoundingClientRect());
  let bestIndex = 0;
  let bestDistance = Infinity;
  rects.forEach((rect, index) => {
    const dx = px - (rect.left + rect.width / 2);
    const dy = py - (rect.top + rect.height / 2);
    const distance = dx * dx + dy * dy;
    if (distance < bestDistance) { bestDistance = distance; bestIndex = index; }
  });

  const rect = rects[bestIndex];
  const after = cols > 1
    ? (py < rect.top ? false : py > rect.bottom ? true : px > rect.left + rect.width / 2)
    : py > rect.top + rect.height / 2;
  const target = items[bestIndex + (after ? 1 : 0)];

  if (target) {
    if (placeholder.nextElementSibling !== target) target.before(placeholder);
  } else if (list.lastElementChild !== placeholder) {
    list.append(placeholder);
  }
}

/** 화면 위·아래 가장자리에 닿으면 목록을 따라 스크롤한다. */
function autoScroll() {
  if (!drag) return;
  const margin = 76;
  const y = drag.lastY;
  let delta = 0;
  if (y < margin) delta = -Math.min(16, Math.ceil((margin - y) / 5));
  else if (y > window.innerHeight - margin) delta = Math.min(16, Math.ceil((y - (window.innerHeight - margin)) / 5));
  if (delta) {
    window.scrollBy(0, delta);
    placePlaceholder(drag.lastX, drag.lastY);
  }
  drag.raf = requestAnimationFrame(autoScroll);
}

function finishDrag() {
  if (!drag) return null;
  const state = drag;
  drag = null;
  cancelAnimationFrame(state.raf);
  state.handle.removeEventListener('pointermove', onDragMove);
  state.handle.removeEventListener('pointerup', onDragEnd);
  state.handle.removeEventListener('pointercancel', onDragCancel);
  try { state.handle.releasePointerCapture(state.pointerId); } catch { /* 이미 풀렸다 */ }
  state.list.classList.remove('is-drag-active');
  document.body.classList.remove('is-dragging');
  state.placeholder.remove();
  state.row.classList.remove('is-dragging', 'is-lifted');
  state.row.removeAttribute('style');
  return state;
}

function onDragEnd(event) {
  if (!drag || event.pointerId !== drag.pointerId) return;
  const { row, list, placeholder, sectionId, startIds, moved } = drag;
  const droppedOn = placeholder.previousElementSibling;
  const state = finishDrag();
  if (!state) return;

  // 점선 자리에 카드를 되돌려 놓고, 실제 DOM 순서를 그대로 저장한다.
  if (droppedOn) droppedOn.after(row);
  else list.prepend(row);

  if (!moved) return;

  const ids = [...list.children]
    .filter((node) => node.classList.contains('module-card'))
    .map((node) => node.dataset.moduleId);
  if (ids.join('\u0000') === startIds.join('\u0000')) return;

  setSectionOrder(sectionId, ids);
  toast('카드 순서를 저장했습니다');
  focusDragHandle(row.dataset.moduleId);
}

/** 드래그 도중 취소(포인터 캔슬·창 전환)면 저장된 순서 그대로 다시 그린다. */
function onDragCancel(event) {
  if (!drag || event.pointerId !== drag.pointerId) return;
  finishDrag();
  renderHome();
}

function focusDragHandle(moduleId) {
  const node = view.querySelector(`[data-module-id="${moduleId}"][data-control="drag"]`);
  if (!node) return;
  node.focus({ preventScroll: true });
  const rect = node.getBoundingClientRect();
  if (rect.top < 0 || rect.bottom > window.innerHeight) node.scrollIntoView({ block: 'nearest' });
}

/** 키보드: ↑↓(한 줄) 또는 ↑↓(줄 단위)·←→(칸 단위)로 카드를 옮긴다. */
function moveByKeyboard(event, row, handle, sectionId) {
  const list = row.parentElement;
  if (!list) return;
  const cols = columnCount(list);
  const cards = [...list.children].filter((node) => node.classList.contains('module-card'));
  const from = cards.indexOf(row);
  if (from < 0) return;

  let delta = 0;
  if (event.key === 'ArrowUp') delta = cols > 1 ? -cols : -1;
  else if (event.key === 'ArrowDown') delta = cols > 1 ? cols : 1;
  else if (event.key === 'ArrowLeft' && cols > 1) delta = -1;
  else if (event.key === 'ArrowRight' && cols > 1) delta = 1;
  else return;

  event.preventDefault();
  event.stopPropagation();

  const to = from + delta;
  if (to < 0 || to >= cards.length) {
    toast(delta < 0 ? '이미 맨 앞입니다' : '이미 맨 뒤입니다');
    return;
  }

  if (to < from) cards[to].before(row);
  else cards[to].after(row);

  const ids = [...list.children]
    .filter((node) => node.classList.contains('module-card'))
    .map((node) => node.dataset.moduleId);
  setSectionOrder(sectionId, ids);

  const name = row.querySelector('.module-title h2')?.textContent || '카드';
  toast(`${name}${josa(name, 'eul')} ${to + 1}번째로 옮겼습니다 (${to + 1}/${ids.length})`);
  handle.focus({ preventScroll: true });
  const rect = row.getBoundingClientRect();
  if (rect.top < 0 || rect.bottom > window.innerHeight) row.scrollIntoView({ block: 'nearest' });
}

/* ---------------------------- module screens --------------------------- */

let activeCleanup = null;

function renderModule(mod, intent = null) {
  if (activeCleanup) {
    try { activeCleanup(); } catch { /* keep going */ }
    activeCleanup = null;
  }
  view.innerHTML = '';
  // v1.16.0 — 최근 사용에 남긴다(홈 '최근 사용' 줄).
  recordRecent(mod.id);

  const back = el('button', { class: 'back-btn', type: 'button', 'aria-label': '뒤로', html: icons.back });
  back.addEventListener('click', () => { location.hash = '#/'; });

  const bar = el('div', { class: `screen-bar${mod.width === 'form' ? ' is-form' : ''}` }, [
    back,
    el('div', { class: 'screen-title' }, [
      el('h1', { text: mod.name }),
      el('p', { text: mod.subtitle }),
    ]),
  ]);

  // v1.14.0 — 이 모듈만의 설정(전역 단축키·세부 옵션)으로 바로 가는 ⚙.
  if (TAURI) {
    const gear = el('button', {
      class: 'icon-ghost-btn screen-gear',
      type: 'button',
      'aria-label': `${mod.name} 설정`,
      title: '이 모듈의 단축키와 세부 옵션 설정',
      html: icons.gear || '',
    });
    gear.addEventListener('click', () => openSheet('modules', mod.id));
    bar.append(gear);
  }

  const root = el('section', { class: `module-screen is-${mod.width === 'form' ? 'form' : (mod.width === 'studio' ? 'studio' : 'work')}`, 'aria-label': mod.name });
  // v1.35.0 — 홈의 스크롤 위치는 남겨 두고, 새 모듈은 맨 위에서 연다.
  if (homeVisible && (location.hash || '#/').replace(/^#\/?/, '').replace(/\/+$/, '') === '') {
    homeScrollY = window.scrollY || 0;
  }
  homeVisible = false;
  view.append(bar, root);
  view.focus({ preventScroll: true });
  window.scrollTo(0, 0);

  activeCleanup = mod.mount(root, {
    goHome: () => { location.hash = '#/'; },
    goModule: (id) => { location.hash = `#/${id}`; },
    openSettings: (moduleId) => openSheet('modules', moduleId || mod.id),
    // v1.16.0 — 주소(#/drag-ocr)나 홈 빠른 실행이 알려 주는 시작 방식.
    intent,
    // v1.16.0 — 앞 모듈의 결과를 한 번 꺼낸다(저장소에 남기지 않음).
    takeContinue: () => takeContinue(mod.id),
    // v1.33.1 — 파일을 건네는 중에 모듈이 띄운 알림은 deliverFilesTo 가 성공 토스트로 덮지 않는다.
    toast: (text, ms) => {
      if (deliverGuard) deliverGuard.warned = true;
      return toast(text, ms);
    },
    icons,
  }) || null;

  deliverHandoff(mod, root);
  mountRecentFiles(mod, root);
  // 진단 P0-2 — 모듈 탭(단위 변환기·배송 조회 등)도 390px 에서 넘친다. 같은 끝단 페이드 단서를 붙인다.
  hscrollHint(root.querySelector('.tip-tabs'));
}

/* v1.37.0 — 파일을 받는 모듈의 드롭존 아래에 최근 파일을 콤팩트하게 붙인다.
 *   예전처럼 모듈마다 전/후 예시 썸네일을 넣지 않고, js/recent.js 에 남긴 이름·크기만 보여 준다.
 *   항목을 누르면 그 모듈의 파일 고르기를 실행한다(내용을 저장하지 않으므로 바로 다시 열 수는 없다). */
function mountRecentFiles(mod, root) {
  // 스튜디오형(영상·이미지 편집)은 드롭존이 무대 위에 겹쳐 뜨는 빈 상태라,
  // 파일을 연 뒤에도 최근 파일 줄이 무대에 남는다. 그 두 모듈은 붙이지 않는다.
  if (mod.width === 'studio') return;
  const zone = root.querySelector('.dz');
  if (!zone || !zone.parentElement) return;
  const holder = el('div', { class: 'dz-recent', hidden: 'hidden' });
  zone.after(holder);

  const openPicker = () => {
    const button = zone.querySelector('.dz-actions button');
    if (button) button.click();
    else zone.click();
  };

  const paint = () => {
    const items = recentFiles(mod.id, 3);
    holder.replaceChildren();
    holder.hidden = !items.length;
    if (!items.length) return;
    holder.append(el('span', { class: 'dz-recent-label', text: '최근 파일' }));
    items.forEach((item) => {
      const button = el('button', {
        class: 'dz-recent-item',
        type: 'button',
        text: item.name,
        title: `${item.name} · ${formatBytes(item.size)} · 다시 고르기`,
        'aria-label': `최근 파일 ${item.name}, 눌러서 다시 고르기`,
      });
      button.addEventListener('click', openPicker);
      holder.append(button);
    });
  };

  const remember = (files) => {
    if (!files || !files.length) return;
    let saved = false;
    [...files].forEach((file) => {
      if (!file || !file.name) return;
      recordRecentFile(mod.id, { name: file.name, size: file.size });
      saved = true;
    });
    if (saved) paint();
  };

  // 모듈이 파일을 고르든 끌어다 놓든 루트에서 한 번에 듣는다(모듈마다 손대지 않는다).
  root.addEventListener('change', (event) => {
    const input = event.target;
    if (input && input.type === 'file' && input.files) remember(input.files);
  }, true);
  root.addEventListener('drop', (event) => {
    remember(event.dataTransfer && event.dataTransfer.files);
  }, true);
  paint();
}

/* 노치 아일랜드 보관함에서 [변환] 등으로 보낸 파일을 그 모듈에 넘긴다. (v1.12.0)
 * 같은 origin 이라 localStorage 로 건네고, 모듈은 평소의 drop 핸들러로 받는다. */
const HANDOFF_KEY = 'tip.handoff.v1';

function deliverHandoff(mod, root) {
  // v1.30.0 — 같은 화면 안에서 [파일로 시작하기]로 넘긴 것은 메모리로 바로 받는다(용량 제한 없음).
  const memory = window.__tipHandoff;
  if (memory && memory.moduleId === mod.id && Array.isArray(memory.files) && memory.files.length) {
    window.__tipHandoff = null;
    deliverFilesTo(root, memory.files);
    return;
  }

  let handoff = null;
  try {
    handoff = JSON.parse(localStorage.getItem(HANDOFF_KEY) || 'null');
  } catch {
    handoff = null;
  }
  if (!handoff || handoff.moduleId !== mod.id) return;
  // v1.16.0 — 여러 파일(파일 이름 변경·압축)도 한 번에 넘긴다.
  const entries = Array.isArray(handoff.files)
    ? handoff.files
    : (handoff.dataUrl ? [{ name: handoff.name, type: handoff.type, dataUrl: handoff.dataUrl }] : []);
  if (!entries.length) return;
  const age = Date.now() - Number(handoff.created || 0);
  try { localStorage.removeItem(HANDOFF_KEY); } catch { /* 지우지 못해도 한 번은 넘긴다 */ }
  if (age > 5 * 60 * 1000) return;

  Promise.all(entries.map((entry) => fetch(entry.dataUrl)
    .then((response) => response.blob())
    .then((blob) => new File([blob], entry.name || 'file', { type: entry.type || blob.type }))))
    .then((files) => deliverFilesTo(root, files))
    .catch((error) => {
      console.error('[TIP handoff]', error);
      toast('보낸 파일을 불러오지 못했습니다');
    });
}

/** 파일들을 모듈 루트에 drop 이벤트로 건넨다 — 모듈은 평소의 drop 핸들러로 받는다. */
// v1.33.1 — 모듈이 받지 못해 스스로 경고를 띄웠는데 "불러왔습니다"가 덮어쓰던 문제.
// 건네는 동안 모듈의 알림을 기록해 두고, 알림이 있었으면 성공 토스트를 띄우지 않는다.
let deliverGuard = null;
function deliverFilesTo(root, files) {
  const transfer = new DataTransfer();
  files.forEach((file) => transfer.items.add(file));
  const guard = { warned: false };
  deliverGuard = guard;
  try {
    root.dispatchEvent(new DragEvent('drop', {
      bubbles: true, cancelable: true, dataTransfer: transfer,
    }));
  } finally {
    deliverGuard = null;
  }
  if (guard.warned) return;
  toast(files.length > 1 ? `${files.length}개 파일을 불러왔습니다` : `${files[0].name}${josa(files[0].name, 'eul')} 불러왔습니다`);
}

/* -------------------------------- router ------------------------------- */

/** Mac 앱에서 모듈 화면 대신 Spotlight형 패널로 여는 모듈(v1.34.1). */
const CLIPBOARD_PANEL_MODULE = 'clipboard-history';

function route() {
  // v1.23.0 — 화면을 옮기면 설정 시트를 먼저 닫는다. 단축키로 모듈 창을 다시 열었을 때
  // 420×680 창 위에 낡은 설정 화면이 덮여 있던 버그의 화면 쪽 수정이다.
  closeSheet();
  const raw = (location.hash || '#/').replace(/^#\/?/, '').replace(/\/+$/, '');
  if (!raw) {
    renderHome();
    return;
  }
  // 모듈 화면으로 가면 편집 모드를 끝낸다.
  homeEditing = false;
  // v1.16.0 — 예전 드래그 OCR 주소는 통합 OCR 의 '화면에서'로 보낸다(단축키·북마크 호환).
  // v1.30.0 — 예전 '#/photo-privacy' 는 이미지 편집의 '가리기' 탭으로 보낸다(북마크·단축키 호환).
  // v1.31.0 — 영상 2종과 텍스트 2종도 통합 모듈의 해당 탭으로 보낸다.
  const REDIRECTS = {
    'drag-ocr': { id: 'ocr-reader', intent: { mode: 'screen' } },
    'photo-privacy': { id: 'image-editor', intent: { tab: 'mask' } },
    'video-gif': { id: 'video-editor', intent: { tab: 'media', gif: true } },
    'video-mosaic': { id: 'video-editor', intent: { tab: 'mask' } },
    'text-counter': { id: 'text-tools', intent: { tab: 'count' } },
    'text-diff': { id: 'text-tools', intent: { tab: 'diff' } },
  };
  const redirect = REDIRECTS[raw] || null;
  const hash = redirect ? redirect.id : raw;
  const intent = redirect ? redirect.intent : null;
  const mod = getModule(hash);
  if (redirect) {
    // 주소도 새 모듈로 바꿔 둔다 — 새로고침·공유·뒤로가기가 같은 화면을 가리키게.
    try { history.replaceState(null, '', `#/${redirect.id}`); } catch { /* 해시만 못 바꿔도 화면은 뜬다 */ }
  }
  // v1.34.1 — Mac 앱에서는 클립보드 히스토리를 단축키와 같은 패널로 연다(모듈 화면을 따로 두지 않는다).
  // 홈 카드·최근 사용·즐겨찾기 어디서 눌러도 같은 패널이 뜨고, 이 창은 홈에 그대로 남는다.
  if (TAURI && mod && mod.id === CLIPBOARD_PANEL_MODULE && moduleState(mod).enabled) {
    invokeTauri('open_clipboard').catch((error) => console.warn('[TIP] 클립보드 패널:', error));
    try { history.replaceState(null, '', '#/'); } catch { /* 해시만 못 바꿔도 홈은 그린다 */ }
    renderHome();
    syncEditButton();
    return;
  }
  if (mod && moduleState(mod).enabled) {
    renderModule(mod, intent);
  } else {
    renderHome();
    if (mod) toast(`${mod.name}${josa(mod.name, 'i')} 사용 중지되어 있습니다. 편집에서 스위치를 켠 뒤 실행하세요.`);
  }
  syncEditButton();
}

window.addEventListener('hashchange', route);

/* ------------------------------ theme ------------------------------- */

applyTheme(getTheme());
setAccent(getAccent());

/* --------------------------- settings sheet ------------------------- */

const settingsBtn = document.getElementById('settings-btn');
let sheet = null;

const SUN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
const MOON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';
const AUTO_THEME = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/></svg>';

/* v1.15.5 — 미리보기 색은 css/app.css 의 실제 --accent 값과 같아야 한다(초록 다크 포함).
   12조합(6색 × 라이트/다크) 모두 채움 위 흰 글자가 4.5:1 이상이다. */
const SWATCH_COLORS = {
  green: ['#2E5E4E', '#3F7D68'],
  blue: ['#0A6CFF', '#2563EB'],
  purple: ['#7C3AED', '#7C3AED'],
  orange: ['#C2410C', '#C2410C'],
  rose: ['#E11D48', '#E11D48'],
  slate: ['#475569', '#64748B'],
};

/* ------------------- 반원 퀵바 순서 — 하위 메뉴 (v1.10.0) ------------------- */

// v1.30.0 — 설정을 네 탭으로 다시 나눴다(넓은 2단 모달).
//   일반      — 테마·기본 색, 시작(자동 실행), 업데이트, 최근 사용, macOS 권한
//   바로가기  — 전역 검색(⌥Space)·검색 대상·시스템 명령, 모듈 단축키와 세부 옵션
//   메뉴·노치 — 원형 퀵 런처, 노치 아일랜드·위젯·캘린더, 메뉴 막대·반원 배경
//   데이터·백업 — 백업/복원, 데이터 처리 안내, 문의, 홈·분류 순서 초기화
// 'quickbar' 는 메뉴·노치 탭에서 들어가는 하위 화면(모듈 순서).
let sheetTab = 'general';      // 'general' | 'shortcuts' | 'menunotch' | 'data' | 'quickbar'
let sheetModule = null;        // 바로가기 탭에서 고른 모듈 id
let sheetRender = null;        // openSheet() 가 만든 render — 하위 화면에서 다시 그릴 때 쓴다
let sheetQuery = '';           // 설정 검색어(v1.30.0)
let moduleQuery = '';          // 모듈 목록 검색어(v1.15.1)
let moduleFilterShortcuts = false; // 모듈 목록 '단축키 있음만' 필터(v1.15.1)

const RADIAL_MODE_LABELS = { asc: '오름차순', desc: '내림차순', custom: '사용자 지정' };

const RADIAL_MODE_OPTIONS = [
  { id: 'asc', label: '오름차순', hint: '모듈 이름을 가나다순이나 알파벳순으로' },
  { id: 'desc', label: '내림차순', hint: '이름 역순' },
  { id: 'custom', label: '사용자 지정', hint: '직접 끌어서 정한 순서' },
];

/** 하위 메뉴 — 방식 선택 + (사용자 지정일 때만) 순서 편집 목록. */
function quickbarScreen(rerenderSheet) {
  const mode = getRadialOrderMode();

  const back = el('button', { class: 'sheet-back', type: 'button', 'aria-label': '설정으로 돌아가기' }, [
    el('span', { class: 'sheet-back-icon', html: icons.back, 'aria-hidden': 'true' }),
    el('span', { text: '설정' }),
  ]);
  back.addEventListener('click', () => {
    sheetTab = 'notch';
    rerenderSheet();
  });

  const head = el('div', { class: 'sheet-head sheet-head-sub' }, [
    back,
    el('h2', { text: '모듈 순서' }),
    el('button', {
      class: 'icon-btn',
      type: 'button',
      'aria-label': '닫기',
      html: icons.close,
      onclick: closeSheet,
    }),
  ]);
  const options = el('div', { class: 'mode-list', role: 'radiogroup', 'aria-label': '모듈 순서 방식' });
  RADIAL_MODE_OPTIONS.forEach(({ id, label, hint }) => {
    const on = mode === id;
    const row = el('button', {
      class: `mode-row${on ? ' is-on' : ''}`,
      type: 'button',
      role: 'radio',
      'aria-checked': String(on),
      'data-mode': id,
    }, [
      el('span', { class: 'mode-text' }, [
        el('b', { text: label }),
        el('span', { class: 'mode-hint', text: hint }),
      ]),
      el('span', { class: 'mode-mark', 'aria-hidden': 'true' }),
    ]);
    row.addEventListener('click', () => {
      if (getRadialOrderMode() === id) return;
      setRadialOrderMode(id);
      toast(id === 'custom' ? '사용자 지정 순서로 표시합니다' : `모듈 이름 ${label}으로 표시합니다`);
      rerenderSheet();
    });
    options.append(row);
  });

  const parts = [el('div', { class: 'sheet-section' }, options)];

  if (mode === 'custom') {
    parts.push(quickbarList(rerenderSheet));
  } else {
    parts.push(el('p', {
      class: 'qb-note mode-note',
      text: '지금은 이름순으로 보입니다. 직접 정해 둔 순서는 그대로 남아 있고, 사용자 지정을 고르면 다시 적용됩니다.',
    }));
  }

  return { head, parts };
}

/** 사용자 지정 목록 — 끌어서(⋮⋮) 또는 ↑↓ 로 순서를 바꾼다. */
function quickbarList(rerenderSheet) {
  const ids = customQuickOrderIds();
  const mods = ids.map((id) => getModule(id)).filter(Boolean);
  const list = el('div', { class: 'qb-list', role: 'list' });

  if (!mods.length) {
    list.append(el('p', { class: 'qb-empty', text: '켜 둔 모듈이 없습니다. 모듈을 켜면 여기에 나타납니다.' }));
  }

  const save = () => {
    const next = [...list.querySelectorAll('.qb-row')].map((row) => row.dataset.moduleId);
    if (!next.length) return;
    saveQuickOrder(next);
    toast('모듈 순서를 저장했습니다');
  };

  mods.forEach((mod) => list.append(quickbarRow(mod, save)));
  refreshQuickbarButtons(list);

  return el('div', { class: 'sheet-section qb-section' }, [
    el('p', { class: 'qb-note', text: '위에서부터 반원과 켜 둔 모듈 줄의 왼쪽에서 오른쪽 순서입니다. 끌어서 바꾸세요.' }),
    list,
    el('button', {
      class: 'sheet-reset',
      type: 'button',
      text: '메인 순서 따르기',
      onclick: () => {
        resetRadialOrder();
        rerenderSheet();
        toast('모듈 순서를 메인 화면 순서로 되돌렸습니다');
      },
    }),
  ]);
}

function quickbarRow(mod, save) {
  const row = el('div', { class: 'qb-row', role: 'listitem', 'data-module-id': mod.id });

  const handle = el('button', {
    class: 'qb-handle',
    type: 'button',
    'aria-label': `${mod.name} 순서 바꾸기`,
    title: '끌어서 순서 바꾸기',
    html: icons.grip,
  });
  handle.addEventListener('pointerdown', (event) => startQuickbarDrag(event, row, handle, save));

  const up = el('button', { class: 'qb-move', type: 'button', 'data-dir': 'up', 'aria-label': `${mod.name} 위로`, text: '↑' });
  const down = el('button', { class: 'qb-move', type: 'button', 'data-dir': 'down', 'aria-label': `${mod.name} 아래로`, text: '↓' });
  const list = () => row.parentElement;
  up.addEventListener('click', () => {
    const prev = row.previousElementSibling;
    if (!prev) return;
    prev.before(row);
    save();
    refreshQuickbarButtons(list());
  });
  down.addEventListener('click', () => {
    const next = row.nextElementSibling;
    if (!next) return;
    next.after(row);
    save();
    refreshQuickbarButtons(list());
  });

  row.append(
    handle,
    el('span', { class: 'qb-icon', html: mod.icon || '' }),
    el('span', { class: 'qb-name', text: mod.name }),
    up,
    down,
  );
  return row;
}

/** 목록의 첫 줄·마지막 줄에서는 위/아래 버튼을 끈다. */
function refreshQuickbarButtons(list) {
  if (!list) return;
  const rows = [...list.querySelectorAll('.qb-row')];
  rows.forEach((row, index) => {
    const up = row.querySelector('.qb-move[data-dir="up"]');
    const down = row.querySelector('.qb-move[data-dir="down"]');
    if (up) up.disabled = index === 0;
    if (down) down.disabled = index === rows.length - 1;
  });
}

/** 목록 안 드래그 — 잡은 줄을 포인터 위치에 따라 위아래로 옮긴다(시트 스크롤도 따라간다). */
function startQuickbarDrag(event, row, handle, save) {
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  const list = row.parentElement;
  if (!list || list.querySelectorAll('.qb-row').length < 2) return;

  event.preventDefault();
  event.stopPropagation();
  const panel = row.closest('.sheet');
  row.classList.add('is-dragging');
  document.body.classList.add('is-dragging');

  const onMove = (moveEvent) => {
    moveEvent.preventDefault();
    const y = moveEvent.clientY;

    if (panel) {
      const box = panel.getBoundingClientRect();
      if (y < box.top + 48) panel.scrollTop -= 10;
      else if (y > box.bottom - 48) panel.scrollTop += 10;
    }

    const others = [...list.querySelectorAll('.qb-row')].filter((node) => node !== row);
    const target = others.find((node) => {
      const rect = node.getBoundingClientRect();
      return y < rect.top + rect.height / 2;
    });
    if (target) {
      if (target.previousElementSibling !== row) target.before(row);
    } else if (list.lastElementChild !== row) {
      list.append(row);
    }
  };

  const onEnd = () => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onEnd);
    window.removeEventListener('pointercancel', onEnd);
    row.classList.remove('is-dragging');
    document.body.classList.remove('is-dragging');
    save();
    refreshQuickbarButtons(list);
  };

  // 줄을 DOM 안에서 옮기면 핸들의 포인터 캡처가 풀리므로, 창 전체에서 포인터를 받는다.
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onEnd);
  window.addEventListener('pointercancel', onEnd);
}

/* --------------------------- 앱 업데이트 (v1.10.0) --------------------------- */

/** 현재 버전 — sw.js 의 CACHE_VERSION·mac/Cargo.toml 과 함께 올린다. */
const APP_VERSION = '1.41.0';

/* v1.32.0 — iOS PWA 헛확대 방지: 페이지 전체에서 두 손가락 확대 제스처를 막는다.
   편집·서명·스캔 캔버스는 각자 touch-action: none 으로 한 손가락 그리기를 살린다. */
['gesturestart', 'gesturechange', 'gestureend'].forEach((type) => {
  document.addEventListener(type, (event) => { event.preventDefault(); }, { passive: false });
});

let updateBusy = false;

function invokeTauri(command, args) {
  return window.__TAURI__.core.invoke(command, args || {});
}

/** Mac 앱 — 상단 메뉴 막대 아이콘과 반원 배경(v1.15.1 → v1.17.0).
 *  v1.17.0 — 반원 퀵바 창이 노치 안으로 들어가면서 '모듈 순서'는 노치 묶음(모듈 회전 방식 아래)으로
 *  옮겼다. 여기에는 메뉴 막대 아이콘과 판 배경 불투명도만 남는다. */
function menuBarSection() {
  const visible = getMenuBarVisible();
  const toggle = el('button', {
    class: 'switch',
    type: 'button',
    'aria-pressed': String(visible),
    'aria-label': '메뉴 막대에 표시',
  }, el('span', { class: 'switch-track' }, el('span', { class: 'switch-thumb' })));

  toggle.addEventListener('click', async () => {
    const next = !getMenuBarVisible();
    setMenuBarVisible(next);
    toggle.setAttribute('aria-pressed', String(next));
    try {
      await invokeTauri('set_tray_visible', { visible: next });
      toast(next ? '메뉴 막대에 TIP 아이콘을 표시합니다' : '메뉴 막대에서 TIP 아이콘을 숨겼습니다');
    } catch (error) {
      console.error('[TIP menubar]', error);
      setMenuBarVisible(!next);
      toggle.setAttribute('aria-pressed', String(!next));
      toast('메뉴 막대 설정을 바꾸지 못했습니다');
    }
  });

  return el('div', { class: 'sheet-section mb-section' }, [
    el('h3', { text: '메뉴 막대' }),
    el('p', {
      class: 'mb-note',
      text: '메뉴 막대 TIP 아이콘을 누르면 노치가 열립니다.',
    }),
    el('div', { class: 'mb-row' }, [
      el('span', { class: 'mb-label', text: '메뉴 막대에 표시' }),
      toggle,
    ]),
    quickbarOpacityRow(),
  ]);
}

/** v1.33.0 — 모듈별 메뉴 막대 아이콘 7종 On/Off.
 *  켜면 그 모듈의 작은 아이콘이 메뉴 막대에 붙고, 누르면 새 창 없이 바로 아래 메뉴가 열린다.
 *  값의 주인은 화면(localStorage)이고 js/menubar.js 가 Rust 로 밀어 준다(재시작 없음). */
/** 모듈 id → 설정 화면에 보이는 이름(팝오버에서 아이콘을 숨겼을 때 알림에 쓴다). */
function menubarLabel(id) {
  const item = MENUBAR_MODULES.find((entry) => entry.id === id);
  return item ? item.label : id;
}

function menubarIconsSection(rerenderSheet) {
  if (!TAURI) return el('div', { class: 'sheet-section mb-section menubar-icons-section' });
  const icons = getMenubarIcons();
  const rows = MENUBAR_MODULES.map((item) => {
    const toggle = sheetSwitch(icons[item.id], item.label, (next) => {
      applyMenubarIcon(item.id, next);
      toast(next ? `메뉴 막대에 '${item.label}' 아이콘을 붙였습니다` : `메뉴 막대에서 '${item.label}' 아이콘을 뺐습니다`);
      if (rerenderSheet) rerenderSheet();
    });
    return el('div', { class: 'mb-row menubar-row' }, [
      el('span', { class: 'mb-label' }, [
        el('b', { text: item.label }),
        el('i', { class: 'notch-hint', text: item.hint }),
      ]),
      toggle,
    ]);
  });

  return el('div', { class: 'sheet-section mb-section menubar-icons-section' }, [
    el('h3', { text: '모듈 아이콘 8종' }),
    el('p', {
      class: 'mb-note',
      text: '켜면 메뉴 막대에 그 모듈의 작은 아이콘이 붙고, 누르면 그 자리에서 바로 실행됩니다.',
    }),
    ...rows,
    monitorBarRows(rerenderSheet),
    el('p', {
      class: 'op-note',
      text: `지금 켜 둔 아이콘은 ${menubarIconCount()}개입니다. 바꾸면 바로 적용되고 앱을 다시 켤 필요가 없습니다.`,
    }),
  ]);
}

/** v1.34.0 — 메뉴 막대 시스템 모니터 표시 항목 5종(CPU·RAM·SSD·배터리·네트워크).
 *  켠 항목만 아이콘 옆에 붙고, 값이 바뀌면 Rust 가 2초마다 새로 쓴다. */
function monitorBarRows(rerender) {
  if (!getMenubarIcons()['system-monitor']) {
    return el('p', {
      class: 'mb-note mb-subnote',
      text: '시스템 모니터 아이콘을 켜면 아래에서 아이콘 옆에 보일 지표(CPU·RAM·SSD·배터리·네트워크)를 하나씩 고를 수 있습니다.',
    });
  }
  const state = getMonitorBar();
  return el('div', { class: 'mb-monitor' }, [
    el('h4', { class: 'mb-subtitle', text: '시스템 모니터 표시 항목' }),
    ...MONITOR_ITEMS.map((item) => {
      const toggle = sheetSwitch(state[item.id] === true, `메뉴 막대에 ${item.label} 표시`, (next) => {
        setMonitorBar({ [item.id]: next });
        toast(next ? `메뉴 막대에 ${item.label}${josa(item.label, 'eul')} 표시합니다` : `메뉴 막대에서 ${item.label}${josa(item.label, 'eul')} 뺐습니다`);
        if (rerender) rerender();
      });
      return el('div', { class: 'mb-row monitor-row' }, [
        el('span', { class: 'mb-label' }, [
          el('b', { text: item.label }),
          el('span', { class: 'info-tip', tabindex: '0', role: 'img', 'aria-label': item.hint, 'data-tip': item.hint, text: 'i' }),
        ]),
        toggle,
      ]);
    }),
  ]);
}

/** 반원 배경 불투명도 — 70~100%, 기본 92%. (v1.11.0 → v1.17.0)
 *  값은 tip.quickbarOpacity.v1 에 저장한다(키 이름은 그대로). 노치의 반원과 전체 보기가 같은 판이라
 *  둘 다 이 값을 쓰고, 저장하면 열려 있는 노치에도 바로 알린다(store.js notifyWindows). */
function quickbarOpacityRow() {
  const readout = el('span', { class: 'op-value', text: `${getQuickbarOpacity()}%` });
  const range = el('input', {
    class: 'op-range',
    type: 'range',
    min: String(QUICKBAR_OPACITY_MIN),
    max: String(QUICKBAR_OPACITY_MAX),
    step: '1',
    value: String(getQuickbarOpacity()),
    'aria-label': '반원 배경 불투명도',
  });

  const paint = () => {
    const percent = getQuickbarOpacity();
    readout.textContent = `${percent}%`;
    range.style.setProperty('--op-fill',
      `${((percent - QUICKBAR_OPACITY_MIN) / (QUICKBAR_OPACITY_MAX - QUICKBAR_OPACITY_MIN)) * 100}%`);
  };
  paint();

  range.addEventListener('input', () => {
    setQuickbarOpacity(range.value);
    paint();
  });
  // 더블클릭하면 기본값(92%)으로 돌아간다.
  range.addEventListener('dblclick', () => {
    setQuickbarOpacity(QUICKBAR_OPACITY_DEFAULT);
    range.value = String(getQuickbarOpacity());
    paint();
  });

  return el('div', { class: 'op-row' }, [
    el('div', { class: 'op-head' }, [
      el('span', { class: 'op-label', text: '반원 배경 불투명도' }),
      readout,
    ]),
    range,
    el('p', { class: 'op-note', text: '노치 반원과 전체 보기 배경에 함께 적용됩니다.' }),
  ]);
}

/* ------------------- 노치 아일랜드 설정 (v1.12.0) ------------------- */

/** Mac 앱 — 노치 아일랜드 자체(사용·마우스로 열기). (v1.12.0 → v1.17.0)
 *  v1.17.0 — 시작 화면·회전 방식·모듈 순서·닫힌 노치 표시·위젯은 아래 묶음으로 나눴다.
 *  노치 아일랜드를 꺼도 메뉴 막대 아이콘으로 노치를 열 수 있으므로 나머지 설정은 늘 바꿀 수 있다. */
function notchSection(rerenderSheet) {
  const notch = getNotchSettings();

  const master = el('button', {
    class: 'switch',
    type: 'button',
    'aria-pressed': String(notch.enabled),
    'aria-label': '노치 아일랜드 사용',
  }, el('span', { class: 'switch-track' }, el('span', { class: 'switch-thumb' })));

  master.addEventListener('click', async () => {
    const next = !getNotchSettings().enabled;
    setNotchEnabled(next);
    master.setAttribute('aria-pressed', String(next));
    try {
      await invokeTauri('set_notch_enabled', { enabled: next });
      toast(next ? '노치 아일랜드를 켰습니다' : '노치 아일랜드를 껐습니다');
    } catch (error) {
      console.error('[TIP notch]', error);
      setNotchEnabled(!next);
      master.setAttribute('aria-pressed', String(!next));
      toast('노치 아일랜드 설정을 바꾸지 못했습니다');
    }
    if (rerenderSheet) rerenderSheet();
  });

  const hover = notch.hoverOpen === true;
  const hoverToggle = el('button', {
    class: 'switch',
    type: 'button',
    'aria-pressed': String(hover),
    'aria-label': '마우스를 올려서 열기',
    disabled: !notch.enabled,
  }, el('span', { class: 'switch-track' }, el('span', { class: 'switch-thumb' })));

  hoverToggle.addEventListener('click', () => {
    const next = !getNotchSettings().hoverOpen;
    setNotchHoverOpen(next);
    hoverToggle.setAttribute('aria-pressed', String(next));
    // v1.12.4 — Rust 의 커서 감시를 같이 켜고 끈다(WKWebView 는 다른 앱 사용 중 hover 를 못 받는다).
    invokeTauri('set_notch_hover', { enabled: next })
      .catch((error) => console.warn('[TIP] notch hover:', error));
    toast(next ? '마우스를 올리면 노치가 펼쳐집니다' : '노치를 클릭할 때만 펼쳐집니다');
  });

  return el('div', { class: 'sheet-section mb-section notch-section' }, [
    el('h3', { text: '노치 아일랜드' }),
    el('p', {
      class: 'mb-note',
      text: '화면 위 가운데에 TIP 알약을 늘 붙입니다. 미디어·캘린더·웹캠은 켤 때만 접근 권한을 묻습니다.',
    }),
    el('div', { class: 'mb-row' }, [
      el('span', { class: 'mb-label', text: '노치 아일랜드 사용' }),
      master,
    ]),
    el('div', { class: `mb-row notch-row${notch.enabled ? '' : ' is-off'}` }, [
      el('span', { class: 'mb-label' }, [
        el('b', { text: '마우스를 올려서 열기' }),
        el('i', { class: 'notch-hint', text: '끄면(기본) 알약을 클릭할 때만 펼쳐집니다.' }),
      ]),
      hoverToggle,
    ]),
  ]);
}

/** ② 노치 숨기기/보이기 단축키 — 모듈 단축키와 같은 공통 조합 + 한 글자, 기본 H(v1.17.2).
 *  단축키 표의 주인은 저장소(feature-settings.js)이고, Rust 는 등록만 한다. 누르면 Rust 가
 *  노치를 숨기고/보이고, 바뀐 값을 tip://notch-enabled 로 이 창에 알린다(아래 시작부 리스너). */
function notchShortcutSection(render) {
  const letter = getShortcutLetters()[NOTCH_TOGGLE_KEY] || '';
  return el('div', { class: 'sheet-section mb-section notch-shortcut-section' }, [
    el('h3', { text: '노치 숨기기 단축키' }),
    el('p', {
      class: 'mb-note',
      text: `모듈 단축키와 같은 공통 조합(${shortcutWords(getShortcutPrefix())}) + 한 글자입니다. 기본은 ${NOTCH_TOGGLE_LETTER} 입니다.`,
    }),
    shortcutRow({
      key: NOTCH_TOGGLE_KEY,
      label: '노치 숨기기/보이기',
      hint: letter
        ? '숨기면 알약과 판이 사라지고, 다시 누르면 숨기기 전 상태로 돌아옵니다.'
        : '아직 글자가 없습니다. [정하기]를 누르고 글자 키를 누르세요.',
    }, render),
  ]);
}

/** 라디오 묶음 — 모듈 순서 화면의 .mode-row 모양을 그대로 쓴다(v1.17.0). */
function notchChoiceGroup({ label, options, value, onPick }) {
  const group = el('div', { class: 'mode-list', role: 'radiogroup', 'aria-label': label });
  options.forEach(({ id, label: text, hint }) => {
    const on = value === id;
    const row = el('button', {
      class: `mode-row${on ? ' is-on' : ''}`,
      type: 'button',
      role: 'radio',
      'aria-checked': String(on),
      'data-choice': id,
    }, [
      el('span', { class: 'mode-text' }, [
        el('b', { text }),
        el('span', { class: 'mode-hint', text: hint }),
      ]),
      el('span', { class: 'mode-mark', 'aria-hidden': 'true' }),
    ]);
    row.addEventListener('click', () => onPick(id));
    group.append(row);
  });
  return group;
}

/** ② 노치 시작 화면 — 열 때 처음 보이는 화면(v1.17.0). */
function notchStartViewSection(rerenderSheet) {
  return el('div', { class: 'sheet-section mb-section notch-start-section' }, [
    el('h3', { text: '시작 화면' }),
    el('p', { class: 'mb-note', text: '노치를 열 때 처음 보이는 화면입니다.' }),
    notchChoiceGroup({
      label: '노치 시작 화면',
      value: getNotchSettings().startView,
      options: [
        { id: 'simple', label: '간단히 보기', hint: '반원에서 모듈을 돌려 고릅니다' },
        { id: 'full', label: '전체 보기', hint: '음악, 일정, 타이머, 메모, 보관함을 한 번에 봅니다' },
      ],
      onPick: (id) => {
        if (getNotchSettings().startView === id) return;
        setNotchStartView(id);
        toast(id === 'simple' ? '노치를 간단히 보기로 엽니다' : '노치를 전체 보기로 엽니다');
        rerenderSheet();
      },
    }),
  ]);
}

/** ③ 모듈 회전 방식 + ④ 모듈 순서 — 반원과 전체 보기의 '켜 둔 모듈'에 똑같이(v1.17.0). */
function notchRotationSection(rerenderSheet) {
  const mode = getRadialOrderMode();
  const orderRow = el('button', {
    class: 'sheet-menu',
    type: 'button',
    'aria-label': `모듈 순서 (지금: ${RADIAL_MODE_LABELS[mode]}) 설정 열기`,
  }, [
    el('span', { class: 'sheet-menu-label', text: '모듈 순서' }),
    el('span', { class: 'sheet-menu-value', text: RADIAL_MODE_LABELS[mode] }),
    el('span', { class: 'sheet-menu-arrow', text: '›', 'aria-hidden': 'true' }),
  ]);
  orderRow.addEventListener('click', () => {
    sheetTab = 'quickbar';
    if (sheetRender) sheetRender();
  });

  return el('div', { class: 'sheet-section mb-section notch-rotation-section' }, [
    el('h3', { text: '모듈 회전 방식' }),
    el('p', { class: 'mb-note', text: '간단히 보기(반원) 다이얼에 적용됩니다.' }),
    notchChoiceGroup({
      label: '모듈 회전 방식',
      value: getNotchSettings().rotation,
      options: [
        { id: 'loop', label: '계속 회전', hint: '마지막 다음에 처음이 이어집니다' },
        { id: 'bounded', label: '처음과 끝에서 멈춤', hint: '양 끝에서 멈춥니다' },
      ],
      onPick: (id) => {
        if (getNotchSettings().rotation === id) return;
        setNotchRotation(id);
        toast(id === 'loop' ? '모듈을 계속 회전합니다' : '처음과 끝에서 멈춥니다');
        rerenderSheet();
      },
    }),
    orderRow,
  ]);
}

/** ⑤ 닫힌 노치 표시 — 알약에 이퀄라이저·남은 시간(v1.17.0). */
function notchPillSection() {
  return el('div', { class: 'sheet-section mb-section notch-pill-section' }, [
    el('h3', { text: '닫힌 노치 표시' }),
    el('div', { class: 'mb-row notch-row' }, [
      el('span', { class: 'mb-label' }, [
        el('b', { text: '노래와 타이머 표시' }),
        el('i', { class: 'notch-hint', text: '노치가 닫혀 있어도 노래가 나오면 이퀄라이저, 타이머가 돌면 남은 시간을 보여 줍니다.' }),
      ]),
      sheetSwitch(getNotchSettings().pillActivity, '노래와 타이머 표시', (next) => {
        setNotchPillActivity(next);
        toast(next ? '닫힌 노치에 노래와 타이머를 표시합니다' : '닫힌 노치에는 TIP만 표시합니다');
      }),
    ]),
  ]);
}

/** ⑥ 위젯 — 켜고 끄기. hint 에 반원/전체 보기 중 어디에 나오는지 적는다(store.js NOTCH_WIDGETS).
 *  v1.17.0 — 노치 아일랜드를 꺼도 메뉴 막대로 여는 노치에 적용되므로 잠그지 않는다. */
function notchWidgetSection(rerenderSheet) {
  const notch = getNotchSettings();
  const rows = NOTCH_WIDGETS.map(({ id, label, hint }) => {
    const toggle = sheetSwitch(notch.widgets[id], label, (next) => {
      setNotchWidget(id, next);
      toast(next ? `${label} 위젯을 표시합니다` : `${label} 위젯을 숨깁니다`);
      // v1.15.1 — 캘린더 위젯을 켜고 끄면 아래 '캘린더 표시 필터'의 쓸 수 있음이 바뀐다.
      if (rerenderSheet) rerenderSheet();
    });
    return el('div', { class: 'mb-row notch-row' }, [
      el('span', { class: 'mb-label' }, [
        el('b', { text: label }),
        el('i', { class: 'notch-hint', text: hint }),
      ]),
      toggle,
    ]);
  });
  return el('div', { class: 'sheet-section mb-section notch-widget-section' }, [
    el('h3', { text: '위젯' }),
    el('p', { class: 'mb-note', text: '반원의 다이얼은 위젯과 상관없이 늘 보입니다.' }),
    ...rows,
  ]);
}

/* ------------------- 엣지 독 (v1.41.0) ------------------- */

/** 저장값을 Rust 에 밀어 준다 — 창을 만들거나 숨기고, 위치·자동 숨김을 건다. */
function syncEdgeDock() {
  const { enabled, side, autoHide } = getEdgeDockSettings();
  return invokeTauri('edge_dock_apply', { enabled, side, autoHide })
    .catch((error) => console.warn('[TIP] edge dock:', error));
}

/** Mac 앱 — 화면 베젤에 붙는 물방울 독(엣지 독).
 *  사용 스위치 · 위치(오른쪽/왼쪽) · 자동 숨김 · 링별 표시를 다룬다.
 *  값을 저장한 뒤에는 반드시 syncEdgeDock() 으로 창에 알린다(안 알리면 옛 자리에 그대로 있다). */
function edgeDockSection(rerenderSheet) {
  const dock = getEdgeDockSettings();

  const master = sheetSwitch(dock.enabled, '엣지 독 사용', (next) => {
    setEdgeDockEnabled(next);
    syncEdgeDock().then(() => {
      toast(next ? '오른쪽 베젤에 엣지 독을 붙였습니다' : '엣지 독을 숨겼습니다');
    });
    if (rerenderSheet) rerenderSheet();
  });

  const autoHide = sheetSwitch(dock.autoHide, '자동 숨김', (next) => {
    setEdgeDockAutoHide(next);
    syncEdgeDock();
    toast(next ? '베젤에 커서를 대면 엣지 독이 나타납니다' : '엣지 독을 항상 보이게 둡니다');
  }, { disabled: !dock.enabled });

  const sideRow = el('div', { class: 'mode-list', role: 'radiogroup', 'aria-label': '엣지 독 위치' });
  [
    { id: 'right', label: '오른쪽', hint: '화면 오른쪽 베젤에 붙고 카드가 왼쪽으로 뻗습니다' },
    { id: 'left', label: '왼쪽', hint: '화면 왼쪽 베젤에 붙고 카드가 오른쪽으로 뻗습니다' },
  ].forEach(({ id, label, hint }) => {
    const on = dock.side === id;
    const row = el('button', {
      class: `mode-row${on ? ' is-on' : ''}`,
      type: 'button',
      role: 'radio',
      'aria-checked': String(on),
      'data-choice': id,
      disabled: !dock.enabled,
    }, [
      el('span', { class: 'mode-text' }, [
        el('b', { text: label }),
        el('span', { class: 'mode-hint', text: hint }),
      ]),
      el('span', { class: 'mode-mark', 'aria-hidden': 'true' }),
    ]);
    row.addEventListener('click', () => {
      if (!getEdgeDockSettings().enabled) return;
      if (getEdgeDockSettings().side === id) return;
      setEdgeDockSide(id);
      syncEdgeDock();
      toast(id === 'right' ? '엣지 독을 오른쪽 베젤로 옮겼습니다' : '엣지 독을 왼쪽 베젤로 옮겼습니다');
      if (rerenderSheet) rerenderSheet();
    });
    sideRow.append(row);
  });

  const ringRows = EDGE_DOCK_RINGS.map(({ id, label }) => el('div', { class: 'mb-row notch-row' }, [
    el('span', { class: 'mb-label' }, [
      el('b', { text: label }),
      el('i', { class: 'notch-hint', text: id === 'battery' ? '배터리가 있는 맥에서만 보입니다' : '링을 누르면 자세한 값이 옆으로 펼쳐집니다' }),
    ]),
    sheetSwitch(dock.rings[id], `${label} 링`, (next) => {
      setEdgeDockRing(id, next);
      toast(next ? `${label} 링을 표시합니다` : `${label} 링을 숨깁니다`);
    }, { disabled: !dock.enabled }),
  ]));

  return el('div', { class: 'sheet-section mb-section edge-dock-section' }, [
    el('h3', { text: '엣지 독' }),
    el('p', {
      class: 'mb-note',
      text: '화면 베젤에 세로 링(CPU·메모리·SSD·배터리)을 붙입니다. 링에 마우스를 올리거나 누르면 물방울처럼 카드가 이어져 나옵니다.',
    }),
    el('div', { class: 'mb-row' }, [
      el('span', { class: 'mb-label', text: '엣지 독 사용' }),
      master,
    ]),
    el('div', { class: `mb-row notch-row${dock.enabled ? '' : ' is-off'}` }, [
      el('span', { class: 'mb-label' }, [
        el('b', { text: '자동 숨김' }),
        el('i', { class: 'notch-hint', text: '끄면 화면에 늘 떠 있습니다(폭 72px).' }),
      ]),
      autoHide,
    ]),
    el('h4', { class: 'mb-subtitle', text: '위치' }),
    sideRow,
    el('h4', { class: 'mb-subtitle', text: '보일 링' }),
    ...ringRows,
  ]);
}

/* ------------------- macOS 권한 설정 (v1.12.3) ------------------- */

/** 개인정보 보호 항목 — Rust 커맨드 open_privacy_settings 가 이 세 가지만 연다. */
const PRIVACY_ITEMS = [
  {
    kind: 'automation',
    label: '자동화 (음악)',
    hint: 'Apple Music 이나 Spotify 의 재생 정보를 읽고 재생을 바꿀 때 필요합니다. 캘린더는 아래 캘린더 권한만 씁니다.',
  },
  {
    kind: 'calendars',
    label: '캘린더',
    hint: '노치의 오늘 일정을 읽을 때 필요합니다(EventKit). 처음 물을 때 거부했다면 여기서 직접 켜야 합니다.',
  },
  {
    kind: 'camera',
    label: '카메라',
    hint: '노치의 웹캠 거울이 카메라를 쓸 때 필요합니다.',
  },
];

/** v1.34.1 — 권한 상태 표시. Rust privacy_status 가 돌려주는 값 → 배지 글자·색. */
const PERMISSION_STATES = {
  granted: { text: '허용됨', tone: 'ok' },
  denied: { text: '꺼짐', tone: 'no' },
  restricted: { text: '제한됨', tone: 'no' },
  notDetermined: { text: '아직 묻지 않음', tone: 'muted' },
  unknown: { text: '직접 확인', tone: 'warn' },
};

/** 화면에 있는 권한 배지를 지금 상태로 다시 칠한다 — 시스템 설정에서 돌아왔을 때도 부른다. */
async function refreshPermissionBadges() {
  const badges = [...document.querySelectorAll('.perm-state[data-kind]')];
  if (!badges.length || !TAURI) return;
  let status = null;
  try {
    status = await invokeTauri('privacy_status');
  } catch (error) {
    console.warn('[TIP permission] status:', error);
  }
  badges.forEach((badge) => {
    const value = status && typeof status === 'object' ? status[badge.dataset.kind] : null;
    const state = PERMISSION_STATES[value];
    badge.hidden = !state;
    if (!state) return;
    badge.textContent = state.text;
    badge.dataset.tone = state.tone;
  });
}

if (TAURI) window.addEventListener('focus', () => { refreshPermissionBadges(); });

/** Mac 앱 — macOS 시스템 설정의 개인정보 보호 항목을 바로 여는 그룹. */
function permissionSection() {
  const rows = PRIVACY_ITEMS.map(({ kind, label, hint }) => {
    const btn = el('button', {
      class: 'primary-btn ghost perm-open',
      type: 'button',
      text: '시스템 설정 열기',
    });
    const badge = el('span', { class: 'perm-state', 'data-kind': kind, hidden: 'hidden' });
    btn.addEventListener('click', async () => {
      try {
        await invokeTauri('open_privacy_settings', { kind });
        toast(`시스템 설정의 '${label}' 항목을 열었습니다`);
      } catch (error) {
        console.error('[TIP permission]', error);
        toast('시스템 설정을 열지 못했습니다');
      }
    });

    return el('div', { class: 'mb-row perm-row' }, [
      el('span', { class: 'mb-label' }, [
        el('b', { text: label }),
        el('i', { class: 'notch-hint', text: hint }),
      ]),
      el('span', { class: 'perm-actions' }, [badge, btn]),
    ]);
  });

  // 그린 뒤 상태를 읽어 배지를 채운다(못 읽으면 배지는 숨긴 채로 둔다).
  setTimeout(refreshPermissionBadges, 0);

  return el('div', { class: 'sheet-section mb-section perm-section perm-privacy' }, [
    el('h3', { text: 'macOS 권한 설정' }),
    el('p', {
      class: 'mb-note',
      text: 'macOS 가 개인정보 보호로 막는 기능이 있습니다. 버튼을 누르면 시스템 설정의 해당 항목이 바로 열립니다. 음악이나 캘린더가 동작하지 않으면 먼저 자동화를 확인하세요.',
    }),
    ...rows,
  ]);
}

/* v1.22.0 — 마이크 권한 — 녹음 모듈은 공증된 앱에서 Entitlements(audio-input)와
 * Info.plist(NSMicrophoneUsageDescription)가 있어야 권한 팝업이 뜬다. 상태는 Rust(AVCaptureDevice)가 알려 준다. */
function microphoneSection() {
  const stateEl = el('i', { class: 'notch-hint', text: '확인 중…' });
  const statusChip = el('kbd', { class: 'shortcut-chip perm-mic-chip', text: '확인 중' });

  const refresh = async () => {
    const status = await voiceMicStatus();
    const map = {
      authorized: ['허용됨', true],
      denied: ['거부됨', false],
      restricted: ['막혀 있음', false],
      notDetermined: ['아직 묻지 않음', false],
      unknown: ['확인하지 못함', false],
    };
    const [label, ok] = map[status.status] || map.unknown;
    statusChip.textContent = label;
    statusChip.classList.toggle('is-ok', !!ok);
    stateEl.textContent = status.label || '';
  };

  const ask = el('button', {
    class: 'primary-btn ghost perm-mic-ask',
    type: 'button',
    text: '권한 요청',
  });
  ask.addEventListener('click', async () => {
    ask.disabled = true;
    ask.textContent = '묻는 중…';
    await voiceMicRequest();
    setTimeout(async () => {
      await refresh();
      ask.disabled = false;
      ask.textContent = '권한 요청';
    }, 900);
  });

  const open = el('button', {
    class: 'primary-btn ghost perm-open',
    type: 'button',
    text: '시스템 설정 열기',
  });
  open.addEventListener('click', async () => {
    try {
      await invokeTauri('open_privacy_settings', { kind: 'microphone' });
      toast("시스템 설정의 '마이크' 항목을 열었습니다");
    } catch (error) {
      console.error('[TIP permission]', error);
      toast('시스템 설정을 열지 못했습니다');
    }
  });

  refresh();

  return el('div', { class: 'sheet-section mb-section perm-section perm-mic' }, [
    el('h3', { text: '마이크 (녹음)' }),
    el('p', {
      class: 'mb-note',
      text: '녹음 모듈이 소리를 담으려면 마이크 권한이 필요합니다. 처음 녹음할 때 macOS 가 묻고, 거부했다면 아래에서 다시 요청하거나 시스템 설정에서 TIP 을 켜 주세요.',
    }),
    el('div', { class: 'mb-row perm-row' }, [
      el('span', { class: 'mb-label' }, [
        el('b', { text: '마이크' }),
        stateEl,
      ]),
      el('span', { class: 'perm-actions' }, [statusChip, ask, open]),
    ]),
  ]);
}

/** 설정 → 권한 탭 — 마이크 상태와 macOS 개인정보 보호 항목을 한곳에. */

/* ------------------- 전역 빠른 실행 검색 (v1.12.0) ------------------- */

const MODIFIER_KEYS = new Set(['Meta', 'Control', 'Alt', 'Shift', 'CapsLock', 'Fn']);

const ACCELERATOR_CODES = /^(Key[A-Z]|Digit[0-9]|F[1-9]|F1[0-2]|Space|Enter|Backslash|Slash|Comma|Period|Semicolon|Quote|BracketLeft|BracketRight|Minus|Equal|Backquote)$/;

/** 키 이벤트 → Tauri accelerator ('Alt+Space', 'Control+Shift+KeyK').
 *  v1.34.1 — 예전에는 Control 과 Command 를 모두 'CmdOrCtrl'(Mac 에서는 ⌘)로 적어서,
 *  ⌃⇧K 를 눌러도 ⌘⇧K 로 등록됐다. 이제 누른 키 그대로 적는다.
 *  Shift 하나나 맨 글자는 타자를 칠 때 쓰는 키라 전역 단축키로 받지 않는다(F1~F12 는 예외). */
function acceleratorOf(event) {
  if (MODIFIER_KEYS.has(event.key)) return null;
  let code = event.code || '';
  // v1.29.0 — 숫자 키패드도 같은 숫자로 본다(Numpad0~9 → Digit0~9).
  if (/^Numpad[0-9]$/.test(code)) code = `Digit${code.slice(6)}`;
  if (!ACCELERATOR_CODES.test(code)) return null;
  const strong = event.metaKey || event.ctrlKey || event.altKey;
  if (!strong && !/^F\d+$/.test(code)) return null;
  const parts = [];
  if (event.metaKey) parts.push('Command');
  if (event.ctrlKey) parts.push('Control');
  if (event.altKey) parts.push('Alt');
  if (event.shiftKey) parts.push('Shift');
  parts.push(code);
  return parts.join('+');
}

/** acceleratorOf 가 받지 않은 키에 대한 안내 — 조합 키만 누르는 중이면 ''. (v1.34.1) */
function acceleratorProblem(event) {
  if (MODIFIER_KEYS.has(event.key)) return '';
  const code = /^Numpad[0-9]$/.test(event.code || '') ? 'Digit0' : (event.code || '');
  if (!ACCELERATOR_CODES.test(code)) return '이 키는 쓸 수 없습니다. 글자, 숫자, Space, F1~F12 중에서 고르세요';
  return 'Command, Ctrl, Option 중 하나와 함께 누르세요 (예: Option + Space)';
}

/** 단축키를 화면 글자로 — Mac 은 기호만(⌃⇧H), 웹은 Ctrl+Shift+H. v1.37.0 공통 표기. */
function shortcutText(accelerator) {
  return shortcutLabel(accelerator);
}

/** 단축키를 Mac 자판처럼 그린다 — [⌃] [⇧] [S]. (v1.34.1 → v1.37.0)
 *  v1.37.0 — Mac 에서는 기호만 보여 주고 'Ctrl'·'Option' 글자 표기는 없앴다(유동규 님 지시).
 *  웹(Windows)은 [Ctrl] [Shift] [H] 처럼 글자로 보여 준다. 읽어 주기(aria-label)는 공통 표기를 쓴다. */
function shortcutCaps(accelerator) {
  const words = shortcutText(accelerator);
  const mac = isMacShortcut();
  const holder = el('span', { class: 'key-caps', 'aria-label': words, title: words });
  shortcutParts(accelerator).forEach(({ symbol, name, modifier }) => {
    // Mac 은 ⌃ ⌥ ⇧ ⌘, 웹은 Ctrl · Shift · H 글자.
    const text = modifier && mac ? symbol : name;
    holder.append(el('kbd', { class: `key-cap${modifier ? ' is-mod' : ''}`, 'aria-hidden': 'true' }, text));
  });
  return holder;
}

/** 충돌 상대 이름 — 모듈·창 분할·빠른 실행 검색·원형 퀵 런처. */
function ownerName(owner) {
  if (owner === SEARCH_OWNER) return '빠른 실행 검색';
  if (owner === RADIAL_OWNER) return '원형 퀵 런처';
  return String(owner).startsWith('snap:') ? snapActionName(owner) : actionLabel(owner);
}

function searchSection(rerenderSheet) {
  const current = getSearchShortcut();
  let capturing = false;
  let onKey = null;

  // v1.34.1 — [⌥ Option] [Space] 처럼 키 이름을 함께 보여 주고, 잘못 누른 키는 이유를 알려 준다.
  const chip = el('span', { class: 'shortcut-chip search-shortcut-chip' }, shortcutCaps(current));
  const changeBtn = el('button', { class: 'primary-btn ghost shortcut-change', type: 'button', text: '변경' });
  const openBtn = el('button', { class: 'icon-btn shortcut-open', type: 'button', text: '열기' });
  const resetBtn = el('button', { class: 'icon-btn shortcut-open shortcut-reset', type: 'button', text: '기본값' });
  resetBtn.hidden = normalizeAccelerator(current) === normalizeAccelerator(SEARCH_SHORTCUT_DEFAULT);
  const hint = el('p', { class: 'op-note search-shortcut-hint', 'aria-live': 'polite' });
  const showDefault = () => {
    hint.textContent = normalizeAccelerator(getSearchShortcut()) === normalizeAccelerator(SEARCH_SHORTCUT_DEFAULT)
      ? '열린 검색창은 Esc 로 닫습니다.'
      : `기본값은 ${shortcutWords(SEARCH_SHORTCUT_DEFAULT)} 입니다. 열린 검색창은 Esc 로 닫습니다.`;
  };
  showDefault();

  // stop 은 클릭 핸들러 밖에서 만든다 — 핸들러 안에서 const 로 두면 '취소'로 다시 눌렀을 때
  // 첫 줄에서 stop 을 먼저 만져 TDZ 오류가 나고, 그 오류로 취소가 듣지 않는다.
  const stop = () => {
    capturing = false;
    if (onKey) document.removeEventListener('keydown', onKey, true);
    onKey = null;
    chip.replaceChildren(shortcutCaps(getSearchShortcut()));
    chip.classList.remove('is-capturing');
    changeBtn.textContent = '변경';
    showDefault();
  };

  /** 등록 — 다른 단축키와 겹치면 미리 막는다(겹치면 한쪽이 조용히 등록되지 않는다). */
  const apply = async (accelerator) => {
    const owner = shortcutOwner(accelerator, SEARCH_OWNER);
    if (owner) {
      hint.textContent = `${shortcutWords(accelerator)} 는 ${ownerName(owner)} 단축키입니다. 다른 조합을 누르세요`;
      toast(hint.textContent);
      return false;
    }
    try {
      await invokeTauri('set_search_shortcut', { accelerator });
      setSearchShortcut(accelerator);
      toast(`빠른 실행 검색 단축키를 ${shortcutWords(accelerator)} 로 바꿨습니다`);
      return true;
    } catch (error) {
      console.error('[TIP search]', error);
      hint.textContent = `${shortcutWords(accelerator)} 는 다른 앱이나 macOS 가 쓰고 있어 등록하지 못했습니다. 다른 조합을 누르세요`;
      toast(hint.textContent);
      return false;
    }
  };

  changeBtn.addEventListener('click', () => {
    // v1.15.0 — 예전에는 `if (capturing) return;` 이 먼저 있어, 버튼이 '취소'로 바뀠 뒤
    // 다시 누른 클릭을 그대로 무시했다(취소가 죽어 있었다). 캐처 중이면 취소로 동작한다.
    if (capturing) {
      stop();
      return;
    }
    stopShortcutCapture();
    capturing = true;
    chip.textContent = '새 단축키를 누르세요';
    chip.classList.add('is-capturing');
    changeBtn.textContent = '취소';
    hint.textContent = 'Command, Ctrl, Option 중 하나와 함께 누르세요. Esc 로 취소합니다.';
    let busy = false;
    onKey = async (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        // window 의 "Esc 면 시트 닫기"까지 번지지 않게 여기서 멈춘다.
        event.stopPropagation();
        stop();
        return;
      }
      const accelerator = acceleratorOf(event);
      if (!accelerator) {
        // 잘못 누른 키 — 안내만 하고 계속 기다린다(조합 키만 누르는 중이면 그대로 둔다).
        const problem = acceleratorProblem(event);
        if (problem) {
          event.preventDefault();
          event.stopPropagation();
          hint.textContent = problem;
        }
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (busy) return;
      busy = true;
      const ok = await apply(accelerator);
      busy = false;
      if (!ok) return;   // 실패하면 계속 기다린다
      stop();
      if (rerenderSheet) rerenderSheet();
    };
    document.addEventListener('keydown', onKey, true);
  });

  resetBtn.addEventListener('click', async () => {
    if (capturing) stop();
    if (await apply(SEARCH_SHORTCUT_DEFAULT) && rerenderSheet) rerenderSheet();
  });

  openBtn.addEventListener('click', () => {
    invokeTauri('open_search').catch((error) => {
      console.error('[TIP search]', error);
      toast('검색창을 열지 못했습니다');
    });
  });

  return el('div', { class: 'sheet-section mb-section search-section' }, [
    el('h3', { text: '빠른 실행 검색' }),
    el('p', {
      class: 'mb-note',
      text: '어디서든 단축키 한 번으로 모듈을 찾아 바로 실행합니다. 입력한 것도, 검색한 것도 기기 밖으로 나가지 않습니다.',
    }),
    el('div', { class: 'shortcut-row' }, [
      el('div', { class: 'shortcut-keys' }, [chip]),
      el('div', { class: 'shortcut-actions' }, [changeBtn, resetBtn, openBtn]),
    ]),
    hint,
  ]);
}

/** accelerator → 화면 글자. v1.37.0 — 공통 표기(shortcutLabel)로 모은다. */
function prettyShortcut(accelerator) {
  return shortcutText(accelerator);
}

/** 환경설정 시트의 '앱 업데이트' 섹션 — 현재 버전과 확인 버튼. */
function updateSection() {
  const btn = el('button', { class: 'primary-btn ghost upd-check', type: 'button', text: '업데이트 확인' });
  btn.addEventListener('click', () => checkAppUpdate(btn));

  return el('div', { class: 'sheet-section upd-section' }, [
    el('h3', { text: '앱 업데이트' }),
    el('p', {
      class: 'upd-note',
      text: TAURI
        ? '새 버전이 있으면 내려받아 설치하고 앱을 다시 시작합니다.'
        : '새 버전이 준비되었으면 지금 적용할지 물어봅니다.',
    }),
    el('div', { class: 'upd-row' }, [
      el('span', { class: 'upd-version', text: `현재 버전 v${APP_VERSION}` }),
      btn,
    ]),
  ]);
}

async function checkAppUpdate(btn) {
  if (updateBusy) return;
  updateBusy = true;
  const label = btn.textContent;
  btn.disabled = true;
  btn.textContent = '확인 중…';
  try {
    if (TAURI) {
      const info = await invokeTauri('check_app_update');
      if (!info || !info.available) {
        toast((info && info.message) || `최신 버전입니다 (v${info && info.current ? info.current : APP_VERSION})`);
        return;
      }
      askUpdate({ version: info.version, notes: info.notes, url: info.url, web: false });
    } else {
      const info = await checkWebUpdate();
      if (info) askUpdate(info);
    }
  } catch (error) {
    console.error('[TIP update]', error);
    toast('업데이트를 확인하지 못했습니다');
  } finally {
    updateBusy = false;
    btn.disabled = false;
    btn.textContent = label;
  }
}

/** 웹(PWA) — 서비스 워커 update() 로 대기 중인 새 버전이 있는지 본다. */
async function checkWebUpdate() {
  if (!('serviceWorker' in navigator)) {
    toast('이 브라우저에서는 자동 업데이트를 지원하지 않습니다');
    return null;
  }
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) {
    toast(`최신 버전입니다 (v${APP_VERSION})`);
    return null;
  }

  try { await reg.update(); } catch { /* 오프라인이면 그냥 최신으로 본다 */ }

  // 방금 설치가 시작됐으면 끝날 때까지(최대 4초) 기다린다.
  if (!reg.waiting && reg.installing) {
    await new Promise((resolve) => {
      const worker = reg.installing;
      const done = () => resolve();
      if (!worker) { done(); return; }
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed' || worker.state === 'redundant') done();
      });
      setTimeout(done, 4000);
    });
  }

  const waiting = reg.waiting;
  if (!waiting) {
    toast(`최신 버전입니다 (v${APP_VERSION})`);
    return null;
  }
  return { web: true, version: await readRemoteVersion(), notes: '' };
}

/** 새 워커의 sw.js 에서 CACHE_VERSION 만 읽어 표시용 버전을 얻는다. */
async function readRemoteVersion() {
  try {
    const response = await fetch(`./sw.js?ts=${Date.now()}`, { cache: 'no-store' });
    const text = await response.text();
    const found = text.match(/CACHE_VERSION\s*=\s*'tip-v([\d.]+)'/);
    return found ? found[1] : '';
  } catch {
    return '';
  }
}

/** "새 버전이 있습니다. 지금 업데이트 후 재시작할까요?" */
function askUpdate(info) {
  const backdrop = el('div', { class: 'upd-backdrop' });
  const card = el('div', { class: 'upd-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': '앱 업데이트' });
  const later = el('button', { class: 'primary-btn ghost', type: 'button', text: '나중에' });
  const go = el('button', { class: 'primary-btn', type: 'button', text: '지금 업데이트' });

  const close = () => {
    backdrop.classList.remove('show');
    card.classList.remove('show');
    setTimeout(() => { backdrop.remove(); card.remove(); }, 200);
  };
  later.addEventListener('click', close);
  backdrop.addEventListener('click', close);

  card.append(
    el('h2', { text: info.version ? `새 버전 v${info.version}` : '새 버전이 있습니다' }),
    el('p', { class: 'upd-msg', text: TAURI ? '지금 업데이트한 뒤 앱을 다시 시작할까요?' : '지금 업데이트한 뒤 새로고침할까요?' }),
  );
  if (info.notes) card.append(el('p', { class: 'upd-notes', text: info.notes }));
  card.append(el('div', { class: 'upd-actions' }, [later, go]));

  go.addEventListener('click', () => {
    close();
    runUpdate(info);
  });

  document.body.append(backdrop, card);
  requestAnimationFrame(() => {
    backdrop.classList.add('show');
    card.classList.add('show');
  });

  // Esc 로도 닫힌다(진행률 카드는 업데이트가 끝날 때까지 닫지 않는다).
  const onKey = (event) => {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    window.removeEventListener('keydown', onKey, true);
    close();
  };
  window.addEventListener('keydown', onKey, true);
}

/** 진행률 카드 — 퍼센트 바 + 상태 문구. 실패하면 닫기 버튼이 나온다. */
function showProgressUi() {
  const backdrop = el('div', { class: 'upd-backdrop' });
  const fill = el('div', { class: 'upd-bar-fill' });
  const pct = el('span', { class: 'upd-pct', text: '0%' });
  const status = el('p', { class: 'upd-status', text: '준비 중…' });
  const close = el('button', { class: 'primary-btn ghost', type: 'button', text: '닫기' });
  close.hidden = true;

  const card = el('div', {
    class: 'upd-modal upd-progress',
    role: 'dialog',
    'aria-modal': 'true',
    'aria-label': '앱 업데이트 진행',
  }, [
    el('h2', { text: '업데이트 중' }),
    el('div', { class: 'upd-track', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100' }, fill),
    el('div', { class: 'upd-meta' }, [status, pct]),
    close,
  ]);

  document.body.append(backdrop, card);
  requestAnimationFrame(() => {
    backdrop.classList.add('show');
    card.classList.add('show');
  });

  const track = card.querySelector('.upd-track');
  return {
    set(percent, text) {
      const value = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)));
      fill.style.width = `${value}%`;
      pct.textContent = `${value}%`;
      track.setAttribute('aria-valuenow', String(value));
      if (text) status.textContent = text;
    },
    fail(message) {
      fill.classList.add('is-error');
      status.textContent = message;
      close.hidden = false;
      close.addEventListener('click', () => {
        backdrop.classList.remove('show');
        card.classList.remove('show');
        setTimeout(() => { backdrop.remove(); card.remove(); }, 200);
      });
    },
  };
}

const UPDATE_STAGES = {
  download: '내려받는 중',
  verify: '해시를 확인하는 중',
  extract: '압축을 푸는 중',
  install: '설치하는 중',
  restart: '앱을 다시 시작하는 중',
};

async function runUpdate(info) {
  const ui = showProgressUi();

  if (info.web) {
    ui.set(30, '새 버전을 적용하는 중…');
    const reg = await navigator.serviceWorker.getRegistration();
    const waiting = reg && reg.waiting;
    let reloading = false;
    const reload = () => {
      if (reloading) return;
      reloading = true;
      ui.set(100, '새 버전으로 다시 여는 중…');
      setTimeout(() => location.reload(), 300);
    };
    navigator.serviceWorker.addEventListener('controllerchange', reload);
    if (waiting) waiting.postMessage({ type: 'SKIP_WAITING' });
    else reload();
    setTimeout(() => { if (!reloading) ui.set(70, '새 버전으로 바꾸는 중…'); }, 400);
    setTimeout(reload, 5000);   // controllerchange 가 오지 않아도 멈추지 않게
    return;
  }

  if (!window.__TAURI__.event) {
    ui.fail('이 환경에서는 자동 업데이트를 쓸 수 없습니다');
    return;
  }

  window.__TAURI__.event.listen('tip://update-progress', (event) => {
    const payload = event.payload || {};
    const stage = UPDATE_STAGES[payload.stage] || '업데이트 중';
    const percent = payload.percent;
    ui.set(percent == null ? 0 : percent, percent == null ? stage : `${stage} ${Math.round(percent)}%`);
  });

  try {
    ui.set(0, '내려받는 중 0%');
    // v1.12.4 — 주소는 넘기지 않는다. Rust 가 check_app_update 에서 확인한 릴리스 자산만 설치한다.
    await invokeTauri('install_app_update_and_restart');
    ui.set(100, '앱을 다시 시작하는 중…');
  } catch (error) {
    console.error('[TIP update]', error);
    ui.fail(typeof error === 'string' ? error : '업데이트를 마치지 못했습니다');
  }
}

function closeSheet() {
  if (!sheet) return;
  stopShortcutCapture();
  sheetQuery = '';
  const { backdrop, panel } = sheet;
  sheet = null;
  backdrop.classList.remove('show');
  panel.classList.remove('show');
  setTimeout(() => { backdrop.remove(); panel.remove(); }, 220);
}

/* ------------------------- 설정 — 네 탭 (v1.14.0) ------------------------- */
//
// 유동규 님 지시: 설정이 어디를 바꾸는지 헷갈리지 않게 네 곳으로 나눈다.
//   일반  — 앱 공통(테마·색·시작·업데이트)
//   노치  — 화면 최상단 노치 아일랜드 + 메뉴 막대·반원 퀵바
//   검색  — 전역 검색(⌥Space) 전용(단축키·검색 대상·시스템 명령)
//   모듈  — 개별 도구(모듈별 전역 단축키 + 세부 옵션)
//
// v1.15.1 — 탭 줄은 시트 위쪽에 고정(sticky)하고, 탭·하위 화면을 바꿔도 시트 높이가 튀지 않게
//   Mac 앱에서는 시트 높이를 한 값으로 고정한다(안쪽 .sheet-body 만 스크롤).

const SHEET_TABS = [
  { id: 'general', label: '일반' },
  // v1.33.2 — 전역 단축키·검색은 Mac 앱에만 있다. 웹(PWA)에서는 탭 자체를 숨긴다(메뉴·노치와 같다).
  { id: 'shortcuts', label: '바로가기', mac: true },
  { id: 'menunotch', label: '메뉴·노치', mac: true },
  { id: 'data', label: '데이터·백업' },
  // v1.36.0 — TIP 이 쓰는 외부 API 와 오픈소스 라이선스. 웹·Mac 모두 보여 준다.
  { id: 'api', label: 'API·오픈소스' },
];

const TAB_NOTES = {
  general: '테마와 기본 색, 시작, 앱 업데이트, 권한을 정합니다.',
  generalWeb: '테마와 기본 색, 앱 업데이트를 정합니다.',
  shortcuts: '빠른 실행 검색과 모듈 단축키, 검색 대상을 정합니다.',
  menunotch: '원형 퀵 런처와 노치·메뉴 막대를 정합니다.',
  data: '백업과 복원, 데이터 처리 안내와 초기화입니다.',
  api: 'TIP 이 부르는 외부 서비스와, 함께 쓰는 오픈소스 라이브러리입니다.',
  quickbar: "노치 반원과 전체 보기 '켜 둔 모듈'에 모듈이 놓이는 순서입니다.",
};

function sheetNote(tab) {
  const key = tab === 'general' && !TAURI ? 'generalWeb' : tab;
  return el('p', { class: 'sheet-tab-note', text: TAB_NOTES[key] || '' });
}

/* v1.37.0 — 바로가기와 메뉴·노치 탭은 안에서 다시 둘·셋으로 나뉜다.
 *   바로가기 : 빠른 실행(검색 단축키·검색 대상·시스템 명령) / 모듈 단축키(공통 조합·지도·목록)
 *   메뉴·노치 : 원형 런처 / 노치 / 메뉴 막대
 * 화면을 다시 그려도 보던 하위 탭을 기억한다(모듈 하위 화면에서 돌아와도 같다). */
const SHEET_SUBTABS = {
  shortcuts: [
    { id: 'quick', label: '빠른 실행' },
    { id: 'module', label: '모듈 단축키' },
  ],
  menunotch: [
    { id: 'radial', label: '원형 런처' },
    { id: 'notch', label: '노치' },
    { id: 'menubar', label: '메뉴 막대' },
  ],
};
const sheetSubtab = { shortcuts: 'quick', menunotch: 'radial' };

function sheetSubtabBar(tab, render) {
  const items = SHEET_SUBTABS[tab] || [];
  const current = sheetSubtab[tab] || items[0]?.id;
  const bar = el('div', {
    class: 'sheet-subtabs',
    role: 'tablist',
    'aria-label': tab === 'shortcuts' ? '바로가기 영역' : '메뉴·노치 영역',
  });
  items.forEach(({ id, label }) => {
    const on = current === id;
    const button = el('button', {
      class: 'sheet-subtab',
      type: 'button',
      role: 'tab',
      'aria-selected': String(on),
      'data-subtab': id,
      text: label,
    });
    button.addEventListener('click', () => {
      if (on) return;
      stopShortcutCapture();
      sheetSubtab[tab] = id;
      render();
    });
    bar.append(button);
  });
  return bar;
}

function sheetSwitch(on, label, onChange, { disabled = false } = {}) {
  const button = el('button', {
    class: 'switch',
    type: 'button',
    'aria-pressed': String(!!on),
    'aria-label': label,
    disabled: disabled ? 'true' : null,
  }, el('span', { class: 'switch-track' }, el('span', { class: 'switch-thumb' })));
  button.addEventListener('click', () => {
    const next = button.getAttribute('aria-pressed') !== 'true';
    button.setAttribute('aria-pressed', String(next));
    onChange(next);
  });
  return button;
}

/** 탭 막대 — 왼쪽(좁은 화면에서는 위쪽) 2단 메뉴. Mac 전용 탭은 웹에서 감춘다. */
function sheetTabs(render) {
  const bar = el('div', { class: 'sheet-tabs', role: 'tablist', 'aria-label': '설정 영역' });
  SHEET_TABS.filter((tab) => !tab.mac || TAURI).forEach(({ id, label }) => {
    const active = sheetTab === id || (sheetTab === 'quickbar' && id === 'menunotch');
    const button = el('button', {
      class: `sheet-tab${active ? ' is-on' : ''}`,
      type: 'button',
      role: 'tab',
      'aria-selected': String(active),
      'data-tab': id,
    }, el('span', { class: 'sheet-tab-label', text: label }));
    button.addEventListener('click', () => {
      sheetTab = id;
      sheetModule = null;
      sheetQuery = '';
      render();
    });
    bar.append(button);
  });
  return bar;
}

/** 탭별 검색 낱말 — 다른 탭에 있을 때 어느 탭으로 가야 하는지 알려 준다. */
const SHEET_TAB_KEYWORDS = {
  general: ['테마', '화면 모드', '다크', '라이트', '색', '기본 색상', '시작', '자동 실행', '업데이트', '권한', '최근 사용'],
  shortcuts: ['단축키', '바로가기', '조합', '검색', '검색 대상', '계산기', '웹 검색', '시스템 명령', '모듈'],
  menunotch: ['원형', '런처', '즐겨찾기', '노치', '메뉴 막대', '위젯', '캘린더', '불투명도', '반원', '모듈 순서'],
  data: ['백업', '복원', '데이터', '문의', '초기화', '내보내기'],
  api: ['api', '오픈소스', '라이선스', '번역', '환율', '외부', '전송', '라이브러리'],
};

/** 지금 탭에 없을 때 — 검색어가 맞는 다른 탭을 단추로 보여 준다. */
function sheetSearchElsewhere() {
  return el('div', { class: 'sheet-search-empty', hidden: true });
}

/** 검색 결과가 없을 때 그 자리를 채운다 — 다른 탭에 있으면 그 탭으로 가는 단추. */
function fillSheetSearchElsewhere(holder, query) {
  holder.innerHTML = '';
  const q = String(query || '').trim().toLowerCase();
  if (!q) return;
  holder.append(el('p', { class: 'mb-note', text: '이 탭에는 맞는 설정이 없습니다.' }));
  const hits = SHEET_TABS.filter((tab) => (!tab.mac || TAURI)
    && tab.id !== sheetTab
    && (SHEET_TAB_KEYWORDS[tab.id] || []).some((word) => word.toLowerCase().includes(q) || q.includes(word.toLowerCase())));
  if (!hits.length) return;
  const row = el('div', { class: 'sheet-chips' });
  hits.forEach(({ id, label }) => {
    const button = el('button', { class: 'sheet-chip', type: 'button', text: `${label} 탭에서 보기` });
    button.addEventListener('click', () => {
      sheetTab = id;
      sheetModule = null;
      sheetQuery = '';
      if (sheetRender) sheetRender();
    });
    row.append(button);
  });
  holder.append(row);
}

/** 검색어로 지금 탭의 줄을 거른다 — 섹션 제목이 맞으면 섹션째, 아니면 맞는 줄만. */
function applySheetSearch() {
  if (!sheet) return;
  const body = sheet.panel.querySelector('.sheet-body');
  if (!body) return;
  const q = sheetQuery.trim().toLowerCase();
  const note = sheet.panel.querySelector('.sheet-tab-note');
  if (note) note.hidden = !!q;
  let anyVisible = false;
  body.querySelectorAll('.sheet-section').forEach((section) => {
    const title = (section.querySelector('h3')?.textContent || '').toLowerCase();
    // v1.34.1 — 모듈 줄은 단축키 칩과 함께 .sheet-module-line 으로 감싸져 있다.
    const rows = [...section.querySelectorAll('.mb-row, .sheet-module-line, .cal-filter-row, .qb-row, .sys-check')];
    if (!q) {
      section.hidden = false;
      rows.forEach((row) => { row.hidden = false; });
      anyVisible = true;
      return;
    }
    const whole = title.includes(q);
    let hit = whole;
    rows.forEach((row) => {
      const match = whole || (row.textContent || '').toLowerCase().includes(q);
      row.hidden = !match;
      if (match) hit = true;
    });
    section.hidden = !hit;
    if (hit) anyVisible = true;
  });
  const empty = body.querySelector('.sheet-search-empty');
  if (empty) {
    const showElsewhere = !!q && !anyVisible;
    empty.hidden = !showElsewhere;
    if (showElsewhere) fillSheetSearchElsewhere(empty, sheetQuery);
    else empty.innerHTML = '';
  }
}

/* ------------------------------ 일반 탭 ------------------------------ */

function generalTab(render) {
  const parts = [sheetNote('general')];
  const theme = getTheme() || 'auto';
  const accent = getAccent();

  // 화면 모드 — v1.34.1 '자동'(macOS·기기 설정 따르기)을 다시 고를 수 있게 세 칸으로.
  // 예전에는 라이트·다크 둘뿐이라 한 번 고르면 시스템 설정으로 돌아갈 방법이 없었다.
  const seg = el('div', { class: 'sheet-segment', role: 'radiogroup', 'aria-label': '화면 모드' });
  [['auto', '자동', AUTO_THEME], ['light', '라이트', SUN], ['dark', '다크', MOON]].forEach(([id, label, icon]) => {
    const btn = el('button', {
      class: 'sheet-seg',
      type: 'button',
      role: 'radio',
      'data-theme-mode': id,
      'aria-checked': String(theme === id),
    });
    btn.innerHTML = `${icon}<span> ${label}</span>`;
    btn.addEventListener('click', () => {
      setTheme(id === 'auto' ? null : id);
      render();
    });
    seg.append(btn);
  });
  parts.push(el('div', { class: 'sheet-section' }, [
    el('h3', { text: '화면 모드' }),
    seg,
    theme === 'auto' ? el('p', { class: 'theme-note', text: '기기의 화면 모드를 그대로 따라갑니다.' }) : null,
  ]));

  // 기본 색상
  const swatches = el('div', { class: 'sheet-swatches', role: 'radiogroup', 'aria-label': '기본 색상' });
  ACCENTS.forEach(({ id, label }) => {
    const [lightColor, darkColor] = SWATCH_COLORS[id];
    const btn = el('button', {
      class: 'swatch',
      type: 'button',
      role: 'radio',
      'aria-checked': String(accent === id),
      'aria-label': label,
    });
    const dot = el('span', { class: 'swatch-dot' });
    dot.style.background = `linear-gradient(135deg, ${lightColor} 50%, ${darkColor} 50%)`;
    btn.append(dot, el('span', { text: label }));
    btn.addEventListener('click', () => {
      setAccent(id);
      render();
    });
    swatches.append(btn);
  });
  parts.push(el('div', { class: 'sheet-section' }, el('h3', { text: '기본 색상' }), swatches));

  if (TAURI) {
    parts.push(autostartSection());
  }

  parts.push(updateSection());
  parts.push(recentSection());

  // v1.30.0 — macOS 개인정보 보호 권한은 일반 탭에 모은다(예전 '권한' 탭).
  if (TAURI) {
    parts.push(microphoneSection());
    parts.push(permissionSection());
  }

  return parts;
}

/** 로그인 시 자동 실행 — LaunchAgent(io.appfle.tip.plist) 하나만 쓴다. */
function autostartSection() {
  const readout = el('i', { class: 'notch-hint', text: '확인 중…' });
  const toggle = sheetSwitch(false, '로그인 시 자동 실행', async (next) => {
    try {
      await invokeTauri('set_autostart', { enabled: next });
      readout.textContent = next ? '켜짐' : '꺼짐';
      toast(next ? '로그인할 때 TIP 이 자동으로 켜집니다' : '로그인 자동 실행을 껐습니다');
    } catch (error) {
      console.error('[TIP autostart]', error);
      toggle.setAttribute('aria-pressed', String(!next));
      readout.textContent = !next ? '켜짐' : '꺼짐';
      toast(typeof error === 'string' ? error : '자동 실행 설정을 바꾸지 못했습니다');
    }
  });

  invokeTauri('get_autostart').then((on) => {
    toggle.setAttribute('aria-pressed', String(!!on));
    readout.textContent = on ? '켜짐' : '꺼짐';
  }).catch(() => { readout.textContent = '꺼짐'; });

  return el('div', { class: 'sheet-section mb-section' }, [
    el('h3', { text: '시작' }),
    el('p', {
      class: 'mb-note',
      text: 'Mac 에 로그인할 때 TIP 을 자동으로 켭니다.',
    }),
    el('div', { class: 'mb-row' }, [
      el('span', { class: 'mb-label' }, [
        el('b', { text: '로그인 시 자동 실행' }),
        readout,
      ]),
      toggle,
    ]),
  ]);
}

/* ------------------------------ 메뉴·노치 탭 ------------------------------ */

/** ① 원형 퀵 런처 — 즐겨찾기 8칸과 전용 전역 단축키(v1.30.0).
 *  마우스 커서 자리에 8조각 원형 메뉴를 띄운다. 값은 이 기기에만 저장하고
 *  Rust 는 창을 띄우고 숨기는 일만 한다. */
function radialLauncherSection(render) {
  const favorites = getRadialFavorites();
  const mods = listModules();
  // v1.38.0 — 칸에는 모듈뿐 아니라 분류('cat:<id>')도 둘 수 있다.
  const cats = visibleCategories();

  // 즐겨찾기를 아직 고르지 않았으면 지금 홈에 보이는 모듈로 채워 보여 준다(저장은 안 한다).
  const suggestions = favorites.some(Boolean) ? favorites : mods.slice(0, 8).map((mod) => mod.id);
  const catOf = (value) => {
    const id = radialCategoryId(value);
    return id ? (cats.find((cat) => cat.id === id) || null) : null;
  };
  const nameOf = (id) => {
    if (!id) return '';
    const cat = catOf(id);
    if (cat) return `${cat.label} ›`;
    return getModule(id)?.name || id;
  };

  const map = el('div', { class: 'radial-map', role: 'group', 'aria-label': '원형 퀵 런처 8칸 미리보기' });
  const picker = el('div', {
    class: 'radial-picker',
    hidden: 'hidden',
    role: 'listbox',
    'aria-label': '이 칸에 둘 모듈 고르기',
  });
  const center = el('div', { class: 'radial-map-center' }, [
    el('span', { text: 'TIP' }),
    el('span', { text: '8칸' }),
  ]);
  map.append(center);

  const slots = [];
  const RADIUS = 100;
  const CX = 134;
  const CY = 134;

  const closePicker = () => {
    picker.hidden = true;
    slots.forEach(({ button }) => button.setAttribute('aria-expanded', 'false'));
  };

  const fillPicker = (slot) => {
    picker.replaceChildren();
    const current = getRadialFavorites()[slot];
    const make = (id, label, icon, extra = '') => {
      const cat = catOf(id);
      const item = el('button', {
        class: 'radial-pick',
        type: 'button',
        role: 'option',
        'aria-selected': String((id || null) === (current || null)),
        'data-pick': id || '',
      }, [
        icon ? el('span', { class: 'radial-pick-icon', html: icon }) : el('span', { class: 'radial-pick-icon' }),
        el('span', { class: `radial-pick-name${cat ? ' is-cat' : ''}`, text: label }),
        extra ? el('span', { class: 'radial-pick-mark', text: extra }) : null,
      ].filter(Boolean));
      item.addEventListener('click', () => {
        setRadialFavorite(slot, id || null);
        toast(id ? `${slot + 1}번 칸에 ${label}${cat ? ' 분류' : ''}${josa(cat ? '분류' : label, 'eul')} 두었습니다` : `${slot + 1}번 칸을 비웠습니다`);
        closePicker();
        if (render) render();
      });
      return item;
    };
    picker.append(make(null, '비움', ''));
    mods.forEach((mod) => picker.append(make(mod.id, mod.name, mod.icon || '')));
    // v1.38.0 — 분류를 두면 그 분류의 켜 둔 모듈이 2단으로 펼쳐진다.
    picker.append(el('p', { class: 'radial-pick-head', text: '분류 · 하위 메뉴로 펼쳐짐' }));
    cats.forEach((cat) => picker.append(make(radialCategorySlot(cat.id), cat.label, '', '›')));
  };

  const openPicker = (slot, button) => {
    const already = !picker.hidden && button.getAttribute('aria-expanded') === 'true';
    closePicker();
    if (already) return;
    fillPicker(slot);
    picker.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    const first = picker.querySelector('.radial-pick');
    if (first) first.focus({ preventScroll: true });
  };

  picker.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closePicker();
    }
  });

  for (let slot = 0; slot < 8; slot += 1) {
    const angle = (-90 + slot * 45) * (Math.PI / 180);
    const x = CX + RADIUS * Math.cos(angle);
    const y = CY + RADIUS * Math.sin(angle);
    const name = nameOf(suggestions[slot]);
    const isCat = !!catOf(suggestions[slot]);
    const button = el('button', {
      class: `radial-slot${name ? '' : ' is-empty'}${isCat ? ' is-cat' : ''}`,
      type: 'button',
      'data-slot': String(slot),
      'aria-expanded': 'false',
      'aria-label': `${slot + 1}번 칸, ${name.replace(' ›', '') || '비어 있음'}${isCat ? ' 분류' : ''}. 눌러서 고르기`,
      style: `left:${(x - 33).toFixed(1)}px;top:${(y - 28).toFixed(1)}px;`,
    }, [
      el('span', { class: 'radial-slot-num', text: String(slot + 1) }),
      el('span', { class: 'radial-slot-name', text: name || '비움' }),
    ]);
    button.addEventListener('click', () => openPicker(slot, button));
    slots.push({ button, slot });
    map.append(button);
  }

  const current = getRadialShortcut();
  let capturing = false;
  let onKey = null;
  const chip = el('span', { class: 'shortcut-chip search-shortcut-chip radial-shortcut-chip' }, shortcutCaps(current));
  const changeBtn = el('button', { class: 'primary-btn ghost radial-shortcut-change', type: 'button', text: '변경' });
  const stop = () => {
    capturing = false;
    if (onKey) document.removeEventListener('keydown', onKey, true);
    onKey = null;
    chip.replaceChildren(shortcutCaps(getRadialShortcut()));
    chip.classList.remove('is-capturing');
    changeBtn.textContent = '변경';
  };
  changeBtn.addEventListener('click', () => {
    if (capturing) { stop(); return; }
    capturing = true;
    chip.textContent = '새 단축키를 누르세요';
    chip.classList.add('is-capturing');
    changeBtn.textContent = '취소';
    onKey = async (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        stop();
        return;
      }
      const accelerator = acceleratorOf(event);
      if (!accelerator) {
        // v1.34.1 — Shift+글자처럼 받지 않는 키는 이유를 알려 주고 계속 기다린다.
        const problem = acceleratorProblem(event);
        if (problem) {
          event.preventDefault();
          event.stopPropagation();
          toast(problem);
        }
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      // v1.34.1 — 빠른 실행 검색·모듈 단축키와 겹치면 한쪽이 조용히 등록되지 않는다 → 미리 막는다.
      const owner = shortcutOwner(accelerator, RADIAL_OWNER);
      if (owner) {
        toast(`${shortcutWords(accelerator)} 는 ${ownerName(owner)} 단축키입니다. 다른 조합을 누르세요`);
        return;
      }
      try {
        await invokeTauri('set_radial_shortcut', { accelerator });
        setRadialShortcut(accelerator);
        toast(`원형 퀵 런처 단축키를 ${shortcutWords(accelerator)} 로 바꿨습니다`);
      } catch (error) {
        console.error('[TIP radial]', error);
        toast('단축키를 등록하지 못했습니다. 다른 조합을 써 보세요.');
      }
      stop();
      if (render) render();
    };
    document.addEventListener('keydown', onKey, true);
  });

  return el('div', { class: 'sheet-section mb-section radial-launcher-section' }, [
    el('h3', { text: '원형 퀵 런처' }),
    el('p', {
      class: 'mb-note',
      text: '단축키를 누르면 커서 자리에 8칸 원형 메뉴가 뜹니다. 칸을 누르면 그 도구가 바로 열립니다.',
    }),
    el('div', { class: 'shortcut-row' }, [
      el('div', { class: 'shortcut-keys' }, [chip]),
      el('div', { class: 'shortcut-actions' }, [changeBtn]),
    ]),
    el('p', { class: 'op-note', text: `기본값은 ${shortcutWords(RADIAL_SHORTCUT_DEFAULT)} 입니다.` }),
    el('div', { class: 'radial-map-wrap' }, [map]),
    picker,
    el('p', {
      class: 'mb-note radial-note',
      text: '원의 시계 방향 순서입니다. 칸을 누르면 모듈이나 분류를 고를 수 있고, 분류 칸은 그 분류의 모듈을 2단으로 펼칩니다. 고르지 않은 칸에는 홈에 보이는 모듈이 차례로 들어갑니다.',
    }),
  ]);
}

function menuNotchTab(render) {
  // v1.37.0 — 셋으로 나눈다: ① 원형 런처 ② 노치 ③ 메뉴 막대
  const searching = !!sheetQuery.trim();
  const sub = sheetSubtab.menunotch || 'radial';
  const parts = [sheetNote('menunotch')];
  if (!searching) parts.push(sheetSubtabBar('menunotch', render));
  if (sub === 'notch' || searching) {
    parts.push(notchSection(render));
    parts.push(notchShortcutSection(render));
    parts.push(notchStartViewSection(render));
    parts.push(notchRotationSection(render));
    parts.push(notchPillSection());
    parts.push(notchWidgetSection(render));
    parts.push(edgeDockSection(render));
    parts.push(calendarFilterSection());
    if (!searching) return parts;
  }
  if (sub === 'menubar' || searching) {
    parts.push(menuBarSection());
    parts.push(menubarIconsSection(render));
    if (!searching) return parts;
  }
  parts.push(radialLauncherSection(render));
  return parts;
}

/** 노치 캘린더에 어떤 캘린더를 보일지 — 노치 화면과 같은 저장 키를 쓴다.
 *  v1.15.1 — 노치 아일랜드나 캘린더 위젯이 꺼져 있으면 이 필터는 쓸 수 없다(비활성). */
const CAL_FILTER_KEY = 'tip.calendar.selectedIds.v1';

/** v1.34.1 — 캘린더를 읽지 못할 때 권한 화면으로 바로 가는 버튼(권한은 일반 탭에 있어서 찾기 어려웠다). */
function calendarPermissionButton() {
  const btn = el('button', { class: 'primary-btn ghost cal-perm-open', type: 'button', text: '캘린더 권한 열기' });
  btn.addEventListener('click', () => {
    invokeTauri('open_privacy_settings', { kind: 'calendars' })
      .then(() => toast("시스템 설정의 '캘린더' 항목을 열었습니다"))
      .catch(() => toast('시스템 설정을 열지 못했습니다'));
  });
  return btn;
}

function calendarFilterAvailable() {
  const notch = getNotchSettings();
  return !!(notch.enabled && notch.widgets && notch.widgets.calendar);
}

function calendarFilterSection() {
  const available = calendarFilterAvailable();
  const offNote = el('p', {
    class: 'mb-note',
    text: '노치 아일랜드를 켜고 캘린더 위젯을 표시하면 쓸 수 있습니다.',
  });
  const holder = el('div', {
    class: `sheet-section mb-section cal-filter-section${available ? '' : ' is-off'}`,
  }, [
    el('h3', { text: '캘린더 표시 필터' }),
    offNote,
  ]);

  if (!TAURI || !available) return holder;

  invokeTauri('calendar_list').then((list) => {
    holder.innerHTML = '';
    holder.append(
      el('h3', { text: '캘린더 표시 필터' }),
      el('p', { class: 'mb-note', text: '노치의 오늘 일정에 보일 캘린더만 고릅니다. 고른 값은 이 기기에만 저장됩니다.' }),
    );
    const calendars = Array.isArray(list) ? list : [];
    if (!calendars.length) {
      holder.append(
        el('p', { class: 'mb-note', text: '읽을 수 있는 캘린더가 없습니다. TIP 에 캘린더 권한이 있는지 확인해 주세요.' }),
        calendarPermissionButton(),
      );
      return;
    }
    let selected = null;
    try {
      const stored = JSON.parse(localStorage.getItem(CAL_FILTER_KEY) || 'null');
      if (Array.isArray(stored)) selected = stored;
    } catch { selected = null; }

    const save = () => {
      const on = [...holder.querySelectorAll('input[data-cal]')].filter((input) => input.checked).map((input) => input.dataset.cal);
      try {
        if (on.length === calendars.length) localStorage.removeItem(CAL_FILTER_KEY);
        else localStorage.setItem(CAL_FILTER_KEY, JSON.stringify(on));
      } catch { /* 저장하지 못하면 이번에만 */ }
      if (window.__TAURI__?.event?.emitTo) {
        window.__TAURI__.event.emitTo('notch', 'tip://notch-refresh', null).catch(() => {});
      }
    };

    calendars.forEach((calendar) => {
      const checked = selected === null || selected.includes(calendar.id);
      const input = el('input', { type: 'checkbox', 'data-cal': calendar.id });
      input.checked = checked;
      input.addEventListener('change', save);
      const dot = el('span', { class: 'cal-filter-dot' });
      dot.style.background = calendar.color || '#2E5E4E';
      const row = el('label', { class: 'cal-filter-row' }, [input, dot, el('span', { text: calendar.title || calendar.id })]);
      holder.append(row);
    });
  }).catch(() => {
    holder.append(
      el('p', { class: 'mb-note', text: '캘린더 목록을 불러오지 못했습니다. TIP 에 캘린더 권한이 있는지 확인해 주세요.' }),
      calendarPermissionButton(),
    );
  });

  return holder;
}

/* ------------------------------ 검색 탭 ------------------------------ */

function shortcutsTab(render) {
  if (sheetModule) return moduleTab(sheetModule, render);
  // v1.37.0 — 두 하위 탭: 빠른 실행(검색 단축키·검색 대상·시스템 명령) / 모듈 단축키(공통 조합·지도·목록)
  // 설정 검색 중에는 하위 탭을 넘나들며 찾을 수 있게 둘을 모두 그린다.
  const searching = !!sheetQuery.trim();
  const sub = sheetSubtab.shortcuts === 'module' ? 'module' : 'quick';
  const parts = [sheetNote('shortcuts')];
  if (!searching) parts.push(sheetSubtabBar('shortcuts', render));
  if (sub === 'module' || searching) {
    parts.push(shortcutPrefixSection(render));
    if (TAURI) parts.push(shortcutKeymapSection(render));
    parts.push(moduleListSection(render));
    if (!searching) return parts;
  }
  parts.push(searchSection(render));
  parts.push(searchScopeSection(render));
  return parts;
}

function searchScopeSection(render) {
  const scope = getSearchScope();
  const section = el('div', { class: 'sheet-section mb-section' }, [
    el('h3', { text: '검색 대상' }),
    el('p', { class: 'mb-note', text: '끄면 그 종류는 검색 결과에 아예 나오지 않습니다.' }),
  ]);

  SEARCH_SCOPE_ITEMS.filter((item) => !item.mac || TAURI).forEach((item) => {
    const systemOn = getSearchScope().system !== false;
    if (item.id === 'system') {
      // v1.37.0 — 위 토글과 아래 명령 묶음을 하나로 합쳤다. 토글을 켜면 체크 목록 한 장이 펼쳐진다.
      const box = el('div', { class: `sys-section${systemOn ? '' : ' is-off'}` });
      const toggle = sheetSwitch(systemOn, item.label, (next) => {
        setSearchScope('system', next);
        toast(next ? `'${item.label}'${josa(item.label, 'eul')} 검색에 포함합니다` : `'${item.label}'${josa(item.label, 'eul')} 검색에서 뺐습니다`);
        rerenderKeepScroll(render);
      });
      const card = systemCommandCard(render, systemOn);
      box.append(
        el('div', { class: 'mb-row' }, [
          el('span', { class: 'mb-label' }, el('b', { text: item.label })),
          toggle,
        ]),
        systemOn ? null : el('p', {
          class: 'sheet-warn sys-off-note',
          text: "검색 대상에서 '시스템 명령'이 꺼져 있어 아래 명령은 검색에 나오지 않습니다.",
        }),
        card,
      );
      section.append(box);
      return;
    }
    const toggle = sheetSwitch(scope[item.id], item.label, (next) => {
      setSearchScope(item.id, next);
      toast(next ? `'${item.label}'${josa(item.label, 'eul')} 검색에 포함합니다` : `'${item.label}'${josa(item.label, 'eul')} 검색에서 뺐습니다`);
      // v1.15.1 — 로컬 파일 검색을 처음 켠 사람에게 무엇을 검색하는지 한 번만 알린다.
      if (item.id === 'files' && next && filesNoticePending()) {
        markFilesNoticeShown();
        toast('홈 폴더 파일 이름을 검색합니다. 찾은 경로만 열 수 있습니다', 3600);
      }
    });
    section.append(el('div', { class: 'mb-row' }, [
      el('span', { class: 'mb-label' }, [
        el('b', { text: item.label }),
        el('i', { class: 'notch-hint', text: item.hint }),
      ]),
      toggle,
    ]));
  });

  return section;
}

/** 시스템 명령 9종 — 켜고 끄는 체크 목록 카드 한 장. (v1.34.1 → v1.37.0)
 *  예전 카드 9장과 명령마다 붙던 '기본은 꺼짐' 안내 4줄을 지우고, 위험한 명령만
 *  소제목 한 줄로 묶는다. 검색 대상의 '시스템 명령'이 꺼져 있으면 잠긴다. */
const SYSTEM_COMMAND_ROWS = [
  { id: 'lock', label: '화면 잠금', risky: false },
  { id: 'sleep', label: '잠자기', risky: false },
  { id: 'screensaver', label: '화면 보호기', risky: false },
  { id: 'darkmode', label: '다크 모드와 라이트 모드 전환', risky: false },
  { id: 'hiddenfiles', label: '숨김 파일 표시 전환', risky: false },
  { id: 'emptytrash', label: '휴지통 비우기', risky: true },
  { id: 'restart', label: '재시동', risky: true },
  { id: 'shutdown', label: '시스템 종료', risky: true },
  { id: 'logout', label: '로그아웃', risky: true },
];

function systemCommandCard(render, scopeOn) {
  if (!TAURI) return null;
  const enabled = getSystemCommandEnabled();
  const card = el('div', { class: 'sys-card', role: 'group', 'aria-label': '시스템 명령 목록' });
  const row = (command) => {
    const input = el('input', { type: 'checkbox', 'data-command': command.id, 'aria-label': command.label });
    input.checked = enabled[command.id];
    input.disabled = !scopeOn;
    input.addEventListener('change', () => {
      setSystemCommandEnabled(command.id, input.checked);
      toast(`${command.label} 명령을 ${input.checked ? '켰' : '껐'}습니다`);
    });
    return el('label', { class: 'sys-check' }, [input, el('span', { text: command.label })]);
  };
  card.append(...SYSTEM_COMMAND_ROWS.filter((command) => !command.risky).map(row));
  card.append(
    el('p', { class: 'sys-check-title', text: '되돌릴 수 없는 명령 · 실행 전에 macOS 가 한 번 더 확인합니다' }),
    ...SYSTEM_COMMAND_ROWS.filter((command) => command.risky).map(row),
  );
  return card;
}

/* ------------------------------ 모듈 탭 ------------------------------ */

function moduleListSection(render) {
  const search = el('input', {
    class: 'pt-input sheet-module-search',
    type: 'search',
    placeholder: '모듈 이름이나 기능으로 찾기',
    autocomplete: 'off',
    'aria-label': '모듈 찾기',
  });
  search.value = moduleQuery;

  const filterBtn = el('button', {
    class: `sheet-chip${moduleFilterShortcuts ? ' is-on' : ''}`,
    type: 'button',
    'aria-pressed': String(moduleFilterShortcuts),
    text: '단축키 있음만',
  });

  const list = el('div', { class: 'sheet-module-list' });

  const paint = () => {
    const query = moduleQuery.trim().toLowerCase();
    const suggestions = TAURI ? shortcutSuggestions() : {};
    const mods = listModules();
    const items = [];
    // v1.34.1 — 홈과 같은 분류 묶음으로(이름순이라 PDF·QR 만 맨 끝에 붙던 것 정리).
    visibleCategories().forEach(({ id, label }) => {
      mods
        .filter((mod) => categoryOf(mod) === id)
        .map((mod) => ({ mod, keys: moduleShortcutKeys(mod.id), label }))
        .filter(({ mod, keys }) => {
          if (moduleFilterShortcuts && !keys.length) return false;
          if (!query) return true;
          const hay = `${mod.name} ${mod.shortName || ''} ${mod.subtitle || ''} ${mod.description || ''} ${mod.id}`.toLowerCase();
          return query.split(/\s+/).every((part) => hay.includes(part));
        })
        // 분류 안에서는 단축키가 있는 모듈을 위로 — 같은 무리 안에서는 이름 순서(v1.15.1).
        .sort((a, b) => {
          if (!!a.keys.length !== !!b.keys.length) return a.keys.length ? -1 : 1;
          return String(a.mod.name).localeCompare(String(b.mod.name), 'ko');
        })
        .forEach((item) => items.push(item));
    });

    list.replaceChildren();
    if (!items.length) {
      const text = moduleFilterShortcuts && !query
        ? '아직 단축키를 정한 모듈이 없습니다. 모듈 줄의 [정하기]를 누르고 글자 키를 누르세요.'
        : '찾는 모듈이 없습니다.';
      list.append(el('p', { class: 'mb-note sheet-module-empty', text }));
      return;
    }

    let lastLabel = '';
    items.forEach(({ mod, keys, label }) => {
      if (label !== lastLabel) {
        lastLabel = label;
        list.append(el('p', { class: 'sheet-subhead', text: label }));
      }
      const actions = actionsFor(mod.id);
      // v1.34.1 — 동작이 하나뿐인 모듈은 목록에서 바로 단축키를 정한다(들어갔다 나올 필요 없이).
      const inline = TAURI && mod.id !== 'window-snap' && actions.length === 1;
      const badge = !inline ? moduleShortcutChips(keys) : null;
      // v1.37.0 — › 는 줄 맨 끝에 고정한다(안쪽 칩이 생겨도 자리가 흔들리지 않게).
      const row = el('button', { class: 'sheet-module-row', type: 'button', 'aria-label': `${mod.name} 설정 열기` }, [
        el('span', { class: 'sheet-module-icon', html: mod.icon || '' }),
        el('span', { class: 'sheet-module-text' }, [
          el('span', { class: 'sheet-module-head' }, [el('b', { text: mod.name })]),
          el('span', { text: mod.subtitle || '' }),
        ]),
        badge,
      ]);
      row.addEventListener('click', () => {
        stopShortcutCapture();
        sheetModule = mod.id;
        sheetSubtab.shortcuts = 'module';
        render();
      });
      list.append(el('div', { class: `sheet-module-line${inline ? ' has-keys' : ''}`, 'data-module-id': mod.id }, [
        row,
        inline ? shortcutKeys(actions[0], mod.name, render, suggestions[actions[0].key] || '') : null,
        el('span', { class: 'sheet-menu-arrow sheet-line-arrow', text: '›', 'aria-hidden': 'true' }),
      ]));
    });
  };

  search.addEventListener('input', () => {
    moduleQuery = search.value;
    paint();
  });
  filterBtn.addEventListener('click', () => {
    moduleFilterShortcuts = !moduleFilterShortcuts;
    filterBtn.classList.toggle('is-on', moduleFilterShortcuts);
    filterBtn.setAttribute('aria-pressed', String(moduleFilterShortcuts));
    paint();
  });

  const box = el('div', { class: 'sheet-section sheet-module-section' }, [
    el('h3', { text: '모듈 단축키' }),
    el('p', {
      class: 'mb-note module-list-note',
      text: TAURI
        ? '[정하기]를 누르고 글자 키를 누르면 바로 등록됩니다. 한글 입력 상태여도 됩니다. 모듈 이름을 누르면 그 모듈의 세부 옵션이 열립니다.'
        : '모듈 이름을 누르면 그 모듈의 세부 옵션이 열립니다.',
    }),
    search,
    el('div', { class: 'sheet-chips' }, filterBtn),
    list,
  ]);
  paint();
  return box;
}

/** 모듈이 지금 쓰는 단축키들( accelerator ) — 목록의 오른쪽 표시와 정렬에 쓴다. */
function moduleShortcutKeys(moduleId) {
  return actionsFor(moduleId)
    .map((action) => getShortcut(action.key))
    .filter(Boolean);
}

/** 모듈 목록 오른쪽 칩 — 여러 개면 나란히, 자리가 모자라면 +N 을 마우스 올리면 보여 준다. */
function moduleShortcutChips(keys) {
  if (!keys.length) return null;
  const holder = el('span', { class: 'module-chips' });
  const shown = keys.slice(0, 2);
  const rest = keys.slice(2);
  shown.forEach((key) => holder.append(el('kbd', {
    class: 'shortcut-chip module-shortcut',
    text: prettyShortcut(key),
    title: shortcutWords(key),
  })));
  if (rest.length) {
    const words = rest.map((key) => shortcutWords(key)).join(', ');
    holder.append(el('kbd', {
      class: 'shortcut-chip module-shortcut module-chips-more',
      text: `+${rest.length}`,
      title: words,
      'aria-label': words,
    }));
  }
  return holder;
}

/** 모듈 탭 맨 위 — 모든 모듈 단축키의 공통 조합 하나(v1.15.0). */
function shortcutPrefixSection(render) {
  const prefix = getShortcutPrefix();
  const select = el('select', {
    class: 'pt-input sheet-select shortcut-prefix-select',
    'aria-label': '모듈 단축키 공통 조합',
  });
  SHORTCUT_PREFIXES.forEach(({ id, short }) => {
    // v1.37.0 — Mac 기호만 보여 준다(아래 한 줄이 무슨 키인지 알려 준다).
    const option = el('option', { value: id, text: short });
    if (id === prefix) option.selected = true;
    select.append(option);
  });

  let busy = false;
  select.addEventListener('change', async () => {
    if (busy) return;
    busy = true;
    stopShortcutCapture();
    const next = select.value;
    setShortcutPrefix(next);
    const failures = await syncShortcuts();
    busy = false;
    rerenderKeepScroll(render);
    if (failures.length) {
      toast(`${shortcutWords(next)} 로 바꿨지만 ${failures.length}개는 등록하지 못했습니다. 다른 조합도 써 보세요`);
    } else {
      toast(`모듈 단축키 조합을 ${shortcutWords(next)} 로 바꿨습니다`);
    }
  });

  const example = getShortcutLetters();
  const sample = Object.values(example)[0];
  const note = SHORTCUT_PREFIX_NOTES[prefix];
  return el('div', { class: 'sheet-section mb-section shortcut-prefix-section' }, [
    el('h3', { text: '공통 단축키 조합' }),
    el('p', {
      class: 'mb-note',
      text: `아래 모듈 단축키는 모두 이 조합 + 영문·숫자 키 하나입니다. 빠른 실행 검색(지금 ${shortcutWords(getSearchShortcut())})은 위에서 따로 정합니다.`,
    }),
    el('div', { class: 'mb-row' }, [
      el('span', { class: 'mb-label' }, [
        el('b', { text: '조합' }),
        el('i', {
          class: 'notch-hint',
          text: sample ? `지금 예: ${shortcutWords(acceleratorForLetter(sample, prefix))}` : `기본값은 ${shortcutWords(DEFAULT_PREFIX)} 입니다`,
        }),
      ]),
      select,
    ]),
    note ? el('p', { class: 'sheet-warn prefix-warn', text: note }) : null,
    el('p', { class: 'op-note prefix-legend', text: '⌃ Control · ⌥ Option · ⇧ Shift · ⌘ Command' }),
  ]);
}

/** 단축키 키(action key) → 사람이 읽을 이름 — 중복 안내에 쓴다. */
function actionLabel(actionKey) {
  // v1.17.2 — 노치 숨기기 단축키는 모듈이 아니라 중복 안내에 이름을 직접 준다.
  if (actionKey === NOTCH_TOGGLE_KEY) return '노치 숨기기';
  for (const mod of listModules()) {
    const found = actionsFor(mod.id).find((action) => action.key === actionKey);
    if (found) return `${mod.name} ${found.label}`;
  }
  return actionKey;
}

/** 창 분할 단축키 이름 — 중복 안내에 쓴다. */
function snapActionName(actionKey) {
  const id = String(actionKey || '').slice(5);
  const found = SNAP_ACTIONS.find((action) => action.id === id);
  return found ? `창 분할 · ${found.label}` : actionLabel(actionKey);
}

/** 창 분할 단축키 표 — 전용 조합 하나 + 동작 23종의 키.
 *  v1.33.0 — 모듈 단축키(공통 조합 + 한 글자)와 완전히 분리한다. 키 칸을 누르고 원하는 키를
 *  한 번 누르면 그 동작의 단축키가 된다(충돌 검사·해제·기본값 복원 포함). */
function snapShortcutSection(render) {
  const prefix = getSnapPrefix();
  const prefixInfo = SNAP_PREFIXES.find((item) => item.id === prefix) || SNAP_PREFIXES[0];

  const select = el('select', {
    class: 'pt-input sheet-select snap-prefix-select',
    'aria-label': '창 분할 전용 조합',
  });
  SNAP_PREFIXES.forEach(({ id, short }) => {
    const option = el('option', { value: id, text: short });
    if (id === prefix) option.selected = true;
    select.append(option);
  });

  let busy = false;
  select.addEventListener('change', async () => {
    if (busy) return;
    busy = true;
    setSnapPrefix(select.value);
    const failures = await syncShortcuts();
    busy = false;
    render();
    toast(failures.length
      ? `조합을 바꿨지만 ${failures.length}개는 등록하지 못했습니다. 다른 조합도 써 보세요`
      : `창 분할 단축키 조합을 ${prettyShortcut(select.value)} 로 바꿨습니다`);
  });

  const groups = SNAP_GROUPS.map((group) => {
    const items = SNAP_ACTIONS.filter((action) => action.group === group.id);
    if (!items.length) return null;
    const rows = items.map((action) => patchSnapRow(action, render));
    return el('div', { class: 'snap-set-group' }, [
      el('h4', { class: 'snap-set-title', text: group.label }),
      ...rows,
    ]);
  }).filter(Boolean);

  const reset = el('button', {
    class: 'primary-btn ghost snap-reset',
    type: 'button',
    text: '기본값 복원 (⌃⌥ + Rectangle 기본 키)',
  });
  reset.addEventListener('click', async () => {
    resetSnapShortcuts();
    const failures = await syncShortcuts();
    render();
    toast(failures.length ? `일부 단축키를 등록하지 못했습니다(${failures.length}개)` : '창 분할 단축키를 기본값으로 되돌렸습니다');
  });

  return el('div', { class: 'sheet-section mb-section snap-set-section' }, [
    el('h3', { text: '창 분할 단축키' }),
    el('p', {
      class: 'mb-note',
      text: '창 분할은 다른 모듈 단축키와 따로 움직입니다. 아래 조합 + 키 하나이고, 키 칸을 누른 뒤 원하는 키를 한 번 누르면 바뀝니다. 다른 동작이 쓰는 조합이면 등록되지 않습니다.',
    }),
    el('div', { class: 'mb-row' }, [
      el('span', { class: 'mb-label' }, [
        el('b', { text: '전용 조합' }),
        el('i', { class: 'notch-hint', text: `지금 예: ${prefixInfo.short}${SNAP_ACTIONS[0].key}` }),
      ]),
      select,
    ]),
    ...groups,
    el('div', { class: 'snap-set-actions' }, [reset]),
    el('p', {
      class: 'op-note',
      text: '기본은 Rectangle 과 같습니다. 반쪽은 방향키, 1/3 은 Q·W·E, 2:1 은 A·S, 1:2 는 Z·X, 모서리는 R·T·F·G, 최대화 ⏎, 가운데 C·V, 모니터 D·B, 크기 =·-, 되돌리기 ⌫.',
    }),
  ]);
}

/** 표 한 줄 — 미리보기 · 이름 · 키 칸 · 해제. */
function patchSnapRow(action, render) {
  const accelerator = snapShortcutLabel(action.id);
  const button = el('button', {
    class: `snap-set-key${accelerator ? '' : ' is-off'}`,
    type: 'button',
    text: accelerator || '없음',
    'aria-label': `${action.label} 단축키, 눌러서 새 키 지정`,
  });

  const clear = el('button', {
    class: 'snap-set-clear',
    type: 'button',
    text: '해제',
    'aria-label': `${action.label} 단축키 해제`,
  });
  clear.disabled = !accelerator;
  clear.addEventListener('click', async () => {
    clearSnapKey(action.id);
    await syncShortcuts();
    render();
    toast(`${action.label} 단축키를 껐습니다`);
  });

  let capturing = false;
  const finish = () => {
    capturing = false;
    document.removeEventListener('keydown', onKey, true);
    button.classList.remove('is-capture');
    button.textContent = snapShortcutLabel(action.id) || '없음';
    button.classList.toggle('is-off', !snapShortcutLabel(action.id));
  };
  const onKey = async (event) => {
    if (!capturing) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.code === 'Escape') { finish(); return; }
    // 수식키만 누른 것은 기다린다.
    if (/^(Control|Alt|Shift|Meta)(Left|Right)$/.test(event.code)) return;
    const result = setSnapKey(action.id, event.code);
    finish();
    if (!result.ok) {
      if (result.reason === 'duplicate') {
        toast(`${prettyAccelerator(result.accelerator)}${josa(prettyAccelerator(result.accelerator), 'eun')} ${snapActionName(result.owner)}${josa(snapActionName(result.owner), 'i')} 쓰고 있습니다`);
      } else {
        toast('그 키는 단축키로 쓸 수 없습니다');
      }
      return;
    }
    const failures = await syncShortcuts();
    render();
    toast(failures.length ? `${action.label} 키를 저장했지만 등록하지 못했습니다` : `${action.label} → ${prettyAccelerator(result.accelerator)}`);
  };

  button.addEventListener('click', () => {
    if (capturing) { finish(); return; }
    capturing = true;
    button.classList.add('is-capture');
    button.textContent = '키를 누르세요';
    document.addEventListener('keydown', onKey, true);
  });

  const mini = action.rect
    ? el('span', { class: 'snap-mini', 'aria-hidden': 'true' }, el('span', {
      class: 'snap-mini-part',
      style: `left:${action.rect[0] * 100}%;top:${action.rect[1] * 100}%;width:${action.rect[2] * 100}%;height:${action.rect[3] * 100}%`,
    }))
    : el('span', { class: 'snap-mini snap-mini-glyph', 'aria-hidden': 'true', text: action.glyph || '·' });

  return el('div', { class: 'snap-set-row', 'data-snap': action.id }, [
    mini,
    el('span', { class: 'snap-set-name', text: action.label }),
    button,
    clear,
  ]);
}

function moduleTab(moduleId, render) {
  const mod = getModule(moduleId);
  if (!mod) {
    sheetModule = null;
    return shortcutsTab(render);
  }

  const back = el('button', { class: 'sheet-back', type: 'button', 'aria-label': '모듈 목록으로' }, [
    el('span', { class: 'sheet-back-icon', html: icons.back, 'aria-hidden': 'true' }),
    el('span', { text: '바로가기' }),
  ]);
  back.addEventListener('click', () => {
    stopShortcutCapture();
    sheetModule = null;
    sheetSubtab.shortcuts = 'module';
    render();
  });

  const parts = [
    el('p', { class: 'sheet-tab-note', text: `이 화면의 설정은 ${mod.name} 하나에만 적용됩니다.` }),
  ];

  if (moduleId === 'window-snap') {
    // v1.33.0 — 창 분할은 전역 단축키(공통 조합 + 한 글자)가 아니라 전용 조합 + 키 하나를 쓴다.
    parts.push(snapShortcutSection(render));
  } else {
    const actions = actionsFor(moduleId);
    const suggestions = shortcutSuggestions();
    const shortcutRows = actions.map((action) => shortcutRow(action, render, suggestions[action.key] || ''));
    parts.push(el('div', { class: 'sheet-section mb-section' }, [
      el('h3', { text: '전역 단축키' }),
      el('p', {
        class: 'mb-note',
        text: `[정하기]를 누르고 영문·숫자 키(A~Z, 0~9)를 누르세요. 공통 조합(${shortcutWords(getShortcutPrefix())})과 합쳐 바로 등록됩니다. 한글 입력 상태여도 되고, Delete 로 지우고 Esc 로 취소합니다.`,
      }),
      ...shortcutRows,
    ]));
  }

  const options = valuesFor(moduleId);
  if (options.length) {
    const rows = options.map((option) => featureValueRow(option, render));
    parts.push(el('div', { class: 'sheet-section mb-section' }, [
      el('h3', { text: '세부 옵션' }),
      ...rows,
    ]));
  }

  if (moduleId === 'snippets') {
    const count = listSnippets().length;
    parts.push(el('div', { class: 'sheet-section' }, [
      el('p', { class: 'mb-note', text: `지금 스니펫 ${count}개. 내용은 모듈 화면에서 고칩니다.` }),
    ]));
  }

  return {
    head: el('div', { class: 'sheet-head sheet-head-sub' }, [
      back,
      el('h2', { text: mod.name }),
      el('button', {
        class: 'icon-btn',
        type: 'button',
        'aria-label': '닫기',
        html: icons.close,
        onclick: closeSheet,
      }),
    ]),
    parts,
  };
}

/* ----------------------- 모듈 단축키 — 키로 정하기 (v1.34.1) -----------------------
 *
 * 예전에는 한 글자 입력칸이라 한글 입력 상태에서 글자를 치면 아무 일도 없었다(입력칸이 ㄴ 같은
 * 글자를 지웠다). 이제 [정하기] 칩을 누르고 키를 누르면 바로 정해진다. 키는 입력된 글자가 아니라
 * 눌린 자리(event.code)로 읽어서 한글 입력 상태와 상관없다. Delete 로 지우고 Esc 로 취소한다.
 */

let activeCapture = null;      // { chip, stop } — 지금 키를 기다리는 칩 하나

function stopShortcutCapture() {
  if (activeCapture) activeCapture.stop();
}

/** 다시 그려도 보던 자리를 지킨다 — 목록 가운데서 단축키를 정할 때 맨 위로 튀지 않게. */
function rerenderKeepScroll(render) {
  const body = document.querySelector('.sheet-body');
  const top = body ? body.scrollTop : 0;
  render();
  const next = document.querySelector('.sheet-body');
  if (next) next.scrollTop = top;
}

/** 추천 글자를 줄 동작 — 창 분할(전용 조합)과 이미 단축키가 있는 동작은 뺀다. */
function shortcutSuggestions() {
  const letters = getShortcutLetters();
  const extras = getShortcutExtras();
  const actions = [];
  const seen = new Set();
  listModules().forEach((mod) => {
    if (mod.id === 'window-snap') return;
    actionsFor(mod.id).forEach((action) => {
      if (seen.has(action.key) || letters[action.key] || extras[action.key]) return;
      seen.add(action.key);
      actions.push({ key: action.key, words: mod.id });
    });
  });
  return suggestShortcutLetters(actions);
}

/** 글자 하나를 등록한다. 겹치거나 등록하지 못하면 false — 칩은 다음 키를 계속 기다린다. */
async function applyShortcutLetter(action, letter, label) {
  const result = setShortcutLetter(action.key, letter);
  if (!result.ok) {
    if (result.reason === 'duplicate') {
      toast(`${shortcutWords(result.accelerator)}${josa(shortcutWords(result.accelerator), 'eun')} ${ownerName(result.owner)}${josa(ownerName(result.owner), 'i')} 이미 씁니다. 다른 글자를 누르세요`);
    } else {
      toast('영문 A~Z 또는 숫자 0~9 키를 누르세요');
    }
    return false;
  }
  const failures = await syncShortcuts();
  if (failures.find((item) => item.key === action.key)) {
    clearShortcut(action.key);
    await syncShortcuts();
    toast(`${shortcutWords(result.accelerator)} 는 다른 앱이 쓰고 있어 등록하지 못했습니다. 다른 글자를 누르세요`);
    return false;
  }
  const clash = shortcutConflict(letter);
  if (clash) toast(`${label}: ${shortcutWords(result.accelerator)} · macOS '${clash}'와 겹칠 수 있습니다`, 3600);
  else toast(`${label}: ${shortcutWords(result.accelerator)}`);
  return true;
}

/** 칩을 누르면 키를 기다린다. 글자·숫자 키 → 등록, Delete → 해제, Esc → 취소. */
function startShortcutCapture(chip, action, render, label, hasShortcut) {
  if (activeCapture && activeCapture.chip === chip) {
    stopShortcutCapture();
    return;
  }
  stopShortcutCapture();
  const idle = chip.textContent;
  chip.classList.add('is-capturing');
  chip.setAttribute('aria-pressed', 'true');
  chip.textContent = `${shortcutWords(getShortcutPrefix())} + 글자 키`;
  let busy = false;

  const stop = () => {
    document.removeEventListener('keydown', onKey, true);
    chip.classList.remove('is-capturing');
    chip.removeAttribute('aria-pressed');
    chip.textContent = idle;
    if (activeCapture && activeCapture.chip === chip) activeCapture = null;
  };

  async function onKey(event) {
    if (busy || MODIFIER_KEYS.has(event.key)) return;
    if (event.key === 'Tab') {
      stop();
      return;
    }
    event.preventDefault();
    // window 의 "Esc 면 시트 닫기"까지 번지지 않게 여기서 멈춘다.
    event.stopPropagation();
    if (event.key === 'Escape') {
      stop();
      return;
    }
    if (event.key === 'Backspace' || event.key === 'Delete') {
      stop();
      if (hasShortcut) {
        clearShortcut(action.key);
        await syncShortcuts();
        toast(`${label} 단축키를 해제했습니다`);
        rerenderKeepScroll(render);
      }
      return;
    }
    // 한글 입력 상태면 event.key 는 'ㄴ'·'Process' 지만 event.code 는 그대로 'KeyS' 다.
    // v1.29.0 — 숫자 키패드도 같은 숫자로 본다.
    const code = /^Numpad[0-9]$/.test(event.code || '') ? `Digit${event.code.slice(6)}` : (event.code || '');
    const letter = letterForCode(code);
    if (!letter) {
      toast('영문 A~Z 또는 숫자 0~9 키를 누르세요. Esc 로 취소합니다');
      return;
    }
    busy = true;
    const ok = await applyShortcutLetter(action, letter, label);
    busy = false;
    if (ok) {
      stop();
      rerenderKeepScroll(render);
    }
  }

  document.addEventListener('keydown', onKey, true);
  activeCapture = { chip, stop };
}

/** 단축키 칩 묶음 — [추천 T] [⌃⇧S 또는 정하기] [해제]. 모듈 목록과 모듈 화면이 같이 쓴다. */
function shortcutKeys(action, label, render, suggestion = '') {
  const letter = getShortcutLetters()[action.key] || '';
  const extra = getShortcutExtras()[action.key] || '';
  const current = letter ? acceleratorForLetter(letter) : extra;
  const clash = letter ? shortcutConflict(letter) : '';

  const chip = el('button', {
    class: `shortcut-capture${current ? ' is-set' : ''}${clash ? ' is-warn' : ''}`,
    type: 'button',
    'data-action': action.key,
    'aria-label': current ? `${label} 단축키 ${shortcutWords(current)}, 눌러서 바꾸기` : `${label} 단축키 정하기`,
    title: current ? `${shortcutWords(current)}${clash ? ` · macOS '${clash}'와 겹칠 수 있습니다` : ''}` : null,
    text: current ? prettyShortcut(current) : '정하기',
  });
  chip.addEventListener('click', () => startShortcutCapture(chip, action, render, label, !!current));

  let suggest = null;
  if (!current && suggestion) {
    suggest = el('button', {
      class: 'shortcut-suggest',
      type: 'button',
      'aria-label': `${label} 에 추천 단축키 ${shortcutWords(acceleratorForLetter(suggestion))} 넣기`,
      text: `추천 ${suggestion}`,
    });
    suggest.addEventListener('click', async () => {
      stopShortcutCapture();
      if (await applyShortcutLetter(action, suggestion, label)) rerenderKeepScroll(render);
    });
  } else {
    // v1.37.0 — 추천이 없어도 그 자리 폭을 비워 둔다(칩이 좌우로 튀지 않게).
    suggest = el('span', { class: 'shortcut-blank', 'aria-hidden': 'true' });
  }

  let clear = null;
  if (current) {
    clear = el('button', { class: 'icon-btn shortcut-clear', type: 'button', text: '해제', 'aria-label': `${label} 단축키 해제` });
    clear.addEventListener('click', async () => {
      stopShortcutCapture();
      clearShortcut(action.key);
      await syncShortcuts();
      toast(`${label} 단축키를 해제했습니다`);
      rerenderKeepScroll(render);
    });
  }

  return el('span', { class: 'shortcut-line-keys' }, [suggest, chip, clear]);
}

/** 모듈 화면의 단축키 한 줄. */
function shortcutRow(action, render, suggestion = '') {
  return el('div', { class: 'mb-row shortcut-feature-row shortcut-line', 'data-action': action.key }, [
    el('span', { class: 'mb-label' }, [
      el('b', { text: action.label }),
      action.hint ? el('i', { class: 'notch-hint', text: action.hint }) : null,
    ]),
    shortcutKeys(action, action.label, render, suggestion),
  ]);
}

/** 단축키 지도 — 지금 조합에서 글자마다 쓰는 중·겹칠 수 있음·비어 있음을 보여 준다. */
function shortcutKeymapSection(render) {
  const prefix = getShortcutPrefix();
  const owners = {};
  Object.entries(getShortcutLetters()).forEach(([key, letter]) => {
    owners[String(letter).toUpperCase()] = key;
  });
  // 빠른 실행 검색·원형 퀵 런처가 이 조합 + 글자를 쓰면 그것도 칠한다.
  [[getSearchShortcut(), SEARCH_OWNER], [getRadialShortcut(), RADIAL_OWNER]].forEach(([accelerator, owner]) => {
    const norm = normalizeAccelerator(accelerator);
    const head = normalizeAccelerator(`${prefix}+KeyX`).replace(/KeyX$/, '');
    if (norm.startsWith(head) && !norm.slice(head.length).includes('+')) {
      const ch = letterForCode(norm.slice(head.length));
      if (ch) owners[ch] = owner;
    }
  });
  const info = el('p', { class: 'km-info', 'aria-live': 'polite', text: '글자를 누르면 누가 쓰는지 보입니다.' });

  const rows = ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'].map((row, index) => el('div', {
    class: `km-row km-row-${index}`,
  }, [...row].map((ch) => {
    const owner = owners[ch];
    const clash = shortcutConflict(ch, prefix);
    const words = shortcutWords(`${prefix}+${ch}`);
    const state = owner ? `${ownerName(owner)}${josa(ownerName(owner), 'i')} 씀` : clash ? `macOS '${clash}'와 겹칠 수 있음` : '비어 있음';
    const key = el('button', {
      class: `km-key${owner ? ' is-used' : clash ? ' is-warn' : ''}`,
      type: 'button',
      'data-letter': ch,
      'aria-label': `${words}: ${state}`,
      text: ch,
    });
    key.addEventListener('click', () => {
      key.closest('.km')?.querySelectorAll('.km-key.is-picked').forEach((node) => node.classList.remove('is-picked'));
      key.classList.add('is-picked');
      if (owner) info.textContent = `${words} · ${ownerName(owner)}${clash ? ` (macOS '${clash}'와 겹칠 수 있음)` : ''}`;
      else if (clash) info.textContent = `${words} · 비어 있지만 macOS '${clash}'와 겹칠 수 있습니다`;
      else info.textContent = `${words} · 비어 있습니다. 아래 모듈의 [정하기]를 누르고 ${ch} 키를 누르세요`;
    });
    return key;
  })));

  // 추천 한 번에 넣기 — 확인창을 거친다(전역 단축키라 다른 앱의 같은 조합을 가로챈다).
  const suggestions = shortcutSuggestions();
  const count = Object.keys(suggestions).length;
  const bulk = el('button', {
    class: 'primary-btn ghost shortcut-bulk',
    type: 'button',
    text: count ? `추천 ${count}개 한 번에 넣기` : '추천할 글자 없음',
    disabled: count ? null : 'true',
  });
  bulk.addEventListener('click', async () => {
    stopShortcutCapture();
    const ok = await confirmDialog({
      title: '추천 단축키 넣기',
      message: `단축키가 없는 ${count}개에 추천 글자를 넣습니다. 전역 단축키라서 다른 앱에서 같은 조합을 눌러도 TIP 이 먼저 받습니다. 하나씩 [해제]로 지울 수 있습니다.`,
      okText: '넣기',
      danger: false,
    });
    if (!ok) return;
    Object.entries(suggestions).forEach(([key, letter]) => setShortcutLetter(key, letter));
    const failures = await syncShortcuts();
    failures.forEach((item) => clearShortcut(item.key));
    if (failures.length) await syncShortcuts();
    rerenderKeepScroll(render);
    toast(failures.length
      ? `${count - failures.length}개를 넣었습니다. ${failures.length}개는 다른 앱이 써서 뺐습니다`
      : `추천 단축키 ${count}개를 넣었습니다`);
  });

  return el('div', { class: 'sheet-section mb-section km-section' }, [
    el('h3', { text: '단축키 지도' }),
    el('div', { class: 'km' }, rows),
    el('div', { class: 'km-legend', 'aria-hidden': 'true' }, [
      el('span', { class: 'km-legend-item' }, [el('span', { class: 'km-swatch is-used' }), '쓰는 중']),
      el('span', { class: 'km-legend-item' }, [el('span', { class: 'km-swatch is-warn' }), 'macOS 와 겹칠 수 있음']),
      el('span', { class: 'km-legend-item' }, [el('span', { class: 'km-swatch' }), '비어 있음']),
    ]),
    info,
    el('div', { class: 'km-tools' }, [bulk]),
  ]);
}

/** 모듈 세부 옵션 한 줄 — 고르기 / 스위치 / 색. */
function featureValueRow(option, render) {
  const value = getFeatureValue(option.key, option.fallback);
  const label = el('span', { class: 'mb-label' }, [
    el('b', { text: option.label }),
    option.hint ? el('i', { class: 'notch-hint', text: option.hint }) : null,
  ]);

  if (option.type === 'switch') {
    const toggle = sheetSwitch(value !== false, option.label, (next) => {
      setFeatureValue(option.key, next);
      // v1.15.1 — Rust 가 따로 들어야 하는 값(비밀번호 제외 등)은 option.apply 로 바로 밀어 준다.
      if (typeof option.apply === 'function') option.apply(next);
      toast(`${option.label} ${next ? '켬' : '끔'}`);
    });
    return el('div', { class: 'mb-row' }, [label, toggle]);
  }

  if (option.type === 'select' || option.type === 'color') {
    const select = el('select', { class: 'pt-input sheet-select', 'aria-label': option.label });
    option.options.forEach(([id, text]) => {
      const item = el('option', { value: id, text });
      if (id === value) item.selected = true;
      select.append(item);
    });
    select.addEventListener('change', () => {
      setFeatureValue(option.key, select.value);
      toast(`${option.label}${josa(option.label, 'eul')} 바꿨습니다`);
      render();
    });
    return el('div', { class: 'mb-row feature-select-row' }, [label, select]);
  }

  return el('div', { class: 'mb-row' }, [label]);
}

/** v1.30.0 — 탭을 네 개로 합치면서 예전 이름(tab)도 받아 준다(북마크·단축키·다른 모듈의 호출). */
const SHEET_TAB_ALIASES = { modules: 'shortcuts', notch: 'menunotch', search: 'shortcuts', permissions: 'general' };

function normalizeSheetTab(tab) {
  const value = SHEET_TAB_ALIASES[tab] || tab || 'general';
  const known = SHEET_TABS.find((item) => item.id === value);
  // v1.33.2 — 웹(PWA)에는 없는 Mac 전용 탭(바로가기·메뉴·노치)으로 가려는 요청은 일반 탭으로 돌린다.
  if (known) return known.mac && !TAURI ? 'general' : value;
  return value === 'quickbar' ? value : 'general';
}

function openSheet(tab = 'general', moduleId = null) {
  // '바로가기'가 아닌 탭으로 가면 모듈 하위 화면은 접는다(웹에서 바로가기를 부르면 일반 탭이 된다).
  const nextTab = normalizeSheetTab(tab);
  const nextModule = nextTab === 'shortcuts' ? moduleId : null;
  if (nextModule) sheetSubtab.shortcuts = 'module';
  if (sheet) {
    sheetTab = nextTab;
    sheetModule = nextModule || (nextTab === 'shortcuts' ? sheetModule : null);
    if (sheetRender) sheetRender();
    return;
  }
  sheetTab = nextTab;
  sheetModule = nextModule;
  const backdrop = el('div', { class: 'sheet-backdrop' });
  backdrop.addEventListener('click', closeSheet);

  const panel = el('div', {
    class: `sheet${TAURI ? ' is-fixed' : ''}`,
    role: 'dialog',
    'aria-modal': 'true',
    'aria-label': '환경설정',
  });

  const render = () => {
    // v1.34.1 — 키를 기다리던 칩이 있으면 다시 그리기 전에 풀어 둔다(리스너가 남지 않게).
    stopShortcutCapture();
    panel.innerHTML = '';
    panel.append(el('div', { class: 'sheet-grab' }));

    // 머리(제목 또는 하위 화면 뒤로가기)와 탭 줄은 시트 위쪽에 고정된다.
    let head;
    let parts;
    if (sheetTab === 'quickbar') {
      ({ head, parts } = quickbarScreen(render));
    } else {
      const sub = sheetTab === 'shortcuts' && sheetModule ? moduleTab(sheetModule, render) : null;
      const view = sub && sub.head ? sub : null;

      if (view) {
        head = view.head;
        parts = view.parts;
      } else {
        const search = el('input', {
          class: 'sheet-search-input',
          type: 'search',
          placeholder: '설정 검색',
          'aria-label': '설정 검색',
          autocomplete: 'off',
          spellcheck: 'false',
          value: sheetQuery,
        });
        search.addEventListener('input', () => {
          const wasEmpty = !sheetQuery.trim();
          sheetQuery = search.value;
          const nowEmpty = !sheetQuery.trim();
          // v1.37.0 — 바로가기·메뉴·노치 탭은 하위 탭이 있다. 검색을 시작하거나 지우면
          //   두 하위 탭을 모두(또는 원래대로) 그리기 위해 한 번 다시 그린다.
          if (wasEmpty !== nowEmpty && (sheetTab === 'shortcuts' || sheetTab === 'menunotch')) {
            render();
            const next = document.querySelector('.sheet-search-input');
            if (next) {
              next.focus({ preventScroll: true });
              const end = next.value.length;
              next.setSelectionRange(end, end);
            }
            return;
          }
          applySheetSearch();
        });
        search.addEventListener('keydown', (event) => {
          if (event.key === 'Escape' && sheetQuery) {
            event.preventDefault();
            event.stopPropagation();
            sheetQuery = '';
            search.value = '';
            applySheetSearch();
          }
        });
        head = el('div', { class: 'sheet-head sheet-head-main' }, [
          el('h2', { text: '환경설정' }),
          el('div', { class: 'sheet-head-tools' }, [
            search,
            el('button', {
              class: 'icon-btn',
              type: 'button',
              'aria-label': '닫기',
              html: icons.close,
              onclick: closeSheet,
            }),
          ]),
        ]);

        if (sheetTab === 'shortcuts') parts = shortcutsTab(render);
        else if (sheetTab === 'menunotch') parts = menuNotchTab(render);
        else if (sheetTab === 'data') parts = dataTab(render);
        else if (sheetTab === 'api') parts = apiTab();
        else parts = generalTab(render);
      }
    }

    panel.append(head);
    const pane = el('div', { class: 'sheet-pane' });
    pane.append(sheetTabs(render));
    const body = el('div', { class: 'sheet-body' });
    parts.forEach((node) => body.append(node));
    body.append(sheetSearchElsewhere());
    pane.append(body);
    panel.append(pane);
    applySheetSearch();
  };

  sheetRender = render;
  render();
  document.body.append(backdrop, panel);
  requestAnimationFrame(() => {
    backdrop.classList.add('show');
    panel.classList.add('show');
  });
  sheet = { backdrop, panel };
}

settingsBtn.addEventListener('click', () => {
  if (sheet) closeSheet();
  else openSheet();
});

/* ------------------------------ 문의하기 (v1.14.0 → v1.15.3) ------------------------------ */
// 상단 바의 메일 버튼을 없애고 환경설정 안으로 옮겼다. 데이터 처리 안내도 여기 한 곳에만 적는다.

const MAIL_TO = 'appfle.io@gmail.com';

function inquiryUrl() {
  const subject = `[TIP 문의] v${APP_VERSION}`;
  return `mailto:${MAIL_TO}?subject=${encodeURIComponent(subject)}`;
}

/** 문의 메일 — Mac 앱은 Rust 가 기본 메일 앱을 확실히 띄운다. */
async function openInquiry() {
  if (TAURI) {
    try {
      await invokeTauri('open_external_url', { url: inquiryUrl() });
      return;
    } catch (error) {
      console.warn('[TIP inquiry]', error);
    }
  } else {
    location.href = inquiryUrl();
    return;
  }
  // 메일 앱이 없으면 주소를 복사해 준다.
  try {
    if (TAURI) await invokeTauri('copy_text', { text: MAIL_TO });
    else await navigator.clipboard.writeText(MAIL_TO);
    toast(`메일 앱을 열지 못해 주소를 복사했습니다. ${MAIL_TO}`, 3600);
  } catch {
    toast(`문의 주소: ${MAIL_TO}`, 4000);
  }
}

/** 일반 탭 — 최근 사용 (v1.16.0). */
function recentSection() {
  const toggle = sheetSwitch(getRecentEnabled(), '최근 사용한 모듈 보기', (next) => {
    setRecentEnabled(next);
    rerenderHome();
    toast(next ? '최근 사용한 모듈을 홈에 보여 줍니다' : '최근 사용한 모듈을 홈에서 감췄습니다');
  });

  return el('div', { class: 'sheet-section mb-section' }, [
    el('h3', { text: '최근 사용' }),
    el('p', {
      class: 'mb-note',
      text: '홈 위쪽에 최근에 연 모듈을 최대 6개 보여 줍니다. 이미 고정한 모듈은 빼고 보여 줍니다.',
    }),
    el('div', { class: 'mb-row' }, [
      el('span', { class: 'mb-label' }, [
        el('b', { text: '최근 사용한 모듈 보기' }),
        el('i', { class: 'notch-hint', text: '기록은 이 기기에만 남습니다' }),
      ]),
      toggle,
    ]),
    el('div', { class: 'mb-row' }, [
      el('span', { class: 'mb-label' }, el('i', { class: 'notch-hint', text: '지우면 다시 열 때부터 새로 쌓입니다' })),
      el('button', {
        class: 'sheet-reset',
        type: 'button',
        text: '기록 지우기',
        onclick: () => {
          clearRecent();
          rerenderHome();
          toast('최근 사용 기록을 지웠습니다');
        },
      }),
    ]),
  ]);
}

/** 백업 파일을 웹에서 내려받는다. (Mac 은 Rust 저장 대화상자를 쓴다) */
function downloadText(text, name) {
  const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/** 일반 탭 맨 아래 — 백업과 복원 (v1.16.0). */
function backupSection() {
  const includeClip = el('input', { type: 'checkbox', id: 'backup-include-clip' });
  const fileInput = el('input', { type: 'file', id: 'backup-file', accept: 'application/json,.json', class: 'sr-only' });
  const statusEl = el('div', { class: 'v16-status', hidden: true, 'aria-live': 'polite' });
  const previewEl = el('div', { class: 'backup-preview', hidden: true });
  const makeBtn = el('button', { class: 'primary-btn', type: 'button', text: '백업 파일 만들기' });
  const loadBtn = el('button', { class: 'primary-btn ghost', type: 'button', text: '백업 파일 불러오기' });

  function setStatus(text, kind = '') {
    statusEl.hidden = !text;
    statusEl.className = `v16-status${text ? ` ${kind}` : ''}`;
    statusEl.textContent = text || '';
  }

  async function makeBackup() {
    makeBtn.disabled = true;
    setStatus('백업 파일을 만드는 중…', 'warn');
    try {
      const text = await collectBackup({
        includeClipboard: TAURI && includeClip.checked,
        version: APP_VERSION,
      });
      const name = backupFileName();
      if (TAURI) {
        const result = await invokeTauri('save_backup_file', { name, content: text });
        if (result && result.path) {
          setStatus(`저장했습니다: ${result.path}`, 'ok');
          toast('백업 파일을 저장했습니다', 3200);
        } else {
          setStatus('');
          toast('백업 저장을 취소했습니다');
        }
      } else {
        downloadText(text, name);
        setStatus(`${name}${josa(name, 'eul')} 내려받았습니다`, 'ok');
        toast('백업 파일을 내려받았습니다', 3200);
      }
    } catch (error) {
      console.error('[TIP backup]', error);
      setStatus(typeof error === 'string' ? error : '백업 파일을 만들지 못했습니다', 'bad');
    } finally {
      makeBtn.disabled = false;
    }
  }

  async function handleText(text, name = '') {
    const parsed = readBackup(text);
    if (!parsed.ok) {
      previewEl.hidden = true;
      setStatus(`이 파일은 열지 않았습니다. ${parsed.error}`, 'bad');
      return;
    }
    previewEl.replaceChildren();
    previewEl.append(el('p', { class: 'backup-title', text: name ? `${name} 안에 있는 것` : '이 파일 안에 있는 것' }));
    parsed.summary.forEach(({ label, value }) => {
      previewEl.append(el('div', { class: 'backup-row' }, [
        el('span', { class: 'backup-key', text: label }),
        el('span', { class: 'backup-value', text: value }),
      ]));
    });
    if (parsed.ignored) {
      previewEl.append(el('p', { class: 'backup-note', text: `이 앱이 모르는 항목 ${parsed.ignored}개는 건너뜁니다.` }));
    }
    previewEl.hidden = false;
    setStatus('', '');

    const summary = parsed.summary.map((item) => `${item.label} ${item.value}`).join(', ');
    const ok = await confirmDialog({
      title: '백업 파일 불러오기',
      message: `${describeBackup(parsed)}. ${summary}. 지금 설정을 덮어씁니다. 되돌릴 수 없습니다.`,
      okText: '덮어쓰기',
    });
    if (!ok) {
      setStatus('불러오기를 취소했습니다. 아무것도 바뀌지 않았습니다.', 'warn');
      return;
    }
    const result = await applyBackup(parsed);
    if (!result.ok) {
      setStatus(result.error, 'bad');
      return;
    }
    setStatus(result.warning || '되돌렸습니다. 화면을 새로 고칩니다…', result.warning ? 'warn' : 'ok');
    toast(result.warning || '백업을 되돌렸습니다. 화면을 새로 고칩니다', 3200);
    setTimeout(() => location.reload(), 800);
  }

  makeBtn.addEventListener('click', makeBackup);
  loadBtn.addEventListener('click', async () => {
    setStatus('', '');
    if (!TAURI) {
      fileInput.click();
      return;
    }
    try {
      const result = await invokeTauri('open_backup_file');
      if (!result || !result.content) return;
      await handleText(result.content, result.name || '');
    } catch (error) {
      console.error('[TIP backup]', error);
      setStatus(typeof error === 'string' ? error : '백업 파일을 열지 못했습니다', 'bad');
    }
  });
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files && fileInput.files[0];
    fileInput.value = '';
    if (!file) return;
    try {
      await handleText(await file.text(), file.name);
    } catch (error) {
      console.error('[TIP backup]', error);
      setStatus('파일을 읽지 못했습니다', 'bad');
    }
  });

  const parts = [
    el('h3', { text: '백업과 복원' }),
    el('p', {
      class: 'mb-note',
      text: '설정, 홈 카드 순서, 고정한 모듈, 스니펫, 단축키를 JSON 한 파일로 만듭니다. 만든 파일은 이 기기에만 둡니다.',
    }),
  ];

  if (TAURI) {
    parts.push(el('label', { class: 'backup-check', for: 'backup-include-clip' }, [
      includeClip,
      el('span', { text: '클립보드 기록도 포함' }),
    ]));
    parts.push(el('p', {
      class: 'mb-note backup-warn',
      text: '클립보드 기록에는 비밀번호나 개인 정보가 들어 있을 수 있습니다. 넣었다면 파일을 안전한 곳에 둡니다.',
    }));
  }

  parts.push(el('div', { class: 'v16-actions backup-actions' }, [makeBtn, loadBtn]));
  parts.push(fileInput, statusEl, previewEl);

  return el('div', { class: 'sheet-section mb-section backup-section' }, parts);
}

/* ------------------------------ API · 오픈소스 탭 (v1.36.0) ------------------------------ */
//
// "TIP 이 실제로 어디에 무엇을 보내는지, 어떤 오픈소스를 쓰는지" 한 화면에 모은다.
// 목록은 코드베이스에서 확인한 것만 적는다(모듈의 fetch 주소·vendor/·Cargo.toml).
//   · 외부 API — 요청에 실려 나가는 값과, 서버가 보는 값을 구분해 적는다.
//   · 오픈소스 — 사용처(모듈·파일) · 용도 · 라이선스 · 외부 전송 여부.
// 새 모듈이 외부 API 를 쓰거나 vendor/ 에 라이브러리를 넣으면 여기에도 한 줄 더한다.

const API_SERVICES = [
  {
    name: '환율 계산기',
    where: 'open.er-api.com · api.frankfurter.app',
    use: '환율표를 온라인일 때 한 번 받아 캐시(키 없음)',
    send: '통화 코드만',
  },
  {
    name: '주소 검색',
    where: 'Daum(카카오) 우편번호 서비스',
    use: '우편번호·도로명 주소 검색 창(postcode)',
    send: '검색어',
  },
  {
    name: '네트워크 · 공인 IP',
    where: 'api.ipify.org · api64.ipify.org',
    use: '이 기기의 공인 IP 확인',
    send: '요청 자체(IP)',
  },
  {
    name: '네트워크 · DNS',
    where: 'cloudflare-dns.com (DoH)',
    use: 'A·AAAA·MX·TXT·NS·CNAME 조회',
    send: '도메인 이름',
  },
  {
    name: '네트워크 · 도메인',
    where: 'rdap.org',
    use: '등록기관·만료일·네임서버 조회',
    send: '도메인 이름',
  },
  {
    name: '택시 미터기',
    where: 'nominatim.openstreetmap.org',
    use: '시계 밖으로 나갔는지 좌표로 역지오코딩',
    send: '좌표만',
  },
  {
    name: 'Mac 자동 업데이트',
    where: 'api.github.com',
    use: 'GitHub Releases 에서 새 버전 확인·내려받기',
    send: '설치된 버전',
  },
  {
    name: '번역 (Mac)',
    where: 'Apple Translation 프레임워크',
    use: '온디바이스 번역, 서버 없이 이 Mac 이 처리',
    send: '없음',
  },
];

const OSS_WEB = [
  { name: 'pdf.js', where: 'vendor/pdfjs', use: 'PDF 문서 리더', license: 'Apache-2.0' },
  { name: 'pdf-lib', where: 'vendor/pdf-lib', use: 'PDF 합치기·페이지 추출·서명·도장', license: 'MIT' },
  { name: 'SheetJS (xlsx)', where: 'vendor/xlsx', use: '엑셀(.xlsx) 읽기', license: 'Apache-2.0' },
  { name: 'hwp.js', where: 'vendor/hwpjs', use: '한글(.hwp) 읽기', license: 'Apache-2.0' },
  { name: 'Tesseract.js', where: 'vendor/tesseract', use: '웹 OCR(언어 모델은 최초 1회 내려받음)', license: 'Apache-2.0' },
  { name: 'marked', where: 'vendor/marked', use: '마크다운 미리보기', license: 'MIT' },
  { name: 'DOMPurify', where: 'vendor/dompurify', use: '읽어 들인 HTML 정화', license: 'Apache-2.0' },
  { name: 'JSZip', where: 'vendor/jszip', use: 'ZIP·docx·xlsx 풀기, 안깨짐 ZIP(웹)', license: 'MIT 또는 GPLv3' },
  { name: 'gifenc', where: 'vendor/gifenc', use: 'GIF 만들기', license: 'MIT' },
  { name: 'heic2any', where: 'vendor/heic2any', use: '웹에서 HEIC → JPG/PNG', license: 'LGPL-2.1 또는 MIT' },
  { name: 'qrcode-generator', where: 'vendor/qrcode', use: 'QR 생성', license: 'MIT' },
  { name: 'Pretendard · 글꼴 8종', where: 'vendor/fonts', use: '화면·이미지 편집 글꼴', license: 'SIL OFL-1.1' },
];

const OSS_MAC = [
  { name: 'Tauri 2', where: 'mac/src-tauri', use: 'Mac 앱 셸·창·IPC', license: 'MIT 또는 Apache-2.0' },
  { name: 'arboard', where: 'Cargo.toml', use: '클립보드 히스토리·복사', license: 'MIT 또는 Apache-2.0' },
  { name: 'reqwest', where: 'Cargo.toml', use: '업데이트 확인·내려받기(HTTPS)', license: 'MIT 또는 Apache-2.0' },
  { name: 'image', where: 'Cargo.toml', use: 'PNG 처리(캡처·스크린샷)', license: 'MIT 또는 Apache-2.0' },
  { name: 'sha2', where: 'Cargo.toml', use: '업데이트 파일 SHA-256 대조', license: 'MIT 또는 Apache-2.0' },
  { name: 'objc2 · objc2-app-kit', where: 'Cargo.toml', use: '노치 패널·메뉴 막대 팝오버·창 제어', license: 'MIT' },
  { name: 'objc2-event-kit', where: 'Cargo.toml', use: '캘린더(EventKit) 읽기', license: 'MIT' },
  // v1.36.1 — 한글 자소 복구의 공유용 안깨짐 ZIP(Mac 은 Rust 가 만든다)
  { name: 'zip', where: 'Cargo.toml', use: '안깨짐 ZIP 만들기(Mac, UTF-8 이름)', license: 'MIT' },
  { name: 'tauri-plugin-global-shortcut', where: 'Cargo.toml', use: '전역 단축키(⌥Space·⌃⇧)', license: 'MIT 또는 Apache-2.0' },
  { name: 'Apple Vision · Translation · ScreenCaptureKit', where: 'macOS 시스템 프레임워크', use: '글자 추출·번역·시스템 오디오', license: 'macOS 에 포함' },
];

function ossRow(item) {
  const label = el('span', { class: 'mb-label' }, [
    el('b', { text: item.name }),
    el('i', { class: 'notch-hint', text: item.where }),
    el('span', { class: 'sheet-oss-use', text: item.use }),
  ]);
  const meta = el('span', { class: 'sheet-oss-meta' }, [
    el('span', { class: 'sheet-oss-license', text: item.license || '라이선스 표시 없음' }),
    el('span', { class: `sheet-oss-send${item.send === '없음' ? ' is-local' : ''}`, text: item.send ? `보냄: ${item.send}` : '보냄: 없음' }),
  ]);
  return el('div', { class: 'mb-row sheet-oss-row' }, [label, meta]);
}

function apiTab() {
  const parts = [sheetNote('api')];

  parts.push(el('div', { class: 'sheet-section mb-section' }, [
    el('h3', { text: '외부 API · 서비스' }),
    el('p', {
      class: 'mb-note',
      text: 'TIP 이 실제로 부르는 곳입니다. 키가 필요한 서비스는 없고, 보내는 값은 그 요청에 필요한 것뿐입니다. 나머지 도구(문서·이미지·PDF·영상·번역 등)는 이 Mac·이 브라우저 안에서 처리합니다.',
    }),
    ...API_SERVICES.map((item) => ossRow({ ...item, license: '공개 API' })),
  ]));

  parts.push(el('div', { class: 'sheet-section mb-section' }, [
    el('h3', { text: '오픈소스 라이브러리 · 웹' }),
    el('p', { class: 'mb-note', text: 'vendor/ 에 동봉해 오프라인에서도 같은 코드로 동작합니다.' }),
    ...OSS_WEB.map((item) => ossRow({ ...item, send: '없음' })),
  ]));

  parts.push(el('div', { class: 'sheet-section mb-section' }, [
    el('h3', { text: '오픈소스 라이브러리 · Mac 앱' }),
    el('p', { class: 'mb-note', text: 'Cargo.toml 에 적힌 실제 의존성과, macOS 가 제공하는 시스템 프레임워크입니다.' }),
    ...OSS_MAC.map((item) => ossRow({ ...item, send: '없음' })),
  ]));

  parts.push(el('div', { class: 'sheet-section mb-section' }, [
    el('h3', { text: '무엇이 기기 밖으로 나가나' }),
    el('p', {
      class: 'mb-note',
      text: '번역과 OCR 은 이 Mac·이 브라우저 안에서 끝나고 원문·사진을 보내지 않습니다. 인터넷을 쓰는 것은 환율표·주소 검색·공인 IP·DNS/RDAP·시계 밖 위치 확인·업데이트 확인 여섯 가지뿐입니다.',
    }),
    el('div', { class: 'mb-row' }, [
      el('span', { class: 'mb-label' }, [el('b', { text: '번역 · OCR · 문서 · 이미지' }), el('i', { class: 'notch-hint', text: '기기 안에서 처리' })]),
      el('span', { class: 'sheet-oss-meta' }, el('span', { class: 'sheet-oss-send is-local', text: '보냄: 없음' })),
    ]),
    el('div', { class: 'mb-row' }, [
      el('span', { class: 'mb-label' }, [el('b', { text: '환율 · 주소 · IP · DNS · RDAP · 위치' }), el('i', { class: 'notch-hint', text: '요청에 필요한 값만' })]),
      el('span', { class: 'sheet-oss-meta' }, el('span', { class: 'sheet-oss-send', text: '보냄: 그 요청값' })),
    ]),
  ]));

  return parts;
}

/** 일반 탭 맨 아래 — 데이터 처리 안내(이 문장이 앱에서 유일한 '기기 안' 안내다)와 문의. */
/* ------------------------------ 데이터·백업 탭 (v1.30.0) ------------------------------ */

function dataTab(render) {
  const parts = [sheetNote('data')];
  parts.push(backupSection());
  parts.push(dataSection());

  const home = el('div', { class: 'sheet-section mb-section' }, [
    el('h3', { text: '홈 화면 초기화' }),
    el('p', { class: 'mb-note', text: '편집에서 바꾼 카드 순서, 분류 순서와 접힘·보기 방식을 처음 상태로 되돌립니다.' }),
  ]);
  if (hasSectionOrder()) {
    home.append(el('div', { class: 'mb-row' }, [
      el('span', { class: 'mb-label' }, el('i', { class: 'notch-hint', text: '카드를 끌어 정한 순서' })),
      el('button', {
        class: 'sheet-reset',
        type: 'button',
        text: '카드 순서 초기화',
        onclick: () => {
          resetSectionOrder();
          rerenderHome();
          toast('카드 순서를 처음 상태로 되돌렸습니다');
          render();
        },
      }),
    ]));
  }
  if (hasCategoryOrder()) {
    home.append(el('div', { class: 'mb-row' }, [
      el('span', { class: 'mb-label' }, el('i', { class: 'notch-hint', text: '편집에서 ↑↓ 로 옮긴 분류 차례' })),
      el('button', {
        class: 'sheet-reset',
        type: 'button',
        text: '분류 순서 초기화',
        onclick: () => {
          resetCategoryOrder();
          rerenderHome();
          toast('분류 순서를 처음 상태로 되돌렸습니다');
          render();
        },
      }),
    ]));
  }
  parts.push(home);
  return parts;
}

function dataSection() {
  const btn = el('button', { class: 'primary-btn ghost inquiry-btn', type: 'button', text: '메일 보내기' });
  btn.addEventListener('click', () => { openInquiry(); });

  return el('div', { class: 'sheet-section mb-section data-section' }, [
    el('h3', { text: '데이터와 문의' }),
    el('p', {
      class: 'mb-note',
      text: '파일과 글자는 기기 안에서만 처리하고 어디로도 보내지 않습니다. 환율, 주소, 배송 조회만 인터넷을 씁니다.',
    }),
    // v1.37.0 — 모듈 화면마다 있던 '이 기기에만 저장됩니다'를 여기 한 번으로 모은다.
    el('p', {
      class: 'mb-note data-store-note',
      text: '설정·기록·최근 파일은 이 기기(브라우저)에만 저장되고 서버로 보내지 않습니다.',
    }),
    el('div', { class: 'mb-row' }, [
      el('span', { class: 'mb-label' }, [
        el('b', { text: '문의하기' }),
        el('i', { class: 'notch-hint', text: MAIL_TO }),
      ]),
      btn,
    ]),
  ]);
}

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeSheet();
});

/* ------------------------------ 타이머 감시 (v1.15.0) ------------------------------ */
// 노치 창이 꺼져 있어도 메인 창이 켜져 있으면 타이머 끝을 알린다.
// 같은 타이머로 두 번 울리지 않게, 끝냄(done)을 확정한 창만 알린다(tickTimer).
let timerAlertedAt = 0;
function watchTimer() {
  if (!tickTimer()) return;
  const state = timerState();
  if (state.finishedAt && state.finishedAt === timerAlertedAt) return;
  timerAlertedAt = state.finishedAt;
  alertTimerDone(state.duration);
  toast('타이머가 끝났습니다');
}
setInterval(watchTimer, 1000);

window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  if (!getTheme()) applyTheme(null);
});

/* ----------------------------- SW / install ---------------------------- */

if ('serviceWorker' in navigator && !TAURI) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch((error) => {
      console.warn('[TIP] service worker registration failed:', error);
    });
  });
}

let deferredPrompt = null;
const installBtn = document.getElementById('install-btn');

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  deferredPrompt = event;
  if (installBtn) installBtn.hidden = false;
});

if (installBtn) {
  installBtn.addEventListener('click', async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
    installBtn.hidden = true;
  });
}

window.addEventListener('appinstalled', () => {
  if (installBtn) installBtn.hidden = true;
  toast('홈 화면에 TIP이 추가되었습니다');
});

/* ------------------------- Mac 앱(메뉴 막대) 연동 ------------------------- */

// 반원 퀵바에서 모듈을 고르면 이 창을 그 모듈로 바로 띄운다.
if (TAURI && window.__TAURI__.event) {
  window.__TAURI__.event.listen('tip://open-module', (event) => {
    const id = event.payload;
    const mod = getModule(id);
    if (!mod) return;
    // v1.23.0 — 모듈을 열 때 설정 시트가 남아 있으면 먼저 닫는다.
    closeSheet();
    if (moduleState(mod).enabled) location.hash = `#/${id}`;
    else toast(`${mod.name}${josa(mod.name, 'i')} 사용 중지되어 있습니다. 스위치로 켠 뒤 실행하세요.`);
  });
  window.__TAURI__.event.listen('tip://open-home', () => { closeSheet(); location.hash = '#/'; });

  // v1.23.0 — 창을 숨기기 직전에 Rust 가 보내는 신호. 다시 열 때 설정 화면이 남지 않게 닫는다.
  window.__TAURI__.event.listen('tip://close-settings', () => closeSheet());

  // 반원 퀵바의 ⚙ 버튼 — 창이 이미 떠 있어도 설정 시트를 앞으로 꺼낸다.
  window.__TAURI__.event.listen('tip://open-settings', () => openSheet());

  // Rust 가 알리는 짧은 안내(단축키 실패·권한 등)를 화면 토스트로 띄운다(v1.14.0).
  window.__TAURI__.event.listen('tip://toast', (event) => {
    const text = typeof event.payload === 'string' ? event.payload : '';
    if (text) toast(text.replace('[permission]', '').trim(), 3200);
  });

  // v1.17.2 — 전역 단축키(공통 조합 + H)로 노치를 숨기고 보이면 Rust 가 결과를 알린다.
  // 값의 주인은 이 창(localStorage)이므로 여기서 저장값을 맞추고, 설정 시트가 열려 있으면 다시
  // 그려 토글도 바로 바뀌게 한다. Rust 는 창을 이미 숨기거나 보인 뒤다(화면이 늦어도 동작은 즉시).
  window.__TAURI__.event.listen('tip://notch-enabled', (event) => {
    const enabled = !!(event && event.payload);
    const before = getNotchSettings().enabled;
    // v1.17.2 — 창을 숨기거나 보인 것은 Rust 가 먼저 끝냈다. 여기서는 저장값을 그대로 맞추고
    // 설정 시트가 열려 있으면 다시 그린다(캐시가 늦어도 값이 어긋나지 않게 늘 쓴다).
    setNotchEnabled(enabled);
    if (sheetRender && document.querySelector('.sheet')) sheetRender();
    if (before !== enabled) {
      toast(enabled ? '노치를 다시 표시합니다' : '노치를 숨겼습니다. 단축키를 다시 누르면 돌아옵니다');
    }
  });

  // 창이 뜨기 전에 누른 요청은 Rust 쪽에 남아 있다가 여기서 한 번 꺼낸다.
  // (컴팩트 도구 창은 주인공이 아니므로 꺼내지 않는다 — 메인 창이 가져간다.)
  const isToolWindow = new URLSearchParams(location.search).has('module');
  if (!isToolWindow && window.__TAURI__.core) {
    window.__TAURI__.core.invoke('take_pending_settings')
      .then((pending) => { if (pending) openSheet(); })
      .catch((error) => console.warn('[TIP] pending settings:', error));

    // 저장해 둔 '메뉴 막대에 표시' 값을 앱이 켜질 때 트레이에 반영한다.
    window.__TAURI__.core.invoke('set_tray_visible', { visible: getMenuBarVisible() })
      .catch((error) => console.warn('[TIP] tray visible:', error));

    // v1.33.0 — 모듈별 메뉴 막대 아이콘 7종: 켜 둔 아이콘과 그 메뉴를 Rust 에 밀고,
    // 메뉴에서 오는 신호(복사·열기·타이머·녹음)를 이 창이 처리한다.
    startMenubar({
      toast,
      openSettings: (moduleId) => { openSheet('shortcuts', moduleId || null); },
    });

    // v1.35.0 — 팝오버의 [아이콘 숨기기]를 설정 화면에 바로 반영한다(열려 있을 때만 다시 그린다).
    if (window.__TAURI__.event) {
      window.__TAURI__.event.listen('tip://menubar-icon-hidden', (event) => {
        const module = event && event.payload && event.payload.module;
        if (module) toast(`메뉴 막대에서 '${menubarLabel(module)}' 아이콘을 숨겼습니다`);
        if (sheet && sheetTab === 'menunotch' && sheetRender) sheetRender();
      }).catch(() => {});
    }

    // 노치 아일랜드 사용 여부·마우스 오버·빠른 실행 단축키도 저장값을 Rust 에 밀어 준다(v1.12.0).
    if (getNotchSettings().enabled) {
      window.__TAURI__.core.invoke('set_notch_enabled', { enabled: true })
        .catch((error) => console.warn('[TIP] notch:', error));
    }
    window.__TAURI__.core.invoke('set_notch_hover', { enabled: getNotchSettings().hoverOpen })
      .catch((error) => console.warn('[TIP] notch hover:', error));
    // v1.41.0 — 엣지 독(베젤 물방울) 값도 저장값 그대로 Rust 에 밀어 준다.
    syncEdgeDock();
    window.__TAURI__.core.invoke('set_search_shortcut', { accelerator: getSearchShortcut() })
      .catch((error) => console.warn('[TIP] search shortcut:', error));
    // v1.30.0 — 원형 퀵 런처 단축키도 저장값으로 등록한다(기본 ⌃⇧Space).
    window.__TAURI__.core.invoke('set_radial_shortcut', { accelerator: getRadialShortcut() })
      .catch((error) => {
        console.warn('[TIP] radial shortcut:', error);
        toast('원형 퀵 런처 단축키를 등록하지 못했습니다. 설정 → 메뉴·노치에서 다른 조합으로 바꿔 주세요', 4200);
      });

    // v1.14.0 — 기능별 전역 단축키도 저장값 그대로 등록한다. 실패한 조합은 조용히 알린다.
    syncShortcuts().then((failures) => {
      if (failures.length) {
        toast(`${failures.length}개 단축키를 등록하지 못했습니다. 설정 → 모듈·노치에서 확인해 주세요`, 3600);
      }
    });

    // v1.15.1 — 위험한 시스템 명령은 Rust 도 같은 설정을 들어야 꺼 둔 명령을 거부한다.
    syncSystemCommands();
    // 클립보드 '비밀번호 앱에서 복사한 항목 제외' 같은 값도 Rust 에 밀어 준다(기본 ON).
    applyModuleValues();
  }
}

/* -------------------------------- boot --------------------------------- */

// 퀵바의 ⚙ 버튼이 브라우저에서 연 창은 index.html?settings=1 — 설정 시트부터 연다.
// (Mac 앱은 Tauri 이벤트로 열어 화면 상태를 그대로 둔다. 주소에 남은 파라미터는 지운다.)
const bootParams = new URLSearchParams(location.search);
const wantsSettings = bootParams.get('settings') === '1';
if (wantsSettings) {
  bootParams.delete('settings');
  const rest = bootParams.toString();
  try {
    history.replaceState(null, '', `${location.pathname}${rest ? `?${rest}` : ''}${location.hash}`);
  } catch { /* 주소만 못 바꿔도 시트는 연다 */ }
}

// 컴팩트 창은 index.html?module=<id> 로 열린다 — 그 모듈 화면에서 시작한다.
const deepId = bootParams.get('module');
const deepMod = deepId ? getModule(deepId) : null;
if (deepMod && moduleState(deepMod).enabled) {
  try { history.replaceState(null, '', `#/${deepMod.id}`); } catch { /* 해시만 못 바꿔도 동작에는 지장이 없다 */ }
}

route();
if (wantsSettings) openSheet();
