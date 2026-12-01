/* TIP · 기능별 설정 저장 + 전역 단축키 (v1.14.0)
 *
 * 세 가지를 이 파일 하나에 모은다.
 *  1) 기능 옵션 값 (tip.featureValues.v1) — 스티커 기본 색, 스포이드 형식, OCR 언어 등
 *  2) 기능별 전역 단축키 (tip.shortcuts.v1) — 기능 id → accelerator 문자열
 *  3) 전역 검색 대상 스위치 (tip.searchScope.v1) — 모듈·앱·파일·계산기·웹·스니펫
 *
 * 단축키의 진짜 주인은 이 저장소이고, Mac 앱이 켜질 때 set_module_shortcuts 로 Rust 에 밀어 준다
 * (Rust 는 등록만 하고 저장하지 않는다 — 화면을 지우면 단축키도 함께 사라진다).
 */

import { SNAP_ACTIONS, snapShortcutKey } from './snap-actions.js';
import { getSearchShortcut, getRadialShortcut } from './store.js';

const VALUES_KEY = 'tip.featureValues.v1';

/** 시스템 명령 9종 — 설정과 검색이 함께 쓴다. */
export const SYSTEM_COMMANDS = {
  lock: '화면 잠금',
  sleep: '잠자기',
  screensaver: '화면 보호기',
  darkmode: '다크 모드와 라이트 모드 전환',
  hiddenfiles: '숨김 파일 표시 전환',
  emptytrash: '휴지통 비우기',
  restart: '재시동',
  shutdown: '시스템 종료',
  logout: '로그아웃',
};

/** 되돌릴 수 없는 네 명령 — 기본 OFF(v1.15.1). Rust 도 같은 기본값으로 거부한다. */
export const RISKY_SYSTEM_COMMANDS = ['emptytrash', 'restart', 'shutdown', 'logout'];
const SHORTCUTS_KEY = 'tip.shortcuts.v1';
const SCOPE_KEY = 'tip.searchScope.v1';

/* v1.15.0 — 모듈 단축키의 공통 조합(Prefix)과 한 글자.
 *
 * 유동규 님 지시: "전역에 컨트롤+쉽프트로 해두고 다른 단축키 지정은 여기서 알파벳만.
 * (옵션+스페이스는 그대로 유지. 이건 별도야)"
 *   · 공통 조합 하나(tip.shortcutPrefix.v1, 기본 Control+Shift)를 정하고
 *   · 각 모듈·도구는 알파벳·숫자 한 글자(tip.shortcutLetters.v1)만 고른다.
 *   · 실제 전역 단축키는 'Control+Shift+KeyS' 처럼 조합해 Rust 에 넘긴다.
 * v1.14.0 의 '전체 조합 직접 입력'(tip.shortcuts.v1) 값은 한 번 옮긴다 — 기본 조합과
 * 같은 조합은 글자로, 방향키처럼 글자로 표현할 수 없는 조합은 그대로 남긴다(extra).
 */
const PREFIX_KEY = 'tip.shortcutPrefix.v1';
const LETTERS_KEY = 'tip.shortcutLetters.v1';
const EXTRA_KEY = 'tip.shortcutExtra.v1';
const MIGRATION_KEY = 'tip.shortcutMigration.v115';

/** 고를 수 있는 공통 조합 — 모두 'Shift 또는 Control/Command' 가 붙어 오타 입력이 없다. */
export const SHORTCUT_PREFIXES = [
  { id: 'Control+Shift', label: 'Control + Shift', short: '⌃⇧' },
  { id: 'Alt+Shift', label: 'Option + Shift', short: '⌥⇧' },
  { id: 'Command+Shift', label: 'Command + Shift', short: '⌘⇧' },
  { id: 'Control+Alt', label: 'Control + Option', short: '⌃⌥' },
  { id: 'Command+Alt', label: 'Command + Option', short: '⌘⌥' },
  { id: 'Control+Command', label: 'Control + Command', short: '⌃⌘' },
];

export const DEFAULT_PREFIX = 'Control+Shift';

/** 저장된 공통 조합 — 모르는 값이면 기본값. */
export function getShortcutPrefix() {
  try {
    const saved = localStorage.getItem(PREFIX_KEY);
    return SHORTCUT_PREFIXES.some((item) => item.id === saved) ? saved : DEFAULT_PREFIX;
  } catch {
    return DEFAULT_PREFIX;
  }
}

export function setShortcutPrefix(prefix) {
  if (!SHORTCUT_PREFIXES.some((item) => item.id === prefix)) return false;
  try {
    localStorage.setItem(PREFIX_KEY, prefix);
  } catch { /* 저장하지 못하면 이번에만 */ }
  return true;
}

/** 'KeyS' → 'S', 'Digit1' → '1'. 글자·숫자가 아니면 ''. */
export function letterForCode(code) {
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  return '';
}

/** 'S' → 'KeyS', '1' → 'Digit1'. 알파벳·숫자 한 글자가 아니면 ''. */
export function codeForLetter(letter) {
  const value = String(letter || '').trim().toUpperCase();
  if (/^[A-Z]$/.test(value)) return `Key${value}`;
  if (/^[0-9]$/.test(value)) return `Digit${value}`;
  return '';
}

/** 공통 조합 + 한 글자 → 실제 accelerator. 글자가 없으면 ''. */
export function acceleratorForLetter(letter, prefix = getShortcutPrefix()) {
  const code = codeForLetter(letter);
  return code ? `${prefix}+${code}` : '';
}

/** 모듈 단축키로 쓸 수 있는 한 글자인지. */
export function validShortcutLetter(letter) {
  return !!codeForLetter(letter);
}

/** 충돌 상대가 빠른 실행 검색·원형 퀵 런처일 때 쓰는 이름(action key 자리).
 *  아래 단축키 옮기기(ensure*)가 파일을 읽는 동안 shortcutOwner 를 부르므로 맨 위에 둔다. */
export const SEARCH_OWNER = '__search__';
export const RADIAL_OWNER = '__radial__';

/* v1.34.1 — 단축키를 기호만(⌃⇧S) 보여 주면 control·option·shift 를 헷갈린다.
 * Mac 자판에 적힌 이름을 함께 쓴다. control 은 길어서 Ctrl 로 줄인다(유동규 님 요청). */
