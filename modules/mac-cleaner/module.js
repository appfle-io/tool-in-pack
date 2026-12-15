/**
 * TIP · 맥 청소기 (mac-cleaner) — v1.39.0, Mac 앱 전용
 *
 * 네 탭: 캐시·설치파일 → 앱 완전 삭제 → 용량 분석 → 빌드 찌꺼기.
 * 모든 수치와 목록은 Rust(mac/src-tauri/src/cleaner.rs)가 실제 파일 시스템에서 읽는다.
 * 화면은 고른 것만 모아 `cleaner_trash` 로 넘기고, 그 커맨드는 **오직 macOS 휴지통으로만** 옮긴다
 * (영구 삭제 없음). 실행 전 확인은 브라우저 기본 확인창 대신 이 화면 안의 인라인 확인 UI 로 받는다.
 *
 * 안전 표시
 *  · 실행 중인 앱의 캐시, 최근 7일 안에 고친 프로젝트, Xcode 가 쓰는 DerivedData 는 `protected`
 *    로 와서 체크할 수 없다(사유를 줄에 적는다). 시스템·보안 경로는 애초에 목록에 오지 않는다.
 */

import { el } from '../../js/ui.js';
import { josa } from '../../js/josa.js';

const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16"/><path d="M9 7V4.5h6V7"/><path d="M6 7l1 12.5a1.5 1.5 0 0 0 1.5 1.4h7a1.5 1.5 0 0 0 1.5-1.4L18 7"/><path d="M10 11v6M14 11v6"/></svg>';

const TAURI = () => !!(window.__TAURI__ && window.__TAURI__.core);

const TABS = [
  { id: 'caches', label: '캐시·설치파일', area: 'caches' },
  { id: 'apps', label: '앱 완전 삭제', area: 'apps' },
  { id: 'disk', label: '용량 분석', area: 'disk' },
  { id: 'build', label: '빌드 찌꺼기', area: 'build' },
];

const LEADS = {
  caches: '앱 캐시와 로그, 14일 넘게 쓰지 않은 설치파일을 모읍니다. 실행 중인 앱의 캐시는 자동으로 빼 둡니다.',
  apps: '앱을 고르면 ~/Library 곳곳에 남은 설정·캐시·로그까지 한 번에 모읍니다. 앱과 잔여물을 함께 휴지통으로 보냅니다.',
  disk: '홈 폴더에서 용량을 많이 쓰는 폴더를 큰 순서로 보여 줍니다. 폴더를 누르면 안으로 들어가고, 여기서는 아무것도 지우지 않습니다.',
  build: 'Xcode 빌드 캐시와 프로젝트의 node_modules · target · .next · venv 를 모읍니다. 최근 7일 안에 고친 프로젝트는 기본으로 빼 둡니다.',
};

const EMPTY = {
  caches: '지울 만한 캐시나 오래된 설치파일이 없습니다.',
  apps: '응용 프로그램 폴더에서 앱을 찾지 못했습니다.',
  disk: '이 폴더가 비어 있습니다.',
  build: '빌드 찌꺼기가 없습니다.',
};

const COUNT_WORD = { caches: '곳', apps: '개', disk: '항목', build: '곳' };

/* ------------------------------- 작은 도우미 ------------------------------- */

