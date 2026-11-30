/* TIP · 임시 보관함 저장소 다리 (v1.35.1, Mac 앱 전용)
 *
 * v1.35.0 까지는 담은 파일이 노치 창의 메모리에만 있어서, 노치 창이 없으면 메뉴 막대 팝오버의
 * 임시 보관함이 빈 껍데기였다(빼기·모두 비우기가 아무 일도 하지 않음). v1.35.1 부터는
 * Rust(mac/src-tauri/src/shelf.rs)가 보관함의 주인이다 — 파일을 앱 데이터 폴더에 복사해 두고
 * 노치·팝오버·반원이 같은 목록을 본다. 앱을 끄면 비워진다.
 *
 * 이 파일은 그 저장소를 화면에서 쓰기 쉽게 감싼 것뿐이다. 새로 저장하는 값은 없다.
 */

const TAURI = !!(window.__TAURI__ && window.__TAURI__.core);
const core = TAURI ? window.__TAURI__.core : null;
const tauriEvent = TAURI && window.__TAURI__.event ? window.__TAURI__.event : null;

export const SHELF_SUMMARY_KEY = 'tip.shelf.summary.v1';
export const SHELF_CHANGED = 'tip://shelf-changed';

function message(error) {
  if (!error) return '알 수 없는 오류입니다';
  if (typeof error === 'string') return error;
  return String(error.message || error);
}

export function shelfAvailable() {
  return TAURI;
}

function normalize(items) {
  return (Array.isArray(items) ? items : [])
    .filter((item) => item && item.id)
    .map((item) => ({
      id: String(item.id),
      name: String(item.name || '파일'),
      kind: String(item.kind || ''),
      size: Number(item.size) || 0,
      added: Number(item.added) || 0,
      path: String(item.path || ''),
    }));
}

/** 지금 보관함 목록 — 앱을 끄면 빈 배열. */
export async function listShelf() {
  if (!TAURI) return [];
  try {
    return normalize(await core.invoke('shelf_list'));
  } catch {
    return [];
  }
}

/** Finder 에서 끌어다 놓은 경로를 담는다(드롭 직후에만 허용되는 경로). */
export async function addShelfPaths(paths) {
  const list = (Array.isArray(paths) ? paths : []).filter((path) => typeof path === 'string' && path.trim());
  if (!TAURI || !list.length) return { items: await listShelf(), added: 0, problem: '' };
  try {
    const result = await core.invoke('shelf_add_paths', { paths: list });
    return {
      items: normalize(result && result.items),
      added: Number(result && result.added) || 0,
      problem: String((result && result.problem) || ''),
    };
  } catch (error) {
    return { items: await listShelf(), added: 0, problem: message(error) };
  }
}

/** 파일 고르기 창(NSOpenPanel)으로 담는다 — 취소하면 지금 목록 그대로. */
export async function pickShelfFiles() {
  if (!TAURI) return { items: [], added: 0, problem: 'Mac 앱에서만 됩니다' };
  try {
    const result = await core.invoke('shelf_pick');
    return {
      items: normalize(result && result.items),
      added: Number(result && result.added) || 0,
      problem: String((result && result.problem) || ''),
    };
  } catch (error) {
    return { items: await listShelf(), added: 0, problem: message(error) };
  }
}

/** 한 항목의 바이트 — 다른 모듈로 보내기·미리보기에 쓴다. */
export async function readShelf(id, maxBytes) {
  if (!TAURI || !id) throw new Error('Mac 앱에서만 됩니다');
  const raw = await core.invoke('shelf_read', maxBytes ? { id, maxBytes } : { id });
  if (raw instanceof ArrayBuffer) return new Uint8Array(raw);
  if (raw instanceof Uint8Array) return raw;
  if (raw && raw.buffer) return new Uint8Array(raw.buffer.slice(raw.byteOffset || 0, (raw.byteOffset || 0) + (raw.byteLength || 0)));
  return new Uint8Array(0);
}

/** 글자 파일 앞부분 — UTF-8 로 읽는다. */
export async function readShelfText(id) {
  if (!TAURI || !id) return '';
  const text = await core.invoke('shelf_text', { id });
  return String(text || '');
}

export async function removeShelf(id) {
  if (!TAURI || !id) return listShelf();
  try {
    return normalize(await core.invoke('shelf_remove', { id }));
  } catch {
    return listShelf();
  }
}

export async function clearShelf() {
  if (!TAURI) return;
  try {
    await core.invoke('shelf_clear');
  } catch { /* 비우지 못해도 다음에 다시 */ }
}

/** 파일을 클립보드에 '파일'로 — Finder·메일에 그대로 붙여넣는다. */
export async function copyShelf(id) {
  if (!TAURI || !id) throw new Error('Mac 앱에서만 됩니다');
  await core.invoke('shelf_copy', { id });
}

export async function openShelf(id) {
  if (!TAURI || !id) throw new Error('Mac 앱에서만 됩니다');
  await core.invoke('shelf_open', { id });
}

export async function revealShelf(id) {
  if (!TAURI || !id) throw new Error('Mac 앱에서만 됩니다');
  await core.invoke('shelf_reveal', { id });
}

/** 복사해 둔 파일을 화면에 그릴 주소 — 그림·PDF 썸네일을 IPC 로 다시 읽지 않게. */
export function shelfAssetUrl(path) {
  const value = String(path || '');
  if (!value || !TAURI) return '';
  try {
    if (typeof core.convertFileSrc === 'function') return core.convertFileSrc(value);
    if (window.__TAURI__.convertFileSrc) return window.__TAURI__.convertFileSrc(value);
  } catch { /* 주소를 못 만들면 그림 없이 */ }
  return '';
}

/** 메뉴 막대 메뉴가 읽는 요약(이름·종류·크기만) — 어느 창에서 바꿔도 같게 남긴다. */
export function publishShelfSummary(items) {
  const summary = (Array.isArray(items) ? items : []).map((item) => ({
    name: item.name,
    kind: item.kind || '',
    size: item.size || 0,
  }));
  try {
    localStorage.setItem(SHELF_SUMMARY_KEY, JSON.stringify(summary));
  } catch { /* 저장하지 못하면 다음에 다시 */ }
}

/**
 * 보관함이 바뀌면 알려 준다 — 돌려주는 함수를 부르면 그만둔다.
 * Rust 가 바꿀 때 `tip://shelf-changed` 를 보내고, 그것을 놓친 경우를 위해 가끔 목록을 다시 읽는다.
 */
export function subscribeShelf(callback, everyMs = 2500) {
  let stopped = false;
  let last = '';
  const fire = (items) => {
    if (stopped) return;
    const stamp = JSON.stringify(items || []);
    if (stamp === last) return;
    last = stamp;
    callback(items || []);
  };
  const reload = async () => {
    const items = await listShelf();
    publishShelfSummary(items);
    fire(items);
  };
  if (tauriEvent && typeof tauriEvent.listen === 'function') {
    tauriEvent.listen(SHELF_CHANGED, () => { reload().catch(() => {}); }).catch(() => {});
  }
  const timer = setInterval(() => { reload().catch(() => {}); }, everyMs);
  reload().catch(() => {});
  return () => { stopped = true; clearInterval(timer); };
}
