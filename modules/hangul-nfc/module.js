/**
 * TIP · 한글 자소 복구 · 안깨짐 ZIP (hangul-nfc, v1.36.1 — 웹 + Mac)
 *
 * 맥은 파일 이름을 APFS 에 NFD(자소 분리)로 저장한다. 그래서 맥에서 만든 파일을 카톡·메일·
 * 윈도우로 보내면 `ㅎㅏㄴㄱㅡㄹ` 처럼 보인다. 이 모듈은 세 가지를 한다.
 *
 *   1. 자소 분리 텍스트 → 완성형(NFC): 붙여넣는 즉시 .normalize('NFC') 로 합치고 한 번에 복사.
 *   2. 깨진 파일·폴더 이름 복구: 드롭한 이름이 NFD 인지 진단한다. Mac 앱은 디스크의 이름을 실제로
 *      바꾸고(nfc_rename, 폴더 속까지), 웹은 이름만 바꾼 사본을 ZIP 으로 준다.
 *      단, macOS APFS 는 바꾼 이름도 다시 NFD 로 저장하므로 맥 안에서는 눈에 띄지 않는다.
 *   3. 공유용 안깨짐(NFC) ZIP: 안의 모든 이름을 NFC 로 강제하고 UTF-8 플래그를 세운 ZIP(JSZip)을
 *      만든다 — 카톡·메일·윈도우에서 풀어도 깨지지 않는다.
 *
 * 모든 처리는 이 기기 안에서만 한다. 어떤 이름·글자도 밖으로 나가지 않는다.
 */

import { confirmDialog, formatBytes } from '../../js/ui.js';

const ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 7h5M5 12h5M5 17h3"/><path d="M13 6.5 15.5 17l2.5-10.5"/><path d="M14 13h4"/></svg>`;

const TAURI = !!(window.__TAURI__ && window.__TAURI__.core);
const C = TAURI ? window.__TAURI__.core : null;

/** 이름이 자소 분리(NFD)인지 — 완성형으로 합치면 달라지는지로 본다. */
function isBroken(name) {
  return String(name).normalize('NFC') !== String(name);
}

function fixedName(name) {
  return String(name).normalize('NFC');
}

