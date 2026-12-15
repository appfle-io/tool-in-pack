/* Small DOM/UI helpers shared by the shell and the modules. */

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

let toastTimer = null;

/** v1.37.0 — 원리·제한 설명을 ⓘ 로 접는다(화면에는 한 줄만). 모듈 HTML 문자열에 그대로 넣는다.
 *   화면 글자를 줄이되 설명은 잃지 않도록, 마우스를 올리거나 초점을 주면 툴팁이 열린다. */
export function infoTip(text) {
  const value = escapeHtml(text);
  return `<span class="info-tip" tabindex="0" role="img" aria-label="${value}" data-tip="${value}">i</span>`;
}

/* 가로로 넘치는 줄(분류 필터·탭·옵션 줄)에 스크롤 단서를 붙인다 — 진단 P0-2.
 *   끝에 닿기 전에는 그쪽 가장자리를 흐리게(mask) 해 '더 있다'를 보이고,
 *   active 탭은 화면 안으로 당겨 온다. 요소마다 한 번만 감시를 걸고 위치만 다시 잰다. */
const hscrollWatchers = new WeakSet();

export function hscrollHint(node, { activeSelector = '' } = {}) {
  if (!node) return;
  node.setAttribute('data-hscroll', '');
  const sync = () => {
    const max = node.scrollWidth - node.clientWidth;
    const more = max > 2;
    node.classList.toggle('is-more-start', more && node.scrollLeft > 2);
    node.classList.toggle('is-more-end', more && node.scrollLeft < max - 2);
  };
  sync();
  if (activeSelector) {
    const active = node.querySelector(activeSelector);
    if (active && node.scrollWidth > node.clientWidth + 2) {
      const box = active.getBoundingClientRect();
      const frame = node.getBoundingClientRect();
      if (box.right > frame.right - 8 || box.left < frame.left + 8) {
        node.scrollLeft += box.left - frame.left - (frame.width - box.width) / 2;
      }
    }
    sync();
  }
  if (hscrollWatchers.has(node)) return;
  hscrollWatchers.add(node);
  node.addEventListener('scroll', sync, { passive: true });
  window.addEventListener('resize', sync);
  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(sync);
    ro.observe(node);
  }
  if (typeof MutationObserver === 'function') {
    new MutationObserver(sync).observe(node, { childList: true });
  }
  requestAnimationFrame(sync);
}

export function toast(message, ms = 2600) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** i;
  return `${value >= 10 || i === 0 ? Math.round(value) : value.toFixed(1)} ${units[i]}`;
}

export function el(tag, props = {}, ...childArgs) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === 'class') node.className = value;
    else if (key === 'html') node.innerHTML = value;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on') && typeof value === 'function') {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (value !== null && value !== undefined && value !== false) {
      node.setAttribute(key, value === true ? '' : String(value));
    }
  }
  const children = childArgs.length === 1 ? [].concat(childArgs[0]) : childArgs;
  for (const child of children.flat(2)) {
    if (child == null) continue;
    node.append(child.nodeType ? child : document.createTextNode(String(child)));
  }
  return node;
}

/**
 * 인앱 2단계 확인 — 삭제처럼 되돌릴 수 없는 일을 묻는다. (v1.15.3)
 *
 * macOS Tauri 의 WKWebView 는 window.confirm() 을 띄우지 않고 곧바로 false 를 돌려준다.
 * 그래서 스티커 삭제·스니펫 삭제·파일 이름 변경이 늘 취소되던 것을, 우리가 그리는 확인창으로 바꿨다.
 *   const ok = await confirmDialog({ title: '스티커 지우기', message: '...', okText: '지우기' });
 * 취소가 기본 초점이라 Enter 만 눌러 지워지지 않고, Esc 로도 닫힌다.
 */
export function confirmDialog({ title = '확인', message = '', okText = '지우기', cancelText = '취소', danger = true } = {}) {
  return new Promise((resolve) => {
    const overlay = el('div', { class: 'confirm-overlay' });
    const okBtn = el('button', {
      class: `confirm-ok${danger ? ' is-danger' : ''}`,
      type: 'button',
      text: okText,
    });
    const cancelBtn = el('button', { class: 'confirm-cancel', type: 'button', text: cancelText });
    const dialog = el('div', {
      class: 'confirm-dialog',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': title,
    }, [
      el('h2', { class: 'confirm-title', text: title }),
      message ? el('p', { class: 'confirm-message', text: message }) : null,
      el('div', { class: 'confirm-actions' }, [cancelBtn, okBtn]),
    ]);
    overlay.append(dialog);

    const close = (value) => {
      document.removeEventListener('keydown', onKey, true);
      overlay.remove();
      resolve(value);
    };
    function onKey(event) {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(false); }
      if (event.key === 'Enter' && document.activeElement === okBtn) { event.preventDefault(); close(true); }
    }

    okBtn.addEventListener('click', () => close(true));
    cancelBtn.addEventListener('click', () => close(false));
    overlay.addEventListener('click', (event) => { if (event.target === overlay) close(false); });
    document.addEventListener('keydown', onKey, true);
    document.body.append(overlay);
    cancelBtn.focus({ preventScroll: true });
  });
}