const MODIFIER_NAMES = {
  Command: ['⌘', 'Command'], CmdOrCtrl: ['⌘', 'Command'], Super: ['⌘', 'Command'], Meta: ['⌘', 'Command'],
  Control: ['⌃', 'Ctrl'], Ctrl: ['⌃', 'Ctrl'],
  Alt: ['⌥', 'Option'], Option: ['⌥', 'Option'],
  Shift: ['⇧', 'Shift'],
};

/* v1.37.0 — 단축키 표기는 이 함수 하나가 정한다.
 *   Mac(Tauri·macOS 브라우저)  → 기호만: ⌃⇧H, ⌥Space
 *   웹(Windows 등)               → 글자: Ctrl+Shift+H, Alt+Space
 * 칩·드롭다운·설명 글·모듈 목록이 모두 이 함수를 쓴다(예전 prettyShortcut·prettyAccelerator·
 * shortcutWords 세 가지가 따로 놀아 같은 조합이 화면마다 달라 보였다). */
const MODIFIER_SYMBOL = {
  Command: '⌘', CmdOrCtrl: '⌘', Super: '⌘', Meta: '⌘',
  Control: '⌃', Ctrl: '⌃',
  Alt: '⌥', Option: '⌥',
  Shift: '⇧',
};
const MODIFIER_PC = {
  Command: 'Command', CmdOrCtrl: 'Ctrl', Super: 'Command', Meta: 'Command',
  Control: 'Ctrl', Ctrl: 'Ctrl', Alt: 'Alt', Option: 'Alt', Shift: 'Shift',
};
const SYMBOL_ORDER = ['⌃', '⌥', '⇧', '⌘'];

const SHORTCUT_MAC = (() => {
  try {
    if (window.__TAURI__ && window.__TAURI__.core) return true;
    const platform = navigator.platform || '';
    const agent = navigator.userAgent || '';
    return /Mac|iPhone|iPad|iPod/.test(platform) || /Mac OS X|iPhone|iPad/.test(agent);
  } catch {
    return false;
  }
})();

/** Mac 기호 표기를 쓰는 환경인가(맥 앱이거나 macOS·iOS 브라우저). */
export function isMacShortcut() {
  return SHORTCUT_MAC;
}

/** accelerator 의 마지막 조각(키) → 화면 글자. */
function keyLabel(code) {
  const map = {
    ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓',
    Enter: '⏎', Equal: '=', Minus: '-', Backspace: '⌫', Space: 'Space',
    BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'",
    Comma: ',', Period: '.', Slash: '/', Backslash: '\\', Backquote: '`', Tab: 'Tab',
  };
  if (map[code]) return map[code];
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (/^Numpad[0-9]$/.test(code)) return code.slice(6);
  return code;
}

/** 단축키 조합을 화면에 보일 한 글자로 — 'Control+Shift+KeyH' → '⌃⇧H' (Mac) · 'Ctrl+Shift+H' (웹). */
export function shortcutLabel(accelerator) {
  const parts = String(accelerator || '').split('+').filter(Boolean);
  if (!parts.length) return '';
  // 공통 조합('Control+Shift')처럼 수식키로 끝나는 값도 있다 — 마지막이 수식키면 키는 없다.
  const last = parts[parts.length - 1];
  const hasKey = !MODIFIER_SYMBOL[last];
  const code = hasKey ? parts.pop() : '';
  const label = hasKey ? keyLabel(code) : '';
  if (SHORTCUT_MAC) {
    const symbols = [...new Set(parts.map((part) => MODIFIER_SYMBOL[part]).filter(Boolean))]
      .sort((a, b) => SYMBOL_ORDER.indexOf(a) - SYMBOL_ORDER.indexOf(b));
    return `${symbols.join('')}${label}`;
  }
  const names = [...new Set(parts.map((part) => MODIFIER_PC[part]).filter(Boolean))];
  return [...names, label].filter(Boolean).join('+');
}

/** 'Control+Shift+KeyS' → [{symbol:'⌃', name:'Ctrl', modifier:true}, …, {symbol:'', name:'S'}] */
export function shortcutParts(accelerator) {
  return String(accelerator || '').split('+').filter(Boolean).map((part) => {
    const mod = MODIFIER_NAMES[part];
    if (mod) return { symbol: mod[0], name: mod[1], modifier: true };
    return { symbol: '', name: prettyAccelerator(part), modifier: false };
  });
}

/** 'Control+Shift+KeyS' → '⌃⇧S' (Mac) · 'Ctrl+Shift+H' (웹) — 토스트·읽어 주기·설명 글 모두 이 하나. */
export function shortcutWords(accelerator) {
  return shortcutLabel(accelerator);
}

/** 같은 조합인지 비교할 수 있게 — 'CmdOrCtrl+Shift+KeyK' 와 'Command+Shift+KeyK' 를 같게 본다. */
export function normalizeAccelerator(accelerator) {
  const order = ['Command', 'Ctrl', 'Option', 'Shift'];
  const mods = [];
  let key = '';
  String(accelerator || '').split('+').filter(Boolean).forEach((part) => {
    const mod = MODIFIER_NAMES[part];
    if (mod) mods.push(mod[1]);
    else key = /^Numpad[0-9]$/.test(part) ? `Digit${part.slice(6)}` : part;
  });
  return [...new Set(mods)].sort((a, b) => order.indexOf(a) - order.indexOf(b)).concat(key).join('+');
}

/* v1.34.1 — 공통 조합별로 macOS 나 흔한 앱이 이미 쓰는 글자.
 * 막지는 않는다(등록은 된다). 단축키 지도에 노란색으로 칠하고, 고를 때 한 번 알려 준다.
 * 추천 글자는 이 글자들을 피한다. */
export const SHORTCUT_CONFLICTS = {
  'Command+Shift': {
    3: '화면 전체 스크린샷', 4: '영역 스크린샷', 5: '스크린샷 도구', 6: 'Touch Bar 스크린샷',
    A: 'Finder 응용 프로그램 폴더', C: 'Finder 컴퓨터', D: 'Finder 데스크탑', F: 'Finder 최근 항목',
    G: 'Finder 폴더로 이동', H: 'Finder 홈 폴더', I: 'Finder iCloud Drive', K: 'Finder 네트워크',
    L: 'Finder 다운로드', N: 'Finder 새 폴더', O: 'Finder 문서', Q: '로그아웃',
    R: 'Finder AirDrop', T: '브라우저 닫은 탭 다시 열기', U: 'Finder 유틸리티',
    V: '스타일 없이 붙여넣기', Z: '다시 실행',
  },
  'Command+Alt': {
    D: 'Dock 가리기', F: '검색 칸으로 이동', H: '다른 앱 가리기', I: '정보 보기 창',
    L: 'Finder 다운로드', M: '모든 창 최소화', N: '새 스마트 폴더', P: '경로 막대',
    S: '사이드바 보기', T: '도구 막대 보기', V: '옮겨 붙이기', W: '모든 창 닫기', 8: '확대/축소',
  },
  'Control+Command': { D: '사전에서 찾기', F: '전체 화면', Q: '화면 잠금' },
  'Control+Alt': {},
  'Control+Shift': {},
  'Alt+Shift': {},
};

