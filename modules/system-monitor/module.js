/**
 * TIP · 시스템 모니터 (system-monitor) — v1.34.0, Mac 앱 전용
 *
 * CPU·메모리·저장 공간·열 상태·배터리·네트워크 속도를 실시간으로 보여 주고,
 * 그중 무엇을 상단 메뉴 막대에 표시할지 하나씩 켜고 끈다.
 *
 *  · 수치는 모두 Rust(mac/src-tauri/src/sysmon.rs)가 관리자 권한 없이 읽을 수 있는 것만 쓴다 —
 *    top(CPU) · vm_stat·hw.memsize(RAM) · df(저장 공간) · pmset(배터리·열) · system_profiler(사이클·성능) ·
 *    netstat -ib(네트워크). SMC 센서 온도처럼 root 가 필요한 값은 **읽히지 않으면 표시하지 않는다**
 *    (억지 추정 금지). 그래서 화면에는 '열 제한'처럼 macOS 가 실제로 알려 주는 값만 나온다.
 *  · 메뉴 막대 표시 항목은 `tip.monitorBar.v1` 에 저장되고, js/menubar.js 가 Rust(`monitor_bar`)로 밀어 준다.
 *    값이 바뀌면 다시 시작할 필요 없이 아이콘 옆 글자가 바로 바뀐다.
 */

import { el, infoTip } from '../../js/ui.js';
import { josa } from '../../js/josa.js';
import { getMonitorBar, setMonitorBar, MONITOR_ITEMS, refreshMenubar } from '../../js/menubar.js';

const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.5" width="18" height="12.5" rx="2"/><path d="M7.5 13.5v-3M11 13.5v-5M14.5 13.5v-2M18 13.5v-4"/><path d="M9 20.5h6"/><path d="M12 17v3.5"/></svg>';

const TAURI = () => !!(window.__TAURI__ && window.__TAURI__.core);

const PERCENT_KEYS = ['cpu', 'ram', 'disk'];
const POLL_MS = 2000;
const BATTERY_NOTIFY_KEY = 'tip.monitorBatteryNotify.v1';
const BATTERY_PERCENT = 80;

