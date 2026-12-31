/* TIP · 음성 인식(STT) 엔진 선택 (v1.42.0)
 *
 * Mac 앱의 받아 적기(영상 편집의 자동 자막 · 녹음의 회의록)는 두 엔진 중 하나를 고른다.
 *   tinyasr(기본)  한국어 전용 · 빠르고 가벼움(약 38MB) — 앱 안 라이브러리, 외부 실행 파일 없음
 *   whisper       다국어 · 한영 혼용(약 144MB) — whisper-cli + ggml-base.bin
 * 고른 값은 localStorage('tip.sttEngine.v1') 에 두어 두 화면이 같이 쓰고, 녹음이 끝나 자동으로
 * 도는 대화록 작업도 이 값을 쓰게 Rust(voice_set_engine)에도 알린다.
 */

export const STT_ENGINE_KEY = 'tip.sttEngine.v1';
export const STT_ENGINE_EVENT = 'tip:stt-engine';

/** 화면에 보여 줄 두 엔진 — 크기는 실제 내려받는 자산의 크기(약 38MB · 약 144MB). */
export const STT_ENGINES = [
  {
    id: 'tinyasr',
    label: 'tinyasr',
    tag: '기본',
    note: '한국어 · 빠르고 가벼움 · 약 38MB',
    detail: '한국어 전용 모델(약 38MB)을 앱 안에서 바로 받아 적습니다.',
    size: 38 * 1024 * 1024,
  },
  {
    id: 'whisper',
    label: 'whisper.cpp',
    tag: '다국어',
    note: '다국어 · 한영 혼용 · 약 144MB',
    detail: '여러 언어를 섞어 말해도 받아 적습니다(약 144MB).',
    size: 144 * 1024 * 1024,
  },
];

function normalize(id) {
  return String(id || '').trim().toLowerCase().startsWith('whisper') ? 'whisper' : 'tinyasr';
}

export function getSttEngine() {
  try {
    return normalize(localStorage.getItem(STT_ENGINE_KEY));
  } catch {
    return 'tinyasr';
  }
}

export function sttEngineInfo(id) {
  const key = normalize(id);
  return STT_ENGINES.find((item) => item.id === key) || STT_ENGINES[0];
}

/** Rust 가 기억하는 음성 인식 엔진을 화면의 고른 값과 맞춘다(녹음 뒤 자동 대화록 작업이 쓴다). */
export function syncSttEngine(id = getSttEngine()) {
  const core = window.__TAURI__ && window.__TAURI__.core;
  if (!core || typeof core.invoke !== 'function') return Promise.resolve(normalize(id));
  try {
    return Promise.resolve(core.invoke('voice_set_engine', { engine: normalize(id) }))
      .catch(() => normalize(id));
  } catch {
    return Promise.resolve(normalize(id));
  }
}

/** 고른 엔진을 저장하고 다른 화면·Rust 에 알린다. */
export function setSttEngine(id) {
  const key = normalize(id);
  try { localStorage.setItem(STT_ENGINE_KEY, key); } catch { /* 저장 못 해도 이번 실행은 쓴다 */ }
  try { window.dispatchEvent(new CustomEvent(STT_ENGINE_EVENT, { detail: { engine: key } })); } catch { /* 옛 웹뷰 */ }
  syncSttEngine(key);
  return key;
}

/** 다른 창(영상 편집 ↔ 녹음)에서 엔진을 바꾸면 알려 준다. */
export function onSttEngineChange(callback) {
  if (typeof callback !== 'function') return () => {};
  const local = (event) => callback(normalize(event && event.detail && event.detail.engine));
  const storage = (event) => { if (event.key === STT_ENGINE_KEY) callback(getSttEngine()); };
  window.addEventListener(STT_ENGINE_EVENT, local);
  window.addEventListener('storage', storage);
  return () => {
    window.removeEventListener(STT_ENGINE_EVENT, local);
    window.removeEventListener('storage', storage);
  };
}