/** 조합 자체가 문제인 경우의 안내. */
export const SHORTCUT_PREFIX_NOTES = {
  'Alt+Shift': 'Option + Shift + 글자는 특수 문자(예: ⌥⇧2 → €)를 입력할 때도 씁니다. 단축키로 잡으면 그 문자를 칠 수 없습니다.',
  'Command+Shift': 'Command + Shift 는 macOS 와 Finder 가 많이 씁니다. 노란 글자는 피하세요.',
};

/** 지금 조합에서 그 글자가 겹치는 기능 이름. 없으면 ''. */
export function shortcutConflict(letter, prefix = getShortcutPrefix()) {
  const value = String(letter || '').toUpperCase();
  return (SHORTCUT_CONFLICTS[prefix] || {})[value] || '';
}

/* v1.17.2 — 노치 숨기기/보이기 단축키.
 * 유동규 님 요청: "설정 → 노치 탭에 노치 숨기기/보이기 단축키(모듈 단축키처럼 공통 접두사 + 알파벳
 * 1자, 기본 H, 모듈 단축키와 중복 방지)".
 * 모듈 단축키와 같은 저장소(tip.shortcutLetters.v1)에 'notch:toggle' 키로 넣는다 — 그래서
 * 중복 검사(shortcutOwner)·등록(syncShortcuts)·해제가 모두 기존 길을 그대로 쓴다.
 * 기본 H 는 처음 한 번만 저장한다(지우면 다시 붙지 않는다). H 를 다른 기능이 이미 쓰고 있으면
 * 비워 두고, 설정 화면에서 직접 고르게 한다. */
export const NOTCH_TOGGLE_KEY = 'notch:toggle';
export const NOTCH_TOGGLE_LETTER = 'H';
const NOTCH_TOGGLE_MIGRATION_KEY = 'tip.shortcutMigration.v1172';

/* v1.22.0 — 녹음 단축키(기본 R).
 * 유동규 님 요구: "설정한 녹음 단축키를 1번 누르면 즉시 녹음 시작, 같은 단축키를 한 번 더 누르면
 * 즉시 중지·저장". 노치 숨기기(H)처럼 공통 조합 + 한 글자로 두고, 처음 한 번만 기본값을 넣는다.
 * R 을 다른 기능이 이미 쓰고 있으면 비워 두고 설정 화면에서 직접 고른다. */
export const VOICE_ACTION_KEY = 'voice:record';
export const VOICE_LETTER = 'R';
const VOICE_MIGRATION_KEY = 'tip.shortcutMigration.v1220';

/* v1.29.0 — 회의 모드 단축키(기본 대면 M, 화상 O).
 * 녹음(R)처럼 공통 조합 + 한 글자다. 이미 다른 기능이 쓰는 글자면 비워 두고 설정 화면에서 고른다. */
export const VOICE_INPERSON_KEY = 'voice:meeting-inperson';
export const VOICE_ONLINE_KEY = 'voice:meeting-online';
export const VOICE_INPERSON_LETTER = 'M';
export const VOICE_ONLINE_LETTER = 'O';
const VOICE_MODE_MIGRATION_KEY = 'tip.shortcutMigration.v1290';

function ensureVoiceModeLetters() {
  try {
    if (localStorage.getItem(VOICE_MODE_MIGRATION_KEY) === '1') return;
  } catch {
    return;
  }
  const pairs = [[VOICE_INPERSON_KEY, VOICE_INPERSON_LETTER], [VOICE_ONLINE_KEY, VOICE_ONLINE_LETTER]];
  for (const [key, letter] of pairs) {
    const letters = readJson(LETTERS_KEY, {});
    if (letters[key]) continue;
    const owner = shortcutOwner(acceleratorForLetter(letter), key);
    if (owner) continue;
    letters[key] = letter;
    writeJson(LETTERS_KEY, letters);
  }
  try {
    localStorage.setItem(VOICE_MODE_MIGRATION_KEY, '1');
  } catch { /* 다음 실행에 다시 시도한다 */ }
}

/* v1.30.0 — 사진 모자이크(photo-privacy)가 이미지 편집으로 합쳐지면서 예전 단축키 글자를 옮긴다. */
const IMAGE_EDITOR_MIGRATION_KEY = 'tip.shortcutMigration.v1300';

function ensureImageEditorLetter() {
  try {
    if (localStorage.getItem(IMAGE_EDITOR_MIGRATION_KEY) === '1') return;
  } catch {
    return;
  }
  const letters = readJson(LETTERS_KEY, {});
  const extras = readJson(EXTRA_KEY, {});
  if (letters['photo-privacy'] && !letters['image-editor']) {
    const owner = shortcutOwner(acceleratorForLetter(letters['photo-privacy']), 'image-editor');
    if (!owner) {
      letters['image-editor'] = letters['photo-privacy'];
      writeJson(LETTERS_KEY, letters);
    }
  }
  if (extras['photo-privacy'] && !extras['image-editor']) {
    extras['image-editor'] = extras['photo-privacy'];
    writeJson(EXTRA_KEY, extras);
  }
  delete letters['photo-privacy'];
  delete extras['photo-privacy'];
  writeJson(LETTERS_KEY, letters);
  writeJson(EXTRA_KEY, extras);
  try {
    localStorage.setItem(IMAGE_EDITOR_MIGRATION_KEY, '1');
  } catch { /* 다음 실행에 다시 시도한다 */ }
}

/* v1.31.0 — 영상 2종(GIF·모자이크)은 영상 편집으로, 텍스트 2종(글자 수·비교)은 텍스트 도구로 합쳤다.
 * 예전 단축키 글자·직접 조합을 새 모듈로 옮기고 예전 키는 지운다. */
