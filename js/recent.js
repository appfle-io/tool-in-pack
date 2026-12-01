/* TIP · 최근 사용한 모듈 (v1.16.0)
 *
 * 홈 '고정됨' 아래에 최근에 연 모듈을 최대 6개 보여 준다.
 * 이미 고정된 모듈은 '고정됨'에 있으니 빼고, 같은 모듈은 한 번만(가장 최근 자리) 남긴다.
 * 값은 이 기기의 localStorage 에만 있고 어디로도 나가지 않는다.
 */

const KEY = 'tip.recent.v1';
const ENABLED_KEY = 'tip.recent.enabled.v1';
const MAX = 20;

function read() {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) || '[]');
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.filter((id) => typeof id === 'string' && id))].slice(0, MAX);
  } catch {
    return [];
  }
}

function write(list) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)));
  } catch { /* 저장하지 못하면 이번 실행에만 남는다 */ }
  return list;
}

/** 모듈을 열 때마다 부른다 — 맨 앞으로 올린다. */
export function recordRecent(id) {
  const value = String(id || '').trim();
  if (!value) return read();
  return write([value, ...read().filter((item) => item !== value)]);
}

/** 최근 사용 목록 — limit 개까지. */
export function recentIds(limit = 6) {
  return read().slice(0, Math.max(0, limit));
}

export function getRecentEnabled() {
  try {
    return localStorage.getItem(ENABLED_KEY) !== '0';
  } catch {
    return true;
  }
}

export function setRecentEnabled(on) {
  try {
    localStorage.setItem(ENABLED_KEY, on ? '1' : '0');
  } catch { /* 저장하지 못하면 이번에만 적용된다 */ }
}

export function clearRecent() {
  write([]);
}

/** 검색창(전역 검색)도 최근 사용을 조금 더 쓴다 — 위로 올리고 싶을 때. */
export function recentRank(id) {
  const index = read().indexOf(id);
  return index < 0 ? Number.MAX_SAFE_INTEGER : index;
}

/* ---------------- 최근 파일 (v1.37.0) --------------
 * 파일을 받는 모듈의 드롭존 아래에 콤팩트하게 보여 준다. 이름·크기·시각만 남기고
 * 파일 내용은 저장하지 않는다(어디로도 나가지 않고, 기기를 떠나지 않는다).
 */
const FILES_KEY = 'tip.recentFiles.v1';
const FILES_PER_MODULE = 5;

function readFiles() {
  try {
    const parsed = JSON.parse(localStorage.getItem(FILES_KEY) || 'null');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

/** 파일을 받은 모듈의 최근 파일로 남긴다 — 같은 이름은 맨 앞으로(내용은 저장하지 않는다). */
export function recordRecentFile(moduleId, file) {
  const id = String(moduleId || '').trim();
  const name = String((file && file.name) || '').trim();
  if (!id || !name) return [];
  const all = readFiles();
  const list = Array.isArray(all[id]) ? all[id] : [];
  const entry = { name: name.slice(0, 120), size: Number(file.size) || 0, at: Date.now() };
  const next = [entry, ...list.filter((item) => item.name !== entry.name)].slice(0, FILES_PER_MODULE);
  all[id] = next;
  try {
    localStorage.setItem(FILES_KEY, JSON.stringify(all));
  } catch { /* 저장하지 못하면 이번에만 보인다 */ }
  return next;
}

/** 그 모듈에서 최근에 받은 파일 — 최신순. */
export function recentFiles(moduleId, limit = 3) {
  const list = readFiles()[String(moduleId || '')];
  return Array.isArray(list) ? list.slice(0, Math.max(0, limit)) : [];
}

export function clearRecentFiles() {
  try {
    localStorage.removeItem(FILES_KEY);
  } catch { /* 지우지 못해도 잡은 일은 없다 */ }
}