function fmt(bytes) {
  const value = Number(bytes) || 0;
  if (value <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let size = value;
  let index = 0;
  while (size >= 1000 && index < units.length - 1) {
    size /= 1000;
    index += 1;
  }
  return `${index === 0 ? Math.round(size) : size >= 10 ? size.toFixed(0) : size.toFixed(1)} ${units[index]}`;
}

function dayText(seconds) {
  if (!seconds) return '';
  const date = new Date(seconds * 1000);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  if (date.getFullYear() === now.getFullYear()) {
    return `${date.getMonth() + 1}월 ${date.getDate()}일`;
  }
  return `${date.getFullYear()}. ${date.getMonth() + 1}. ${date.getDate()}.`;
}

function itemBytes(item) {
  return (Number(item.bytes) || 0) + (item.children || []).reduce((sum, child) => sum + (Number(child.bytes) || 0), 0);
}

function selectable(item) {
  return item.trashable === true && item.protected !== true;
}

function blank(area) {
  return {
    area,
    status: 'idle',
    data: null,
    selected: new Set(),
    expanded: new Set(),
    error: '',
    note: '',
    confirming: false,
    busy: false,
    diskPath: null,
    home: null,
  };
}

const module = {
  id: 'mac-cleaner',
  name: '맥 청소기',
  shortName: '맥 청소기',
  kind: 'tool',
  category: 'mac',
  version: '1.39.0',
  width: 'work',
  macOnly: true,
  badge: 'Mac',
  subtitle: '캐시, 잔여물, 용량, 빌드 찌꺼기 한 번에',
  description: '앱 캐시와 오래된 설치파일, 앱을 지울 때 남는 설정과 캐시 잔여물, 홈 폴더에서 큰 폴더, Xcode와 프로젝트의 빌드 찌꺼기를 찾아 보여 줍니다. 지우는 일은 언제나 macOS 휴지통으로 옮기는 것뿐이고, 실행 중인 앱과 최근에 고친 프로젝트, 시스템과 보안 폴더는 건드리지 않습니다.',
  icon: ICON,
  defaultEnabled: true,
  defaultPinned: false,

  mount(root, ctx) {
    const controller = new AbortController();
    const { signal } = controller;
    const toast = ctx?.toast || (() => {});
    const invoke = TAURI() ? window.__TAURI__.core.invoke : null;

    /* 진단 P1-1 — 웹(PWA)에는 읽을 파일 시스템이 없다.
       탭·'다시 읽기'·선택/휴지통 버튼과 빈 요약 박스를 만들지 않고, 안내 한 장만 둔다. */
    if (!invoke) {
      root.innerHTML = `
        <div class="mc">
          <div class="mc-web-card">
            <span class="mc-web-icon" aria-hidden="true">${ICON}</span>
            <p class="mc-web-title">맥 청소기는 Mac 앱에서 쓸 수 있습니다</p>
            <p class="mc-web-body">캐시·설치파일, 앱 완전 삭제, 용량 분석, 빌드 찌꺼기는 Mac 의 파일 시스템을 직접 읽습니다. 웹(PWA)에서는 읽을 수 없어 목록을 보여 주지 않습니다.</p>
            <p class="mc-web-hint">Mac 앱에서 열면 이 화면이 실제 목록으로 바뀝니다. 옮긴 항목은 macOS 휴지통으로만 갑니다.</p>
          </div>
        </div>`;
      return () => {
        controller.abort();
      };
    }

    const state = {
      active: 'caches',
      caches: blank('caches'),
      apps: blank('apps'),
      disk: blank('disk'),
      build: blank('build'),
    };
    const requested = ctx?.intent?.tab;
    if (TABS.some((tab) => tab.id === requested)) state.active = requested;

    root.innerHTML = `
      <div class="mc">
        <div class="mc-head">
          <div class="mc-head-text">
            <p class="mc-lead" id="mc-lead">${LEADS[state.active]}</p>
          </div>
          <div class="mc-head-side">
            <button class="mc-btn mc-refresh" type="button" id="mc-refresh">
              <span class="mc-refresh-icon" aria-hidden="true"></span>다시 읽기
            </button>
          </div>
        </div>

        <div class="tip-tabs mc-tabs" role="tablist" aria-label="청소 종류" id="mc-tabs">
          ${TABS.map((tab) => `<button class="tip-tab mc-tab" type="button" role="tab" id="mc-tab-${tab.id}" data-tab="${tab.id}" aria-selected="${tab.id === state.active}" aria-controls="mc-p-${tab.id}" tabindex="${tab.id === state.active ? '0' : '-1'}">${tab.label}</button>`).join('')}
        </div>

        ${TABS.map((tab) => `
          <section class="mc-panel" id="mc-p-${tab.id}" role="tabpanel" aria-labelledby="mc-tab-${tab.id}" ${tab.id === state.active ? '' : 'hidden'}>
            <div class="mc-summary" id="mc-sum-${tab.id}"></div>
            <div class="mc-tools" id="mc-tools-${tab.id}"></div>
            <div class="mc-list" id="mc-list-${tab.id}"></div>
            <p class="mc-note" id="mc-note-${tab.id}"></p>
            <div class="mc-action" id="mc-act-${tab.id}"></div>
          </section>`).join('')}
      </div>`;

    const $ = (selector) => root.querySelector(selector);
    const tabsEl = $('#mc-tabs');

    /* ------------------------------ 탭 ------------------------------ */

    function activate(id, { focus = false } = {}) {
      if (!state[id]) return;
      state.active = id;
      TABS.forEach((tab) => {
        const button = $(`#mc-tab-${tab.id}`);
        const panel = $(`#mc-p-${tab.id}`);
        const on = tab.id === id;
        button.setAttribute('aria-selected', String(on));
        button.tabIndex = on ? 0 : -1;
        panel.hidden = !on;
      });
      $('#mc-lead').textContent = LEADS[id];
      if (focus) $(`#mc-tab-${id}`).focus();
      const current = state[id];
      if (current.status === 'idle') scan(id);
      else renderPanel(id);
    }

    tabsEl.addEventListener('click', (event) => {
      const button = event.target.closest('.mc-tab');
      if (!button) return;
      activate(button.dataset.tab);
    }, { signal });

    tabsEl.addEventListener('keydown', (event) => {
      const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
      if (!keys.includes(event.key)) return;
      event.preventDefault();
      const index = TABS.findIndex((tab) => tab.id === state.active);
      let next = index;
      if (event.key === 'ArrowLeft') next = (index - 1 + TABS.length) % TABS.length;
      if (event.key === 'ArrowRight') next = (index + 1) % TABS.length;
      if (event.key === 'Home') next = 0;
      if (event.key === 'End') next = TABS.length - 1;
      activate(TABS[next].id, { focus: true });
    }, { signal });

    $('#mc-refresh').addEventListener('click', () => {
      scan(state.active, { force: true });
    }, { signal });

    /* ------------------------------ 검사 ------------------------------ */

    async function scan(id, { force = false } = {}) {
      const tab = state[id];
      if (!tab) return;
      if (tab.status === 'loading') return;
      if (!invoke) return;
      if (!force && tab.status === 'ready') return;
      tab.status = 'loading';
      tab.error = '';
      tab.note = '';
      tab.confirming = false;
      renderPanel(id);

      try {
        const args = { area: tab.area };
        if (id === 'disk' && tab.diskPath) args.path = tab.diskPath;
        const data = await invoke('cleaner_scan', args);
        if (!data) throw new Error('검사 결과가 비어 있습니다');
        tab.data = data;
        tab.status = 'ready';
        tab.selected.clear();
        tab.expanded.clear();
        if (id === 'disk') {
          tab.diskPath = data.root;
          if (!tab.home) tab.home = data.root;
        }
      } catch (error) {
        tab.status = 'error';
        tab.error = String(error?.message || error || '검사하지 못했습니다');
      }
      renderPanel(id);
    }

    /* ------------------------------ 선택 ------------------------------ */

    function itemMap(id) {
      const map = new Map();
      const items = state[id].data?.items || [];
      const walk = (item) => {
        map.set(item.path, item);
        (item.children || []).forEach(walk);
      };
      items.forEach(walk);
      return map;
    }

    function selectedBytes(id) {
      const map = itemMap(id);
      let total = 0;
      state[id].selected.forEach((path) => {
        const item = map.get(path);
        if (item && selectable(item)) total += Number(item.bytes) || 0;
      });
      return total;
    }

    function toggle(id, item, on) {
      const tab = state[id];
      if (on) {
        if (selectable(item)) tab.selected.add(item.path);
        (item.children || []).forEach((child) => {
          if (selectable(child)) tab.selected.add(child.path);
        });
      } else {
        tab.selected.delete(item.path);
        (item.children || []).forEach((child) => tab.selected.delete(child.path));
      }
      tab.confirming = false;
      syncChecks(id);
      renderSummary(id);
      renderTools(id);
      renderAction(id);
    }

    /** 체크 상자를 상태에 맞춘다 — 앱을 고를 때 잔여물까지 한 번에 칠해진다. */
    function syncChecks(id) {
      const tab = state[id];
      const map = itemMap(id);
      const rows = $(`#mc-list-${id}`).querySelectorAll('.mc-row');
      rows.forEach((row) => {
        const on = tab.selected.has(row.dataset.path);
        row.classList.toggle('is-on', on);
        const check = row.querySelector('.mc-check');
        if (check && !check.disabled) check.checked = on;
        const item = map.get(row.dataset.path);
        if (check && item && item.children?.length) {
          const some = item.children.some((child) => tab.selected.has(child.path));
          check.indeterminate = some && !on;
        }
      });
    }

    function selectAll(id) {
      const tab = state[id];
      (tab.data?.items || []).forEach((item) => {
        if (selectable(item)) tab.selected.add(item.path);
        (item.children || []).forEach((child) => {
          if (selectable(child)) tab.selected.add(child.path);
        });
      });
      tab.confirming = false;
      renderPanel(id);
    }

    function selectNone(id) {
      const tab = state[id];
      tab.selected.clear();
      tab.confirming = false;
      renderPanel(id);
    }

    /* ------------------------------ 그리기 ------------------------------ */

    function renderPanel(id) {
      const tab = state[id];
      renderSummary(id);
      renderTools(id);
      renderList(id);
      renderNote(id);
      renderAction(id);
      if (!tab) return;
    }

    function renderSummary(id) {
      const tab = state[id];
      const host = $(`#mc-sum-${id}`);
      host.innerHTML = '';
      if (tab.status !== 'ready' || !tab.data) {
        if (tab.status === 'loading') {
          host.append(el('span', { class: 'mc-sum-line', text: '읽는 중…' }));
        }
        return;
      }
      const data = tab.data;
      if (id === 'disk') {
        const total = (data.items || []).reduce((sum, item) => sum + itemBytes(item), 0);
        host.append(el('div', { class: 'mc-sum-main' }, [
          el('b', { text: fmt(total) }),
          el('span', { text: '이 폴더 바로 아래' }),
        ]));
        if (data.root) host.append(el('div', { class: 'mc-sum-side', text: shortPath(data.root) }));
        return;
      }
      const count = (data.items || []).length;
      const chosen = tab.selected.size;
      host.append(el('div', { class: 'mc-sum-main' }, [
        el('b', { text: fmt(data.bytes) }),
        el('span', { text: `${count}${COUNT_WORD[id]} · 고를 수 있는 것 ${fmt(data.selectableBytes)}` }),
      ]));
      host.append(el('div', { class: `mc-sum-side${chosen ? ' is-on' : ''}` }, chosen
        ? [el('b', { text: `${chosen}${COUNT_WORD[id]} 선택` }), el('span', { text: fmt(selectedBytes(id)) })]
        : [el('span', { text: data.protectedBytes > 0 ? `${fmt(data.protectedBytes)} 보호 중` : '고른 것 없음' })]));
    }

    function renderTools(id) {
      const tab = state[id];
      const host = $(`#mc-tools-${id}`);
      host.innerHTML = '';
      if (id === 'disk') {
        if (tab.status === 'ready' && tab.data) {
          const atHome = tab.home && tab.data.root === tab.home;
          const upBtn = el('button', { class: 'mc-btn', type: 'button', id: `mc-up-${id}`, text: '위 폴더로' });
          upBtn.disabled = atHome;
          upBtn.addEventListener('click', () => {
            const parts = String(tab.data.root).split('/').filter(Boolean);
            parts.pop();
            const parent = `/${parts.join('/')}` || '/';
            if (!tab.home || !parent.startsWith(tab.home)) return;
            tab.diskPath = parent === tab.home || parent === '/' ? null : parent;
            tab.status = 'idle';
            scan(id, { force: true });
          });
          host.append(el('div', { class: 'mc-crumbs' }, [upBtn, el('span', { class: 'mc-crumb-path', text: shortPath(tab.data.root) })]));
        }
        return;
      }
      if (tab.status !== 'ready') return;
      const all = el('button', { class: 'mc-btn', type: 'button', text: '모두 선택' });
      const none = el('button', { class: 'mc-btn', type: 'button', text: '선택 해제' });
      none.disabled = tab.selected.size === 0;
      all.addEventListener('click', () => selectAll(id));
      none.addEventListener('click', () => selectNone(id));
      host.append(el('div', { class: 'mc-tool-row' }, [all, none]));
      host.append(el('p', {
        class: 'mc-tool-hint',
        text: '실행 중인 앱의 캐시와 최근에 고친 프로젝트는 체크할 수 없습니다. 보호된 항목에는 사유가 적혀 있습니다.',
      }));
    }

    function renderList(id) {
      const tab = state[id];
      const host = $(`#mc-list-${id}`);
      host.innerHTML = '';

      if (tab.status === 'loading') {
        const loading = el('div', { class: 'mc-loading', role: 'status' }, [
          el('span', { class: 'mc-spinner', 'aria-hidden': 'true' }),
          el('span', { text: id === 'disk' ? '폴더 크기를 재는 중입니다. 폴더가 크면 조금 걸립니다.' : '읽는 중입니다.' }),
        ]);
        host.append(loading);
        return;
      }
      if (tab.status === 'error') {
        host.append(el('p', { class: 'mc-empty', text: tab.error || '검사하지 못했습니다' }));
        return;
      }
      if (tab.status !== 'ready' || !tab.data) return;

      const items = tab.data.items || [];
      if (!items.length) {
        host.append(el('p', { class: 'mc-empty', text: EMPTY[id] }));
        return;
      }

      if (id === 'disk') {
        const total = items.reduce((sum, item) => sum + itemBytes(item), 0) || 1;
        const bars = el('div', { class: 'mc-bars', role: 'list' });
        items.forEach((item) => bars.append(barRow(id, tab, item, total)));
        host.append(bars);
        if (tab.data.truncated) host.append(el('p', { class: 'mc-hint', text: `목록이 많아 ${items.length}개까지만 보여 줍니다.` }));
        return;
      }

      const groups = new Map();
      items.forEach((item) => {
        const name = item.group || '기타';
        if (!groups.has(name)) groups.set(name, []);
        groups.get(name).push(item);
      });
      groups.forEach((groupItems, name) => {
        const sum = groupItems.reduce((total, item) => total + itemBytes(item), 0);
        const section = el('section', { class: 'mc-group', 'aria-label': name });
        section.append(el('div', { class: 'mc-group-head' }, [
          el('h3', { class: 'mc-group-title', text: name }),
          el('span', { class: 'mc-group-sum', text: `${groupItems.length}${COUNT_WORD[id]} · ${fmt(sum)}` }),
        ]));
        groupItems.forEach((item) => section.append(itemBlock(id, tab, item)));
        host.append(section);
      });
      if (tab.data.truncated) host.append(el('p', { class: 'mc-hint', text: `목록이 많아 ${items.length}개까지만 보여 줍니다.` }));
    }

    function barRow(id, tab, item, total) {
      const percent = Math.max(1.5, Math.min(100, (itemBytes(item) / total) * 100));
      const button = el('button', { class: 'mc-bar-row', type: 'button', role: 'listitem', 'aria-label': `${item.name} ${fmt(itemBytes(item))}, 폴더 열기` });
      button.append(el('span', { class: 'mc-bar-name', text: item.name, title: item.path }));
      button.append(el('span', { class: 'mc-bar-track', 'aria-hidden': 'true' }, el('span', { class: 'mc-bar-fill', style: `width:${percent.toFixed(1)}%` })));
      button.append(el('span', { class: 'mc-bar-size', text: fmt(itemBytes(item)) }));
      button.addEventListener('click', () => {
        if (item.kind !== 'folder') {
          toast(`${item.name}${josa(item.name, 'eun')} 파일입니다. 폴더만 들어갈 수 있습니다.`);
          return;
        }
        tab.diskPath = item.path;
        tab.status = 'idle';
        scan(id, { force: true });
      });
      return button;
    }

    function metaText(id, item) {
      const bits = [];
      if (item.protected && item.protectReason) bits.push(item.protectReason);
      else if (item.detail) bits.push(item.detail);
      if (item.files) bits.push(`${item.files}개 파일`);
      if (item.modified) bits.push(dayText(item.modified));
      return bits.filter(Boolean).join(' · ');
    }

    function itemBlock(id, tab, item, child = false) {
      const wrap = el('div', { class: `mc-item${child ? ' is-child' : ''}`, 'data-item': item.path });
      const selectableItem = selectable(item);
      const checked = tab.selected.has(item.path);
      const row = el('div', {
        class: `mc-row${item.protected ? ' is-protected' : ''}${checked ? ' is-on' : ''}`,
        'data-path': item.path,
      });

      const inputId = `mc-c-${Math.random().toString(36).slice(2, 9)}`;
      const check = el('input', {
        class: 'mc-check',
        type: 'checkbox',
        id: inputId,
        'aria-label': `${item.name}${id === 'apps' && !child ? ' 앱과 잔여물' : ''} 선택`,
      });
      check.checked = checked;
      check.disabled = !selectableItem;
      check.addEventListener('change', () => toggle(id, item, check.checked));
      row.append(check);

      const main = el('div', { class: 'mc-main' });
      const nameLine = el('div', { class: 'mc-name-line' });
      nameLine.append(el('label', { class: 'mc-name', for: inputId, text: item.name, title: item.path }));
      if (item.protected) nameLine.append(badge('보호'));
      main.append(nameLine);

      const meta = metaText(id, item);
      if (meta) main.append(el('span', { class: 'mc-meta', text: meta }));

      let kids = null;
      if (item.children && item.children.length) {
        row.classList.add('has-more');
        const expanded = tab.expanded.has(item.path);
        const childSum = item.children.reduce((sum, entry) => sum + (Number(entry.bytes) || 0), 0);
        const more = el('button', {
          class: 'mc-more',
          type: 'button',
          'aria-expanded': String(expanded),
          'aria-label': `${item.name} 잔여물 ${item.children.length}곳 ${expanded ? '접기' : '보기'}`,
        });
        const arrow = el('span', { class: 'mc-more-arrow', 'aria-hidden': 'true', text: expanded ? '▾' : '▸' });
        more.append(arrow, `잔여물 ${item.children.length}곳 · ${fmt(childSum)}`);
        kids = el('div', { class: 'mc-children', hidden: !expanded });
        item.children.forEach((entry) => kids.append(itemBlock(id, tab, entry, true)));
        more.addEventListener('click', () => {
          if (tab.expanded.has(item.path)) tab.expanded.delete(item.path);
          else tab.expanded.add(item.path);
          const now = tab.expanded.has(item.path);
          more.setAttribute('aria-expanded', String(now));
          more.setAttribute('aria-label', `${item.name} 잔여물 ${item.children.length}곳 ${now ? '접기' : '보기'}`);
          arrow.textContent = now ? '▾' : '▸';
          kids.hidden = !now;
        });
        main.append(more);
      }

      row.append(main);
      row.append(el('span', { class: 'mc-size', text: fmt(item.bytes) }));
      wrap.append(row);
      if (kids) wrap.append(kids);
      return wrap;
    }

    function badge(text) {
      return el('span', { class: 'mc-badge', text });
    }

    function renderNote(id) {
      const tab = state[id];
      const host = $(`#mc-note-${id}`);
      host.innerHTML = '';
      const bits = [];
      if (tab.note) bits.push(tab.note);
      if (tab.error) bits.push(tab.error);
      if (tab.status === 'ready' && tab.data) {
        const warnings = tab.data.warnings || [];
        warnings.slice(0, 2).forEach((text) => bits.push(text));
        if (tab.data.running?.length) bits.push(`실행 중: ${tab.data.running.join(', ')}`);
        if (id !== 'disk') bits.push('옮긴 항목은 macOS 휴지통에 있습니다. Finder 에서 휴지통을 비워야 용량이 돌아옵니다.');
        if (id === 'disk') bits.push('용량 분석은 보기만 합니다. 파일은 지우지 않습니다.');
      }
      if (!bits.length) { host.hidden = true; return; }
      host.hidden = false;
      host.textContent = bits.join(' · ');
      host.classList.toggle('is-error', Boolean(tab.error));
    }

    function renderAction(id) {
      const tab = state[id];
      const host = $(`#mc-act-${id}`);
      host.innerHTML = '';
      if (id === 'disk') return;

      if (tab.confirming) {
        const count = tab.selected.size;
        const box = el('div', { class: 'mc-confirm', role: 'group', 'aria-label': '휴지통으로 옮기기 확인' });
        box.append(el('p', { class: 'mc-confirm-text', html: `<b>${count}${COUNT_WORD[id]} · ${fmt(selectedBytes(id))}</b>를 macOS 휴지통으로 옮깁니다. TIP 은 영구 삭제하지 않으며, Finder 에서 휴지통을 비워야 용량이 돌아옵니다.` }));
        const cancel = el('button', { class: 'mc-btn', type: 'button', text: '취소' });
        const ok = el('button', { class: 'mc-btn danger', type: 'button', text: '휴지통으로 옮기기' });
        cancel.addEventListener('click', () => {
          tab.confirming = false;
          renderAction(id);
        });
        ok.addEventListener('click', () => {
          if (tab.busy) return;
          runTrash(id);
        });
        box.addEventListener('keydown', (event) => {
          if (event.key === 'Escape') {
            event.stopPropagation();
            tab.confirming = false;
            renderAction(id);
          }
        });
        box.append(el('div', { class: 'mc-confirm-btns' }, [cancel, ok]));
        host.append(box);
        // Enter 한 번에 지워지지 않게 취소에 초점을 둔다.
        cancel.focus({ preventScroll: true });
        return;
      }

      const count = tab.selected.size;
      const bar = el('div', { class: 'mc-action-bar' });
      bar.append(el('span', { class: 'mc-action-sum', text: count ? `선택한 ${count}${COUNT_WORD[id]} · ${fmt(selectedBytes(id))}` : '고른 것이 없습니다' }));
      const clear = el('button', { class: 'mc-btn', type: 'button', text: '선택 해제' });
      clear.disabled = count === 0;
      clear.addEventListener('click', () => selectNone(id));
      const go = el('button', { class: 'mc-btn primary', type: 'button', text: tab.busy ? '옮기는 중…' : '휴지통으로 옮기기' });
      go.disabled = count === 0 || tab.busy;
      go.addEventListener('click', () => {
        tab.confirming = true;
        renderAction(id);
      });
      bar.append(el('div', { class: 'mc-action-btns' }, [clear, go]));
      host.append(bar);
    }

    /* ------------------------------ 실행 ------------------------------ */

    function removePaths(tab, moved) {
      const items = tab.data?.items || [];
      const keep = [];
      items.forEach((item) => {
        if (moved.has(item.path)) return;
        item.children = (item.children || []).filter((child) => !moved.has(child.path));
        // 앱 줄의 '잔여물 N곳' 설명도 남은 것에 맞춘다.
        if (item.kind === 'app') item.detail = String(item.detail || '').replace(/ ?·? ?잔여물.*$/, '');
        keep.push(item);
      });
      tab.data.items = keep;
      tab.data.bytes = keep.reduce((sum, item) => sum + itemBytes(item), 0);
      tab.data.selectableBytes = keep.reduce((sum, item) => {
        let total = selectable(item) ? Number(item.bytes) || 0 : 0;
        (item.children || []).forEach((child) => {
          if (selectable(child)) total += Number(child.bytes) || 0;
        });
        return sum + total;
      }, 0);
      tab.data.protectedBytes = keep.reduce((sum, item) => {
        let total = item.protected ? Number(item.bytes) || 0 : 0;
        (item.children || []).forEach((child) => {
          if (child.protected) total += Number(child.bytes) || 0;
        });
        return sum + total;
      }, 0);
    }

    async function runTrash(id) {
      const tab = state[id];
      if (!invoke || tab.busy) return;
      const paths = [...tab.selected];
      if (!paths.length) return;
      tab.busy = true;
      tab.error = '';
      renderAction(id);
      try {
        const outcome = await invoke('cleaner_trash', { paths });
        const movedList = outcome?.moved || [];
        const moved = new Set(movedList);
        const bytes = selectedBytes(id);
        if (moved.size) {
          removePaths(tab, moved);
          toast(`${moved.size}${COUNT_WORD[id]}을 휴지통으로 옮겼습니다 (${fmt(bytes)})`);
          tab.note = `이번에 ${moved.size}${COUNT_WORD[id]} ${fmt(bytes)}를 휴지통으로 옮겼습니다.`;
        }
        const problems = [...(outcome?.blocked || []), ...(outcome?.failed || [])];
        if (problems.length) {
          const first = problems[0];
          tab.error = `${problems.length}곳을 옮기지 못했습니다: ${first.reason}`;
        } else if (!moved.size) {
          tab.error = '옮긴 항목이 없습니다. 목록을 다시 읽어 보세요.';
        }
      } catch (error) {
        tab.error = String(error?.message || error || '휴지통으로 옮기지 못했습니다');
      } finally {
        tab.busy = false;
        tab.confirming = false;
        tab.selected.clear();
        renderPanel(id);
      }
    }

    function shortPath(path) {
      const text = String(path || '');
      if (state.disk.home && text === state.disk.home) return '홈 폴더';
      if (state.disk.home && text.startsWith(`${state.disk.home}/`)) {
        return `홈/${text.slice(state.disk.home.length + 1)}`;
      }
      return text;
    }

    /* ------------------------------ 시작 ------------------------------ */

    activate(state.active);

    return () => {
      controller.abort();
    };
  },
};

export default module;