const MERGED_MIGRATION_KEY = 'tip.shortcutMigration.v1310';
const MERGED_IDS = {
  'video-editor': ['video-gif', 'video-mosaic'],
  'text-tools': ['text-counter', 'text-diff'],
};

function ensureMergedLetters() {
  try {
    if (localStorage.getItem(MERGED_MIGRATION_KEY) === '1') return;
  } catch {
    return;
  }
  const letters = readJson(LETTERS_KEY, {});
  const extras = readJson(EXTRA_KEY, {});
  Object.entries(MERGED_IDS).forEach(([target, oldIds]) => {
    oldIds.forEach((oldId) => {
      if (letters[oldId] && !letters[target]) {
        const owner = shortcutOwner(acceleratorForLetter(letters[oldId]), target);
        if (!owner) letters[target] = letters[oldId];
      }
      if (extras[oldId] && !extras[target] && !Object.values(letters).includes(extras[oldId])) {
        extras[target] = extras[oldId];
      }
      delete letters[oldId];
      delete extras[oldId];
    });
  });
  writeJson(LETTERS_KEY, letters);
  writeJson(EXTRA_KEY, extras);
  try {
    localStorage.setItem(MERGED_MIGRATION_KEY, '1');
  } catch { /* 다음 실행에 다시 시도한다 */ }
}

function ensureVoiceLetter() {
  try {
    if (localStorage.getItem(VOICE_MIGRATION_KEY) === '1') return;
  } catch {
    return;   // 저장소를 못 쓰면 기본 글자도 남기지 않는다
  }
  const letters = readJson(LETTERS_KEY, {});
  if (!letters[VOICE_ACTION_KEY]) {
    const owner = shortcutOwner(acceleratorForLetter(VOICE_LETTER), VOICE_ACTION_KEY);
    if (!owner) {
      letters[VOICE_ACTION_KEY] = VOICE_LETTER;
      writeJson(LETTERS_KEY, letters);
    }
  }
  try {
    localStorage.setItem(VOICE_MIGRATION_KEY, '1');
  } catch { /* 다음 실행에 다시 시도한다 */ }
}

function ensureNotchToggleLetter() {
  try {
    if (localStorage.getItem(NOTCH_TOGGLE_MIGRATION_KEY) === '1') return;
  } catch {
    return;   // 저장소를 못 쓰면 기본 글자도 남기지 않는다
  }
  const letters = readJson(LETTERS_KEY, {});
  if (!letters[NOTCH_TOGGLE_KEY]) {
    const owner = shortcutOwner(acceleratorForLetter(NOTCH_TOGGLE_LETTER), NOTCH_TOGGLE_KEY);
    if (!owner) {
      letters[NOTCH_TOGGLE_KEY] = NOTCH_TOGGLE_LETTER;
      writeJson(LETTERS_KEY, letters);
    }
  }
  try {
    localStorage.setItem(NOTCH_TOGGLE_MIGRATION_KEY, '1');
  } catch { /* 못 적으면 다음 실행에 다시 시도한다 */ }
}

const TAURI = !!(window.__TAURI__ && window.__TAURI__.core);

function invoke(command, args) {
  return window.__TAURI__.core.invoke(command, args || {});
}

function readJson(key, fallback) {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || 'null');
    return parsed && typeof parsed === 'object' ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch { /* 저장하지 못하면 이번 실행에만 적용된다 */ }
}

/* ------------------------- 창 분할 전용 단축키 (v1.33.0) ------------------------- */

/** 창 분할 단축키 저장소. 값 모양
 *   { prefix: 'Control+Alt', keys: { left: 'ArrowLeft', right: 'ArrowRight', ... } }
 * keys 에 없는 동작은 '단축키 없음'(꺼짐)이다. 지우면 꺼지고, 기본값 복원으로 되살린다. */
const SNAP_KEY = 'tip.snapShortcuts.v1';
const SNAP_MIGRATION_KEY = 'tip.shortcutMigration.v1330';

/** 창 분할 전용 수식키 조합 — Rectangle 기본식(⌃⌥)부터 다섯 가지. */
export const SNAP_PREFIXES = [
  { id: 'Control+Alt', label: 'Control + Option', short: '⌃⌥' },
  { id: 'Control+Alt+Command', label: 'Control + Option + Command', short: '⌃⌥⌘' },
  { id: 'Control+Shift', label: 'Control + Shift', short: '⌃⇧' },
  { id: 'Alt+Command', label: 'Option + Command', short: '⌥⌘' },
  { id: 'Control+Command', label: 'Control + Command', short: '⌃⌘' },
];
export const DEFAULT_SNAP_PREFIX = 'Control+Alt';

/** 단축키로 쓸 수 있는 키 — 기본 배치 23종이 쓰는 KeyboardEvent.code. */
export const SNAP_KEY_CODES = [
  'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown',
  'KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG',
  'KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB',
  'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9',
  'Enter', 'Equal', 'Minus', 'Backspace', 'Space', 'BracketLeft', 'BracketRight',
  'Semicolon', 'Quote', 'Comma', 'Period', 'Slash', 'Backslash',
];

function readSnapRaw() {
  const saved = readJson(SNAP_KEY, null);
  if (!saved || typeof saved !== 'object' || !saved.keys || typeof saved.keys !== 'object') return null;
  return {
    prefix: SNAP_PREFIXES.some((item) => item.id === saved.prefix) ? saved.prefix : DEFAULT_SNAP_PREFIX,
    keys: { ...saved.keys },
  };
}

function writeSnap(value) {
  writeJson(SNAP_KEY, value);
}

/** 기본 배치 23종의 기본 키(Rectangle 식). */
export function defaultSnapKeys() {
  const keys = {};
  SNAP_ACTIONS.forEach((action) => { keys[action.id] = action.code; });
  return keys;
}

