/**
 * TIP · 번역 (translator) — v1.36.0, Mac 앱 전용
 *
 * Apple 이 macOS 에 넣어 둔 온디바이스 번역(Translation 프레임워크)을 쓴다.
 *   · API 키도, 서버도, 요금도 없다. 원문과 번역문은 **이 Mac 안에서만** 오간다
 *     (Apple 은 앱 번들 ID·언어 쌍 같은 사용 지표만 볼 수 있고 내용은 보지 않는다).
 *   · 실제 번역은 Rust(native.rs)가 도우미(tip-translate)를 띄워 한다 — 언어 팩이 없거나
 *     macOS 가 낮으면 그 이유를 그대로 화면에 적는다.
 *
 * 화면
 *   · 원문/번역 두 칸(넓으면 나란히, 좁으면 위아래) · 자동 감지 + 주요 언어 · ⇄ 원클릭 교체
 *   · 글자 수 · 복사 · 듣기(TTS) · 최근 번역 20건(이 기기에만, 지우기 가능)
 *
 * 웹(PWA)에서는 macOnly 라 홈·검색에 나오지 않는다(설정 > API · 오픈소스 에서는 안내).
 */

import { el } from '../../js/ui.js';

const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h9"/><path d="M8.5 5c0 4.5-2 7.5-4.5 9"/><path d="M6.5 8.5c.9 2.4 2.6 4.3 5 5.2"/><path d="M12.5 20l4-10 4 10"/><path d="M13.9 16.6h5.2"/></svg>';

const TAURI = () => !!(window.__TAURI__ && window.__TAURI__.core);

/** Apple 번역이 다루는 언어 — 도우미(tip-translate)의 목록과 같은 순서로 둔다. */
const LANGUAGES = [
  { code: 'ko', name: '한국어', speech: 'ko-KR' },
  { code: 'en', name: '영어', speech: 'en-US' },
  { code: 'ja', name: '일본어', speech: 'ja-JP' },
  { code: 'zh-Hans', name: '중국어(간체)', speech: 'zh-CN' },
  { code: 'zh-Hant', name: '중국어(번체)', speech: 'zh-TW' },
  { code: 'es', name: '스페인어', speech: 'es-ES' },
  { code: 'fr', name: '프랑스어', speech: 'fr-FR' },
  { code: 'de', name: '독일어', speech: 'de-DE' },
  { code: 'it', name: '이탈리아어', speech: 'it-IT' },
  { code: 'pt', name: '포르투갈어', speech: 'pt-PT' },
  { code: 'ru', name: '러시아어', speech: 'ru-RU' },
  { code: 'vi', name: '베트남어', speech: 'vi-VN' },
  { code: 'th', name: '태국어', speech: 'th-TH' },
  { code: 'id', name: '인도네시아어', speech: 'id-ID' },
  { code: 'ar', name: '아랍어', speech: 'ar-SA' },
  { code: 'hi', name: '힌디어', speech: 'hi-IN' },
  { code: 'nl', name: '네덜란드어', speech: 'nl-NL' },
  { code: 'pl', name: '폴란드어', speech: 'pl-PL' },
  { code: 'tr', name: '터키어', speech: 'tr-TR' },
  { code: 'uk', name: '우크라이나어', speech: 'uk-UA' },
];

const PAIR_KEY = 'tip.translator.pair.v1';
const HISTORY_KEY = 'tip.translator.history.v1';
const HISTORY_MAX = 20;
const TEXT_MAX = 5000;

function languageOf(code) {
  return LANGUAGES.find((item) => item.code === code) || { code, name: code, speech: code };
}

function readPair() {
  try {
    const stored = JSON.parse(localStorage.getItem(PAIR_KEY) || 'null');
    if (stored && typeof stored.from === 'string' && typeof stored.to === 'string') {
      return { from: stored.from, to: stored.to };
    }
  } catch { /* 저장값이 깨졌으면 기본값 */ }
  // 처음 열면: 원문은 자동, 번역은 영어. (한국어 원문을 넣으면 자동으로 한국어 → 영어가 된다)
  return { from: 'auto', to: 'en' };
}

