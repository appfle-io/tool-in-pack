/**
 * TIP · 텍스트 도구 (text-tools) — v1.31.0
 *
 * 예전 [글자 수 세기(text-counter)]와 [텍스트 비교·정리(text-diff)]를 한 화면, 두 탭으로 모았다.
 *   · 글자 수 세기 — 공백 포함·제외, 단어, 줄, UTF-8, EUC-KR 바이트, 원고지(200자) 매수, 목표까지 진행
 *   · 비교·줄 정리 — 두 글의 줄 단위 비교(LCS)와 빈 줄·중복 줄 제거, 정렬, 통계
 * 모두 기기 안에서만 처리하고 서버로 보내지 않는다.
 *
 * 모바일(390px)에서도 두 탭이 손가락으로 쉽게 눌리게(44px) 하고, 결과 숫자는 좁은 표 대신
 * 두 칸 카드 격자로 놓아 답답하게 쌓이지 않게 했다.
 *
 * 옛 주소 #/text-counter · #/text-diff 와 단축키는 app.js·feature-settings.js 가 이 모듈로 보낸다.
 */

import { formatBytes, infoTip } from '../../js/ui.js';
import { getFeatureValue, setFeatureValue } from '../../js/feature-settings.js';

const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6V4h16v2M12 4v16M8 20h8"/><path d="M17 11h3M18.5 11v6"/></svg>';

const EUC_KR_NOTE = 'EUC-KR 은 한글·한자 2바이트, 영문·숫자·공백 1바이트로 셉니다. 이모지는 EUC-KR 에 없어 2바이트로 셉니다.';
const MAX_CELLS = 4_000_000; // LCS 표 크기 상한 (약 4백만 칸 = 16MB)

const TABS = [
  { id: 'count', label: '글자 수 세기' },
  { id: 'diff', label: '비교·줄 정리' },
];

/* ------------------------------- 세기 ------------------------------- */

/** 문자(grapheme) 단위로 나눈다 — 이모지·겹받침도 한 글자. */
function graphemes(text) {
  const value = String(text || '');
  try {
    if (typeof Intl !== 'undefined' && Intl.Segmenter) {
      const segmenter = new Intl.Segmenter('ko', { granularity: 'grapheme' });
      return [...segmenter.segment(value)].map((part) => part.segment);
    }
  } catch { /* 오래된 브라우저는 아래로 */ }
  return [...value];
}

/** 단어 — 띄어쓰기 기준. 문장부호만 있는 조각은 세지 않는다. */
function words(text) {
  const value = String(text || '').trim();
  if (!value) return 0;
  try {
    if (typeof Intl !== 'undefined' && Intl.Segmenter) {
      const segmenter = new Intl.Segmenter('ko', { granularity: 'word' });
      return [...segmenter.segment(value)].filter((part) => part.isWordLike).length;
    }
  } catch { /* 아래로 */ }
  return value.split(/\s+/).filter((part) => /[\p{L}\p{N}]/u.test(part)).length;
}

/** 줄 — 마지막 빈 줄은 세지 않는다. */
function lines(text) {
  const value = String(text || '');
  if (!value) return 0;
  const parts = value.split(/\r\n|\r|\n/);
  if (parts.length > 1 && parts[parts.length - 1] === '') parts.pop();
  return parts.length;
}

function utf8Bytes(text) {
  try {
    return new TextEncoder().encode(String(text || '')).length;
  } catch {
    return 0;
  }
}

/** EUC-KR 바이트(추정) — 브라우저에는 EUC-KR 인코더가 없어 규칙으로 센다. */
function eucKrBytes(text) {
  let total = 0;
  for (const ch of String(text || '')) {
    const code = ch.codePointAt(0);
    if (code < 0x80) total += 1;
    else total += 2;
  }
  return total;
}

function countAll(text) {
  const all = graphemes(text);
  const withoutSpace = all.filter((ch) => !/\s/.test(ch));
  return {
    withSpace: all.length,
    withoutSpace: withoutSpace.length,
    words: words(text),
    lines: lines(text),
    utf8: utf8Bytes(text),
    eucKr: eucKrBytes(text),
    sheets: Math.ceil(all.length / 200),
  };
}