function bytes(value, digits = 1) {
  const n = Number(value) || 0;
  if (n <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const index = Math.min(units.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  const out = n / 1024 ** index;
  return `${index === 0 ? Math.round(out) : out.toFixed(digits)} ${units[index]}`;
}

/* v1.36.1 — 저장 공간은 Finder·시스템 설정과 같은 10진 단위(1GB = 1,000,000,000B)로 쓴다.
   메모리는 하드웨어가 2진(16GB = 17,179,869,184B)이라 위의 bytes() 그대로 둔다.
   같은 카드 안에서 두 단위가 섞이지 않게, 저장 공간은 이 함수만 쓴다. */
function diskBytes(value, digits = 1) {
  const n = Number(value) || 0;
  if (n <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const index = Math.min(units.length - 1, Math.floor(Math.log(n) / Math.log(1000)));
  const out = n / 1000 ** index;
  return `${index === 0 ? Math.round(out) : out.toFixed(digits)} ${units[index]}`;
}

function rate(value) {
  const n = Number(value) || 0;
  if (n < 1024) return `${Math.round(n)} B/s`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(0)} KB/s`;
  return `${(n / 1024 ** 2).toFixed(1)} MB/s`;
}

function percent(value) {
  const n = Number(value) || 0;
  return `${n >= 10 ? Math.round(n) : n.toFixed(1)}%`;
}

function batteryNotifyOn() {
  try {
    return JSON.parse(localStorage.getItem(BATTERY_NOTIFY_KEY) || 'false') === true;
  } catch {
    return false;
  }
}

function setBatteryNotify(on) {
  try {
    localStorage.setItem(BATTERY_NOTIFY_KEY, JSON.stringify(!!on));
  } catch { /* 저장하지 못하면 이번에만 */ }
}

const module = {
  id: 'system-monitor',
  name: '시스템 모니터',
  shortName: '시스템 모니터',
  kind: 'tool',
  category: 'mac',
  version: '1.34.0',
  width: 'work',
  macOnly: true,
  badge: 'Mac',
  subtitle: 'CPU, RAM, SSD, 배터리, 네트워크 실시간',
  description: 'CPU 사용률, 메모리와 저장 공간, 열 제한, 배터리(잔량, 사이클, 최대 성능), 초당 네트워크 속도를 실시간으로 보여 주고, 상단 메뉴 막대에 표시할 항목을 하나씩 켜고 끕니다. 관리자 권한 없이 읽히는 실제 지표만 씁니다.',
  icon: ICON,
  defaultEnabled: true,
  defaultPinned: false,

  mount(root, ctx) {
    const controller = new AbortController();
    const { signal } = controller;
    const toast = (ctx && ctx.toast) || (() => {});
    const invoke = TAURI() ? window.__TAURI__.core.invoke : null;

    let timer = null;
    let busy = false;
    let last = null;
    let batteryNotified = false;

    /* 진단 P1-1(2순위) — 웹(PWA)에는 읽을 지표가 없다. 맥 청소기와 같은 규격으로
       안내 카드 한 장만 두고, 가짜 게이지 6장과 죽은 메뉴 막대 스위치는 만들지 않는다. */
    if (!invoke) {
      root.innerHTML = `
        <div class="sm">
          <div class="mc-web-card">
            <span class="mc-web-icon" aria-hidden="true">${ICON}</span>
            <p class="mc-web-title">시스템 모니터는 Mac 앱에서 쓸 수 있습니다</p>
            <p class="mc-web-body">CPU·메모리·저장 공간·열·배터리·네트워크 값은 macOS 가 알려 주는 실제 수치만 읽습니다. 웹(PWA)에서는 그 값을 읽을 수 없어 지표를 띄우지 않습니다.</p>
            <p class="mc-web-hint">Mac 앱에서 열면 이 자리에 실시간 지표와 메뉴 막대 표시 설정이 나타납니다.</p>
          </div>
        </div>`;
      return () => {
        controller.abort();
      };
    }

    root.innerHTML = `
      <div class="sm">
        <div class="sm-head">
          <div>
            <h2 class="sm-title">실시간 지표</h2>
            <p class="sm-lead" id="sm-lead">2초마다 새로 읽습니다. 관리자 권한 없이 읽히는 값만 표시합니다.</p>
          </div>
          <span class="sm-clock" id="sm-clock"></span>
        </div>

        <div class="sm-grid">
          <div class="sm-card" id="sm-card-cpu">
            <div class="sm-card-head"><span class="sm-k">CPU</span><span class="sm-v" id="sm-cpu">…</span></div>
            <div class="sm-bar"><span id="sm-cpu-bar"></span></div>
            <p class="sm-sub" id="sm-cpu-sub">…</p>
          </div>
          <div class="sm-card" id="sm-card-ram">
            <div class="sm-card-head"><span class="sm-k">메모리</span><span class="sm-v" id="sm-ram">…</span></div>
            <div class="sm-bar"><span id="sm-ram-bar"></span></div>
            <p class="sm-sub" id="sm-ram-sub">…</p>
          </div>
          <div class="sm-card" id="sm-card-disk">
            <div class="sm-card-head"><span class="sm-k">저장 공간</span><span class="sm-v" id="sm-disk">…</span></div>
            <div class="sm-bar"><span id="sm-disk-bar"></span></div>
            <p class="sm-sub" id="sm-disk-sub">…</p>
          </div>
          <div class="sm-card" id="sm-card-battery">
            <div class="sm-card-head"><span class="sm-k">배터리</span><span class="sm-v" id="sm-batt">…</span></div>
            <div class="sm-bar"><span id="sm-batt-bar"></span></div>
            <p class="sm-sub" id="sm-batt-sub">…</p>
          </div>
          <div class="sm-card" id="sm-card-net">
            <div class="sm-card-head"><span class="sm-k">네트워크</span><span class="sm-v sm-v-small" id="sm-net">…</span></div>
            <p class="sm-net-line"><span class="sm-dim">내려받기</span> <b id="sm-net-down">…</b></p>
            <p class="sm-net-line"><span class="sm-dim">올리기</span> <b id="sm-net-up">…</b></p>
          </div>
          <div class="sm-card" id="sm-card-thermal">
            <div class="sm-card-head"><span class="sm-k">열·전원</span><span class="sm-v sm-v-small" id="sm-thermal">…</span></div>
            <p class="sm-sub" id="sm-thermal-sub">…</p>
          </div>
        </div>

        <div class="sm-card sm-bar-card">
          <div class="sm-card-head">
            <span class="sm-k">메뉴 막대에 표시</span>
            <span class="sm-dim" id="sm-bar-preview">…</span>
          </div>
          <p class="sm-hint">켠 항목은 메뉴 막대 아이콘 옆에 나타납니다.</p>
          <div class="sm-toggles" id="sm-toggles"></div>
          <div class="mb-row sm-notify-row">
            <span class="mb-label">
              <b>배터리 ${BATTERY_PERCENT}% 알림</b>
              <i class="notch-hint">충전 중 잔량이 ${BATTERY_PERCENT}%를 넘으면 한 번 알려 줍니다</i>
            </span>
            <button class="switch" type="button" id="sm-notify" aria-pressed="false" aria-label="배터리 ${BATTERY_PERCENT}% 알림">
              <span class="switch-track"><span class="switch-thumb"></span></span>
            </button>
          </div>
        </div>

        <p class="sm-foot" id="sm-foot"></p>
      </div>`;

    const $ = (sel) => root.querySelector(sel);

    /** 막대 채움 — inverse(배터리)는 낮을수록 위험하므로 반대로 색을 준다. */
    function setBar(id, value, inverse = false) {
      const bar = $(id);
      if (!bar) return;
      const clamped = Math.max(0, Math.min(100, Number(value) || 0));
      bar.style.width = `${clamped}%`;
      const warn = inverse ? clamped <= 20 : clamped >= 65;
      const bad = inverse ? clamped <= 10 : clamped >= 85;
      bar.parentElement.classList.toggle('is-high', bad);
      bar.parentElement.classList.toggle('is-mid', warn && !bad);
    }

    /* ---------------------------- menu bar toggles ---------------------------- */

    function togglesSection() {
      const host = $('#sm-toggles');
      host.innerHTML = '';
      const state = getMonitorBar();
      MONITOR_ITEMS.forEach((item) => {
        const toggle = el('button', {
          class: 'switch',
          type: 'button',
          'aria-pressed': String(state[item.id] === true),
          'aria-label': `메뉴 막대에 ${item.label} 표시`,
        }, el('span', { class: 'switch-track' }, el('span', { class: 'switch-thumb' })));
        toggle.addEventListener('click', () => {
          const next = { ...getMonitorBar(), [item.id]: !(getMonitorBar()[item.id] === true) };
          setMonitorBar(next);
          toggle.setAttribute('aria-pressed', String(next[item.id] === true));
          toast(next[item.id] ? `메뉴 막대에 ${item.label}${josa(item.label, 'eul')} 표시합니다` : `메뉴 막대에서 ${item.label}${josa(item.label, 'eul')} 뺐습니다`);
          paintPreview();
          refreshMenubar();
        }, { signal });
        // v1.37.0 — 항목별 원리 설명은 ⓘ 로 접는다(줄마다 회색 글자가 쌓이지 않게).
        host.append(el('div', { class: 'mb-row sm-toggle-row' }, [
          el('span', { class: 'mb-label' }, [
            el('b', { text: item.label }),
            el('span', { class: 'info-tip', tabindex: '0', role: 'img', 'aria-label': item.hint, 'data-tip': item.hint, text: 'i' }),
          ]),
          toggle,
        ]));
      });
    }

    function paintPreview() {
      const state = getMonitorBar();
      const on = MONITOR_ITEMS.filter((item) => state[item.id]).map((item) => item.label);
      $('#sm-bar-preview').textContent = on.length ? on.join(' · ') : '표시 안 함';
    }

    const notifyBtn = $('#sm-notify');
    notifyBtn.setAttribute('aria-pressed', String(batteryNotifyOn()));
    notifyBtn.addEventListener('click', () => {
      const next = !batteryNotifyOn();
      setBatteryNotify(next);
      notifyBtn.setAttribute('aria-pressed', String(next));
      if (next) batteryNotified = false;
      toast(next ? `배터리가 ${BATTERY_PERCENT}%를 넘으면 알려 드립니다` : '배터리 알림을 껐습니다');
    }, { signal });

    /* -------------------------------- polling -------------------------------- */

    function paint(data) {
      last = data;
      const cpu = Number(data.cpuPercent) || 0;
      $('#sm-cpu').textContent = percent(cpu);
      setBar('#sm-cpu-bar', cpu);
      $('#sm-cpu-sub').textContent = data.cpuCount ? `${data.cpuCount}코어 · ${data.loadText || ''}`.trim() : '…';

      const ramPercent = Number(data.ramPercent) || 0;
      $('#sm-ram').textContent = percent(ramPercent);
      setBar('#sm-ram-bar', ramPercent);
      $('#sm-ram-sub').textContent = data.ramTotal
        ? `${bytes(data.ramUsed)} 사용 · ${bytes(data.ramTotal)} 중`
        : '…';

      const diskPercent = Number(data.diskPercent) || 0;
      $('#sm-disk').textContent = percent(diskPercent);
      setBar('#sm-disk-bar', diskPercent);
      $('#sm-disk-sub').textContent = data.diskTotal
        ? `${diskBytes(data.diskUsed)} 사용 · ${diskBytes(data.diskTotal)} 중 · 남음 ${diskBytes(data.diskTotal - data.diskUsed)} · Finder 와 같음`
        : '…';

      const hasBattery = Number(data.batteryPercent) >= 0 && data.batteryPercent !== null && data.batteryPercent !== undefined;
      if (hasBattery) {
        const pct = Number(data.batteryPercent);
        $('#sm-batt').textContent = `${pct}%${data.batteryCharging ? ' ⚡' : ''}`;
        setBar('#sm-batt-bar', pct, true);
        const parts = [data.batteryState || ''];
        if (data.batteryRemaining) parts.push(`${data.batteryRemaining} 남음`);
        if (data.batteryCycles) parts.push(`사이클 ${data.batteryCycles}회`);
        if (data.batteryHealth) parts.push(`최대 성능 ${data.batteryHealth}%`);
        $('#sm-batt-sub').textContent = parts.filter(Boolean).join(' · ') || '…';
      } else {
        $('#sm-batt').textContent = '없음';
        setBar('#sm-batt-bar', 0);
        $('#sm-batt-sub').textContent = '배터리가 없는 Mac 입니다(데스크톱)';
      }

      $('#sm-net-down').textContent = rate(data.netDown);
      $('#sm-net-up').textContent = rate(data.netUp);
      $('#sm-net').textContent = data.netReceived
        ? `누적 ↓${bytes(data.netReceived, 0)} ↑${bytes(data.netSent, 0)}`
        : '';

      $('#sm-thermal').textContent = data.thermal || '…';
      $('#sm-thermal-sub').textContent = data.thermalLimit >= 100
        ? '열 제한 없음 (CPU 속도 제한 100%)'
        : `CPU 속도 제한 ${data.thermalLimit}%, 열 때문에 성능이 줄고 있습니다`;

      const clock = new Date();
      $('#sm-clock').textContent = `${String(clock.getHours()).padStart(2, '0')}:${String(clock.getMinutes()).padStart(2, '0')}:${String(clock.getSeconds()).padStart(2, '0')}`;

      // 배터리 80% 알림 — 충전 중 한 번만. 새로 켰거나 충전이 끝나면 다시 준비한다.
      if (hasBattery) {
        const pct = Number(data.batteryPercent);
        if (!data.batteryCharging || pct < BATTERY_PERCENT) batteryNotified = false;
        if (batteryNotifyOn() && data.batteryCharging && pct >= BATTERY_PERCENT && !batteryNotified) {
          batteryNotified = true;
          toast(`배터리가 ${pct}% 입니다. 충전기를 빼도 좋습니다`);
        }
      }
    }

    async function tick() {
      if (!invoke || busy) return;
      busy = true;
      try {
        const data = await invoke('sysmon_snapshot');
        if (data) paint(data);
        $('#sm-foot').textContent = '';
      } catch (error) {
        console.warn('[TIP system-monitor]', error);
        $('#sm-foot').textContent = '지표를 읽지 못했습니다. Mac 앱에서 다시 열어 보세요.';
      } finally {
        busy = false;
      }
    }

    togglesSection();
    paintPreview();

    tick();
    timer = setInterval(tick, POLL_MS);

    return () => {
      if (timer) clearInterval(timer);
      controller.abort();
    };
  },
};

export default module;