function writePair(pair) {
  try {
    localStorage.setItem(PAIR_KEY, JSON.stringify({ from: pair.from, to: pair.to }));
  } catch { /* 저장하지 못하면 이번에만 */ }
}

function readHistory() {
  try {
    const stored = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    return Array.isArray(stored) ? stored.filter((item) => item && item.sourceText && item.targetText) : [];
  } catch {
    return [];
  }
}

function writeHistory(list) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, HISTORY_MAX)));
  } catch { /* 저장하지 못하면 이번에만 */ }
}

function cleanHistory(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

const module = {
  id: 'translator',
  name: '번역',
  shortName: '번역',
  kind: 'tool',
  category: 'docs',
  version: '1.36.0',
  width: 'work',
  macOnly: true,
  badge: 'Mac',
  subtitle: 'Apple 온디바이스 번역, 키도 서버도 없이',
  description: 'Mac 에 들어 있는 Apple 번역으로 영어, 일본어, 중국어 등 20개 언어를 옮깁니다. API 키도 요금도 없고, 원문과 번역문이 이 Mac 밖으로 나가지 않습니다. 원문과 번역 나란히 보기, 원클릭 교체, 복사, 듣기, 최근 번역 20건을 담았습니다.',
  icon: ICON,
  defaultEnabled: true,
  defaultPinned: false,

  mount(root, ctx) {
    const controller = new AbortController();
    const { signal } = controller;
    const toast = (ctx && ctx.toast) || (() => {});
    const invoke = TAURI() ? window.__TAURI__.core.invoke : null;

    let pair = readPair();
    let languages = LANGUAGES.map((item) => ({ ...item, installed: false }));
    let busy = false;
    let lastResult = null;
    let speaking = false;
    let statusTimer = null;

    root.innerHTML = `
      <div class="tr">
        <div class="tr-langs">
          <label class="tr-pick">
            <span class="tr-pick-label">원문</span>
            <select class="tr-select" id="tr-from" aria-label="원문 언어"></select>
          </label>
          <button class="tr-swap" id="tr-swap" type="button" aria-label="원문과 번역 언어 바꾸기" title="언어 바꾸기(⇄)">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8.5h13"/><path d="M14 5.5l3 3-3 3"/><path d="M20 15.5H7"/><path d="M10 12.5l-3 3 3 3"/></svg>
          </button>
          <label class="tr-pick">
            <span class="tr-pick-label">번역</span>
            <select class="tr-select" id="tr-to" aria-label="번역할 언어"></select>
          </label>
        </div>

        <div class="tr-panes">
          <section class="tr-pane" aria-label="원문">
            <div class="tr-pane-head">
              <span class="tr-pane-title">원문</span>
              <span class="tr-count" id="tr-from-count">0 / ${TEXT_MAX.toLocaleString('ko-KR')}</span>
            </div>
            <textarea class="tr-input" id="tr-input" maxlength="${TEXT_MAX}" spellcheck="false"
              placeholder="번역할 글을 붙여넣거나 입력하세요. ⌘Enter 로 번역합니다."></textarea>
            <div class="tr-tools">
              <button class="tr-tool" id="tr-paste" type="button">붙여넣기</button>
              <button class="tr-tool" id="tr-clear" type="button">지우기</button>
            </div>
          </section>

          <section class="tr-pane" aria-label="번역">
            <div class="tr-pane-head">
              <span class="tr-pane-title">번역</span>
              <span class="tr-count" id="tr-out-count">0자</span>
            </div>
            <div class="tr-output is-empty" id="tr-output" aria-live="polite">번역한 글이 여기에 나옵니다.</div>
            <div class="tr-tools">
              <button class="tr-tool" id="tr-copy" type="button">복사</button>
              <button class="tr-tool" id="tr-speak" type="button">듣기</button>
              <button class="tr-tool" id="tr-again" type="button">다시 번역</button>
            </div>
          </section>
        </div>

        <div class="tr-run-row">
          <button class="primary-btn tr-run" id="tr-run" type="button">번역</button>
          <p class="tr-status" id="tr-status" role="status">번역 엔진을 확인하는 중…</p>
        </div>
        <div class="tr-status-action" id="tr-status-action" hidden></div>

        <details class="tr-history" id="tr-history-box">
          <summary class="tr-history-head">
            <span id="tr-history-title">최근 번역</span>
            <span class="tr-history-hint">이 기기에만 저장됩니다</span>
          </summary>
          <div class="tr-history-body">
            <div class="tr-history-list" id="tr-history-list"></div>
            <div class="tr-history-foot">
              <button class="tr-tool" id="tr-history-clear" type="button">기록 지우기</button>
            </div>
          </div>
        </details>

        <p class="op-note">Apple 번역을 이 Mac 안에서 돌립니다. 원문과 번역문은 어디로도 보내지 않습니다. 언어 팩은 시스템 설정 &gt; 일반 &gt; 언어 및 지역 &gt; 번역 언어 에서 관리합니다.</p>
      </div>
    `;

    const fromSelect = root.querySelector('#tr-from');
    const toSelect = root.querySelector('#tr-to');
    const swapBtn = root.querySelector('#tr-swap');
    const input = root.querySelector('#tr-input');
    const output = root.querySelector('#tr-output');
    const fromCount = root.querySelector('#tr-from-count');
    const outCount = root.querySelector('#tr-out-count');
    const statusEl = root.querySelector('#tr-status');
    const statusAction = root.querySelector('#tr-status-action');
    const runBtn = root.querySelector('#tr-run');
    const historyTitle = root.querySelector('#tr-history-title');
    const historyList = root.querySelector('#tr-history-list');

    function fillSelects() {
      const all = languages.map((item) => ({ ...item }));
      fromSelect.innerHTML = '';
      toSelect.innerHTML = '';
      fromSelect.append(el('option', { value: 'auto', text: '자동 감지' }));
      all.forEach((item) => {
        fromSelect.append(el('option', { value: item.code, text: item.installed ? item.name : `${item.name} · 팩 필요` }));
        toSelect.append(el('option', { value: item.code, text: item.installed ? item.name : `${item.name} · 팩 필요` }));
      });
      fromSelect.value = all.some((item) => item.code === pair.from) ? pair.from : 'auto';
      toSelect.value = all.some((item) => item.code === pair.to) ? pair.to : 'en';
    }

    function setStatus(text, tone) {
      statusEl.textContent = text || '';
      statusEl.className = `tr-status${tone ? ` is-${tone}` : ''}`;
    }

    function setStatusAction(node) {
      statusAction.innerHTML = '';
      if (!node) {
        statusAction.hidden = true;
        return;
      }
      statusAction.hidden = false;
      statusAction.append(node);
    }

    function openLanguageSettings() {
      if (!invoke) return;
      invoke('open_system_pane', { kind: 'language' })
        .then(() => toast("시스템 설정의 '언어 및 지역'을 열었습니다"))
        .catch(() => toast('시스템 설정을 열지 못했습니다'));
    }

    function settingsButton() {
      const button = el('button', { class: 'tr-tool tr-settings-link', type: 'button', text: '언어 및 지역 열기' });
      button.addEventListener('click', openLanguageSettings);
      return button;
    }

    /** 고른 언어 쌍이 지금 번역할 수 있는지 확인해 상태 줄에 적는다. */
    async function checkStatus() {
      if (!invoke) {
        setStatus('이 기능은 Mac 앱에서 동작합니다.');
        return;
      }
      const from = fromSelect.value;
      const to = toSelect.value;
      if (from === to) {
        setStatus('원문과 번역할 언어가 같습니다. ⇄ 로 바꿔 보세요.', 'warn');
        setStatusAction(null);
        return;
      }
      try {
        const info = await invoke('translate_status', { from, to });
        if (!info) {
          setStatus('번역 엔진을 확인하지 못했습니다.');
          return;
        }
        if (info.status === 'installed') {
          const fromName = from === 'auto' ? '자동 감지' : languageOf(from).name;
          setStatus(`${fromName} → ${languageOf(to).name} · 기기 안에서 바로 번역합니다`, 'ok');
          setStatusAction(null);
        } else if (info.status === 'supported') {
          setStatus(info.reason || '번역 언어 팩을 먼저 내려받아야 합니다.', 'warn');
          setStatusAction(settingsButton());
        } else if (info.status === 'unsupported') {
          setStatus(info.reason || '이 언어 쌍은 번역할 수 없습니다.', 'warn');
          setStatusAction(null);
        } else if (info.reason) {
          setStatus(info.reason, 'warn');
          setStatusAction(null);
        } else {
          setStatus('원문을 넣으면 언어를 알아내 바로 번역합니다.');
          setStatusAction(null);
        }
      } catch (error) {
        setStatus(typeof error === 'string' ? error : '번역 엔진을 확인하지 못했습니다.', 'warn');
        const settings = /언어|macOS|팩/.test(String(error)) ? settingsButton() : null;
        setStatusAction(settings);
      }
    }

    function scheduleStatus() {
      if (statusTimer) clearTimeout(statusTimer);
      statusTimer = setTimeout(() => {
        statusTimer = null;
        checkStatus();
      }, 260);
    }

    function refreshCounts() {
      fromCount.textContent = `${input.value.length.toLocaleString('ko-KR')} / ${TEXT_MAX.toLocaleString('ko-KR')}`;
      // 빈 칸의 안내 문구는 글자 수로 세지 않는다.
      const measured = output.classList.contains('is-empty') ? '' : output.textContent.trim();
      outCount.textContent = `${measured.length.toLocaleString('ko-KR')}자`;
    }

    function setOutput(text) {
      output.textContent = text;
      output.classList.toggle('is-empty', !text);
      refreshCounts();
    }

    function renderHistory() {
      const list = readHistory();
      historyTitle.textContent = list.length ? `최근 번역 ${list.length}건` : '최근 번역';
      historyList.innerHTML = '';
      if (!list.length) {
        historyList.append(el('p', { class: 'tr-history-empty', text: '아직 번역한 기록이 없습니다. 번역하면 여기에 20건까지 쌓입니다.' }));
        return;
      }
      list.forEach((item, index) => {
        const row = el('button', { class: 'tr-history-row', type: 'button' });
        const head = el('span', { class: 'tr-history-meta' });
        head.append(
          el('b', { text: `${languageOf(item.from).name} → ${languageOf(item.to).name}` }),
          el('span', { class: 'tr-history-time', text: item.at ? new Date(item.at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '' }),
        );
        row.append(
          head,
          el('span', { class: 'tr-history-source', text: cleanHistory(item.sourceText).slice(0, 90) }),
          el('span', { class: 'tr-history-target', text: cleanHistory(item.targetText).slice(0, 90) }),
        );
        row.addEventListener('click', () => {
          input.value = item.sourceText;
          setOutput(item.targetText);
          fromSelect.value = LANGUAGES.some((entry) => entry.code === item.from) ? item.from : 'auto';
          toSelect.value = LANGUAGES.some((entry) => entry.code === item.to) ? item.to : 'en';
          rememberPair();
          updateSwapState();
          lastResult = { ...item };
          setStatus('기록에서 불러왔습니다. 다시 번역하려면 [번역]을 누르세요.');
          setStatusAction(null);
          input.focus();
        });
        row.dataset.index = String(index);
        historyList.append(row);
      });
    }

    function pushHistory(entry) {
      const list = readHistory().filter((item) => !(item.sourceText === entry.sourceText && item.to === entry.to));
      list.unshift(entry);
      writeHistory(list);
      renderHistory();
    }

    function rememberPair() {
      pair = { from: fromSelect.value, to: toSelect.value };
      writePair(pair);
    }

    function updateSwapState() {
      swapBtn.disabled = fromSelect.value === 'auto' || fromSelect.value === toSelect.value;
      swapBtn.setAttribute('aria-disabled', String(swapBtn.disabled));
    }

    function stopSpeaking() {
      if (typeof window.speechSynthesis === 'undefined') return;
      try { window.speechSynthesis.cancel(); } catch { /* 무시 */ }
      speaking = false;
      const button = root.querySelector('#tr-speak');
      if (button) {
        button.textContent = '듣기';
        delete button.dataset.speakLang;
      }
    }

    async function copyText(text) {
      if (!text) return;
      try {
        if (invoke) {
          await invoke('copy_text', { text });
        } else {
          await navigator.clipboard.writeText(text);
        }
        toast('번역문을 복사했습니다');
      } catch {
        try {
          await navigator.clipboard.writeText(text);
          toast('번역문을 복사했습니다');
        } catch {
          toast('복사하지 못했습니다. 긴 글을 직접 선택해 주세요.');
        }
      }
    }

    /** 실제 번역 — 자동 감지가 번역할 언어와 같으면 반대쪽으로 한 번 더 시도한다. */
    async function translate() {
      if (busy) return;
      const text = input.value.trim();
      if (!text) {
        toast('번역할 글을 먼저 넣어 주세요');
        input.focus();
        return;
      }
      if (!invoke) {
        setStatus('이 기능은 Mac 앱에서 동작합니다.');
        return;
      }

      stopSpeaking();
      busy = true;
      runBtn.disabled = true;
      runBtn.textContent = '번역 중…';
      setStatusAction(null);
      setStatus('번역하는 중…');

      let from = fromSelect.value;
      let to = toSelect.value;
      try {
        let result;
        try {
          result = await invoke('translate_text', { text, from, to });
          if (!result) throw '번역 결과가 비어 있습니다';
        } catch (error) {
          const message = String(error || '');
          const same = message.match(/same-language:([a-zA-Z-]+)/);
          if (!same) throw error;
          // 원문이 이미 번역 대상 언어다 — 반대쪽(영어 ↔ 한국어)으로 한 번만 바꿔 본다.
          const detected = same[1];
          const opposite = detected === 'en' ? 'ko' : 'en';
          if (to === opposite) throw error;
          const swapped = { from: detected, to: opposite };
          result = await invoke('translate_text', { text, from: swapped.from, to: swapped.to });
          from = swapped.from;
          to = swapped.to;
          fromSelect.value = from;
          toSelect.value = to;
          rememberPair();
          updateSwapState();
          toast(`원문이 ${languageOf(detected).name}라 ${languageOf(opposite).name}로 번역했습니다`);
        }

        setOutput(result.text);
        lastResult = { ...result, sourceText: text, from: result.source || from, to: result.target || to, at: Date.now() };
        setStatus(`${languageOf(lastResult.from).name} → ${languageOf(lastResult.to).name} · 기기 안에서 번역했습니다`, 'ok');
        pushHistory({
          from: lastResult.from,
          to: lastResult.to,
          sourceText: text,
          targetText: result.text,
          at: Date.now(),
        });
      } catch (error) {
        console.error('[TIP translator]', error);
        const message = typeof error === 'string' ? error : (error && error.message) || '번역하지 못했습니다';
        setStatus(message, 'warn');
        if (/팩|언어|macOS/.test(message)) setStatusAction(settingsButton());
      } finally {
        busy = false;
        runBtn.disabled = false;
        runBtn.textContent = '번역';
      }
    }

    function loadLanguages() {
      if (!invoke) {
        fillSelects();
        updateSwapState();
        setStatus('이 기능은 Mac 앱에서 동작합니다.');
        return;
      }
      invoke('translate_languages')
        .then((info) => {
          if (info && Array.isArray(info.supported) && info.supported.length) {
            languages = info.supported.map((item) => ({
              ...languageOf(item.code),
              name: item.name || languageOf(item.code).name,
              installed: !!item.installed,
            }));
            if (info.ready === false && info.reason) {
              setStatus(info.reason, 'warn');
            }
          }
          fillSelects();
          updateSwapState();
          checkStatus();
        })
        .catch((error) => {
          fillSelects();
          updateSwapState();
          setStatus(typeof error === 'string' ? error : '번역 언어 목록을 받지 못했습니다.', 'warn');
          setStatusAction(settingsButton());
        });
    }

    /* ------------------------------ 연결 ------------------------------ */

    input.addEventListener('input', () => {
      refreshCounts();
    });
    input.addEventListener('keydown', (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
        event.preventDefault();
        translate();
      }
    });

    fromSelect.addEventListener('change', () => {
      rememberPair();
      updateSwapState();
      scheduleStatus();
    });
    toSelect.addEventListener('change', () => {
      rememberPair();
      updateSwapState();
      scheduleStatus();
    });

    swapBtn.addEventListener('click', () => {
      const from = fromSelect.value;
      const to = toSelect.value;
      if (from === 'auto' || from === to) {
        toast('원문 언어를 고른 뒤 바꿀 수 있습니다');
        return;
      }
      fromSelect.value = to;
      toSelect.value = from;
      rememberPair();
      updateSwapState();
      const prevSource = input.value;
      if (lastResult && lastResult.text) {
        input.value = lastResult.text;
        setOutput(prevSource);
        lastResult = null;
      }
      refreshCounts();
      scheduleStatus();
      input.focus();
    });

    root.querySelector('#tr-clear').addEventListener('click', () => {
      input.value = '';
      setOutput('');
      lastResult = null;
      refreshCounts();
      setStatus('지웠습니다. 새 글을 넣어 주세요.');
      setStatusAction(null);
      input.focus();
    });

    root.querySelector('#tr-paste').addEventListener('click', async () => {
      try {
        const text = await navigator.clipboard.readText();
        if (!text) {
          toast('클립보드가 비어 있습니다');
          return;
        }
        input.value = text.slice(0, TEXT_MAX);
        refreshCounts();
        if (text.length > TEXT_MAX) toast(`클립보드가 길어 앞 ${TEXT_MAX.toLocaleString('ko-KR')}자만 넣었습니다`);
      } catch {
        toast('붙여넣지 못했습니다. ⌘V 로 붙여넣어 주세요.');
        input.focus();
      }
    });

    runBtn.addEventListener('click', translate);
    root.querySelector('#tr-again').addEventListener('click', translate);
    root.querySelector('#tr-copy').addEventListener('click', () => copyText(output.textContent.trim()));

    root.querySelector('#tr-speak').addEventListener('click', () => {
      const text = output.textContent.trim();
      if (!text) {
        toast('먼저 번역해 주세요');
        return;
      }
      if (typeof window.speechSynthesis === 'undefined') {
        toast('이 기기에서는 읽어 주기를 쓸 수 없습니다');
        return;
      }
      const button = root.querySelector('#tr-speak');
      if (speaking) {
        stopSpeaking();
        return;
      }
      try { window.speechSynthesis.cancel(); } catch { /* 무시 */ }
      const utterance = new SpeechSynthesisUtterance(text);
      const code = (lastResult && lastResult.to) || toSelect.value;
      utterance.lang = languageOf(code).speech;
      utterance.rate = 0.95;
      utterance.onend = () => {
        speaking = false;
        button.textContent = '듣기';
        delete button.dataset.speakLang;
      };
      utterance.onerror = () => {
        speaking = false;
        button.textContent = '듣기';
        delete button.dataset.speakLang;
      };
      speaking = true;
      button.textContent = '멈추기';
      // 어떤 언어로 읽는지 남긴다 — 화면에는 보이지 않고, 소리가 없는 환경에서도 확인할 수 있다.
      button.dataset.speakLang = utterance.lang;
      output.dataset.speakLang = utterance.lang;
      try {
        window.speechSynthesis.speak(utterance);
      } catch (error) {
        console.warn('[TIP translator] speech', error);
        speaking = false;
        button.textContent = '듣기';
        delete button.dataset.speakLang;
        toast('이 기기에서는 읽어 주기를 쓸 수 없습니다');
      }
    });

    root.querySelector('#tr-history-clear').addEventListener('click', () => {
      writeHistory([]);
      renderHistory();
      toast('최근 번역 기록을 지웠습니다');
    });

    signal.addEventListener('abort', () => {
      if (statusTimer) clearTimeout(statusTimer);
      stopSpeaking();
    });

    refreshCounts();
    renderHistory();
    fillSelects();
    updateSwapState();
    loadLanguages();

    return () => {
      controller.abort();
    };
  },
};

export default module;