/** v1.32 이하의 'snap:*' 직접 조합(권장 단축키 채우기)을 새 저장소로 옮긴다 — 한 번만. */
function ensureSnapShortcuts() {
  let migrated = false;
  try { migrated = localStorage.getItem(SNAP_MIGRATION_KEY) === '1'; } catch { return; }
  if (migrated && readSnapRaw()) return;

  const extras = { ...getShortcutExtras() };
  const keys = defaultSnapKeys();
  const prefixes = [];
  SNAP_ACTIONS.forEach((action) => {
    const key = `snap:${action.id}`;
    const value = String(extras[key] || '').trim();
    if (!value) return;
    const match = value.match(/^(.*)\+(Key[A-Z]|Digit[0-9]|Arrow(?:Left|Right|Up|Down)|Enter|Equal|Minus|Backspace|Space)$/);
    if (match) {
      keys[action.id] = match[2];
      prefixes.push(match[1]);
    }
    delete extras[key];
  });
  writeJson(EXTRA_KEY, extras);

  let prefix = DEFAULT_SNAP_PREFIX;
  // 예전에 정한 조합이 모두 같고 아는 조합이면 그대로 살린다.
  if (prefixes.length && prefixes.every((item) => item === prefixes[0])) {
    if (SNAP_PREFIXES.some((item) => item.id === prefixes[0])) prefix = prefixes[0];
  }
  if (!readSnapRaw()) writeSnap({ prefix, keys });
  try {
    localStorage.setItem(SNAP_MIGRATION_KEY, '1');
  } catch { /* 다음 실행에 다시 시도한다 */ }
}

/** 창 분할 전용 수식키 조합. */
export function getSnapPrefix() {
  return (readSnapRaw() || { prefix: DEFAULT_SNAP_PREFIX }).prefix;
}

export function setSnapPrefix(prefix) {
  if (!SNAP_PREFIXES.some((item) => item.id === prefix)) return false;
  const current = readSnapRaw() || { prefix: DEFAULT_SNAP_PREFIX, keys: defaultSnapKeys() };
  writeSnap({ prefix, keys: current.keys });
  return true;
}

/** 동작 id → 저장된 키(code). 없으면 ''(꺼짐). */
export function getSnapKeys() {
  const stored = readSnapRaw();
  return stored ? stored.keys : defaultSnapKeys();
}

/** 동작 하나의 지금 단축키 — 'Control+Alt+ArrowLeft' 꼴. 꺼져 있으면 ''. */
export function snapAccelerator(id) {
  const code = getSnapKeys()[id];
  return code ? `${getSnapPrefix()}+${code}` : '';
}

/** 등록할 창 분할 단축키 목록 — Rust 에 그대로 넘긴다. */
export function snapShortcutEntries() {
  return SNAP_ACTIONS
    .map((action) => [snapShortcutKey(action.id), snapAccelerator(action.id)])
    .filter(([, accelerator]) => !!accelerator);
}

/** 동작 하나의 키를 바꾼다 — 겹치면 { ok:false, owner }. */
export function setSnapKey(id, code) {
  const value = String(code || '').trim();
  if (!value) return { ok: false, reason: 'empty' };
  if (!SNAP_KEY_CODES.includes(value)) return { ok: false, reason: 'invalid' };
  const accelerator = `${getSnapPrefix()}+${value}`;
  const owner = snapOwner(accelerator, id);
  if (owner) return { ok: false, reason: 'duplicate', owner, accelerator };
  const current = readSnapRaw() || { prefix: getSnapPrefix(), keys: {} };
  writeSnap({ prefix: current.prefix, keys: { ...current.keys, [id]: value } });
  return { ok: true, accelerator };
}

/** 동작 하나의 단축키를 끈다. */
export function clearSnapKey(id) {
  const current = readSnapRaw() || { prefix: getSnapPrefix(), keys: {} };
  const keys = { ...current.keys };
  delete keys[id];
  writeSnap({ prefix: current.prefix, keys });
  return keys;
}

/** 기본값으로 되돌린다 — 조합 ⌃⌥, 키 23종 모두. */
export function resetSnapShortcuts() {
  writeSnap({ prefix: DEFAULT_SNAP_PREFIX, keys: defaultSnapKeys() });
  return getSnapKeys();
}

/** accelerator 문자열을 사람이 읽는 꼴로 — 'Control+Alt+ArrowLeft' → '⌃⌥←' (Mac) · 'Ctrl+Alt+←' (웹).
 * v1.37.0 — 창 분할도 공통 표기(shortcutLabel)를 쓴다. */
export function prettyAccelerator(accelerator) {
  return shortcutLabel(accelerator);
}

// v1.33.0 — 창 분할 단축키를 전용 저장소로 옮긴다(SNAP_KEY 초기화 뒤에 부른다).
ensureSnapShortcuts();

/** 화면에 보일 짧은 조합 — '⌃⌥←'. */
export function snapShortcutLabel(id) {
  const accelerator = snapAccelerator(id);
  return accelerator ? prettyAccelerator(accelerator) : '';
}

/* ------------------------------ 기능 옵션 ------------------------------ */

/** 화면이 고르는 값 — 모듈이 getFeatureValue 로 읽는다. */
export function getFeatureValue(key, fallback) {
  const values = readJson(VALUES_KEY, {});
  return Object.prototype.hasOwnProperty.call(values, key) ? values[key] : fallback;
}

export function setFeatureValue(key, value) {
  const values = { ...readJson(VALUES_KEY, {}), [key]: value };
  writeJson(VALUES_KEY, values);
  return value;
}

/* ------------------------------ 전역 검색 대상 ------------------------------ */

export const SEARCH_SCOPE_ITEMS = [
  { id: 'modules', label: 'TIP 모듈', hint: '켜 둔 모듈을 이름이나 키워드로 찾아 실행' },
  { id: 'apps', label: '맥 앱 (초성)', hint: '/Applications 의 앱을 이름이나 초성(ㅋㄹ → 크롬)으로 찾아 실행', mac: true },
  { id: 'files', label: '로컬 파일 (mdfind)', hint: '홈 폴더의 파일 이름을 Spotlight 색인으로 찾아 열기', mac: true },
  { id: 'calc', label: '즉석 계산기', hint: '수식을 넣으면 결과가 바로 나옵니다. Enter 로 복사' },
  { id: 'web', label: '웹 검색', hint: 'g 나 n 으로 Google, Naver 검색. 결과 아래에서 바로 열 수도 있습니다' },
  { id: 'snippets', label: '스니펫', hint: '/별칭 이나 낱말로 자주 쓰는 문구를 찾아 복사' },
  { id: 'system', label: '시스템 명령', hint: '화면 잠금이나 잠자기, 다크 모드, 종료 같은 명령입니다. 위험한 명령은 한 번 더 확인합니다', mac: true },
];

const SCOPE_DEFAULTS = { modules: true, apps: true, files: true, calc: true, web: true, snippets: true, system: true };

