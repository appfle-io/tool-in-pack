/* TIP · 창 분할 기본 배치 23종 (v1.33.0)
 *
 * 모듈 화면(modules/window-snap), 환경설정(js/app.js), 단축키 저장소(js/feature-settings.js)가
 * 같은 표를 본다. Rust(mac/src-tauri/src/snapgeom.rs LAYOUTS)와 이름·개수가 같아야 한다.
 *
 *   rect  — 카드에 그리는 미리보기 (0~1 비율, 왼쪽 위 원점)
 *   code  — KeyboardEvent.code (기본 단축키)
 *   key   — 사람이 읽는 키 이름
 */

export const SNAP_GROUPS = [
  { id: 'halves', label: '2분할', hint: '화면 반쪽' },
  { id: 'thirds', label: '3분할', hint: '화면 1/3씩' },
  { id: 'two-one', label: '2:1 분할', hint: '넓은 쪽 + 좁은 쪽' },
  { id: 'one-two', label: '1:2 분할', hint: '좁은 쪽 + 넓은 쪽' },
  { id: 'corners', label: '4분할 모서리', hint: '화면 1/4' },
  { id: 'size', label: '최대화 · 가운데', hint: '' },
  { id: 'monitor', label: '모니터', hint: '화면 사이 이동' },
  { id: 'tune', label: '크기 · 되돌리기', hint: '' },
];

export const SNAP_ACTIONS = [
  { id: 'left', label: '왼쪽 절반', group: 'halves', code: 'ArrowLeft', key: '←', rect: [0, 0, 0.5, 1] },
  { id: 'right', label: '오른쪽 절반', group: 'halves', code: 'ArrowRight', key: '→', rect: [0.5, 0, 0.5, 1] },
  { id: 'top', label: '위쪽 절반', group: 'halves', code: 'ArrowUp', key: '↑', rect: [0, 0, 1, 0.5] },
  { id: 'bottom', label: '아래쪽 절반', group: 'halves', code: 'ArrowDown', key: '↓', rect: [0, 0.5, 1, 0.5] },

  { id: 'first-third', label: '왼쪽 1/3', group: 'thirds', code: 'KeyQ', key: 'Q', rect: [0, 0, 1 / 3, 1] },
  { id: 'center-third', label: '가운데 1/3', group: 'thirds', code: 'KeyW', key: 'W', rect: [1 / 3, 0, 1 / 3, 1] },
  { id: 'last-third', label: '오른쪽 1/3', group: 'thirds', code: 'KeyE', key: 'E', rect: [2 / 3, 0, 1 / 3, 1] },

  { id: 'left-two-thirds', label: '왼쪽 2/3', group: 'two-one', code: 'KeyA', key: 'A', rect: [0, 0, 2 / 3, 1] },
  { id: 'right-third', label: '오른쪽 1/3', group: 'two-one', code: 'KeyS', key: 'S', rect: [2 / 3, 0, 1 / 3, 1] },

  { id: 'left-third', label: '왼쪽 1/3', group: 'one-two', code: 'KeyZ', key: 'Z', rect: [0, 0, 1 / 3, 1] },
  { id: 'right-two-thirds', label: '오른쪽 2/3', group: 'one-two', code: 'KeyX', key: 'X', rect: [1 / 3, 0, 2 / 3, 1] },

  { id: 'corner-top-left', label: '왼쪽 위', group: 'corners', code: 'KeyR', key: 'R', rect: [0, 0, 0.5, 0.5] },
  { id: 'corner-top-right', label: '오른쪽 위', group: 'corners', code: 'KeyT', key: 'T', rect: [0.5, 0, 0.5, 0.5] },
  { id: 'corner-bottom-left', label: '왼쪽 아래', group: 'corners', code: 'KeyF', key: 'F', rect: [0, 0.5, 0.5, 0.5] },
  { id: 'corner-bottom-right', label: '오른쪽 아래', group: 'corners', code: 'KeyG', key: 'G', rect: [0.5, 0.5, 0.5, 0.5] },

  { id: 'max', label: '최대화', group: 'size', code: 'Enter', key: '⏎', rect: [0, 0, 1, 1] },
  { id: 'center', label: '가운데 75%', group: 'size', code: 'KeyC', key: 'C', rect: [0.125, 0.125, 0.75, 0.75] },
  { id: 'center-keep', label: '정중앙', group: 'size', code: 'KeyV', key: 'V', rect: [0.25, 0.28, 0.5, 0.44], hint: '지금 크기 그대로 가운데로' },

  { id: 'next-monitor', label: '다음 모니터', group: 'monitor', code: 'KeyD', key: 'D', glyph: '⇥' },
  { id: 'prev-monitor', label: '이전 모니터', group: 'monitor', code: 'KeyB', key: 'B', glyph: '⇤' },

  { id: 'wider', label: '10% 넓히기', group: 'tune', code: 'Equal', key: '=', glyph: '⤢' },
  { id: 'narrower', label: '10% 좁히기', group: 'tune', code: 'Minus', key: '−', glyph: '⤡' },
  { id: 'restore', label: '되돌리기', group: 'tune', code: 'Backspace', key: '⌫', glyph: '↩' },
];

/** id → 기본 배치. 없으면 null. */
export function snapAction(id) {
  return SNAP_ACTIONS.find((action) => action.id === id) || null;
}

/** 단축키 표에서 쓰는 키 — Rust·화면 모두 'snap:<id>'. */
export function snapShortcutKey(id) {
  return `snap:${id}`;
}