/* ------------------------------- 비교 ------------------------------- */

function escapeText(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function splitLines(text) {
  return text.replace(/\r\n?/g, '\n').split('\n');
}

/** 줄 단위 LCS diff. 너무 큰 입력은 자리 기준 비교로 대체한다. */
function diffLines(a, b) {
  const n = a.length;
  const m = b.length;
  if (n * m > MAX_CELLS) {
    const rows = [];
    const limit = Math.max(n, m);
    for (let i = 0; i < limit; i += 1) {
      if (i < n && i < m && a[i] === b[i]) rows.push({ type: 'same', left: i + 1, right: i + 1, text: a[i] });
      else {
        if (i < n) rows.push({ type: 'del', left: i + 1, text: a[i] });
        if (i < m) rows.push({ type: 'add', right: i + 1, text: b[i] });
      }
    }
    rows.fallback = true;
    return rows;
  }

  const width = m + 1;
  const dp = new Int32Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      dp[i * width + j] = a[i] === b[j]
        ? dp[(i + 1) * width + j + 1] + 1
        : Math.max(dp[(i + 1) * width + j], dp[i * width + j + 1]);
    }
  }

  const rows = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      rows.push({ type: 'same', left: i + 1, right: j + 1, text: a[i] });
      i += 1;
      j += 1;
    } else if (dp[(i + 1) * width + j] >= dp[i * width + j + 1]) {
      rows.push({ type: 'del', left: i + 1, text: a[i] });
      i += 1;
    } else {
      rows.push({ type: 'add', right: j + 1, text: b[j] });
      j += 1;
    }
  }
  while (i < n) { rows.push({ type: 'del', left: i + 1, text: a[i] }); i += 1; }
  while (j < m) { rows.push({ type: 'add', right: j + 1, text: b[j] }); j += 1; }
  return rows;
}