export function getSearchScope() {
  const saved = readJson(SCOPE_KEY, {});
  const scope = {};
  SEARCH_SCOPE_ITEMS.forEach(({ id }) => {
    scope[id] = typeof saved[id] === 'boolean' ? saved[id] : SCOPE_DEFAULTS[id];
  });
  return scope;
}

export function setSearchScope(id, on) {
  const next = { ...getSearchScope(), [id]: !!on };
  writeJson(SCOPE_KEY, next);
  return next;
}

export function searchScopeEnabled(id) {
  return getSearchScope()[id] !== false;
}

/* --------------------------- 시스템 명령 켜기/끄기 --------------------------- */
// 검색창(js/search.js)과 설정(app.js)이 같은 값을 본다.

const SYSTEM_KEY = 'tip.systemCommands.v1';

export function getSystemCommandEnabled() {
  let saved = {};
  try {
    const parsed = JSON.parse(localStorage.getItem(SYSTEM_KEY) || 'null');
    if (parsed && typeof parsed === 'object') saved = parsed;
  } catch { saved = {}; }
  const next = {};
  Object.keys(SYSTEM_COMMANDS).forEach((id) => {
    const fallback = !RISKY_SYSTEM_COMMANDS.includes(id);
    next[id] = typeof saved[id] === 'boolean' ? saved[id] : fallback;
  });
  return next;
}

export function setSystemCommandEnabled(id, on) {
  const next = { ...getSystemCommandEnabled(), [id]: !!on };
  try {
    localStorage.setItem(SYSTEM_KEY, JSON.stringify(next));
  } catch { /* 저장하지 못하면 이번에만 */ }
  // v1.15.1 — Rust 가 같은 값을 들고 있어야 꺼 둔 명령을 실제로 거부한다.
  syncSystemCommands(next);
  return next;
}

/** 시스템 명령 스위치 전부를 Rust 에 밀어 준다(앱이 켜질 때·바뀔 때). */
export async function syncSystemCommands(settings) {
  if (!TAURI) return;
  const values = settings || getSystemCommandEnabled();
  try {
    await invoke('set_system_commands', { settings: values });
  } catch (error) {
    console.warn('[TIP] 시스템 명령 설정을 밀지 못했습니다', error);
  }
}

/* ------------------------------ 전역 단축키 ------------------------------ */

/** 기능 id → 한 글자. 값이 없으면 그 기능은 단축키가 없다. */
export function getShortcutLetters() {
  return readJson(LETTERS_KEY, {});
}

/** 글자로 표현할 수 없는 조합(방향키 등, v1.14.0에서 직접 정한 값). */
export function getShortcutExtras() {
  return readJson(EXTRA_KEY, {});
}

/** v1.14.0 값 옮기기 — 한 번만. 기본 조합과 같은 것은 글자로, 나머지는 extra 로. */
function migrateShortcuts() {
  try {
    if (localStorage.getItem(MIGRATION_KEY) === '1') return;
  } catch {
    return;
  }
  const old = readJson(SHORTCUTS_KEY, {});
  const prefix = getShortcutPrefix();
  const letters = readJson(LETTERS_KEY, {});
  const extras = readJson(EXTRA_KEY, {});
  Object.entries(old).forEach(([key, accelerator]) => {
    const value = String(accelerator || '').trim();
    if (!value || letters[key] || extras[key]) return;
    const match = value.match(/^(.*)\+(Key[A-Z]|Digit[0-9])$/);
    if (match && match[1] === prefix) letters[key] = letterForCode(match[2]);
    else extras[key] = value;
  });
  writeJson(LETTERS_KEY, letters);
  writeJson(EXTRA_KEY, extras);
  try {
    localStorage.setItem(MIGRATION_KEY, '1');
  } catch { /* 다음 실행에 다시 시도해도 결과는 같다 */ }
}

migrateShortcuts();
// v1.17.2 — 노치 숨기기 기본 글자(H)는 옛 값 옮기기가 끝난 뒤에 채운다.
ensureNotchToggleLetter();
// v1.22.0 — 녹음 기본 글자(R)도 같은 때 한 번 채운다.
ensureVoiceLetter();
// v1.29.0 — 대면 회의(M)·화상 회의(O) 기본 글자.
ensureVoiceModeLetters();
// v1.30.0 — 사진 모자이크 단축키를 이미지 편집으로 옮긴다.
ensureImageEditorLetter();
// v1.31.0 — 영상 2종·텍스트 2종 단축키를 합쳐진 모듈로 옮긴다.
ensureMergedLetters();

/** 모듈·기능 단축키 — 공통 조합 + 한 글자(letters)와 직접 정한 조합(extras).
 *  v1.33.0 부터 창 분할(snap:*)은 여기 넣지 않는다 — 전용 조합·전용 저장소를 쓴다. */
export function globalShortcutEntries() {
  const prefix = getShortcutPrefix();
  const entries = [];
  Object.entries(getShortcutLetters()).forEach(([key, letter]) => {
    const accelerator = acceleratorForLetter(letter, prefix);
    if (accelerator) entries.push([key, accelerator]);
  });
  Object.entries(getShortcutExtras()).forEach(([key, accelerator]) => {
    if (!key.startsWith('snap:') && String(accelerator || '').trim()) {
      entries.push([key, String(accelerator).trim()]);
    }
  });
  return entries;
}

/** 지금 실제로 등록할 단축키 — 모듈·기능 + 창 분할 전용 23종. */
export function shortcutEntries() {
  return [...globalShortcutEntries(), ...snapShortcutEntries()];
}

/** 기능 id → 실제 accelerator.
 *  창 분할은 전용 저장소, 나머지는 글자가 먼저·직접 정한 조합이 다음. */
export function getShortcut(actionKey) {
  if (String(actionKey).startsWith('snap:')) return snapAccelerator(String(actionKey).slice(5));
  const letter = getShortcutLetters()[actionKey];
  if (letter) return acceleratorForLetter(letter);
  return (getShortcutExtras()[actionKey] || '');
}

/** v1.14.0 호환 — 전체 조합을 직접 넣는다(방향키처럼 글자가 아닌 것만). */
export function setShortcut(actionKey, accelerator) {
  const value = String(accelerator || '').trim();
  const extras = { ...getShortcutExtras() };
  if (value) extras[actionKey] = value;
  else delete extras[actionKey];
  writeJson(EXTRA_KEY, extras);
  return extras;
}

