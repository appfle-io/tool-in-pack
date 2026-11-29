/**
 * TIP · 창 분할 (window-snap, v1.33.0 — Mac 앱 전용, Rectangle 식)
 *
 * 앞에 있는 창을 23가지 자리로 옮긴다 — 반쪽(←→↑↓), 1/3 세 칸(Q·W·E), 2:1·1:2,
 * 1/4 모서리(R·T·F·G), 최대화·가운데(C·V), 모니터 사이 이동(D·B), 크기 10% 조절(=·-),
 * 되돌리기(⌫).
 *
 * · 카드를 누르면 그 자리로 바로 옮긴다. 카드마다 지금 걸린 단축키를 함께 보여 준다.
 * · 단축키는 전용 조합(기본 ⌃⌥) + 키 한 자리이고, [단축키 설정]에서 동작마다 바꾼다.
 * · macOS 의 손쉬운 사용(Accessibility) 권한이 필요하다. 없으면 시스템 설정으로 안내한다.
 *   창을 옮길 뿐 화면 내용은 읽지 않는다.
 */

import { actionsFor } from '../../js/feature-settings.js';
import { snapShortcutLabel } from '../../js/feature-settings.js';
import { SNAP_ACTIONS, SNAP_GROUPS } from '../../js/snap-actions.js';

const ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/></svg>`;

const TAURI = !!(window.__TAURI__ && window.__TAURI__.core);
const C = TAURI ? window.__TAURI__.core : null;

/** 카드 안 미리보기 — 화면 틀 안에 목표 자리를 칠한다. */
function miniMap(action) {
  if (!action.rect) {
    return `<span class="snap-mini snap-mini-glyph" aria-hidden="true">${escapeHtml(action.glyph || '·')}</span>`;
  }
  const [x, y, w, h] = action.rect.map((value) => (value * 100).toFixed(2));
  return `<span class="snap-mini" aria-hidden="true">
      <span class="snap-mini-part" style="left:${x}%;top:${y}%;width:${w}%;height:${h}%"></span>
    </span>`;
}

function card(action) {
  const label = snapShortcutLabel(action.id);
  return `
    <button class="snap-card" type="button" data-preset="${action.id}" aria-label="${escapeHtml(action.label)}">
      ${miniMap(action)}
      <span class="snap-card-text">
        <span class="snap-card-label">${escapeHtml(action.label)}</span>
        <span class="snap-card-key${label ? '' : ' is-off'}">${label ? escapeHtml(label) : '꺼짐'}</span>
      </span>
    </button>`;
}

const module = {
  id: 'window-snap',
  name: '창 분할',
  shortName: '창 분할',
  kind: 'tool',
  category: 'mac',
  version: '1.33.0',
  subtitle: 'Rectangle 식 23가지 창 배치',
  description: '단축키 한 번으로 지금 쓰는 창을 반쪽, 1/3, 모서리, 가운데로 옮기고 모니터 사이로 보냅니다. 손쉬운 사용 권한이 필요합니다.',
  icon: ICON,
  badge: 'Mac',
  macOnly: true,
  defaultEnabled: true,
  defaultPinned: false,

  mount(root, ctx) {
    const controller = new AbortController();
    const { signal } = controller;
    const toast = ctx?.toast || (() => {});

    const groups = SNAP_GROUPS.map((group) => {
      const items = SNAP_ACTIONS.filter((action) => action.group === group.id);
      if (!items.length) return '';
      const hint = group.hint ? `<span class="snap-group-hint">${escapeHtml(group.hint)}</span>` : '';
      return `
        <section class="snap-board-group" aria-label="${escapeHtml(group.label)}">
          <div class="snap-group-head">
            <h3 class="snap-group-title">${escapeHtml(group.label)}</h3>
            ${hint}
          </div>
          <div class="snap-board-row">${items.map(card).join('')}</div>
        </section>`;
    }).join('');

    root.innerHTML = `
      <div class="v16 snap">
        <div class="snap-head">
          <p class="v16-note" id="snap-note">먼저 옮길 창을 클릭해 앞으로 가져온 뒤, 아래 카드를 누르세요.</p>
          <span class="snap-perm" id="snap-perm-state" hidden></span>
        </div>
        <div class="snap-board" id="snap-board">${groups}</div>
        <div class="v16-actions">
          <button class="v16-btn" type="button" id="snap-settings">단축키 설정</button>
          <button class="v16-btn" type="button" id="snap-perm">손쉬운 사용 설정 열기</button>
        </div>
        <div class="v16-status" id="snap-status" hidden></div>
      </div>`;

    const statusEl = root.querySelector('#snap-status');
    const noteEl = root.querySelector('#snap-note');
    const permEl = root.querySelector('#snap-perm-state');

    // 연달아 누르면 앞의 '옮겼습니다' 지우는 타이머가 뒤의 안내까지 지우지 않게 하나만 쓴다.
    let statusTimer = 0;
    function setStatus(text, bad) {
      if (statusTimer) { clearTimeout(statusTimer); statusTimer = 0; }
      statusEl.hidden = !text;
      statusEl.className = `v16-status${bad ? ' bad' : ''}`;
      statusEl.textContent = text || '';
      if (text && !bad) {
        statusTimer = setTimeout(() => { statusTimer = 0; setStatus(''); }, 1800);
      }
    }

    if (!TAURI) {
      noteEl.textContent = '창 분할은 Mac 앱에서만 쓸 수 있습니다. 카드를 눌러도 동작하지 않습니다.';
      permEl.hidden = true;
      root.querySelectorAll('.snap-card').forEach((btn) => { btn.disabled = true; });
      return () => controller.abort();
    }

    async function apply(preset) {
      setStatus('');
      try {
        await C.invoke('snap_active_window', { preset });
        const action = SNAP_ACTIONS.find((item) => item.id === preset);
        setStatus(`${action ? action.label : preset} 자리로 옮겼습니다.`);
      } catch (error) {
        const message = typeof error === 'string' ? error : (error && error.message) || '';
        if (message.includes('[permission]')) {
          setStatus('손쉬운 사용 권한이 필요합니다. 아래 [손쉬운 사용 설정 열기]로 TIP 을 켜 주세요.', true);
        } else {
          setStatus(message || '창을 옮기지 못했습니다.', true);
        }
      }
    }

    root.querySelectorAll('.snap-card').forEach((button) => {
      button.addEventListener('click', () => apply(button.dataset.preset), { signal });
    });

    root.querySelector('#snap-perm').addEventListener('click', () => {
      C.invoke('open_privacy_settings', { kind: 'accessibility' })
        .then(() => toast('시스템 설정의 손쉬운 사용 항목을 열었습니다'))
        .catch(() => toast('시스템 설정을 열지 못했습니다'));
    }, { signal });

    root.querySelector('#snap-settings').addEventListener('click', () => {
      if (ctx?.openSettings) ctx.openSettings('window-snap');
      else toast('설정 → 바로가기 → 창 분할 에서 단축키를 정할 수 있습니다');
    }, { signal });

    // 권한 상태를 미리 알려 준다 — 없으면 카드 위에 한 줄로 안내한다.
    C.invoke('accessibility_trusted').then((trusted) => {
      if (trusted) {
        permEl.hidden = false;
        permEl.textContent = '손쉬운 사용 권한 켜짐';
        permEl.classList.add('is-ok');
        const count = actionsFor('window-snap').filter((action) => snapShortcutLabel(action.key.slice(5))).length;
        noteEl.textContent = `카드를 누르면 앞 창이 그 자리로 갑니다. 지금 ${count}개 동작에 단축키가 걸려 있습니다.`;
      } else {
        permEl.hidden = true;
        setStatus('아직 손쉬운 사용 권한이 없습니다. [손쉬운 사용 설정 열기]로 TIP 을 켜 주세요.', true);
      }
    }).catch(() => {});
    return () => controller.abort();
  },
};

function escapeHtml(text) {
  return String(text ?? '').replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}

export default module;