export const icons = {
  sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
  pin: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M14.5 2.5a1 1 0 0 1 .9 1.5l-1.6 3.2 3 3a1 1 0 0 1-.4 1.7l-3.4.9-4.4 4.4.5 2.6a1 1 0 0 1-1.7.9l-4.8-4.8a1 1 0 0 1 .9-1.7l2.6.5 4.4-4.4.9-3.4a1 1 0 0 1 1.7-.4l3 3 3.2-1.6a1 1 0 0 1 1-.1z"/></svg>',
  /* v1.15.4 — 고정하지 않은 카드는 선 아이콘. 고정된 것(채움)과 모양부터 달라 바로 보인다. */
  pinOutline: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 2.5a1 1 0 0 1 .9 1.5l-1.6 3.2 3 3a1 1 0 0 1-.4 1.7l-3.4.9-4.4 4.4.5 2.6a1 1 0 0 1-1.7.9l-4.8-4.8a1 1 0 0 1 .9-1.7l2.6.5 4.4-4.4.9-3.4a1 1 0 0 1 1.7-.4l3 3 3.2-1.6a1 1 0 0 1 1-.1z"/></svg>',
  doc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7z"/><path d="M14 3v4h4"/><path d="M9 12h6M9 16h6M9 8h2"/></svg>',
  upload: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V4"/><path d="M7 9l5-5 5 5"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  left: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 5l-7 7 7 7"/></svg>',
  right: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 5l7 7-7 7"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  minus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M5 12h14"/></svg>',
  fit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  swap: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h14.5"/><path d="M15.5 5.5 19 9l-3.5 3.5"/><path d="M20 15H5.5"/><path d="M8.5 11.5 5 15l3.5 3.5"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  grip: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.5"/><circle cx="15" cy="6" r="1.5"/><circle cx="9" cy="12" r="1.5"/><circle cx="15" cy="12" r="1.5"/><circle cx="9" cy="18" r="1.5"/><circle cx="15" cy="18" r="1.5"/></svg>',
  // v1.28.0 — 홈 상단 검색과 분류 접기 표시
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>',
  chevron: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>',
  /* v1.40.0 — 글리프 문자(↶ ↷ ↺ ↻ ⇄ ⇅ ⚠ ✕ ℹ)를 걷어 내고 여기 한 벌로 모은다.
     16px · stroke 1.8 · 둥근 끝 — 앱의 다른 아이콘과 같은 규격이다. */
  undo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 7H15a4.5 4.5 0 1 1 0 9H8"/><path d="M12 4.5 9 7l3 2.5"/></svg>',
  redo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 7H9a4.5 4.5 0 1 0 0 9h7"/><path d="M12 4.5 15 7l-3 2.5"/></svg>',
  rotateLeft: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 5.5v4.6h4.6"/><path d="M4.9 13.8a7.6 7.6 0 1 0 1.6-6.3l-2 2.6"/></svg>',
  rotateRight: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M19.5 5.5v4.6h-4.6"/><path d="M19.1 13.8a7.6 7.6 0 1 1-1.6-6.3l2 2.6"/></svg>',
  flipH: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5v17"/><path d="M9.5 7 4.5 12l5 5z"/><path d="M14.5 7 19.5 12l-5 5z"/></svg>',
  flipV: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 12h17"/><path d="M7 9.5 12 4.5l5 5z"/><path d="M7 14.5 12 19.5l5-5z"/></svg>',
  refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M19.6 12a7.6 7.6 0 1 1-2.2-5.3"/><path d="M19.6 4.5v4.6H15"/></svg>',
  warn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10.3 4.6a2 2 0 0 1 3.4 0l7 12a2 2 0 0 1-1.7 3H5a2 2 0 0 1-1.7-3z"/><path d="M12 9.5V14M12 17v.01"/></svg>',
  info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.2M12 7.8v.01"/></svg>',
};

/** 상태 안내 아이콘 — 경고·오류·정보를 글리프 문자 대신 같은 SVG 벌로 그린다(공지 박스 공통). */
export function statusIcon(kind) {
  const key = kind === 'warn' ? 'warn' : kind === 'bad' ? 'close' : 'info';
  return `<span class="n-icon" aria-hidden="true">${icons[key]}</span>`;
}