/** 한 글자로 지정한다. 같은 조합을 이미 쓰는 기능이 있으면 { ok:false, owner }. */
export function setShortcutLetter(actionKey, letter) {
  const value = String(letter || '').trim().toUpperCase();
  if (!value) return { ok: false, reason: 'empty' };
  if (!validShortcutLetter(value)) return { ok: false, reason: 'invalid' };
  const accelerator = acceleratorForLetter(value);
  const owner = shortcutOwner(accelerator, actionKey);
  if (owner) return { ok: false, reason: 'duplicate', owner, accelerator };

  const letters = { ...getShortcutLetters(), [actionKey]: value };
  writeJson(LETTERS_KEY, letters);
  // 같은 기능에 직접 정한 조합이 남아 있으면 지운다 — 둘 다 등록되면 늘 실패한다.
  const extras = { ...getShortcutExtras() };
  if (extras[actionKey]) {
    delete extras[actionKey];
    writeJson(EXTRA_KEY, extras);
  }
  return { ok: true, accelerator };
}

export function clearShortcut(actionKey) {
  const letters = { ...getShortcutLetters() };
  const extras = { ...getShortcutExtras() };
  delete letters[actionKey];
  delete extras[actionKey];
  writeJson(LETTERS_KEY, letters);
  writeJson(EXTRA_KEY, extras);
  return letters;
}

/** 같은 단축키를 이미 쓰는 기능 — 충돌을 미리 알려 준다.
 *  v1.34.1 — 표기가 달라도(CmdOrCtrl/Command) 같은 조합이면 같다고 보고,
 *  빠른 실행 검색·원형 퀵 런처 단축키와 겹치는 것도 막는다(겹치면 한쪽이 조용히 등록되지 않는다). */
export function shortcutOwner(accelerator, exceptKey, { includeSearch = true, includeRadial = true } = {}) {
  if (!String(accelerator || '').trim()) return null;
  const target = normalizeAccelerator(accelerator);
  if (includeSearch && exceptKey !== SEARCH_OWNER && normalizeAccelerator(getSearchShortcut()) === target) return SEARCH_OWNER;
  if (includeRadial && exceptKey !== RADIAL_OWNER && normalizeAccelerator(getRadialShortcut()) === target) return RADIAL_OWNER;
  const found = shortcutEntries().find(([key, value]) => key !== exceptKey && normalizeAccelerator(value) === target);
  return found ? found[0] : null;
}

/** v1.34.1 — 아직 단축키가 없는 동작에 붙일 추천 글자.
 *  actions: [{ key, words }] — words 는 추천 후보를 뽑을 영문 낱말(모듈 id 등).
 *  낱말 첫 글자부터, 이미 쓰는 글자·macOS 와 겹치는 글자·앞에서 추천한 글자를 피해 하나씩 고른다. */
export function suggestShortcutLetters(actions, prefix = getShortcutPrefix()) {
  // 지금 조합으로 이미 쓰는 글자 — 모듈·창 분할·빠른 실행 검색·원형 퀵 런처 모두.
  const head = normalizeAccelerator(`${prefix}+KeyX`).replace(/KeyX$/, '');
  const taken = new Set();
  [...shortcutEntries().map(([, accelerator]) => accelerator), getSearchShortcut(), getRadialShortcut()].forEach((accelerator) => {
    const norm = normalizeAccelerator(accelerator);
    if (norm.startsWith(head) && !norm.slice(head.length).includes('+')) taken.add(letterForCode(norm.slice(head.length)));
  });
  const out = {};
  actions.forEach(({ key, words }) => {
    const parts = String(words || '').toUpperCase().replace(/[^A-Z0-9 -]/g, ' ').split(/[\s-]+/).filter(Boolean);
    const candidates = [...parts.map((part) => part[0]), ...parts.flatMap((part) => [...part.slice(1)])];
    const pick = candidates.find((letter) => /^[A-Z0-9]$/.test(letter) && !taken.has(letter) && !shortcutConflict(letter, prefix));
    if (pick) {
      out[key] = pick;
      taken.add(pick);
    }
  });
  return out;
}

/** 창 분할 단축키를 이미 쓰는 기능 — 창 분할끼리도, 모듈 단축키와도 겹치면 알려 준다. */
export function snapOwner(accelerator, exceptId) {
  const target = String(accelerator || '').trim();
  if (!target) return null;
  const exceptKey = snapShortcutKey(exceptId);
  const found = shortcutEntries().find(([key, value]) => key !== exceptKey && value === target);
  return found ? found[0] : null;
}

/** 저장된 단축키를 Rust 에 통째로 등록한다. 실패한 항목 목록을 돌려준다. */
export async function syncShortcuts() {
  if (!TAURI) return [];
  const items = shortcutEntries();
  try {
    const failures = await invoke('set_module_shortcuts', { items });
    return Array.isArray(failures) ? failures : [];
  } catch (error) {
    console.warn('[TIP] 단축키를 등록하지 못했습니다', error);
    return [];
  }
}

/* ------------------------- 모듈별 설정 차례 · 항목 ------------------------- */

/**
 * 모듈 id → 그 모듈의 설정 차례.
 *  value  : 기능 옵션(스위치·고르기·색)
 *  action : 단축키를 걸 수 있는 동작
 */
