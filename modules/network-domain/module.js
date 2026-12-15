/**
 * TIP · 네트워크 · 도메인 (network-domain) — v1.34.0
 *
 * 세 가지를 한 화면에서: 내 네트워크(공인 IP·연결 상태·Mac 어댑터 상세), DNS 조회(Cloudflare DoH),
 * 도메인 정보(WHOIS 대신 RDAP).
 *
 *  · 공인 IP — https://api.ipify.org (실패하면 api64.ipify.org). 기기 밖으로 나가는 것은 이 요청뿐이고
 *    도메인 이름은 조회할 때만 DNS·RDAP 서버로 간다.
 *  · DNS — Cloudflare DNS-over-HTTPS 의 JSON 판(`/dns-query`, Accept: application/dns-json).
 *    A·AAAA·MX·TXT·NS·CNAME 을 골라 조회하고 결과를 통째로 복사한다.
 *  · 도메인 — https://rdap.org/domain/<도메인> 이 등록기관의 RDAP 서버로 넘겨 준다.
 *    등록기관·상태·등록/만료/수정일·네임서버를 읽는다.
 *  · 로컬 어댑터(IPv4·IPv6·서브넷·게이트웨이·DNS·MAC)는 브라우저가 알 수 없어 Mac 앱의 Rust
 *    커맨드(`net_info` — ifconfig·networksetup·scutil·netstat)가 채운다. 웹에서는 그 자리에 안내만 둔다.
 */

import { el } from '../../js/ui.js';
import { josa } from '../../js/josa.js';

/** 클립보드에 복사 — 웹·Mac 공통. 권한이 없으면 false. */
async function copyText(value) {
  try {
    await navigator.clipboard.writeText(String(value));
    return true;
  } catch {
    return false;
  }
}

const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17"/><path d="M12 3.5c2.4 2.3 3.6 5.2 3.6 8.5S14.4 18.2 12 20.5c-2.4-2.3-3.6-5.2-3.6-8.5S9.6 5.8 12 3.5z"/></svg>';

const TABS = [
  { id: 'net', label: '내 네트워크' },
  { id: 'dns', label: 'DNS 조회' },
  { id: 'domain', label: '도메인 정보' },
];

const DNS_TYPES = ['A', 'AAAA', 'MX', 'TXT', 'NS', 'CNAME'];

const TYPE_NAMES = {
  1: 'A',
  2: 'NS',
  5: 'CNAME',
  6: 'SOA',
  12: 'PTR',
  15: 'MX',
  16: 'TXT',
  28: 'AAAA',
  33: 'SRV',
  257: 'CAA',
};

const STATUS_KO = {
  'active': '활성',
  'client delete prohibited': '삭제 금지(등록자)',
  'client transfer prohibited': '이전 금지(등록자)',
  'client update prohibited': '정보 변경 금지(등록자)',
  'client renew prohibited': '연장 금지(등록자)',
  'server delete prohibited': '삭제 금지(등록기관)',
  'server transfer prohibited': '이전 금지(등록기관)',
  'server update prohibited': '정보 변경 금지(등록기관)',
  'server renew prohibited': '연장 금지(등록기관)',
  'pending delete': '삭제 대기',
  'pending transfer': '이전 진행 중',
  'pending renew': '연장 진행 중',
  'redemption period': '복구 기간',
  'auto renew period': '자동 연장 기간',
  'inactive': '비활성',
  'ok': '정상',
  'associated': '연결됨',
};

const TAURI = () => !!(window.__TAURI__ && window.__TAURI__.core);