const module = {
  id: 'text-tools',
  name: '텍스트 도구',
  shortName: '텍스트',
  kind: 'tool',
  category: 'docs',
  version: '1.31.0',
  width: 'form',
  accepts: ['text/*'],
  subtitle: '글자 수 세기, 비교, 줄 정리',
  description: '글자와 단어, 바이트, 원고지 매수를 세고, 두 글을 줄 단위로 비교하고, 빈 줄과 중복 줄을 한 번에 정리합니다. 예전 [글자 수 세기]와 [텍스트 비교]를 한 곳에 모았습니다.',
  icon: ICON,
  defaultEnabled: true,
  defaultPinned: false,

  mount(root, ctx) {
    const controller = new AbortController();
    const { signal } = controller;
    const toast = ctx?.toast || (() => {});

    let target = Math.max(0, Math.floor(Number(getFeatureValue('counter.target', 0)) || 0));
    let tab = ctx?.intent?.tab === 'diff' ? 'diff' : 'count';

    root.innerHTML = `
      <div class="v16 tt">
        <div class="tip-tabs v16-tabs tt-tabs" role="tablist" aria-label="텍스트 도구 선택" id="tt-tabs">
          <button class="tip-tab v16-tab tt-tab" type="button" role="tab" data-tab="count">글자 수 세기</button>
          <button class="tip-tab v16-tab tt-tab" type="button" role="tab" data-tab="diff">비교·줄 정리</button>
        </div>

        <section class="v16-panel tt-panel" id="tt-p-count" role="tabpanel" aria-label="글자 수 세기">
          <div class="v16-field">
            <label class="v16-label" for="tc-text">글</label>
            <textarea class="v16-ta tc-ta" id="tc-text" rows="8" spellcheck="false"
                      placeholder="여기에 붙여 넣으면 바로 세어 줍니다"></textarea>
          </div>

          <div class="v16-actions">
            <button class="v16-btn" type="button" id="tc-copy">결과 복사</button>
            <button class="v16-btn" type="button" id="tc-paste">붙여넣기</button>
            <button class="v16-btn" type="button" id="tc-clear">지우기</button>
          </div>

          <div class="v16-block">
            <div class="v16-block-head"><span>세는 중</span><span class="tc-live" id="tc-live" aria-live="polite"></span></div>
            <div class="tt-grid" id="tt-counts">
              <div class="tt-stat"><span>공백 포함</span><b id="tc-with">0</b></div>
              <div class="tt-stat"><span>공백 제외</span><b id="tc-without">0</b></div>
              <div class="tt-stat"><span>단어</span><b id="tc-words">0</b></div>
              <div class="tt-stat"><span>줄</span><b id="tc-lines">0</b></div>
              <div class="tt-stat"><span>UTF-8</span><b id="tc-utf8">0 B</b></div>
              <div class="tt-stat"><span>EUC-KR</span><b id="tc-euckr">0 B</b></div>
              <div class="tt-stat"><span>원고지(200자)</span><b id="tc-sheets">0매</b></div>
            </div>
            <p class="v16-note">UTF-8 과 EUC-KR 두 가지로 셉니다${infoTip(EUC_KR_NOTE)}</p>
          </div>

          <div class="v16-block">
            <div class="v16-block-head"><span>목표 글자 수</span><span class="tc-live" id="tc-left"></span></div>
            <div class="v16-actions">
              <input class="pt-input v16-input tc-target" id="tc-target" type="number" inputmode="numeric"
                     min="0" step="10" value="${target}" aria-label="목표 글자 수">
              <span class="tc-unit">자</span>
              <button class="v16-btn" type="button" id="tc-target-clear">목표 지우기</button>
            </div>
            <div class="tc-bar" role="progressbar" aria-label="목표까지 진행" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
              <span class="tc-bar-fill" id="tc-fill"></span>
            </div>
            <p class="v16-note">공백 포함 글자 수로 셉니다.</p>
          </div>
        </section>

        <section class="v16-panel tt-panel" id="tt-p-diff" role="tabpanel" aria-label="비교와 줄 정리" hidden>
          <div class="tt-two">
            <div class="v16-field">
              <label class="v16-label" for="td-a">원본</label>
              <textarea class="v16-ta" id="td-a" rows="5" spellcheck="false" placeholder="고치기 전 글"></textarea>
            </div>
            <div class="v16-field">
              <label class="v16-label" for="td-b">수정본</label>
              <textarea class="v16-ta" id="td-b" rows="5" spellcheck="false" placeholder="고친 뒤 글"></textarea>
            </div>
          </div>
          <div class="v16-actions">
            <button class="v16-btn primary" type="button" id="td-run">비교</button>
            <button class="v16-btn" type="button" id="td-swap">좌우 바꾸기</button>
            <button class="v16-btn" type="button" id="td-clear">지우기</button>
          </div>
          <div class="td-stats" id="td-stats"></div>
          <div class="td-diff" id="td-diff">
            <p class="td-hint">두 칸에 글을 넣으면 줄 단위로 비교합니다. 입력하는 동안 자동으로 갱신됩니다.</p>
          </div>

          <details class="tt-details" id="tt-clean-box">
            <summary class="tt-summary">줄 정리 도구</summary>
            <div class="v16-field">
              <label class="v16-label" for="td-clean">정리할 글</label>
              <textarea class="v16-ta" id="td-clean" rows="6" spellcheck="false" placeholder="붙여 넣으면 글자수와 단어수, 바이트 수를 세고 한 번에 정리합니다"></textarea>
            </div>
            <div class="v16-stats" id="td-counts"></div>
            <div class="v16-actions">
              <button class="v16-btn" type="button" id="td-trim">앞뒤 공백 정리</button>
              <button class="v16-btn" type="button" id="td-blank">빈 줄 제거</button>
              <button class="v16-btn" type="button" id="td-dup">중복 줄 제거</button>
              <button class="v16-btn" type="button" id="td-asc">오름차순</button>
              <button class="v16-btn" type="button" id="td-desc">내림차순</button>
              <button class="v16-btn" type="button" id="td-undo" disabled>되돌리기</button>
              <button class="v16-btn" type="button" id="td-copy">복사</button>
            </div>
            <div class="v16-status" id="td-clean-status" hidden></div>
          </details>
        </section>
      </div>`;

    /* ------------------------------- 탭 ------------------------------- */

    const tabBar = root.querySelector('#tt-tabs');
    function selectTab(id) {
      tab = id === 'diff' ? 'diff' : 'count';
      tabBar.querySelectorAll('.tt-tab').forEach((button) => {
        const on = button.dataset.tab === tab;
        button.setAttribute('aria-selected', String(on));
        button.tabIndex = on ? 0 : -1;
      });
      root.querySelector('#tt-p-count').hidden = tab !== 'count';
      root.querySelector('#tt-p-diff').hidden = tab !== 'diff';
      if (tab === 'diff') updateCounts();
    }
    tabBar.addEventListener('click', (event) => {
      const button = event.target.closest('.tt-tab');
      if (!button) return;
      selectTab(button.dataset.tab);
    }, { signal });
    tabBar.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
      event.preventDefault();
      const next = tab === 'count' ? 'diff' : 'count';
      selectTab(next);
      tabBar.querySelector(`[data-tab="${next}"]`).focus();
    }, { signal });

    /* ---------------------------- 글자 수 세기 ---------------------------- */

    const textEl = root.querySelector('#tc-text');
    const liveEl = root.querySelector('#tc-live');
    const leftEl = root.querySelector('#tc-left');
    const targetEl = root.querySelector('#tc-target');
    const fillEl = root.querySelector('#tc-fill');
    const barEl = root.querySelector('.tc-bar');
    let last = countAll('');

    const formatNumber = (value) => Number(value).toLocaleString('ko-KR');

    function paint() {
      const result = countAll(textEl.value);
      last = result;
      root.querySelector('#tc-with').textContent = formatNumber(result.withSpace);
      root.querySelector('#tc-without').textContent = formatNumber(result.withoutSpace);
      root.querySelector('#tc-words').textContent = formatNumber(result.words);
      root.querySelector('#tc-lines').textContent = formatNumber(result.lines);
      root.querySelector('#tc-utf8').textContent = `${formatNumber(result.utf8)} B`;
      root.querySelector('#tc-euckr').textContent = `${formatNumber(result.eucKr)} B`;
      root.querySelector('#tc-sheets').textContent = `${formatNumber(result.sheets)}매`;
      liveEl.textContent = `${formatNumber(result.withSpace)}자`;
      paintTarget(result.withSpace);
    }

    function paintTarget(length) {
      target = Math.max(0, Math.floor(Number(targetEl.value) || 0));
      const percent = target > 0 ? Math.min(100, Math.round((length / target) * 100)) : 0;
      fillEl.style.width = `${percent}%`;
      barEl.setAttribute('aria-valuenow', String(percent));
      barEl.classList.toggle('is-over', target > 0 && length > target);
      if (!target) {
        leftEl.textContent = '목표를 정하면 남은 글자를 셉니다';
        return;
      }
      const left = target - length;
      leftEl.textContent = left > 0
        ? `${formatNumber(left)}자 남음`
        : (left === 0 ? '목표와 같습니다' : `${formatNumber(-left)}자 넘음`);
    }

    textEl.addEventListener('input', paint, { signal });
    targetEl.addEventListener('input', () => {
      setFeatureValue('counter.target', Math.max(0, Math.floor(Number(targetEl.value) || 0)));
      paintTarget(last.withSpace);
    }, { signal });

    root.querySelector('#tc-target-clear').addEventListener('click', () => {
      targetEl.value = '0';
      setFeatureValue('counter.target', 0);
      paintTarget(last.withSpace);
    }, { signal });

    root.querySelector('#tc-clear').addEventListener('click', () => {
      textEl.value = '';
      paint();
      textEl.focus();
    }, { signal });

    root.querySelector('#tc-copy').addEventListener('click', async () => {
      const summary = [
        `공백 포함 ${formatNumber(last.withSpace)}자`,
        `공백 제외 ${formatNumber(last.withoutSpace)}자`,
        `단어 ${formatNumber(last.words)}개`,
        `줄 ${formatNumber(last.lines)}개`,
        `UTF-8 ${formatNumber(last.utf8)} B`,
        `EUC-KR ${formatNumber(last.eucKr)} B`,
        `원고지 ${formatNumber(last.sheets)}매`,
      ].join('\n');
      try {
        await navigator.clipboard.writeText(summary);
        toast('글자 수 결과를 복사했습니다');
      } catch {
        toast('복사하지 못했습니다');
      }
    }, { signal });

    root.querySelector('#tc-paste').addEventListener('click', async () => {
      try {
        const text = await navigator.clipboard.readText();
        if (!text) {
          toast('클립보드가 비어 있습니다');
          return;
        }
        textEl.value = text;
        paint();
        toast('붙여 넣었습니다');
      } catch {
        toast('클립보드를 읽지 못했습니다. 입력칸을 길게 눌러 붙여 넣어 주세요');
      }
    }, { signal });

    /* ------------------------------ 비교 ------------------------------ */

    const areaA = root.querySelector('#td-a');
    const areaB = root.querySelector('#td-b');
    const diffEl = root.querySelector('#td-diff');
    const statsEl = root.querySelector('#td-stats');

    function compare() {
      const leftText = areaA.value;
      const rightText = areaB.value;
      if (!leftText && !rightText) {
        statsEl.innerHTML = '';
        diffEl.innerHTML = '<p class="td-hint">두 칸에 글을 넣으면 줄 단위로 비교합니다. 입력하는 동안 자동으로 갱신됩니다.</p>';
        return;
      }
      const rows = diffLines(splitLines(leftText), splitLines(rightText));
      const counts = { same: 0, add: 0, del: 0 };
      rows.forEach((row) => { counts[row.type] += 1; });
      statsEl.innerHTML = `
        <span class="td-chip add">추가 ${counts.add}줄</span>
        <span class="td-chip del">삭제 ${counts.del}줄</span>
        <span class="td-chip same">동일 ${counts.same}줄</span>
        <span class="td-chip">전체 ${rows.length}줄</span>`;
      if (rows.fallback) {
        statsEl.insertAdjacentHTML('beforeend', '<span class="td-chip warn">줄이 너무 많아 자리 기준으로 비교했습니다</span>');
      }
      const LABEL = { same: '동일', add: '추가', del: '삭제' };
      const html = rows.map((row) => `
        <div class="td-row ${row.type}">
          <span class="td-ln">${row.left ?? ''}</span>
          <span class="td-ln">${row.right ?? ''}</span>
          <span class="td-sign" aria-label="${LABEL[row.type]}">${row.type === 'add' ? '+' : row.type === 'del' ? '−' : ' '}</span>
          <span class="td-text">${escapeText(row.text)}</span>
        </div>`).join('');
      diffEl.innerHTML = html || '<p class="td-hint">차이가 없습니다.</p>';
    }

    function scheduleCompare() {
      clearTimeout(compare.timer);
      compare.timer = setTimeout(compare, 220);
    }

    areaA.addEventListener('input', scheduleCompare, { signal });
    areaB.addEventListener('input', scheduleCompare, { signal });
    root.querySelector('#td-run').addEventListener('click', compare, { signal });
    root.querySelector('#td-swap').addEventListener('click', () => {
      const a = areaA.value;
      areaA.value = areaB.value;
      areaB.value = a;
      compare();
    }, { signal });
    root.querySelector('#td-clear').addEventListener('click', () => {
      areaA.value = '';
      areaB.value = '';
      compare();
      areaA.focus();
    }, { signal });

    /* ---------------------------- 줄 정리 ---------------------------- */

    const clean = root.querySelector('#td-clean');
    const countsEl = root.querySelector('#td-counts');
    const cleanStatus = root.querySelector('#td-clean-status');
    const undoBtn = root.querySelector('#td-undo');
    let undoValue = null;

    function setCleanStatus(kind, text) {
      cleanStatus.hidden = !text;
      cleanStatus.className = `v16-status${kind ? ` ${kind}` : ''}`;
      cleanStatus.textContent = text || '';
    }

    function stats(value) {
      const chars = value.length;
      const withoutSpace = value.replace(/\s/g, '').length;
      const wordCount = value.trim() ? value.trim().split(/\s+/).length : 0;
      return {
        chars,
        withoutSpace,
        words: wordCount,
        lines: value ? splitLines(value).length : 0,
        bytes: new TextEncoder().encode(value).length,
      };
    }

    function updateCounts() {
      const s = stats(clean.value);
      const items = [
        ['글자 (공백 포함)', s.chars.toLocaleString()],
        ['글자 (공백 제외)', s.withoutSpace.toLocaleString()],
        ['단어', s.words.toLocaleString()],
        ['줄', s.lines.toLocaleString()],
        ['UTF-8', formatBytes(s.bytes)],
      ];
      countsEl.innerHTML = items.map(([label, valueText]) => `
        <div class="v16-stat"><b>${valueText}</b><span>${label}</span></div>`).join('');
    }

    function scheduleCounts() {
      clearTimeout(updateCounts.timer);
      updateCounts.timer = setTimeout(updateCounts, 150);
    }

    function applyTransform(fn, message) {
      const before = clean.value;
      if (!before) {
        setCleanStatus('warn', '정리할 텍스트를 먼저 넣으세요.');
        return;
      }
      const after = fn(before);
      if (after === before) {
        setCleanStatus('warn', message === '앞뒤 공백 정리' ? '정리할 공백이 없습니다.' : '바뀐 내용이 없습니다.');
        return;
      }
      undoValue = before;
      undoBtn.disabled = false;
      clean.value = after;
      updateCounts();
      setCleanStatus('ok', `${message}. ${splitLines(before).length}줄 → ${splitLines(after).length}줄`);
    }

    clean.addEventListener('input', scheduleCounts, { signal });
    root.querySelector('#tt-clean-box').addEventListener('toggle', (event) => {
      if (event.target.open) updateCounts();
    }, { signal });

    root.querySelector('#td-trim').addEventListener('click', () => {
      applyTransform((text) => text.split('\n').map((line) => line.trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim(), '앞뒤 공백 정리');
    }, { signal });

    root.querySelector('#td-blank').addEventListener('click', () => {
      applyTransform((text) => text.split('\n').filter((line) => line.trim() !== '').join('\n'), '빈 줄 제거');
    }, { signal });

    root.querySelector('#td-dup').addEventListener('click', () => {
      applyTransform((text) => {
        const seen = new Set();
        return text.split('\n').filter((line) => {
          const key = line.trim();
          if (!key) return true;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        }).join('\n');
      }, '중복 줄 제거');
    }, { signal });

    root.querySelector('#td-asc').addEventListener('click', () => {
      applyTransform((text) => text.split('\n').sort((a, b) => a.localeCompare(b, 'ko')).join('\n'), '오름차순 정렬');
    }, { signal });

    root.querySelector('#td-desc').addEventListener('click', () => {
      applyTransform((text) => text.split('\n').sort((a, b) => b.localeCompare(a, 'ko')).join('\n'), '내림차순 정렬');
    }, { signal });

    undoBtn.addEventListener('click', () => {
      if (undoValue === null) return;
      clean.value = undoValue;
      undoValue = null;
      undoBtn.disabled = true;
      updateCounts();
      setCleanStatus('ok', '되돌렸습니다.');
    }, { signal });

    root.querySelector('#td-copy').addEventListener('click', async () => {
      if (!clean.value) return toast('복사할 텍스트가 없습니다');
      try {
        await navigator.clipboard.writeText(clean.value);
        toast('복사했습니다');
      } catch {
        toast('복사하지 못했습니다');
      }
    }, { signal });

    updateCounts();

    // v1.16.0 — '이어서 하기'로 넘어온 글자. 비교 탭이면 원본 칸, 아니면 글자 수 칸에 넣는다.
    const continued = ctx?.takeContinue ? ctx.takeContinue() : null;
    if (continued && typeof continued.text === 'string') {
      if (tab === 'diff') {
        areaA.value = continued.text;
        areaA.dispatchEvent(new Event('input', { bubbles: true }));
      } else {
        textEl.value = continued.text;
        paint();
      }
    }

    selectTab(tab);
    paint();
    if (tab === 'count') textEl.focus({ preventScroll: true });

    return () => {
      clearTimeout(compare.timer);
      clearTimeout(updateCounts.timer);
      controller.abort();
    };
  },
};

export default module;