export const MODULE_SETTINGS = {
  // v1.15.1 — 비밀번호 관리자가 복사한 값은 기록하지 않는다(기본 ON). Rust(clip.rs)가 같은 값을 든다.
  'clipboard-history': {
    values: [
      {
        key: 'clip.excludeSecret',
        label: '비밀번호 앱에서 복사한 항목 제외',
        type: 'switch',
        fallback: true,
        hint: '1Password 나 Apple 암호 같은 앱이 복사한 값은 기록에 넣지 않습니다(Mac).',
        apply: (value) => {
          if (TAURI) {
            invoke('set_clipboard_exclude_secret', { enabled: value !== false })
              .catch((error) => console.warn('[TIP] 클립보드 설정을 밀지 못했습니다', error));
          }
        },
      },
    ],
    actions: [{ key: 'clipboard-history', label: '클립보드 열기' }],
  },
  'sticky-notes': {
    values: [
      {
        key: 'sticky.color',
        label: '새 스티커 기본 색',
        type: 'color',
        fallback: 'auto',
        hint: "'기본 색 따르기'는 일반 탭의 기본 색상을 씁니다.",
        options: [
          ['auto', '기본 색 따르기'], ['yellow', '노랑'], ['green', '딥그린'],
          ['blue', '파랑'], ['pink', '분홍'], ['purple', '보라'], ['dark', '다크그레이'],
        ],
      },
    ],
    actions: [{ key: 'sticky:new', label: '새 스티커 열기', hint: '어디서든 새 스티커를 띄웁니다' }],
  },
  'screen-picker': {
    values: [
      {
        key: 'picker.format',
        label: '복사할 색 형식',
        type: 'select',
        fallback: 'hex',
        options: [['hex', 'HEX (#2E5E4E)'], ['rgb', 'RGB (rgb(46, 94, 78))'], ['hsl', 'HSL (hsl(160, 34%, 27%))']],
      },
      { key: 'picker.autoCopy', label: '고른 색 자동 복사', type: 'switch', fallback: true },
    ],
    actions: [
      { key: 'screen-picker', label: '화면에서 색 고르기', hint: '단축키를 누르고 화면의 한 점을 클릭' },
    ],
  },
  'drag-ocr': {
    values: [
      {
        key: 'ocr.lang',
        label: '글자 인식 언어',
        type: 'select',
        fallback: 'kor+eng',
        options: [['kor+eng', '한국어 + 영어'], ['kor', '한국어'], ['eng', '영어'], ['jpn', '일본어']],
      },
      { key: 'ocr.autoCopy', label: '추출한 글자 자동 복사', type: 'switch', fallback: true },
    ],
    actions: [{ key: 'drag-ocr', label: '화면에서 글자 읽기', hint: '단축키를 누르고 화면을 드래그' }],
  },
  // v1.16.0 — 이미지·화면 OCR 을 '글자 추출' 하나로 합쳤다. 설정 차례도 이 id 로 옮긴다.
  // 단축키 키(action key)는 'drag-ocr' 그대로 둔다 — 예전에 정한 글자가 그대로 살아 있다.
  'ocr-reader': {
    values: [
      {
        key: 'ocr.lang',
        label: '글자 인식 언어',
        type: 'select',
        fallback: 'kor+eng',
        options: [['kor+eng', '한국어 + 영어'], ['kor', '한국어'], ['eng', '영어'], ['jpn', '일본어']],
      },
      { key: 'ocr.autoCopy', label: '추출한 글자 자동 복사', type: 'switch', fallback: true },
    ],
    actions: [{ key: 'drag-ocr', label: '화면에서 글자 읽기', hint: '단축키를 누르고 화면을 드래그' }],
  },
  // v1.33.0 — 창 분할은 전용 조합·전용 저장소를 쓴다. 동작 목록은 js/snap-actions.js 가 기준.
  'window-snap': {
    values: [],
    actions: SNAP_ACTIONS.map((action) => ({
      key: snapShortcutKey(action.id),
      label: action.label,
      snap: true,
    })),
  },
  'bulk-rename': {
    values: [
      {
        key: 'rename.pad',
        label: '일련번호 자릿수',
        type: 'select',
        fallback: '3',
        options: [['2', '2자리 (01)'], ['3', '3자리 (001)'], ['4', '4자리 (0001)']],
      },
    ],
    actions: [],
  },
  snippets: {
    values: [],
    actions: [],
  },
  // v1.22.0 — 녹음: 한 번 누르면 시작, 다시 누르면 중지·저장(같은 단축키 토글).
  // v1.29.0 — 모드별 단축키(일반·대면 회의·화상 회의)와 화자 수.
  'voice-recorder': {
    values: [
      {
        key: 'voice.speakers',
        label: '대면 회의 화자 수',
        type: 'select',
        fallback: '2',
        options: [['2', '2명'], ['3', '3명'], ['4', '4명']],
        hint: '대면 회의 녹음을 화자 분리할 때 씁니다. 실제 인원과 다르면 대화록의 화자 표시가 어긋납니다.',
      },
    ],
    actions: [
      {
        key: VOICE_ACTION_KEY,
        label: '일반 녹음 시작 / 중지',
        hint: '한 번 누르면 바로 녹음이 시작되고, 한 번 더 누르면 중지해 저장합니다. 창을 닫아도 녹음은 이어집니다.',
      },
      {
        key: VOICE_INPERSON_KEY,
        label: '대면 회의 녹음 시작 / 중지',
        hint: '마이크로 담고, 멈추면 화자 분리와 받아 적기로 대화록을 만듭니다.',
      },
      {
        key: VOICE_ONLINE_KEY,
        label: '화상 회의 녹음 시작 / 중지',
        hint: '내 마이크(나)와 Mac 의 시스템 오디오(상대방)를 함께 담습니다. 화면 기록 권한이 필요합니다.',
      },
    ],
  },
};

/** 값이 있는 옵션의 apply 훅을 한 번 실행한다 — 앱이 켜질 때 저장값을 Rust 에 밀어 줄 때 쓴다. */
export function applyModuleValues() {
  Object.values(MODULE_SETTINGS).forEach((entry) => {
    (entry.values || []).forEach((option) => {
      if (typeof option.apply === 'function') {
        option.apply(getFeatureValue(option.key, option.fallback));
      }
    });
  });
}

/* ------------------------- 로컬 파일 검색 첫 안내 ------------------------- */
// v1.15.1 — 파일 검색을 처음 쓴 사람에게 '홈 폴더 파일 이름을 검색한다'를 한 번만 알린다.

const FILES_NOTICE_KEY = 'tip.search.filesNotice.v1';

export function filesNoticePending() {
  try {
    return localStorage.getItem(FILES_NOTICE_KEY) !== '1';
  } catch {
    return true;
  }
}

export function markFilesNoticeShown() {
  try {
    localStorage.setItem(FILES_NOTICE_KEY, '1');
  } catch { /* 못 적어도 다음에 또 보여 줄 뿐이다 */ }
}

/** 설정 차례가 없는 모듈도 '모듈 열기' 단축키는 걸 수 있다. */
export function actionsFor(moduleId) {
  const custom = MODULE_SETTINGS[moduleId]?.actions;
  if (custom && custom.length) return custom;
  return [{ key: moduleId, label: '모듈 열기' }];
}

export function valuesFor(moduleId) {
  return MODULE_SETTINGS[moduleId]?.values || [];
}