/** 오늘 날짜 — ZIP 파일 이름에 쓴다. */
function stamp() {
  const now = new Date();
  return `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
}

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** 드롭한 항목에서 파일을 모은다 — 폴더는 속까지 훑어 상대 경로를 붙인다. */
async function collectFiles(dataTransfer) {
  const items = Array.from(dataTransfer.items || []);
  const entries = items
    .map((item) => (item.webkitGetAsEntry ? item.webkitGetAsEntry() : null))
    .filter(Boolean);
  if (!entries.length) {
    return Array.from(dataTransfer.files || []).map((file) => ({ file, path: file.name }));
  }

  const out = [];
  async function walk(entry, prefix) {
    if (entry.isFile) {
      const file = await new Promise((resolve, reject) => entry.file(resolve, reject));
      out.push({ file, path: `${prefix}${file.name}` });
      return;
    }
    if (entry.isDirectory) {
      const reader = entry.createReader();
      const readBatch = () => new Promise((resolve, reject) => reader.readEntries(resolve, reject));
      let batch = await readBatch();
      while (batch.length) {
        for (const child of batch) {
          await walk(child, `${prefix}${entry.name}/`);
        }
        batch = await readBatch();
      }
    }
  }
  for (const entry of entries) {
    try {
      await walk(entry, '');
    } catch (error) {
      console.warn('[TIP hangul-nfc] 폴더를 읽지 못했습니다', error);
    }
  }
  return out;
}

const module = {
  id: 'hangul-nfc',
  accepts: ['*/*'],
  name: '한글 자소 복구',
  shortName: '한글 복구',
  kind: 'tool',
  category: 'file',
  version: '1.36.1',
  subtitle: '자소 분리 복구, 안깨짐 ZIP',
  description: '자소가 풀린 글자를 완성형으로 합치고(ㅎㅏㄴㄱㅡㄹ → 한글), 맥에서 이름이 깨진 파일과 폴더를 고치며, 카톡이나 윈도우에서 안 깨지는 UTF-8 ZIP 을 만듭니다.',
  icon: ICON,
  defaultEnabled: true,
  defaultPinned: false,

  mount(root, ctx) {
    const controller = new AbortController();
    const { signal } = controller;
    const toast = ctx?.toast || (() => {});

    root.innerHTML = `
      <div class="v16 hg">
        <section class="hg-block" id="hg-text-block">
          <div class="v16-block-head"><span>1. 자소 분리 글자 합치기</span><span class="ocr-count" id="hg-text-count"></span></div>
          <p class="v16-note">붙여넣으면 바로 완성형(NFC)으로 합칩니다. 맥에서 복사한 파일 이름·글자가 ㅎㅏㄴㄱㅡㄹ 처럼 풀려 있을 때 쓰세요.</p>
          <textarea class="pt-input hg-textarea" id="hg-text" rows="4" spellcheck="false" placeholder="ㅎㅏㄴㄱㅡㄹ 처럼 자소가 풀린 글을 붙여넣으세요"></textarea>
          <div class="v16-actions">
            <button class="v16-btn primary" type="button" id="hg-copy">완성형으로 복사</button>
            <button class="v16-btn" type="button" id="hg-clear">지우기</button>
          </div>
          <div class="v16-status" id="hg-text-status" hidden></div>
        </section>

        <section class="hg-block" id="hg-files-block">
          <div class="v16-block-head"><span>2. 깨진 파일·폴더 이름 복구</span><span class="ocr-count" id="hg-file-count"></span></div>
          <p class="v16-note">${TAURI
            ? 'Finder 에서 파일이나 폴더를 끌어다 놓으면 이름이 자소 분리인지 보고, 디스크의 이름을 실제로 고칩니다(폴더는 속까지).'
            : '파일을 고르면 이름이 자소 분리인지 보고, 이름만 고친 ZIP 사본을 만들어 드립니다. 원본은 그대로 둡니다.'}</p>
          <div class="dr-empty hg-drop" id="hg-file-drop">
            <div class="dz-icon">${ICON}</div>
            <button class="v16-btn primary" type="button" id="hg-file-browse">파일 선택</button>
            <p>${TAURI ? '파일·폴더를 끌어다 놓거나 파일 선택을 누르세요' : '여러 파일을 고를 수 있습니다'}</p>
          </div>
          <input type="file" id="hg-file-input" class="sr-only" multiple>
          <div class="hg-list" id="hg-file-list" role="list" hidden></div>
          <div class="v16-actions" id="hg-file-actions" hidden>
            <button class="v16-btn primary" type="button" id="hg-file-apply">이름 복구</button>
            <button class="v16-btn" type="button" id="hg-file-zip">복구한 이름으로 ZIP</button>
            <button class="v16-btn" type="button" id="hg-file-clear">목록 비우기</button>
          </div>
          <div class="v16-status" id="hg-file-status" hidden></div>
        </section>

        <section class="hg-block" id="hg-zip-block">
          <div class="v16-block-head"><span>3. 공유용 안깨짐 ZIP</span><span class="ocr-count" id="hg-zip-count"></span></div>
          <p class="v16-note">안의 모든 이름을 완성형으로 바꾸고 UTF-8 플래그를 세운 ZIP 입니다. 카톡·메일·윈도우에서 풀어도 이름이 깨지지 않습니다.</p>
          <div class="dr-empty hg-drop" id="hg-zip-drop">
            <div class="dz-icon">${ICON}</div>
            <button class="v16-btn primary" type="button" id="hg-zip-browse">파일·폴더 선택</button>
            <p>ZIP 에 담을 파일을 끌어다 놓으세요</p>
          </div>
          <input type="file" id="hg-zip-input" class="sr-only" multiple>
          <div class="hg-list" id="hg-zip-list" role="list" hidden></div>
          <div class="v16-actions" id="hg-zip-actions" hidden>
            <button class="v16-btn primary" type="button" id="hg-zip-make">NFC ZIP 만들기</button>
            <button class="v16-btn" type="button" id="hg-zip-reveal" hidden>Finder에서 보기</button>
            <button class="v16-btn" type="button" id="hg-zip-clear">목록 비우기</button>
          </div>
          <div class="v16-status" id="hg-zip-status" hidden></div>
        </section>
      </div>`;

    const $ = (selector) => root.querySelector(selector);
    const textEl = $('#hg-text');
    const textCount = $('#hg-text-count');
    const textStatus = $('#hg-text-status');
    const fileList = $('#hg-file-list');
    const fileCount = $('#hg-file-count');
    const fileActions = $('#hg-file-actions');
    const fileStatus = $('#hg-file-status');
    const zipList = $('#hg-zip-list');
    const zipCount = $('#hg-zip-count');
    const zipActions = $('#hg-zip-actions');
    const zipStatus = $('#hg-zip-status');

    function setStatus(el, text, bad) {
      el.hidden = !text;
      el.className = `v16-status${bad ? ' bad' : ''}`;
      el.textContent = text || '';
    }

    /* ------------------------- 1. 글자 합치기 ------------------------- */

    let lastFixed = 0;
    function normalizeText() {
      const before = textEl.value;
      const after = before.normalize('NFC');
      if (after !== before) {
        // 커서가 끝에 있으면 그대로 끝에 둔다(붙여넣기·타이핑 대부분이 끝자리).
        const atEnd = textEl.selectionStart === before.length;
        textEl.value = after;
        if (atEnd) textEl.setSelectionRange(after.length, after.length);
        lastFixed = before.length - after.length;
      }
      const broken = before !== after;
      const length = after.length;
      textCount.textContent = length ? `${length.toLocaleString('ko-KR')}자` : '';
      if (!length) {
        setStatus(textStatus, '', false);
        return;
      }
      setStatus(textStatus, broken
        ? `자소를 합쳤습니다${lastFixed ? ` (${lastFixed}칸 줄어듦)` : ''} · 완성형(NFC)`
        : '이미 완성형(NFC)입니다', false);
    }

    textEl.addEventListener('input', normalizeText, { signal });

    $('#hg-copy').addEventListener('click', async () => {
      const value = textEl.value.normalize('NFC');
      if (!value.trim()) {
        setStatus(textStatus, '복사할 글자가 없습니다', true);
        return;
      }
      textEl.value = value;
      try {
        if (TAURI) await C.invoke('copy_text', { text: value });
        else await navigator.clipboard.writeText(value);
        setStatus(textStatus, '완성형(NFC)으로 복사했습니다', false);
        toast('완성형으로 복사했습니다');
      } catch (error) {
        console.warn('[TIP hangul-nfc] 복사 실패', error);
        setStatus(textStatus, '복사하지 못했습니다', true);
      }
    }, { signal });

    $('#hg-clear').addEventListener('click', () => {
      textEl.value = '';
      normalizeText();
      textEl.focus();
    }, { signal });

    /* ---------------------- 2. 파일·폴더 이름 복구 ---------------------- */

    /** @type {{key:string, name:string, path:string|null, file:File|null}[]} */
    let entries = [];

    function addFiles(files) {
      for (const file of files) {
        entries.push({ key: `${file.name}:${file.size}:${Math.random().toString(36).slice(2, 7)}`, name: file.name, path: null, file });
      }
      renderFiles();
    }

    function addPaths(paths) {
      for (const path of paths) {
        const name = String(path).split('/').filter(Boolean).pop() || String(path);
        entries.push({ key: String(path), name, path: String(path), file: null });
      }
      renderFiles();
    }

    function renderFiles() {
      fileList.innerHTML = '';
      const broken = entries.filter((entry) => isBroken(entry.name)).length;
      entries.forEach((entry) => {
        const brokenRow = isBroken(entry.name);
        const line = document.createElement('div');
        line.className = `hg-row${brokenRow ? ' is-broken' : ''}`;
        line.setAttribute('role', 'listitem');
        const before = document.createElement('span');
        before.className = 'hg-name';
        before.textContent = entry.name;
        const after = document.createElement('span');
        after.className = 'hg-fixed';
        after.textContent = brokenRow ? fixedName(entry.name) : '정상';
        line.append(before, after);
        fileList.append(line);
      });
      fileList.hidden = entries.length === 0;
      fileActions.hidden = entries.length === 0;
      fileCount.textContent = entries.length
        ? `${entries.length}개 · 자소 분리 ${broken}개`
        : '';
      $('#hg-file-apply').disabled = !TAURI || broken === 0;
      $('#hg-file-zip').disabled = entries.length === 0;
      setStatus(fileStatus, entries.length && broken === 0 ? '이름이 모두 완성형입니다' : '', false);
    }

    $('#hg-file-browse').addEventListener('click', async () => {
      if (!TAURI) {
        $('#hg-file-input').click();
        return;
      }
      try {
        const paths = await C.invoke('nfc_pick');
        if (Array.isArray(paths) && paths.length) addPaths(paths);
      } catch (error) {
        console.warn('[TIP hangul-nfc] 파일 고르기 실패', error);
        setStatus(fileStatus, '파일을 고르지 못했습니다', true);
      }
    }, { signal });
    $('#hg-file-input').addEventListener('change', () => {
      const input = $('#hg-file-input');
      addFiles(Array.from(input.files || []));
      input.value = '';
    }, { signal });

    function wireDrop(dropEl, onFiles) {
      ['dragenter', 'dragover'].forEach((type) => {
        dropEl.addEventListener(type, (event) => {
          event.preventDefault();
          dropEl.classList.add('dr-over');
        }, { signal });
      });
      ['dragleave', 'drop'].forEach((type) => {
        dropEl.addEventListener(type, (event) => {
          event.preventDefault();
          dropEl.classList.remove('dr-over');
        }, { signal });
      });
      dropEl.addEventListener('drop', async (event) => {
        if (TAURI) return; // Mac 앱은 네이티브 경로(tip://files-drop)로 받는다.
        const files = await collectFiles(event.dataTransfer);
        onFiles(files);
      }, { signal });
    }

    wireDrop($('#hg-file-drop'), (files) => addFiles(files.map((item) => item.file)));

    if (TAURI && window.__TAURI__.event) {
      window.__TAURI__.event.listen('tip://files-drop', (event) => {
        const paths = Array.isArray(event.payload) ? event.payload : [];
        // 화면이 둘로 나뉘어 있어 어느 쪽에 놓였는지는 알 수 없다 — 이름 복구 목록이
        // 비어 있으면 그쪽에, 이미 있으면 ZIP 쪽에 넣는다(둘 다 차면 이름 복구 쪽).
        if (entries.length === 0) addPaths(paths);
        else if (zipEntries.length === 0) addZipPaths(paths);
        else addPaths(paths);
      }).catch(() => {});
      const setOver = (on) => root.classList.toggle('dr-over', on);
      window.__TAURI__.event.listen('tip://files-drag', (event) => setOver(!!event.payload)).catch(() => {});
    }

    $('#hg-file-clear').addEventListener('click', () => {
      entries = [];
      renderFiles();
    }, { signal });

    $('#hg-file-apply').addEventListener('click', async () => {
      if (!TAURI) {
        setStatus(fileStatus, '이름 복구는 Mac 앱에서만 디스크에 적용됩니다. [복구한 이름으로 ZIP]을 쓰세요', true);
        return;
      }
      const paths = entries.filter((entry) => entry.path).map((entry) => entry.path);
      if (!paths.length) {
        setStatus(fileStatus, 'Finder 에서 끌어다 놓은 파일·폴더만 이름을 바꿀 수 있습니다', true);
        return;
      }
      const ok = await confirmDialog({
        title: '이름 복구',
        message: `${paths.length}개 항목의 이름을 완성형(NFC)으로 바꿉니다. 폴더는 속까지 살펴봅니다. 계속할까요?`,
        okText: '복구',
        danger: false,
      });
      if (!ok) return;
      try {
        const result = await C.invoke('nfc_rename', { paths });
        const bits = [`${result.checked}개 이름 확인`, `자소 분리 ${result.broken}개`, `${result.renamed}개 복구`];
        setStatus(fileStatus, `${bits.join(' · ')}${result.failed.length ? ` · 실패 ${result.failed.length}` : ''}`, result.failed.length > 0);
        toast(`${result.renamed}개 이름을 복구했습니다`);
        if (result.items?.length) {
          fileList.innerHTML = '';
          result.items.slice(0, 40).forEach((item) => {
            const line = document.createElement('div');
            line.className = 'hg-row is-broken';
            const before = document.createElement('span');
            before.className = 'hg-name';
            before.textContent = item.from;
            const after = document.createElement('span');
            after.className = 'hg-fixed';
            after.textContent = item.to;
            line.append(before, after);
            fileList.append(line);
          });
        }
      } catch (error) {
        console.warn('[TIP hangul-nfc] 이름 복구 실패', error);
        setStatus(fileStatus, typeof error === 'string' ? error : '이름을 복구하지 못했습니다', true);
      }
    }, { signal });

    $('#hg-file-zip').addEventListener('click', async () => {
      if (!window.JSZip) {
        setStatus(fileStatus, 'ZIP 도구를 불러오지 못했습니다', true);
        return;
      }
      setStatus(fileStatus, 'ZIP 을 만드는 중입니다…', false);
      try {
        const zip = new window.JSZip();
        let added = 0;
        for (const entry of entries) {
          if (!entry.file) continue;
          zip.file(fixedName(entry.name), entry.file);
          added += 1;
        }
        if (!added) {
          setStatus(fileStatus, 'Mac 앱에서는 디스크의 이름을 바꾸거나 [ZIP] 탭에 파일을 담아 주세요', true);
          return;
        }
        const blob = await zip.generateAsync({ type: 'blob' });
        download(blob, `TIP_NFC_${stamp()}.zip`);
        setStatus(fileStatus, `${added}개 파일을 완성형 이름으로 ZIP 에 담았습니다 (${formatBytes(blob.size)})`, false);
      } catch (error) {
        console.warn('[TIP hangul-nfc] ZIP 실패', error);
        setStatus(fileStatus, 'ZIP 을 만들지 못했습니다', true);
      }
    }, { signal });

    /* ------------------------ 3. 안깨짐 ZIP ------------------------ */

    /** @type {{key:string, name:string, path:string, file:File}[]} */
    let zipEntries = [];

    function addZipFiles(files) {
      for (const item of files) {
        const path = item.path || item.file.name;
        zipEntries.push({ key: `${path}:${item.file.size}:${Math.random().toString(36).slice(2, 7)}`, name: item.file.name, path, file: item.file });
      }
      renderZip();
    }

    function addZipPaths(paths) {
      // Mac 앱: 경로만 받으므로 zipify_text 로 안의 파일을 JS 로 읽을 수 없다.
      // drag&drop 한 파일은 webview 의 dataTransfer 로는 오지 않는다 — 이름 복구 쪽에서 ZIP 사본을 쓴다.
      for (const path of paths) {
        const name = String(path).split('/').filter(Boolean).pop() || String(path);
        zipEntries.push({ key: String(path), name, path: String(path), file: null });
      }
      renderZip();
    }

    function renderZip() {
      zipList.innerHTML = '';
      let broken = 0;
      zipEntries.forEach((entry) => {
        const brokenRow = isBroken(entry.path);
        if (brokenRow) broken += 1;
        const line = document.createElement('div');
        line.className = `hg-row${brokenRow ? ' is-broken' : ''}`;
        const before = document.createElement('span');
        before.className = 'hg-name';
        before.textContent = entry.path;
        const after = document.createElement('span');
        after.className = 'hg-fixed';
        after.textContent = brokenRow ? fixedName(entry.path) : '정상';
        line.append(before, after);
        zipList.append(line);
      });
      zipList.hidden = zipEntries.length === 0;
      zipActions.hidden = zipEntries.length === 0;
      zipCount.textContent = zipEntries.length ? `${zipEntries.length}개 · 자소 분리 ${broken}개` : '';
      $('#hg-zip-make').disabled = !zipEntries.some((entry) => entry.file || entry.path);
    }

    $('#hg-zip-browse').addEventListener('click', async () => {
      if (!TAURI) {
        $('#hg-zip-input').click();
        return;
      }
      try {
        const paths = await C.invoke('nfc_pick');
        if (Array.isArray(paths) && paths.length) addZipPaths(paths);
      } catch (error) {
        console.warn('[TIP hangul-nfc] 파일 고르기 실패', error);
        setStatus(zipStatus, '파일을 고르지 못했습니다', true);
      }
    }, { signal });
    $('#hg-zip-input').addEventListener('change', () => {
      const input = $('#hg-zip-input');
      addZipFiles(Array.from(input.files || []).map((file) => ({ file, path: file.name })));
      input.value = '';
    }, { signal });

    wireDrop($('#hg-zip-drop'), (files) => addZipFiles(files));

    $('#hg-zip-clear').addEventListener('click', () => {
      zipEntries = [];
      $('#hg-zip-reveal').hidden = true;
      renderZip();
    }, { signal });

    $('#hg-zip-reveal').addEventListener('click', async () => {
      const path = $('#hg-zip-reveal').dataset.path;
      if (!path || !TAURI) return;
      try {
        await C.invoke('video_reveal', { path });
      } catch (error) {
        console.warn('[TIP hangul-nfc] Finder 열기 실패', error);
      }
    }, { signal });

    $('#hg-zip-make').addEventListener('click', async () => {
      const nativePaths = TAURI ? zipEntries.filter((entry) => entry.path && !entry.file).map((entry) => entry.path) : [];
      const ready = zipEntries.filter((entry) => entry.file);
      if (!ready.length && !nativePaths.length) {
        setStatus(zipStatus, '담을 파일이 없습니다', true);
        return;
      }

      // Mac 앱 — Finder 에서 고른 경로는 Rust 가 읽어 ZIP 을 만든다(웹뷰는 경로의 내용을 읽지 못한다).
      if (nativePaths.length) {
        setStatus(zipStatus, `ZIP 을 만드는 중입니다 (${nativePaths.length}개 항목)…`, false);
        const revealBtn = $('#hg-zip-reveal');
        try {
          const result = await C.invoke('nfc_zip', { paths: nativePaths, name: `TIP_NFC_${stamp()}.zip` });
          setStatus(zipStatus, `${result.files}개를 안깨짐 ZIP 으로 저장했습니다 (${formatBytes(result.bytes)}, 이름 ${result.fixedNames}개 복구) · ${result.path}`, false);
          revealBtn.hidden = false;
          revealBtn.dataset.path = result.path;
          toast('안깨짐 ZIP 을 저장했습니다');
        } catch (error) {
          console.warn('[TIP hangul-nfc] 안깨짐 ZIP 실패', error);
          setStatus(zipStatus, typeof error === 'string' ? error : 'ZIP 을 만들지 못했습니다', true);
        }
        return;
      }

      if (!window.JSZip) {
        setStatus(zipStatus, 'ZIP 도구를 불러오지 못했습니다', true);
        return;
      }
      setStatus(zipStatus, `ZIP 을 만드는 중입니다 (${ready.length}개)…`, false);
      try {
        const zip = new window.JSZip();
        const used = new Set();
        for (const entry of ready) {
          // 경로(폴더 포함)의 마디마다 완성형으로 바꾼다.
          let name = entry.path.split('/').map(fixedName).join('/');
          while (used.has(name)) name = name.replace(/(\.[^./]+)?$/, `-${used.size}$1`);
          used.add(name);
          zip.file(name, entry.file);
        }
        // platform 'UNIX' + 이름이 ASCII 가 아닌 항목은 JSZip 이 UTF-8 플래그(bit 11)를 세운다.
        const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
        download(blob, `TIP_NFC_${stamp()}.zip`);
        setStatus(zipStatus, `${ready.length}개를 안깨짐 ZIP 으로 저장했습니다 (${formatBytes(blob.size)}, UTF-8 이름)`, false);
        toast('안깨짐 ZIP 을 저장했습니다');
      } catch (error) {
        console.warn('[TIP hangul-nfc] 안깨짐 ZIP 실패', error);
        setStatus(zipStatus, 'ZIP 을 만들지 못했습니다', true);
      }
    }, { signal });

    normalizeText();
    renderFiles();
    renderZip();

    return () => controller.abort();
  },
};

export default module;