const module = {
  id: 'network-domain',
  name: '네트워크 · 도메인',
  shortName: '네트워크',
  kind: 'tool',
  category: 'dev',
  version: '1.34.0',
  width: 'work',
  subtitle: '공인 IP, DNS 조회, 도메인 정보',
  description: '내 공인 IP와 연결 상태, Mac 의 어댑터별 IPv4와 IPv6, 서브넷, 게이트웨이, DNS, MAC 주소를 보여 주고, Cloudflare DNS 로 A, AAAA, MX, TXT, NS, CNAME 레코드를 조회하고, RDAP 로 도메인의 등록기관과 만료일, 네임서버를 확인합니다.',
  icon: ICON,
  defaultEnabled: true,
  defaultPinned: false,

  mount(root, ctx) {
    const controller = new AbortController();
    const { signal } = controller;

    let tab = 'net';
    let dnsType = 'A';
    let dnsBusy = false;
    let domainBusy = false;
    let ipBusy = false;

    root.innerHTML = `
      <div class="nd">
        <div class="nd-head">
          <div class="ic-segment" id="nd-tabs" role="tablist" aria-label="네트워크 도구"></div>
          <p class="nd-lead" id="nd-lead"></p>
        </div>

        <!-- 내 네트워크 -->
        <section class="nd-pane" id="nd-pane-net">
          <div class="nd-grid">
            <div class="nd-card nd-ip-card">
              <div class="nd-card-head">
                <span class="nd-k">공인 IP</span>
                <div class="nd-card-tools">
                  <button class="tool-btn" type="button" id="nd-ip-copy">복사</button>
                  <button class="tool-btn" type="button" id="nd-ip-refresh">새로고침</button>
                </div>
              </div>
              <div class="nd-ip" id="nd-ip">확인 중…</div>
              <p class="nd-hint" id="nd-ip-hint">ipify 에 한 번 물어봅니다. IP 외의 것은 보내지 않습니다.</p>
            </div>

            <div class="nd-card">
              <div class="nd-card-head"><span class="nd-k">브라우저 연결</span></div>
              <dl class="nd-list" id="nd-browser"></dl>
            </div>
          </div>

          <div class="nd-card nd-adapters-card">
            <div class="nd-card-head">
              <span class="nd-k">로컬 네트워크 어댑터</span>
              <div class="nd-card-tools">
                <button class="tool-btn" type="button" id="nd-net-refresh">새로고침</button>
              </div>
            </div>
            <div id="nd-adapters"></div>
          </div>
        </section>

        <!-- DNS 조회 -->
        <section class="nd-pane" id="nd-pane-dns" hidden>
          <div class="nd-card">
            <div class="nd-form">
              <input class="pt-input nd-input" id="nd-dns-name" type="text" inputmode="url"
                     placeholder="example.com" autocomplete="off" spellcheck="false" aria-label="조회할 도메인">
              <div class="ic-segment" id="nd-dns-types" role="radiogroup" aria-label="레코드 종류"></div>
              <button class="primary-btn" type="button" id="nd-dns-run">조회</button>
            </div>
            <p class="nd-hint">Cloudflare DNS-over-HTTPS(1.1.1.1)로 물어봅니다. 방문 기록은 남기지 않습니다.</p>
            <div class="nd-status" id="nd-dns-status" aria-live="polite"></div>
            <div class="nd-table-wrap" id="nd-dns-result"></div>
          </div>
        </section>

        <!-- 도메인 정보 -->
        <section class="nd-pane" id="nd-pane-domain" hidden>
          <div class="nd-card">
            <div class="nd-form">
              <input class="pt-input nd-input" id="nd-domain-name" type="text" inputmode="url"
                     placeholder="example.com" autocomplete="off" spellcheck="false" aria-label="조회할 도메인">
              <button class="primary-btn" type="button" id="nd-domain-run">조회</button>
            </div>
            <p class="nd-hint">RDAP(등록 데이터 공개 조회)로 등록기관·기간·네임서버를 읽습니다. 일부 국가 도메인은 RDAP 를 제공하지 않습니다.</p>
            <div class="nd-status" id="nd-domain-status" aria-live="polite"></div>
            <div id="nd-domain-result"></div>
          </div>
        </section>
      </div>`;

    const $ = (sel) => root.querySelector(sel);
    const tabsEl = $('#nd-tabs');
    const leadEl = $('#nd-lead');
    const toast = (ctx && ctx.toast) || (() => {});

    /* -------------------------------- tabs -------------------------------- */

    TABS.forEach((item) => {
      const button = el('button', {
        class: 'ic-seg',
        type: 'button',
        role: 'tab',
        text: item.label,
        'data-tab': item.id,
        'aria-checked': String(item.id === tab),
      });
      tabsEl.append(button);
    });

    const LEADS = {
      net: '이 기기가 밖에서 어떻게 보이는지, 안에서는 어떤 주소를 쓰는지 봅니다.',
      dns: '도메인이 어느 주소를 가리키는지, 메일·인증 설정이 어떻게 되어 있는지 봅니다.',
      domain: '도메인이 언제 등록되고 언제 끝나는지, 어디에 맡겨져 있는지 봅니다.',
    };

    function showTab(id) {
      tab = id;
      tabsEl.querySelectorAll('.ic-seg').forEach((node) => {
        node.setAttribute('aria-checked', String(node.dataset.tab === tab));
      });
      ['net', 'dns', 'domain'].forEach((name) => {
        $(`#nd-pane-${name}`).hidden = name !== tab;
      });
      leadEl.textContent = LEADS[tab] || '';
    }

    tabsEl.addEventListener('click', (event) => {
      const button = event.target.closest('[data-tab]');
      if (!button) return;
      showTab(button.dataset.tab);
    }, { signal });
    showTab('net');

    /* ------------------------------- helpers ------------------------------ */

    function row(dl, key, value, mono = false) {
      dl.append(el('div', { class: 'nd-row' }, [
        el('dt', { text: key }),
        el('dd', { class: mono ? 'nd-mono' : '', text: value }),
      ]));
    }

    function statusLine(node, text, kind = '') {
      node.className = `nd-status${kind ? ` is-${kind}` : ''}`;
      node.textContent = text || '';
    }

    async function copy(value, label) {
      if (!value) return;
      const ok = await copyText(value);
      toast(ok ? `${label}${josa(label, 'eul')} 복사했습니다` : '복사하지 못했습니다');
    }

    function safeHost(value) {
      return String(value || '')
        .replace(/^[a-z]+:\/\//i, '')
        .replace(/\/.*$/, '')
        .trim()
        .toLowerCase();
    }

    /* ------------------------------ public IP ----------------------------- */

    async function loadIp() {
      if (ipBusy) return;
      ipBusy = true;
      const valueEl = $('#nd-ip');
      const hintEl = $('#nd-ip-hint');
      valueEl.textContent = '확인 중…';
      valueEl.classList.remove('is-bad');
      hintEl.textContent = 'ipify 에 한 번 물어봅니다. IP 외의 것은 보내지 않습니다.';
      try {
        let ip = '';
        for (const url of ['https://api.ipify.org?format=json', 'https://api64.ipify.org?format=json']) {
          try {
            const response = await fetch(url, { cache: 'no-store' });
            if (!response.ok) continue;
            const data = await response.json();
            if (data && data.ip) { ip = data.ip; break; }
          } catch { /* 다음 주소 */ }
        }
        if (ip) {
          valueEl.textContent = ip;
          valueEl.classList.toggle('is-v6', ip.includes(':'));
          hintEl.textContent = navigator.onLine ? '마지막 확인: 방금' : '오프라인이라 마지막으로 확인된 값이 아닐 수 있습니다';
        } else {
          valueEl.textContent = '확인하지 못했습니다';
          valueEl.classList.add('is-bad');
          hintEl.textContent = navigator.onLine
            ? '네트워크가 잠시 막혔을 수 있습니다. [새로고침]으로 다시 시도하세요.'
            : '오프라인입니다. 인터넷에 연결된 뒤 [새로고침]을 누르세요.';
        }
      } finally {
        ipBusy = false;
      }
    }

    $('#nd-ip-refresh').addEventListener('click', loadIp, { signal });
    $('#nd-ip-copy').addEventListener('click', () => {
      const text = $('#nd-ip').textContent || '';
      if (/^[\d.]+$/.test(text) || text.includes(':')) copy(text, '공인 IP');
    }, { signal });

    /* --------------------------- browser connection ------------------------ */

    function paintBrowser() {
      const dl = $('#nd-browser');
      dl.innerHTML = '';
      const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection || null;
      row(dl, '상태', navigator.onLine ? '온라인' : '오프라인');
      if (conn) {
        if (conn.effectiveType) row(dl, '체감 속도 등급', `${conn.effectiveType}${conn.effectiveType === '4g' ? ' (광대역)' : ''}`);
        if (Number.isFinite(conn.downlink) && conn.downlink > 0) row(dl, '추정 대역폭', `약 ${conn.downlink} Mbps`);
        if (Number.isFinite(conn.rtt)) row(dl, '왕복 지연(RTT)', `${conn.rtt} ms`);
        if (typeof conn.saveData === 'boolean') row(dl, '데이터 절약', conn.saveData ? '켜짐' : '꺼짐');
      } else {
        row(dl, '연결 정보', '이 브라우저는 연결 등급을 알려 주지 않습니다');
      }
      row(dl, '프로토콜', location.protocol.replace(':', '').toUpperCase());
    }

    /* ---------------------------- mac adapters ---------------------------- */

    async function loadAdapters() {
      const host = $('#nd-adapters');
      if (!TAURI()) {
        host.innerHTML = '';
        host.append(el('p', { class: 'nd-empty', text: '어댑터별 IPv4·IPv6·서브넷·게이트웨이·DNS·MAC 주소는 Mac 앱에서 확인할 수 있습니다. 웹에서는 브라우저가 알려 주는 연결 정보만 볼 수 있습니다.' }));
        return;
      }
      host.innerHTML = '<p class="nd-empty">불러오는 중…</p>';
      try {
        const info = await window.__TAURI__.core.invoke('net_info');
        host.innerHTML = '';
        const head = el('div', { class: 'nd-adapter-head' });
        if (info.hostname) head.append(el('span', { class: 'nd-chip', text: info.hostname }));
        if (Array.isArray(info.gateway) && info.gateway.length) {
          head.append(el('span', { class: 'nd-chip', text: `게이트웨이 ${info.gateway.join(', ')}` }));
        }
        if (Array.isArray(info.dns) && info.dns.length) {
          head.append(el('span', { class: 'nd-chip', text: `DNS ${info.dns.slice(0, 4).join(', ')}${info.dns.length > 4 ? ` 외 ${info.dns.length - 4}` : ''}` }));
        }
        if (head.childNodes.length) host.append(head);

        const adapters = Array.isArray(info.adapters) ? info.adapters : [];
        if (!adapters.length) {
          host.append(el('p', { class: 'nd-empty', text: '켜져 있는 네트워크 어댑터가 없습니다.' }));
          return;
        }
        adapters.forEach((adapter) => {
          const card = el('div', { class: 'nd-adapter' });
          card.append(el('div', { class: 'nd-adapter-title' }, [
            el('b', { text: adapter.label || adapter.name }),
            el('span', { class: 'nd-mono nd-dim', text: adapter.name }),
            el('span', { class: `nd-dot ${adapter.status === 'active' ? 'is-on' : ''}`, text: adapter.status === 'active' ? '연결됨' : '꺼짐' }),
          ]));
          const dl = el('dl', { class: 'nd-list' });
          if (Array.isArray(adapter.ipv4) && adapter.ipv4.length) row(dl, 'IPv4', adapter.ipv4.join(', '), true);
          if (Array.isArray(adapter.netmasks) && adapter.netmasks.length) row(dl, '서브넷 마스크', adapter.netmasks.join(', '), true);
          if (Array.isArray(adapter.ipv6) && adapter.ipv6.length) row(dl, 'IPv6', adapter.ipv6.join(', '), true);
          if (adapter.mac) row(dl, 'MAC 주소', adapter.mac, true);
          if (!dl.childNodes.length) row(dl, '주소', '아직 주소를 받지 못했습니다');
          card.append(dl);
          host.append(card);
        });
      } catch (error) {
        console.warn('[TIP network]', error);
        host.innerHTML = '';
        host.append(el('p', { class: 'nd-empty', text: '어댑터 정보를 읽지 못했습니다. macOS 의 ifconfig·networksetup 출력을 읽는 기능이라 앱이 정상 실행 중인지 확인해 주세요.' }));
      }
    }

    $('#nd-net-refresh').addEventListener('click', loadAdapters, { signal });
    window.addEventListener('online', paintBrowser, { signal });
    window.addEventListener('offline', paintBrowser, { signal });

    /* -------------------------------- DNS -------------------------------- */

    const typesEl = $('#nd-dns-types');
    DNS_TYPES.forEach((value) => {
      const button = el('button', {
        class: 'ic-seg',
        type: 'button',
        role: 'radio',
        text: value,
        'data-type': value,
        'aria-checked': String(value === dnsType),
      });
      typesEl.append(button);
    });
    typesEl.addEventListener('click', (event) => {
      const button = event.target.closest('[data-type]');
      if (!button) return;
      dnsType = button.dataset.type;
      typesEl.querySelectorAll('.ic-seg').forEach((node) => {
        node.setAttribute('aria-checked', String(node.dataset.type === dnsType));
      });
    }, { signal });

    async function lookupDns() {
      if (dnsBusy) return;
      const name = safeHost($('#nd-dns-name').value);
      const statusEl = $('#nd-dns-status');
      const resultEl = $('#nd-dns-result');
      if (!name) {
        statusLine(statusEl, '도메인을 입력해 주세요.', 'bad');
        resultEl.innerHTML = '';
        return;
      }
      dnsBusy = true;
      statusLine(statusEl, `${name} ${dnsType} 레코드를 조회하는 중…`);
      resultEl.innerHTML = '';
      try {
        const url = `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${dnsType}`;
        const response = await fetch(url, { headers: { Accept: 'application/dns-json' }, cache: 'no-store' });
        if (!response.ok) throw new Error(`DNS 서버가 ${response.status} 로 답했습니다`);
        const data = await response.json();
        const answers = Array.isArray(data.Answer) ? data.Answer : [];
        if (data.Status === 3) {
          statusLine(statusEl, `${name}${josa(name, 'eun')} 존재하지 않는 도메인입니다 (NXDOMAIN).`, 'bad');
          return;
        }
        if (data.Status !== 0) {
          statusLine(statusEl, `DNS 서버가 오류 코드 ${data.Status} 를 돌려줬습니다.`, 'bad');
          return;
        }
        if (!answers.length) {
          statusLine(statusEl, `${dnsType} 레코드가 없습니다. 다른 종류로도 확인해 보세요.`);
          return;
        }
        const ttl = Math.min(...answers.map((item) => Number(item.TTL) || 0));
        statusLine(statusEl, `${dnsType} 레코드 ${answers.length}개 · 최소 TTL ${ttl}초`);
        resultEl.append(buildDnsTable(answers));
        const copyBtn = el('button', { class: 'tool-btn nd-copy-all', type: 'button', text: '전체 복사' });
        copyBtn.addEventListener('click', () => {
          const text = answers.map((item) => `${item.name}\t${TYPE_NAMES[item.type] || item.type}\t${item.TTL}\t${item.data}`).join('\n');
          copy(text, 'DNS 조회 결과');
        }, { signal });
        resultEl.append(copyBtn);
      } catch (error) {
        console.warn('[TIP network]', error);
        statusLine(statusEl, `조회하지 못했습니다. ${(error && error.message) || error}`, 'bad');
      } finally {
        dnsBusy = false;
      }
    }

    function buildDnsTable(answers) {
      const table = el('table', { class: 'nd-table' });
      const thead = el('thead');
      const headRow = el('tr');
      ['이름', '종류', 'TTL', '값'].forEach((label) => headRow.append(el('th', { text: label })));
      thead.append(headRow);
      const tbody = el('tbody');
      answers.forEach((item) => {
        const tr = el('tr');
        tr.append(el('td', { class: 'nd-dim', text: item.name || '' }));
        tr.append(el('td', { text: TYPE_NAMES[item.type] || String(item.type) }));
        tr.append(el('td', { class: 'nd-dim', text: `${item.TTL || 0}초` }));
        tr.append(el('td', { class: 'nd-mono nd-wrap', text: item.data || '' }));
        tbody.append(tr);
      });
      table.append(thead, tbody);
      return table;
    }

    $('#nd-dns-run').addEventListener('click', lookupDns, { signal });
    $('#nd-dns-name').addEventListener('keydown', (event) => {
      if (event.key === 'Enter') lookupDns();
    }, { signal });

    /* ------------------------------- domain ------------------------------- */

    function eventDate(events, action) {
      const found = (events || []).find((item) => item && item.eventAction === action);
      if (!found || !found.eventDate) return '';
      const date = new Date(found.eventDate);
      if (Number.isNaN(date.getTime())) return found.eventDate;
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    }

    function registrarName(entities) {
      const registrar = (entities || []).find((entity) => Array.isArray(entity.roles) && entity.roles.includes('registrar'));
      if (!registrar) return '';
      const vcard = Array.isArray(registrar.vcardArray) ? registrar.vcardArray[1] : null;
      if (Array.isArray(vcard)) {
        const fn = vcard.find((field) => Array.isArray(field) && field[0] === 'fn');
        if (fn && fn[3]) return String(fn[3]);
      }
      return registrar.handle ? `handle ${registrar.handle}` : '';
    }

    /**
     * RDAP 읽기 — Mac 앱에서는 Rust(net::rdap_lookup)가 대신 읽는다.
     * rdap.org 가 TLD 마다 다른 등록기관 서버로 넘겨 주는데, 웹뷰의 CSP 는 그 주소를 미리 알 수 없어
     * 직접 fetch 하면 막힌다. 웹(PWA)은 CSP 가 없으므로 그대로 fetch 한다.
     */
    async function fetchRdap(name) {
      if (TAURI()) {
        const data = await window.__TAURI__.core.invoke('rdap_lookup', { domain: name });
        return { status: Number(data.status) || 0, url: data.url || '', text: data.body || '' };
      }
      const response = await fetch(`https://rdap.org/domain/${encodeURIComponent(name)}`, {
        headers: { Accept: 'application/rdap+json, application/json' },
        cache: 'no-store',
      });
      return { status: response.status, url: response.url, text: await response.text() };
    }

    async function lookupDomain() {
      if (domainBusy) return;
      const name = safeHost($('#nd-domain-name').value);
      const statusEl = $('#nd-domain-status');
      const resultEl = $('#nd-domain-result');
      if (!name) {
        statusLine(statusEl, '도메인을 입력해 주세요.', 'bad');
        resultEl.innerHTML = '';
        return;
      }
      domainBusy = true;
      statusLine(statusEl, `${name} 의 등록 정보를 확인하는 중…`);
      resultEl.innerHTML = '';
      try {
        const answer = await fetchRdap(name);
        if (answer.status === 404) {
          statusLine(statusEl, `${name}${josa(name, 'eul')} 찾지 못했습니다. 등록되지 않았거나 RDAP 를 제공하지 않는 도메인입니다.`, 'bad');
          return;
        }
        if (answer.status < 200 || answer.status >= 300) {
          throw new Error(`RDAP 서버가 ${answer.status} 로 답했습니다`);
        }
        let data;
        try {
          data = JSON.parse(answer.text);
        } catch {
          throw new Error('RDAP 응답을 읽지 못했습니다');
        }
        const events = data.events || [];
        const rows = [
          ['도메인', data.ldhName || data.unicodeName || name, true],
          ['등록기관', registrarName(data.entities) || '확인하지 못했습니다', false],
          ['등록일', eventDate(events, 'registration') || '확인하지 못했습니다', false],
          ['만료일', eventDate(events, 'expiration') || '확인하지 못했습니다', false],
          ['최근 수정', eventDate(events, 'last changed') || eventDate(events, 'last update of RDAP database') || '확인하지 못했습니다', false],
        ];
        const nameservers = (data.nameservers || [])
          .map((item) => (item.ldhName || item.unicodeName || '').toLowerCase())
          .filter(Boolean);
        if (nameservers.length) rows.push(['네임서버', nameservers.join(', '), true]);
        const statuses = (data.status || []).map((value) => STATUS_KO[value] || value);
        if (statuses.length) rows.push(['상태', statuses.join(' · '), false]);

        // 만료까지 남은 날 — 오늘과 만료일의 차이.
        const expires = eventDate(events, 'expiration');
        if (expires) {
          const left = Math.ceil((new Date(`${expires}T23:59:59`).getTime() - Date.now()) / 86_400_000);
          if (Number.isFinite(left)) {
            rows.push(['만료까지', left >= 0 ? `${left}일 남음` : `${Math.abs(left)}일 지남`, false]);
          }
        }

        statusLine(statusEl, `${data.ldhName || name} 정보를 읽었습니다.`);
        const dl = el('dl', { class: 'nd-list nd-domain-list' });
        rows.forEach(([key, value, mono]) => row(dl, key, value, mono));
        resultEl.append(dl);

        const copyBtn = el('button', { class: 'tool-btn nd-copy-all', type: 'button', text: '전체 복사' });
        copyBtn.addEventListener('click', () => {
          copy(rows.map(([key, value]) => `${key}: ${value}`).join('\n'), '도메인 정보');
        }, { signal });
        resultEl.append(copyBtn);
        if (answer.url && answer.url.startsWith('https://')) {
          resultEl.append(el('p', { class: 'nd-hint nd-space', text: `RDAP 원문: ${answer.url}` }));
        }
      } catch (error) {
        console.warn('[TIP network]', error);
        statusLine(statusEl, `조회하지 못했습니다. ${(error && error.message) || error}`, 'bad');
      } finally {
        domainBusy = false;
      }
    }

    $('#nd-domain-run').addEventListener('click', lookupDomain, { signal });
    $('#nd-domain-name').addEventListener('keydown', (event) => {
      if (event.key === 'Enter') lookupDomain();
    }, { signal });

    /* -------------------------------- start ------------------------------- */

    paintBrowser();
    loadIp();
    loadAdapters();

    return () => {
      controller.abort();
    };
  },
};

export default module;
