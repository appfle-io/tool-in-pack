#!/usr/bin/env node
/**
 * TIP v1.15.3 릴리스 사전 점검 — 코드가 약속한 것을 실제로 담고 있는지 센다.
 *
 * CI(macos-latest)에서 빌드 전에, 그리고 로컬에서 `node tools/verify-release.mjs` 로 돌린다.
 * 실패하면 목록을 보여 주고 exit code 1 로 끝난다(빌드·태그를 막는다).
 *
 * v1.19.0 — 게임 3종 고퀄 업그레이드: 캐릭터 아바타 12종(표정 5종) · 효과음(Web Audio)과
 *          음소거 기억 · 컨페티 · 사다리 균형 가로대(쌍마다 2개 이상, 곧장 내려감 없음) ·
 *          네 맵의 부스터·진흙·순풍·허들·게이트·범퍼·풍차·왕복 발판·가속 슈트 · 시상대 ·
 *          제비뽑기 봉투와 도장 스탬프를 검사한다.
 * v1.18.0 — 게임 묶음(제비뽑기 · 사다리타기 · 선착순 골인 4맵)과 공통 게임 키트,
 *          사람 수·꽝·이름 설정, 다시하기·새로 설정하기, HiDPI 사다리·60fps 경주를 검사한다.
 * v1.15.4 — 다크 모드 버튼 대비(초록 #3F7D68 · `--accent-ink`), 화면 문구의 줄표(—) 제거,
 *          화면 글자 읽기 이름 통일, 편집 모드 핀(채움/선), 휴대폰 44px 검색창·색 선택,
 *          downloads/*.dmg 미추적을 검사한다.
 * v1.15.3 — 웹·Mac 공통 접근성 6종(홈 편집 모드 · 12px 글자 · 4.5:1 대비 · 36/44px 터치 영역 ·
 *          겹치지 않는 아이콘 · 한 이름과 자연스러운 문구 · 상단 바 정리)과 스티커 메모 두 버그
 *          (새 스티커 버튼 SVG 크기 · 삭제 확인), 노치 빠른 메모 포커스를 검사한다.
 *          또 macOS WKWebView 에서 동작하지 않는 window.confirm/alert/prompt 를 금지한다.
 * v1.15.2 — 앱 커맨드 창별 제한(AppManifest) · 우편번호 창 저장소 분리(incognito) · CSP http 프레임
 *          제거 · .app 실행 경로 제한과, 노치 펼친 패널 UI/UX 9종(한 줄 접기·높이 맞힘·타이머 직접
 *          입력·모듈 화살표·회색 막대 제거·배경 불투명도)을 검사한다.
 * v1.15.1 — 보안 4종(클립보드 비밀번호 제외 · 주소 검색 별도 창 격리 · 위험한 시스템 명령의 Rust
 *          확인·기본 OFF · 로컬 파일 열기 범위 축소)과 환경설정 UX 개편(sticky 탭·높이 고정·
 *          메뉴 막대 묶음·모듈 검색·단축키 표시·캘린더 필터 비활성·⌥Space 표기)을 검사한다.
 * v1.15.0 — 노치 동적 음악·타이머·공통 단축키 조합·설정 전수 점검을 검사한다.
 * v1.14.0 — Mac 생산성 확장(스티커 메모 · Spotlight형 전역 검색 · 모듈별 단축키 · 스포이드 ·
 *          드래그 OCR · 창 분할 · 파일 일괄 이름 변경 · 스니펫 · 로그인 자동 실행 · 시스템 명령 ·
 *          설정 4탭 · 문의 메일 · 주소 영문 변환)을 검사한다.
 * v1.13.1 — 우편번호 스크립트 도메인을 t1.kakaocdn.net 으로 옮긴 것(daumcdn 잔존 참조 없음,
 *          CSP script/style/img/font/frame/connect 에 kakaocdn 허용)을 검사한다.
 * v1.13.0 — 캘린더 달력 보기(일·주·월)·독립 필터, 주소 검색 흰 화면 수정(CSP 카카오 우편번호
 *          프레임·샌드박스 제거), 배송 조회 모바일 판/User-Agent 를 함께 검사한다.
 * v1.12.4 — 버전을 mac/src-tauri/tauri.conf.json 에서 읽는다(한 곳만 고치면 되게).
 *          보안 4종(업데이트 URL·해시 검증 / 보관함 허용 목록 / parcel 창 권한 제외 · CSP /
 *          주소 검색 iframe 격리)과 이번 기능(EventKit 캘린더 · 노치 커서 감시 · 알약 폭 ·
 *          카드 > 아이콘)까지 함께 검사한다.
 *
 * v1.37.0 — 모듈 탭 통일(공용 .tip-tabs)·모드 선택 표시·문구 줄이기·최근 파일·단축키 표기 통일·
 *          설정 하위 탭(바로가기 2 · 메뉴·노치 3)·원형 런처 8칸 선택기를 검사한다.
 * v1.37.1 — 캘린더 빈 날의 다음 7일 일정(일·월, 팝오버·노치) · 주 보기 [캘린더 앱 열기] 제거 ·
 *          노치 .cal-view 필요 높이 측정(반원에서 눌리던 버그)과 세로 스크롤을 검사한다.
 * 검사 항목
 *   1. 버전 — tauri.conf.json · Cargo.toml · mac/package.json · sw.js · js/app.js 가 같은 버전
 *   2. 노치 밀착 — css/notch.css 의 위쪽 여백 제거 · 알약 높이/폭 · lib.rs 의 NOTCH_PILL_H·W
 *   3. 권한 — Entitlements 의 세 권한 · Info.plist 사용 설명(캘린더 전체 접근 포함)
 *   4. 빠른 메모 키 입력 — NSPanel 서브클래스(canBecomeKeyWindow) · makeKeyWindow · notch_focus
 *   5. 파일 드롭 — 네이티브 DragDrop · read_shelf_file · 보관함 허용 목록(1회성)
 *   6. 설정 동기화 — store.js notifyWindows(emitTo 'notch') · notch.js 의 tip://notch-refresh
 *   7. 카테고리 — 5묶음 정의와 20개 모듈의 배분(3·4·5·5·3)
 *   8. 캘린더 — EventKit(EKEventStore) 조회 · 권한 요청 · AppleScript 제거 · 밀리초 반환
 *               + 캘린더 목록(calendar_list) · 기간 조회·필터(calendar_events) · 달력 보기(일·주·월)
 *   14. 배송 조회 — 모바일 판(m.search.naver.com) · 아이폰 User-Agent · 460×740 창
 *   9. 커서 감시 — setAcceptsMouseMovedEvents · NSEvent.mouseLocation · set_notch_hover
 *  10. 업데이트 보안 — URL 은 릴리스 자산만 · SHA256SUMS.txt 대조 · sha2
 *  11. 창 권한·CSP — parcel 제외 · csp 지시문(wasm·worker·카메라·IPC·외부 API)
 *  12. 주소 검색 — 다음 우편번호를 iframe 으로 격리 · 메인 문서 직접 삽입 없음
 *  13. 홈 카드 — '실행' 글자 버튼 대신 > 아이콘
 */

import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const exists = (path) => existsSync(join(ROOT, path));
const fails = [];
const passes = [];

function check(name, ok, detail = '') {
  if (ok) passes.push(name);
  else fails.push(`${name}${detail ? ` — ${detail}` : ''}`);
}

/* ------------------------------ 1. 버전 ------------------------------ */

const conf = JSON.parse(read('mac/src-tauri/tauri.conf.json'));
const VERSION = conf.version;
check('tauri.conf.json 버전 형식', /^\d+\.\d+\.\d+$/.test(String(VERSION)), String(VERSION));
check('Cargo.toml 버전', new RegExp(`^version = "${VERSION}"`, 'm').test(read('mac/src-tauri/Cargo.toml')));
check('mac/package.json 버전', JSON.parse(read('mac/package.json')).version === VERSION);
check('sw.js 캐시 버전', read('sw.js').includes(`tip-v${VERSION}`));
check('js/app.js APP_VERSION', read('js/app.js').includes(`APP_VERSION = '${VERSION}'`));
check('manifest.json 버전', JSON.parse(read('manifest.json')).version === VERSION, JSON.parse(read('manifest.json')).version);
check('버전이 1.15.4 이상', (([major, minor, patch]) => major > 1 || (major === 1 && (minor > 15 || (minor === 15 && patch >= 4))))(VERSION.split('.').map(Number)), String(VERSION));

/* ------------------------------ 2. 노치 밀착 ------------------------------ */

const css = read('css/notch.css');
const pillBlock = css.slice(css.indexOf('.pill {'), css.indexOf('.pill:hover'));
const panelBlock = css.slice(css.indexOf('.panel {'), css.indexOf(":root[data-theme='light'] .panel"));
check('css .pill margin-top 0', /margin-top:\s*0;/.test(pillBlock), pillBlock.trim().slice(0, 60));
check('css .pill 높이 100%', /height:\s*calc\(100% - 3px\);/.test(pillBlock));
check('css .pill 폭 넘침 방지', /max-width:\s*100%;/.test(pillBlock));
check('css .panel margin-top 0', /margin-top:\s*0;/.test(panelBlock));
// v1.15.2 — 창 높이는 내용에 맞춰 잡되 600px 을 넘지 않는다.
check('css .panel max-height 600px 이하', /max-height:\s*min\(100%,\s*600px\);/.test(panelBlock), panelBlock.match(/max-height:[^;]+/)?.[0] || '');
check('css 에 24px/34px 하드코딩 없음', !/margin-top:\s*(24px|34px)/.test(css));

const lib = read('mac/src-tauri/src/lib.rs');
const pillH = Number((lib.match(/const NOTCH_PILL_H: f64 = ([\d.]+);/) || [])[1]);
const pillW = Number((lib.match(/const NOTCH_PILL_W: f64 = ([\d.]+);/) || [])[1]);
check('NOTCH_PILL_H 26~30', pillH >= 26 && pillH <= 30, String(pillH));
check('NOTCH_PILL_W 100 이하(메뉴 막대 아이콘 가리지 않음)', pillW > 60 && pillW <= 100, String(pillW));
check('notch.rs 화면 최상단 배치', /frame\.size\.height - top_inset - height/.test(read('mac/src-tauri/src/notch.rs')));
check('notch.rs 노치 감지(auxiliaryTopLeftArea)', read('mac/src-tauri/src/notch.rs').includes('auxiliaryTopLeftArea'));
check('notch.rs 노치 양옆 여유 16', /NOTCH_SIDE_ROOM: f64 = 16\.0;/.test(read('mac/src-tauri/src/notch.rs')));

/* ------------------------------ 3. 권한(Entitlements) ------------------------------ */

const entPath = 'mac/src-tauri/Entitlements.plist';
check('Entitlements.plist 존재', exists(entPath));
if (exists(entPath)) {
  const ent = read(entPath);
  ['com.apple.security.automation.apple-events',
    'com.apple.security.personal-information.calendars',
    'com.apple.security.device.camera',
    'com.apple.security.device.audio-input'].forEach((key) => {
    check(`Entitlements ${key}`, ent.includes(`<key>${key}</key>`));
  });
  check('Entitlements cs.allow-jit', ent.includes('<key>com.apple.security.cs.allow-jit</key>'));
}
check('tauri.conf bundle.macOS.entitlements', conf.bundle?.macOS?.entitlements === 'Entitlements.plist',
  String(conf.bundle?.macOS?.entitlements));
const plist = read('mac/src-tauri/Info.plist');
check('Info.plist 사용 설명 4종(마이크 포함)', ['NSAppleEventsUsageDescription', 'NSCalendarsUsageDescription', 'NSCameraUsageDescription', 'NSMicrophoneUsageDescription']
  .every((key) => plist.includes(key)));
check('Info.plist 캘린더 전체 접근 설명(macOS 14+)', plist.includes('NSCalendarsFullAccessUsageDescription'));

/* ------------------------------ 4. 빠른 메모 키 입력 ------------------------------ */

const notchRs = read('mac/src-tauri/src/notch.rs');
check('TipNotchPanel 등록', notchRs.includes('ClassBuilder::new(c"TipNotchPanel"'));
check('canBecomeKeyWindow = YES', /sel!\(canBecomeKeyWindow\)/.test(notchRs));
check('makeKeyWindow 호출', notchRs.includes('makeKeyWindow()'));
check('lib.rs notch_focus 커맨드', /fn notch_focus\(/.test(lib));
check('notch_focus 등록', /notch_focus,/.test(lib));

const notchJs = read('js/notch.js');
check('notch.js 가 notch_focus 호출', notchJs.includes("invoke('notch_focus')"));

/* ------------------------------ 5. 파일 드롭 ------------------------------ */

check('lib.rs disable_drag_drop_handler 호출 없음', !/\.disable_drag_drop_handler\(\)/.test(lib));
check('lib.rs DragDrop Drop 처리', /DragDropEvent::Drop \{ paths/.test(lib));
check('lib.rs tip://shelf-drop 송신', lib.includes('tip://shelf-drop'));
check('lib.rs read_shelf_file', /fn read_shelf_file\(path: String\)/.test(lib));
check('read_shelf_file 50MB 제한', lib.includes('SHELF_MAX_BYTES: u64 = 50 * 1024 * 1024'));
check('read_shelf_file 등록', /read_shelf_file,/.test(lib));
check('보관함 허용 목록(드롭한 경로만)', /fn allow_shelf_paths\(/.test(lib) && /fn take_shelf_path\(/.test(lib));
check('드롭 시 허용 목록 기록', /allow_shelf_paths\(&paths\)/.test(lib));
check('허용 목록 1회성(꺼내면 다시 못 읽음)', /if !take_shelf_path\(&path\)/.test(lib));
check('notch.js tip://shelf-drop 수신', notchJs.includes("listen('tip://shelf-drop'"));
check('v1.35.1 — 노치 보관함 담기는 저장소(shelf_add_paths)를 거친다', notchJs.includes('addShelfPathsToStore')
  && notchJs.includes('listShelfItems') && read('mac/src-tauri/src/shelf.rs').includes('crate::take_shelf_path'));
check('v1.35.1 — 보관함 클릭 → macOS 파일 고르기 창(shelf_pick)', notchJs.includes('pickShelfFiles()') && notchJs.includes('function pickShelf()'));

/* ------------------------------ 6. 설정 동기화 ------------------------------ */

const store = read('js/store.js');
check('store.js notifyWindows', /function notifyWindows\(\)/.test(store));
check('store.js emitTo notch', store.includes("emitTo('notch', 'tip://notch-refresh'"));
check('notch.js tip://notch-refresh', notchJs.includes("listen('tip://notch-refresh'"));
check('notch.js 테마·색 적용', /applyTheme\(getTheme\(\)\)/.test(notchJs));
check('notch.js 펼칠 때 재렌더', /if \(renderedSignature !== settingsSignature\(\)\) renderWidgets\(\)/.test(notchJs));
check('notch.js 설정 지문 비교', /function settingsSignature\(\)/.test(notchJs));
check('notch.js 캐시 무효화(syncStore)', /import \{[^}]*syncStore/.test(notchJs) && /syncStore\(\);\n  const \{ widgets \}/.test(notchJs));
check('store.js syncStore 가 notchCache 를 비운다', /function syncStore\(\)[\s\S]{0,240}notchCache = null;/.test(store));

/* ------------------------------ 7. 카테고리 (v1.16.0 재편) ------------------------------ */

const registry = read('modules/registry.js');
const CATS = [
  ['docs', '문서·글'],
  ['media', '사진·영상'],
  ['file', '파일'],
  ['calc', '계산·조회'],
  ['dev', '개발·디자인'],
  ['game', '게임'],
  ['mac', 'Mac 화면 도구'],
];
CATS.forEach(([id, label]) => {
  check(`CATEGORIES ${id}`, registry.includes(`{ id: '${id}', label: '${label}'`));
});
check('CATEGORIES 정확히 7개', (registry.match(/\{ id: '[a-z]+', label: '/g) || []).length === 7);
check('Mac 분류는 mac 플래그', /\{ id: 'mac', label: 'Mac 화면 도구', mac: true \}/.test(registry));
check('웹에서 Mac 분류를 숨기는 visibleCategories', /export function visibleCategories\(\)[\s\S]{0,160}category\.mac \|\| TAURI/.test(registry));
// v1.30.0 — 분류 순서를 저장값으로 정렬하는 orderedCategories() 를 거친다(안에서 visibleCategories 사용).
check('홈이 visibleCategories 를 쓴다', /(visibleCategories|orderedCategories)\(\)\.forEach/.test(read('js/app.js'))
  && /function orderedCategories\(\)[\s\S]{0,200}visibleCategories\(\)/.test(read('js/app.js')));

const ORDER = ['pinned', 'docs', 'media', 'file', 'calc', 'dev', 'game', 'mac'];
const orderLine = (store.match(/ORDER_SECTIONS = \[([^\]]+)\]/) || [, ''])[1];
ORDER.forEach((id) => check(`ORDER_SECTIONS ${id}`, orderLine.includes(`'${id}'`)));
check('ORDER_SECTIONS 옛 이름 호환', /ORDER_SECTION_ALIASES = \{ docs: 'docs', document: 'docs'/.test(store));
check('옛 utility·online 순서를 새 분류로 옮긴다', /LEGACY_ORDER_TARGETS/.test(store)
  && /'clipboard-history': 'mac'/.test(store) && /'file-compress': 'file'/.test(store));
check('categoryOf 옛 이름 호환', /CATEGORY_ALIASES = \{[\s\S]{0,160}document: 'docs'/.test(registry));

const EXPECTED = {
  docs: ['doc-reader', 'pdf-tools', 'doc-scanner', 'md-editor', 'text-tools', 'ocr-reader', 'typing-converter', 'translator'],
  media: ['img-converter', 'image-editor', 'video-editor', 'icon-gen', 'qr-gen', 'voice-recorder'],
  file: ['file-compress', 'bulk-rename', 'hangul-nfc'],
  calc: ['unit-converter', 'currency-calc', 'address-search', 'parcel-tracker', 'timer', 'date-calc'],
  dev: ['dev-tools', 'regex-tester', 'color-tools', 'snippets', 'network-domain'],
  game: ['draw-lots', 'ladder-game', 'race-game', 'taxi-meter'],
  mac: ['screen-picker', 'window-snap', 'sticky-notes', 'clipboard-history', 'screenshot-annotate', 'system-monitor', 'mac-cleaner'],
};

// registry 목록에 적힌 모듈만 센다(파일 시스템 탐색에 기대지 않는다).
const listed = [...registry.matchAll(/^import\s+(\w+)\s+from\s+'\.\/([^/]+)\/module\.js';/gm)].map((m) => m[2]);
const total = Object.values(EXPECTED).flat();
check('registry 모듈 39개', listed.length === 39 && total.length === 39, `${listed.length}/${total.length}`);
check('registry 가 39개 모듈을 모두 담음', total.every((id) => listed.includes(id)));
check('v1.31.0 통합 — 옛 모듈 폴더가 없다', ['video-gif', 'video-mosaic', 'text-counter', 'text-diff'].every((id) => !exists(`modules/${id}/module.js`)));
check('모든 모듈이 정확히 한 분류', new Set(total).size === total.length && listed.every((id) => total.filter((entry) => entry === id).length === 1));
check('registry 에 drag-ocr 없음(OCR 하나로 합침)', !listed.includes('drag-ocr') && !exists('modules/drag-ocr/module.js'));

Object.entries(EXPECTED).forEach(([category, ids]) => {
  ids.forEach((id) => {
    const src = read(`modules/${id}/module.js`);
    // 모듈 정의(export default) 안의 category 만 본다 — 도구 내부의 category 필드와 섞이지 않게
    // 마지막 `category:` 줄을 쓴다(모듈 정의는 파일 끝 export default 블록에 있다).
    const matches = [...src.matchAll(/^\s*category: '([a-z-]+)',?$/gm)];
    const value = matches.length ? matches[matches.length - 1][1] : null;
    check(`${id} → ${category}`, value === category, String(value));
  });
});

// v1.16.0 — OCR 하나로 합치기
const ocrSrc = read('modules/ocr-reader/module.js');
check('OCR 이 화면·이미지 두 방식', ocrSrc.includes("label: '화면에서'") && ocrSrc.includes("label: '이미지에서'"));
check('OCR 모드 저장·안내', ocrSrc.includes('id="ocr-modes"') && /captureFromScreen/.test(ocrSrc));
check('예전 #/drag-ocr 주소가 통합 OCR 로', /'drag-ocr': \{ id: 'ocr-reader'/.test(read('js/app.js')));
check('예전 드래그 OCR 단축키 키를 그대로', /actions: \[\{ key: 'drag-ocr', label: '화면에서 글자 읽기'/.test(read('js/feature-settings.js')));
check('OCR 언어·자동 복사 설정이 ocr-reader 로', /'ocr-reader': \{[\s\S]{0,400}ocr\.lang/.test(read('js/feature-settings.js')));
check('Rust 단축키가 통합 OCR 창을 연다', /"drag-ocr" => match capture::capture_for_shortcut\(app\)[\s\S]{0,200}open_tool\(app\.clone\(\), "ocr-reader"/.test(lib));

/* ------------------------------ 8. 캘린더(EventKit) ------------------------------ */

const media = read('mac/src-tauri/src/media.rs');
check('media.rs EKEventStore 사용', media.includes('EKEventStore'));
check('media.rs 권한 상태 확인', media.includes('authorizationStatusForEntityType'));
check('media.rs 전체 접근 권한 요청', media.includes('requestFullAccessToEventsWithCompletion'));
check('media.rs 권한 응답 대기(타임아웃)', /recv_timeout\(CALENDAR_PERMISSION_WAIT\)/.test(media));
check('media.rs 오늘 범위 술어', media.includes('predicateForEventsWithStartDate_endDate_calendars'));
check('media.rs eventsMatchingPredicate', media.includes('eventsMatchingPredicate'));
check('media.rs AppleScript 캘린더 제거', !media.includes('const CALENDAR_SCRIPT') && !/osascript\(CALENDAR_SCRIPT/.test(media) && !/tell application "Calendar"\n/.test(media));
check('CalEvent.start 가 밀리초(i64)', /pub start: i64/.test(media));
check('notch.js 가 start 를 밀리초/문자열 모두 처리', /function startMs\(event\)/.test(notchJs));
check('notch.js 캘린더 오류 원인 표시', /cal-error/.test(notchJs) && /function errorText\(/.test(notchJs));

// v1.13.0 — 달력 보기(일·주·월)와 독립 캘린더 필터
check('media.rs calendar_list 커맨드', /fn calendar_list\(/.test(media) && /calendarsForEntityType\(EKEntityType::Event\)/.test(media));
check('media.rs calendar_events 커맨드', /fn calendar_events\(/.test(media));
check('calendar_events 가 calendar_ids 를 받음', /calendar_ids: Option<Vec<String>>/.test(media));
check('캘린더 필터를 식별자로 거름', /filter\.contains\(&calendar_id\)/.test(media));
check('CalEvent 끝 시각·종일·캘린더 id·색', /pub end: i64/.test(media) && /pub all_day: bool/.test(media)
  && /pub calendar_id: String/.test(media) && /pub color: String/.test(media));
check('EKEvent.isAllDay 사용', media.includes('event.isAllDay()'));
check('캘린더 색 #RRGGBB 변환', /fn color_hex\(/.test(media) && media.includes('colorUsingColorSpace'));
check('CalEvent camelCase 직렬화', /rename_all = "camelCase"/.test(media));
check('캘린더 캐시가 기간·필터별', /struct CalCacheEntry/.test(media) && /CALENDAR_CACHE_MAX/.test(media));
check('lib.rs calendar_list 등록', /media::calendar_list,/.test(lib));
check('lib.rs calendar_events 등록', /media::calendar_events,/.test(lib));

check('notch.js 가 calendar_events 사용', notchJs.includes("invoke('calendar_events'"));
check('notch.js 독립 필터 저장 키', notchJs.includes("tip.calendar.selectedIds.v1"));
check('notch.js 필터 초기값 전체 선택', /storedCalendarIds\(\) \?\? all/.test(notchJs) && /return stored === null \? true/.test(notchJs));
check('notch.js 캘린더 목록 조회', notchJs.includes("invoke('calendar_list'"));
check('notch.js 일·주·월 탭 전환', /\['day', 'week', 'month'\]\.includes\(mode\)/.test(notchJs)
  && notchJs.includes('function renderMonthGrid(') && notchJs.includes('function renderWeekStrip('));

const notchHtml = read('notch.html');
check('notch.html 달력 보기 컨테이너', notchHtml.includes('id="cal-view"'));
check('notch.html 일·주·월 탭', ['day', 'week', 'month'].every((mode) => notchHtml.includes(`data-cal-mode=\"${mode}\"`)));
check('notch.html 필터 목록', notchHtml.includes('id="cal-filter-list"'));
const notchCss = read('css/notch.css');
check('css 달력 격자·주간 스트립', notchCss.includes('.cal-grid {') && notchCss.includes('.cal-week {') && notchCss.includes('.cal-filter-list'));
check('css 오늘·선택 표시', notchCss.includes('.cal-cell.is-today') && notchCss.includes('.cal-cell.is-sel'));

/* ------------------------------ 9. 커서 감시 ------------------------------ */

check('notch.rs setAcceptsMouseMovedEvents', notchRs.includes('setAcceptsMouseMovedEvents(true)'));
check('notch.rs NSEvent::mouseLocation', notchRs.includes('NSEvent::mouseLocation()'));
check('notch.rs cursor_inside', /pub fn cursor_inside\(/.test(notchRs));
check('lib.rs 커서 감시 스레드', /fn start_hover_watch\(/.test(lib) && /hover_tick\(/.test(lib));
check('lib.rs 130ms 주기', /Duration::from_millis\(130\)/.test(lib));
check('lib.rs set_notch_hover 커맨드', /fn set_notch_hover\(/.test(lib) && /set_notch_hover,/.test(lib));
check('lib.rs notch_hover_hold 커맨드', /fn notch_hover_hold\(/.test(lib) && /notch_hover_hold,/.test(lib));
check('lib.rs hover 이벤트 송신', lib.includes('tip://notch-hover-enter') && lib.includes('tip://notch-hover-leave'));
check('notch.js hover 이벤트 수신', notchJs.includes("listen('tip://notch-hover-enter'"));
check('notch.js hover 설정을 Rust 로', /invoke\('set_notch_hover'/.test(notchJs));
check('app.js hover 스위치가 Rust 로', /invokeTauri\('set_notch_hover'/.test(read('js/app.js')));

/* ------------------------------ 10. 업데이트 보안 ------------------------------ */

check('install 커맨드가 url 을 받지 않음', /fn install_app_update_and_restart\(app: AppHandle\)/.test(lib));
check('설치 대상은 Rust 가 보관', /static UPDATE_TARGET: Mutex<Option<UpdateTarget>>/.test(lib));
check('릴리스 자산 주소만 허용', /const RELEASE_DOWNLOAD_PREFIX: &str =\s*\n?\s*"https:\/\/github\.com\/appfle-io\/tool-in-pack\/releases\/download\/"/.test(lib));
check('is_release_asset 검증', /fn is_release_asset\(/.test(lib));
check('SHA256SUMS.txt 자산 찾기', lib.includes('SHA256SUMS.txt'));
check('해시 대조 함수', /fn sha256_file\(/.test(lib) && /fn hash_from_sums\(/.test(lib));
check('해시 불일치 시 설치 중단', /해시가 릴리스와 다릅니다 — 설치를 중단했습니다/.test(lib));
check('sha2 의존성', /^sha2 = "0\.10"/m.test(read('mac/src-tauri/Cargo.toml')));
const appJs = read('js/app.js');
check('app.js 가 url 없이 설치 요청', /invokeTauri\('install_app_update_and_restart'\)/.test(appJs)
  && !/install_app_update_and_restart', \{ url/.test(appJs));
check('업데이트에 verify 단계 문구', appJs.includes('verify'));

/* ------------------------------ 11. 창 권한 · CSP ------------------------------ */

const capability = read('mac/src-tauri/capabilities/default.json');
check('capability 에 parcel 창 없음', !/"parcel"/.test(capability));
// v1.17.0 — 반원 퀵바 창(quickbar)은 노치 안으로 옮겨 창 목록에서 빠졌다.
['main', 'tool', 'notch', 'search', 'sticky-*'].forEach((win) => {
  check(`capability 창 ${win}`, capability.includes(`"${win}"`));
});
check('capability 에 quickbar 창 없음(v1.17.0)', !/"quickbar"/.test(capability));

const csp = conf.app?.security?.csp;
check('CSP 설정됨', typeof csp === 'string' && csp.length > 40);
if (typeof csp === 'string') {
  [
    ["default-src 'self'", /default-src 'self'/],
    ['script-src wasm', /script-src [^;]*'wasm-unsafe-eval'/],
    ['script-src 인라인 부트스트랩 해시', /script-src [^;]*'sha256-/],
    // v1.13.1 — 카카오가 t1.daumcdn.net 을 닫아 스크립트를 t1.kakaocdn.net 에서 받는다.
    ['script-src 카카오 우편번호 CDN', /script-src [^;]*https:\/\/t1\.kakaocdn\.net/],
    ['style-src 카카오 CDN', /style-src [^;]*https:\/\/t1\.kakaocdn\.net/],
    ['img-src 카카오 CDN', /img-src [^;]*https:\/\/t1\.kakaocdn\.net/],
    ['font-src 카카오 CDN', /font-src [^;]*https:\/\/t1\.kakaocdn\.net/],
    ['connect-src 카카오 CDN', /connect-src [^;]*https:\/\/t1\.kakaocdn\.net/],
    ['worker-src blob', /worker-src [^;]*blob:/],
    ['img-src blob·data', /img-src [^;]*blob:[^;]*data:/],
    ['media-src 카메라', /media-src [^;]*mediastream:/],
    ["style-src 'unsafe-inline'", /style-src [^;]*'unsafe-inline'/],
    ['connect-src IPC', /connect-src [^;]*ipc:[^;]*http:\/\/ipc\.localhost/],
    ['connect-src 환율 API', /connect-src [^;]*https:\/\/open\.er-api\.com/],
    ['connect-src frankfurter', /connect-src [^;]*https:\/\/api\.frankfurter\.app/],
    ['connect-src nominatim', /connect-src [^;]*https:\/\/nominatim\.openstreetmap\.org/],
    ['connect-src github api', /connect-src [^;]*https:\/\/api\.github\.com/],
    ['frame-src 다음 우편번호', /frame-src [^;]*https:\/\/postcode\.map\.daum\.net/],
    // v1.13.0 — postcode.v2.js 는 자기 UI 를 postcode.map.kakao.com/search iframe 으로 그린다.
    // 이 도메인이 frame-src 에 없어 Mac 앱에서 흰 화면만 떴다.
    ['frame-src 카카오 우편번호', /frame-src [^;]*https:\/\/postcode\.map\.kakao\.com/],
    ['script-src 카카오 우편번호 CDN', /script-src [^;]*https:\/\/postcode\.map\.kakao\.com/],
    ['connect-src 카카오 우편번호', /connect-src [^;]*https:\/\/postcode\.map\.kakao\.com/],
  ].forEach(([name, pattern]) => check(`CSP ${name}`, pattern.test(csp)));
  check('CSP 에 script unsafe-inline 없음', !/script-src[^;]*'unsafe-inline'/.test(csp));
  // v1.15.1 — 와일드카드 출처를 걷어내고 실제로 쓰는 호스트만 남긴다.
  check('CSP 에 와일드카드 출처 없음', !csp.includes('*'), (csp.match(/\S*\*\S*/g) || []).join(' '));
  check('CSP 에 *.kakao.com 없음', !csp.includes('*.kakao.com'));
  check('CSP 에 *.daumcdn.net 없음', !csp.includes('*.daumcdn.net'));
  check('CSP 에 *.kakaocdn.net 없음', !csp.includes('*.kakaocdn.net'));
  ['https://t1.daumcdn.net', 'https://t1.kakaocdn.net', 'https://postcode.map.daum.net', 'https://postcode.map.kakao.com'].forEach((host) => {
    check(`CSP 실제 호스트 ${host}`, csp.includes(host));
  });
}

/* ------------------------------ 12. 주소 검색 격리 ------------------------------ */

const address = read('modules/address-search/module.js');
check('address-frame.html 존재(웹 경로)', exists('address-frame.html'));
check('address-frame.js 존재', exists('js/address-frame.js'));
check('웹은 예전처럼 iframe 사용', address.includes('address-frame.html') && address.includes('createElement(\'iframe\')'));
check('메인 문서에 다음 스크립트 직접 삽입 없음', !address.includes('t1.daumcdn.net') && !address.includes('t1.kakaocdn.net') && !/createElement\('script'\)/.test(address));
check('iframe 메시지 출처 확인', /event\.source !== daumFrame\.contentWindow/.test(address));
check('iframe 에 불투명 출처 샌드박스 없음(v1.13.0)', !/setAttribute\('sandbox'/.test(address) && !/sandboxRetried/.test(address));

// v1.15.1 — Mac 앱은 IPC 권한이 없는 별도 창(postcode)에서 띄우고 이벤트로만 결과를 받는다.
check('postcode.html 존재', exists('postcode.html'));
check('js/postcode.js 존재', exists('js/postcode.js'));
check('postcode-done.html 존재', exists('postcode-done.html'));
check('주소 모듈이 postcode 창을 연다', address.includes("invoke('open_postcode_window')"));
check('주소 모듈이 결과 창을 닫는다', address.includes("invoke('close_postcode_window')"));
check('주소 모듈이 결과 이벤트를 받는다', address.includes("listen('tip://postcode-result'"));
check('주소 모듈이 결과 보관함을 확인', address.includes("invoke('take_postcode_result')"));
check('Rust open_postcode_window 커맨드', /fn open_postcode_window\(app: AppHandle\)/.test(lib));
check('Rust close_postcode_window 커맨드', /fn close_postcode_window\(app: AppHandle\)/.test(lib));
check('Rust take_postcode_result 커맨드', /fn take_postcode_result\(\)/.test(lib));
check('Rust 가 postcode 창을 만든다', lib.includes('WebviewWindowBuilder::new(&app, POSTCODE, WebviewUrl::App("postcode.html".into()))'));
check('postcode 창은 capabilities 밖(IPC 권한 0)', !/"postcode"/.test(capability));
check('postcode 창에서 Tauri 전역을 지운다', /POSTCODE_HIDE_TAURI/.test(lib) && /delete window\.__TAURI__/.test(lib) && /initialization_script\(POSTCODE_HIDE_TAURI\)/.test(lib));
check('postcode 창은 조각의 결과만 받는다', /fn postcode_payload\(url: &tauri::Url\)/.test(lib) && lib.includes('strip_prefix("d=")'));
check('postcode 창이 외부 스킴을 막는다', lib.includes('scheme != "tauri" && scheme != "http" && scheme != "https"'));
const postcodeJs = read('js/postcode.js');
check('postcode.js 가 우편번호 스크립트를 로드', postcodeJs.includes('https://t1.kakaocdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js'));
check('postcode.js 가 Tauri 를 부르지 않는다', !/__TAURI__\.(core|event)/.test(postcodeJs));
check('postcode.js 결과는 주소 조각으로만', /postcode-done\.html#d=/.test(postcodeJs));
check('collect-web 이 postcode 페이지 포함', read('mac/scripts/collect-web.sh').includes('postcode.html') && read('mac/scripts/collect-web.sh').includes('postcode-done.html'));
check('sw.js 가 postcode 페이지 캐시', read('sw.js').includes("'./postcode.html'") && read('sw.js').includes("'./postcode-done.html'"));
const addressFrame = read('js/address-frame.js');
check('프레임이 우편번호 스크립트 로드', addressFrame.includes('https://t1.kakaocdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js'));
check('프레임 SRC 가 종료된 daumcdn 아님(v1.13.1)', !/=\s*'https:\/\/t1\.daumcdn\.net/.test(addressFrame));
const readmeAddressLine = read('README.md').split('\n').find((line) => line.includes('우편번호 서비스**'));
check('README 프라이버시의 주소 스크립트 도메인(v1.13.1)', !!readmeAddressLine && readmeAddressLine.includes('t1.kakaocdn.net'), readmeAddressLine ? readmeAddressLine.replace(/\*\*/g, '').slice(0, 48) : '문단 없음');
check('프레임이 결과만 postMessage', addressFrame.includes("type: 'tip:address:result'"));
check('collect-web 이 address-frame 포함', read('mac/scripts/collect-web.sh').includes('address-frame.html'));
check('sw.js 가 address-frame 캐시', read('sw.js').includes("'./address-frame.html'"));

/* 이스케이프 — 외부 응답·사용자 입력을 innerHTML 에 넣는 파일은 escapeHtml 을 갖고 쓴다 */
['modules/address-search/module.js', 'modules/currency-calc/module.js',
  'modules/parcel-tracker/module.js', 'js/notch.js'].forEach((path) => {
  const src = read(path);
  check(`${path} escapeHtml 정의`, /function escapeHtml\(/.test(src));
  check(`${path} escapeHtml 사용`, /escapeHtml\(/.test(src));
});
check('주소 검색 외부 결과 이스케이프', /escapeHtml\(item\.display_name/.test(address)
  && /escapeHtml\(name \|\| query\)/.test(address));
check('송장 목록 이스케이프 확인', /escapeHtml\(item\.nickname \|\| item\.invoice\)/.test(read('modules/parcel-tracker/module.js')));

/* ------------------------------ 14. 배송 조회 모바일 ------------------------------ */

const parcel = read('modules/parcel-tracker/module.js');
check('배송 조회가 모바일 판 주소', parcel.includes('https://m.search.naver.com/search.naver'));
check('parcel-tracker 에 PC 판 주소 없음', !/`https:\/\/search\.naver\.com\/search\.naver/.test(parcel));
check('Rust 가 아이폰 User-Agent 를 건다', /const PARCEL_USER_AGENT: &str = "Mozilla\/5\.0 \(iPhone;/.test(lib)
  && lib.includes('.user_agent(PARCEL_USER_AGENT)'));
check('배송 창 460×740', /const PARCEL_W: f64 = 460\.0;/.test(lib) && /const PARCEL_H: f64 = 740\.0;/.test(lib));
check('배송 창이 m.search.naver.com 허용', lib.includes('host == "m.search.naver.com"'));

/* ------------------------------ 13. 홈 카드 > 아이콘 ------------------------------ */

check('홈 카드 버튼이 > 아이콘', /class: 'open-btn module-open'/.test(appJs) && /html: icons\.right/.test(appJs));
check('홈 카드에 실행 글자 버튼 없음', !/text: state\.enabled \? '실행' : '중지'/.test(appJs));
check('카드 버튼 aria-label 유지', /'aria-label': state\.enabled \? `\$\{mod\.name\} 실행`/.test(appJs));

/* ------------------------- v1.14.0 Mac 생산성 확장 ------------------------- */

// 1. 스티커 메모
check('sticky.html 존재', exists('sticky.html'));
check('js/sticky.js 존재', exists('js/sticky.js'));
check('css/sticky.css 존재', exists('css/sticky.css'));
const stickyRs = read('mac/src-tauri/src/sticky.rs');
check('sticky.rs 저장 파일 sticky-notes.json', stickyRs.includes('"sticky-notes.json"'));
check('sticky.rs 창 라벨 sticky-{id}', /fn window_label\(id: &str\) -> String \{\s*format!\("sticky-\{id\}"\)/.test(stickyRs));
check('sticky.rs 이동·크기를 창 이벤트로 저장', stickyRs.includes('WindowEvent::Moved') && stickyRs.includes('WindowEvent::Resized'));
check('sticky.rs 재실행 복원', /pub fn restore\(app: &AppHandle\)/.test(stickyRs));
check('lib.rs 가 sticky::restore 호출', /sticky::restore\(&handle\)/.test(lib));
check('lib.rs 스티커 커맨드 8개 등록', ['sticky_list', 'sticky_get', 'sticky_create', 'sticky_update', 'sticky_set_pin', 'sticky_close', 'sticky_delete', 'sticky_open'].every((name) => new RegExp(`sticky::${name},`).test(lib)));
check('sticky.js 저장 디바운스', /setTimeout\(\(\) => save\(textarea.value\), 400\)/.test(read('js/sticky.js')));
check('sticky.js 창 드래그 바', read('sticky.html').includes('data-tauri-drag-region'));
check('스티커 모듈 Mac 배지', /badge: 'Mac'/.test(read('modules/sticky-notes/module.js')));

// 2. 전역 검색 — 계산기·웹·파일·앱·스니펫·시스템 명령
const searchJs = read('js/search.js');
check('계산기 모듈 계산만 씀(eval 없음)', exists('js/calc.js') && !/\beval\(|new Function\(/.test(read('js/calc.js')));
check('계산기 함수 export', /export function calculate\(/.test(read('js/calc.js')));
check('search.js 가 계산기 사용', /import \{ calculate \} from '\.\/calc\.js'/.test(searchJs));
check('초성 검색 모듈', exists('js/chosung.js') && /export function chosungRank\(/.test(read('js/chosung.js')));
check('search.js 가 초성 검색 사용', /import \{ koreanRank \} from '\.\/chosung\.js'/.test(searchJs));
check('search.js 가 앱 목록 호출', searchJs.includes("invoke('list_installed_apps')"));
check('search.js 가 맥 앱 실행', searchJs.includes("invoke('open_local_app'"));
check('search.js 가 mdfind 파일 검색', searchJs.includes("invoke('search_local_files'"));
check('search.js 가 파일 열기', searchJs.includes("invoke('open_local_file'"));
check('search.js 가 웹 검색 g·n', /WEB_ENGINES = \{[\s\S]{0,200}google[\s\S]{0,200}naver/.test(searchJs) && /\[gn\]/.test(searchJs));
check('search.js 가 스니펫 검색', /import \{ findSnippets/.test(searchJs));
check('search.js 가 시스템 명령 9종', ['lock', 'sleep', 'screensaver', 'darkmode', 'hiddenfiles', 'emptytrash', 'restart', 'shutdown', 'logout'].every((id) => new RegExp(`id: '${id}'`).test(searchJs)));
check('위험 명령 한 번 더 확인', /pendingConfirm/.test(searchJs) && /한 번 더 Enter/.test(searchJs));
check('Rust mdfind 사용', read('mac/src-tauri/src/apps.rs').includes('"mdfind"'));
check('Rust mdfind 1초 제한', /MDFIND_TIMEOUT: Duration = Duration::from_millis\(1000\)/.test(read('mac/src-tauri/src/apps.rs')));
check('Rust 파일 12건 제한', /FILE_HIT_MAX: usize = 12/.test(read('mac/src-tauri/src/apps.rs')));
check('Rust 앱 경로 검증', /fn is_openable_app\(/.test(read('mac/src-tauri/src/apps.rs')));
check('Rust run_system_command 표', exists('mac/src-tauri/src/system.rs') && /pub fn run_system_command\(app: AppHandle, id: String\)/.test(read('mac/src-tauri/src/system.rs')));

// 3. 모듈별 단축키
check('Rust 단축키 표', /static SHORTCUT_TABLE: Mutex<Vec<\(String, String\)>>/.test(lib));
check('Rust set_module_shortcuts', /fn set_module_shortcuts\(app: AppHandle, items: Vec<\(String, String\)>\)/.test(lib));
check('Rust 단축키 눌림 분기', /fn shortcut_pressed\(app: &AppHandle/.test(lib) && /"sticky:new" =>/.test(lib) && /starts_with\("snap:"\)/.test(lib));
check('app.js 가 기능 단축키 등록', /syncShortcuts\(\)\.then/.test(appJs));
check('feature-settings.js 단축키 저장', /tip\.shortcuts\.v1/.test(read('js/feature-settings.js')));

// 4. 스포이드 · 드래그 OCR · 창 분할 · 파일 이름 변경 · 스니펫 · 자동 실행
const captureRs = read('mac/src-tauri/src/capture.rs');
check('NSColorSampler 사용', captureRs.includes('NSColorSampler') && captureRs.includes('showSamplerWithSelectionHandler'));
check('screencapture -i 사용', captureRs.includes('"screencapture"') && captureRs.includes('"-i"'));
check('화면 기록 권한 확인', captureRs.includes('CGPreflightScreenCaptureAccess'));
check('AXIsProcessTrusted 로 창 이동', captureRs.includes('AXIsProcessTrusted') && captureRs.includes('AXFocusedWindow'));
// v1.33.0 — 6종에서 23종(Rectangle 식)으로. 좌표는 snapgeom 이 낸다.
const snapGeomSrc = read('mac/src-tauri/src/snapgeom.rs');
const snapLayouts = [...snapGeomSrc.matchAll(/\("([a-z-]+)", "[^"]+"\)/g)].map((match) => match[1]);
check('창 분할 23종', snapLayouts.length === 23
  && ['left', 'right', 'top', 'bottom', 'max', 'center', 'next-monitor', 'prev-monitor', 'restore']
    .every((preset) => snapLayouts.includes(preset)), snapLayouts.length + '종');
check('손쉬운 사용 설정 열기', lib.includes('Privacy_Accessibility'));
check('화면 기록 설정 열기', lib.includes('Privacy_ScreenCapture'));
check('파일 이름 변경 허용 목록', /static DROP_ALLOWED/.test(read('mac/src-tauri/src/files.rs')) && /fn plan_targets\(/.test(read('mac/src-tauri/src/files.rs')));
check('rename_files 커맨드', /fn rename_files\(plan: Vec<RenamePair>\)/.test(read('mac/src-tauri/src/files.rs')));
check('드롭 경로 허용(tool 창)', /fn attach_file_drop\(win: &WebviewWindow\)/.test(lib));
check('스니펫 저장 키', /const KEY = 'tip\.snippets\.v1'/.test(read('js/snippets.js')));
check('자동 실행 LaunchAgent', exists('mac/src-tauri/src/autostart.rs') && read('mac/src-tauri/src/autostart.rs').includes('io.appfle.tip') && read('mac/src-tauri/src/autostart.rs').includes('RunAtLoad'));
check('자동 실행 자기 실행 파일만', /fn own_executable\(/.test(read('mac/src-tauri/src/autostart.rs')));

// 5. 설정 4탭 · 문의 메일 · 주소 영문
// v1.33.2 — '바로가기' 탭도 Mac 전용이 됐다(웹에서는 일반·데이터·백업 2탭만).
check('설정 탭 4개(Mac · 웹은 Mac 전용 2탭 숨김)', /\{ id: 'general', label: '일반' \}/.test(appJs) && /\{ id: 'shortcuts', label: '바로가기', mac: true \}/.test(appJs)
  && /\{ id: 'menunotch', label: '메뉴·노치', mac: true \}/.test(appJs) && /\{ id: 'data', label: '데이터·백업' \}/.test(appJs));
check('탭 설명 문구', /TAB_NOTES = \{/.test(appJs) && /테마와 기본 색, 시작, 앱 업데이트, 권한을 정합니다/.test(appJs));
check('탭 안내에서 다른 탭 안내 문장 제거(v1.15.1)', !/탭에 있습니다/.test(appJs));
check('웹 안내에 Mac 전용 항목 없음(v1.15.1)', /generalWeb:/.test(appJs) && !/generalWeb: '[^']*메뉴 막대/.test(appJs));
check('모듈 화면 ⚙', /screen-gear/.test(appJs) && /openSheet\('modules', mod\.id\)/.test(appJs));
check('문의는 환경설정 안으로', !read('index.html').includes('inquiry-btn') && /function dataSection\(/.test(appJs) && appJs.includes('appfle.io@gmail.com'));
check('mailto 허용', /mailto:/.test(lib) && lib.includes('appfle.io@gmail.com'));
check('주소 프레임 100% 크기', read('address-frame.html').includes('#addr-frame-embed {') && /width: 100%;\s*\n\s*height: 100%;/.test(read('address-frame.html')));
check('우편번호 embed 100%', /postcode\.embed\(embedEl, \{ q: '' \}\)/.test(read('js/address-frame.js')) && /width: '100%'/.test(read('js/address-frame.js')));
// v1.20.0 — 고정 480px 대신 상자(addr-embed)를 100% 채운다(높이는 CSS 가 카카오 UI 에 맞춘다).
check('주소 iframe 100%', read('modules/address-search/module.js').includes("frame.style.height = '100%'"));
check('영문 주소 변환 모듈', exists('modules/address-search/romanize.js') && /export function romanizeAddress\(/.test(read('modules/address-search/romanize.js')));
check('해외직구 항목 분리', /Address Line/.test(read('modules/address-search/module.js')) && read('modules/address-search/module.js').includes('State / Province') && /Zip Code/.test(read('modules/address-search/module.js')));

// 6. 캐시·자산
check('sw.js 가 sticky.html 캐시', read('sw.js').includes("'./sticky.html'"));
check('sw.js 가 새 스크립트 캐시', ['./js/calc.js', './js/chosung.js', './js/snippets.js', './js/feature-settings.js', './js/sticky.js']
  .every((path) => read('sw.js').includes(`'${path}'`)));
check('collect-web 이 sticky.html 포함', read('mac/scripts/collect-web.sh').includes('sticky.html'));
check('README 에 v1.15.0', read('README.md').includes('v1.15.0'));

/* ------------------------- v1.15.0 노치 동적 음악·타이머·공통 단축키 ------------------------- */

// 1. 접힌 알약 — 음악(이퀄라이저·제목·진행률) + 타이머
// v1.17.0 — 알약에는 이퀄라이저만. 곡 제목·진행률은 반원(#dial-media)과 전체 보기 카드에서.
check('notch.html 알약 이퀄라이저(곡 제목·진행률은 반원으로)', read('notch.html').includes('id="pill-eq"')
  && !read('notch.html').includes('id="pill-title"') && !read('notch.html').includes('id="pill-progress"')
  && read('notch.html').includes('id="dial-media-title"'));
check('notch.html 알약 타이머 시간', read('notch.html').includes('id="pill-clock"') && read('notch.html').includes('id="pill-timer"'));
check('notch.css 가운데 노치 자리(--notch-gap)', /--notch-gap:\s*0px/.test(read('css/notch.css')) && /\.pill-gap\s*\{[^}]*var\(--notch-gap/.test(read('css/notch.css')));
check('notch.css 이퀄라이저 애니메이션', /@keyframes pill-eq/.test(read('css/notch.css')) && /prefers-reduced-motion/.test(read('css/notch.css')));
check('notch.js 가 접힘에서도 미디어를 읽음', /async function fetchMedia\(\)/.test(read('js/notch.js'))
  && /setInterval\(\(\) => \{[\s\S]{0,120}fetchMedia\(\);/.test(read('js/notch.js')));
check('notch.js 4~5초 동기화', read('js/notch.js').includes('}, 4500);'));
check('notch.js 위치 보간', /function mediaPositionNow\(\)/.test(read('js/notch.js')));
check('notch.js 접힘을 높이로 판단(넓은 알약 오판 없음)', /window\.innerHeight >= 200/.test(read('js/notch.js')));
const mediaRs = read('mac/src-tauri/src/media.rs');
check('media.rs 곡 위치·길이 필드', /pub position: f64/.test(mediaRs) && /pub duration: f64/.test(mediaRs));
check('media.rs Apple Music position/duration', mediaRs.includes('player position') && mediaRs.includes('duration of current track'));
check('media.rs Spotify ms→초', /\(duration of current track\) \/ \{div\}/.test(mediaRs) && /duration_div: 1000/.test(mediaRs));
check('노치 모듈이 가운데를 비울 수 있게 metrics', /pub fn metrics\(\)/.test(read('mac/src-tauri/src/notch.rs')));
check('Rust 알약 내용에 따라 폭 확장', /fn set_notch_pill/.test(lib) && /NOTCH_PILL_MEDIA_W/.test(lib) && /NOTCH_PILL_TIMER_W/.test(lib));
check('Rust notch_metrics 커맨드', /fn notch_metrics\(\)/.test(lib) && lib.includes('notch_metrics,'));
check('set_notch_pill 등록', lib.includes('set_notch_pill,'));

// 2. TIP 내장 타이머
const timerStore = read('js/timer-store.js');
check('js/timer-store.js 공유 상태', exists('js/timer-store.js') && /const KEY = 'tip\.timer\.v1'/.test(timerStore));
check('타이머 프리셋 1·3·5·10·25분', /TIMER_PRESETS = \[1, 3, 5, 10, 25\]/.test(timerStore));
check('타이머 시작·일시정지·재개·초기화', ['startTimer', 'pauseTimer', 'resumeTimer', 'resetTimer'].every((name) => new RegExp(`export function ${name}\\(`).test(timerStore)));
check('타이머 끝 알림', /export async function alertTimerDone/.test(timerStore) && timerStore.includes("invoke('timer_alert'"));
check('검색어 타이머 해석', /export function parseTimerQuery/.test(timerStore) && timerStore.includes('시간') && timerStore.includes('분'));
check('타이머 모듈 존재', exists('modules/timer/module.js') && /id: 'timer'/.test(read('modules/timer/module.js')));
check('타이머 모듈 분·초 입력', /id="tm-min"/.test(read('modules/timer/module.js')) && /id="tm-sec"/.test(read('modules/timer/module.js')));
check('노치 타이머 카드 분·초·프리셋', read('js/notch.js').includes('id="timer-min"') && read('js/notch.js').includes('data-timer-seconds'));
check('노치·메인·검색이 같은 타이머 상태', /tip\.timer\.v1/.test(timerStore) && /tip:\/\/timer/.test(read('js/notch.js')) && /tickTimer/.test(appJs));
check('Rust 타이머 알림 커맨드', /fn timer_alert/.test(lib) && lib.includes('timer_alert,'));

// 2-b. 노치 달력 — 일정 추가 (EventKit)
check('media.rs 일정 추가 커맨드', /pub async fn calendar_create\(/.test(mediaRs) && mediaRs.includes('saveEvent_span_commit_error'));
check('일정 추가는 EKEvent 로 만듬', mediaRs.includes('EKEvent::eventWithEventStore') && mediaRs.includes('EKSpan::ThisEvent'));
check('쓰기 가능한 캘린더만', mediaRs.includes('allowsContentModifications'));
check('기본 캘린더 사용', mediaRs.includes('defaultCalendarForNewEvents'));
check('저장 후 캘린더 캐시 비움', /fn clear_calendar_cache/.test(mediaRs));
check('calendar_list 가 쓰기 가능 여부 전달', /pub writable: bool/.test(mediaRs));
const notchSource = read('js/notch.js');
check('Rust calendar_create 등록', lib.includes('media::calendar_create,'));
check('notch.html 일정 추가 폼', read('notch.html').includes('id="cal-form"')
  && read('notch.html').includes('id="cal-form-calendar"') && read('notch.html').includes('id="cal-form-save"'));
check('노치 카드·달력에 + 일정', notchSource.includes('data-cal-add') && notchSource.includes('#cal-add-btn'));
check('notch.js 가 calendar_create 호출', /function openCalendarForm/.test(notchSource) && notchSource.includes("invoke('calendar_create'"));
check('쓸 수 있는 캘린더만 고르기', /filter\(\(calendar\) => calendar\.writable\)/.test(notchSource));
check('CSS 일정 폼', /\.cal-form\s*\{/.test(read('css/notch.css')) && /@keyframes pill-eq/.test(read('css/notch.css')));
check('README 에 일정 추가', read('README.md').includes('일정 추가'));
check('Rust 알림은 셸을 거치지 않음', /Command::new\("osascript"\)/.test(lib) && /Command::new\("afplay"\)/.test(lib));
check('전역 검색 타이머 항목', /kind: 'timer'/.test(searchJs) && /timerItems\(query\)/.test(searchJs));
const pkg = read('modules/registry.js');
check('registry 타이머 등록', /import timer from '\.\/timer\/module\.js'/.test(pkg) && /^  timer,$/m.test(pkg));
check('sw.js 타이머 캐시', read('sw.js').includes("'./js/timer-store.js'") && read('sw.js').includes("'./modules/timer/module.js'"));

// 3. 모듈 단축키 공통 조합 + 한 글자
const feature = read('js/feature-settings.js');
check('공통 조합 저장 키', feature.includes('tip.shortcutPrefix.v1'));
check('기본 조합 Control+Shift', /DEFAULT_PREFIX = 'Control\+Shift'/.test(feature));
check('한 글자 저장 키', feature.includes('tip.shortcutLetters.v1'));
check('조합 + 글자 합성', /export function acceleratorForLetter/.test(feature) && /Key\$\{value\}/.test(feature));
check('중복 글자 검사', /export function shortcutOwner/.test(feature) && /reason: 'duplicate'/.test(feature));
check('v1.14.0 직접 조합 이전', /MIGRATION_KEY/.test(feature) && feature.includes('tip.shortcutExtra.v1'));
check('모듈 탭 공통 조합 UI', /function shortcutPrefixSection/.test(appJs) && /shortcut-prefix-select/.test(appJs));
// v1.34.1 — 한 글자 입력칸 대신 '정하기' 칩을 누르고 키를 누르면 정해진다(한글 입력 상태에서도).
check('모듈 단축키 한 글자 — 키로 정하기', /function startShortcutCapture\(/.test(appJs) && /setShortcutLetter\(/.test(appJs));
check('Option+Space 는 검색 전용으로 유지', /DEFAULT_SEARCH_SHORTCUT: &str = "Alt\+Space"/.test(lib));

// 4. 설정 4탭 — 취소 버그 원인 수정
check('취소 누름이 캐처를 끊음', /if \(capturing\) \{\s*stop\(\);/.test(appJs));
check('Esc 캐처가 시트 닫기로 번지지 않음', /event\.stopPropagation\(\);/.test(appJs));
check('설정 취소 버그 회귀 테스트', exists('tools/settings-e2e.mjs'));
check('README 모듈 27종', read('README.md').includes('모듈 27종') || read('README.md').includes('27종'));

/* ---------------------- v1.15.1 보안 4종 ---------------------- */

// 1. 클립보드 — 비밀번호 앱이 복사한 항목 제외
const clip = read('mac/src-tauri/src/clip.rs');
check('clip.rs 가 숨김 표시 3종을 본다', ['org.nspasteboard.ConcealedType', 'org.nspasteboard.TransientType', 'org.nspasteboard.AutoGeneratedType']
  .every((name) => clip.includes(name)));
check('clip.rs 가 NSPasteboard types() 를 읽는다', /NSPasteboard::generalPasteboard\(\)/.test(clip) && /board\.types\(\)/.test(clip));
check('clip.rs 감시 루프가 숨김 항목을 건너뛴다', /if should_skip\(\) \{\s*\n\s*last_text\.clear\(\);/.test(clip));
check('clip.rs 가 설정을 들고 있다', /static EXCLUDE_CONCEALED: AtomicBool = AtomicBool::new\(true\)/.test(clip)
  && /fn set_clipboard_exclude_secret\(enabled: bool\)/.test(clip));
check('clip.rs 기본값 ON', clip.includes('AtomicBool::new(true)'));
check('Rust set_clipboard_exclude_secret 등록', lib.includes('clip::set_clipboard_exclude_secret,'));
check('objc2-app-kit NSPasteboard 기능', /"NSPasteboard",/.test(read('mac/src-tauri/Cargo.toml')));
const featureJs = read('js/feature-settings.js');
check('설정에 클립보드 비밀번호 제외 항목', featureJs.includes("key: 'clip.excludeSecret'") && featureJs.includes('비밀번호 앱에서 복사한 항목 제외'));
check('클립보드 설정 기본 ON', /key: 'clip\.excludeSecret'[\s\S]{0,220}fallback: true/.test(featureJs));
check('클립보드 설정이 Rust 로 간다', /set_clipboard_exclude_secret/.test(featureJs));
check('설정 저장값을 앱이 켜질 때 민다', /applyModuleValues\(\)/.test(appJs));

// 2. 주소 검색 격리 — 위 12번 절 + CSP 와일드카드 제거로 확인

// 3. 위험한 시스템 명령 — 기본 OFF + 네이티브 확인창
const systemRs = read('mac/src-tauri/src/system.rs');
check('system.rs 위험 4종 표시', /fn is_risky\(self\) -> bool[\s\S]{0,160}Self::EmptyTrash \| Self::Restart \| Self::Shutdown \| Self::Logout/.test(systemRs));
check('system.rs NSAlert 사용', systemRs.includes('NSAlert::new') && systemRs.includes('addButtonWithTitle'));
check('system.rs 확인을 메인 스레드에서', /run_on_main_thread\(move \|\|/.test(systemRs) && /recv_timeout\(Duration::from_secs\(60\)\)/.test(systemRs));
check('system.rs 가 설정값을 들고 있다', /static COMMAND_SETTINGS: Mutex<Option<HashMap<String, bool>>>/.test(systemRs)
  && /fn set_system_commands\(settings: HashMap<String, bool>\)/.test(systemRs));
check('system.rs 꺼 둔 명령은 거부', /환경설정에서 꺼 두었습니다/.test(systemRs));
check('system.rs 위험 명령 기본 OFF', /saved\.unwrap_or\(!command\.is_risky\(\)\)/.test(systemRs));
check('run_system_command 가 확인을 거친다', /pub fn run_system_command\(app: AppHandle, id: String\)/.test(systemRs)
  && /if !confirm_with_user\(&app, command\)/.test(systemRs));
check('Rust set_system_commands 등록', lib.includes('system::set_system_commands,'));
check('objc2-app-kit NSAlert 기능', /"NSAlert",/.test(read('mac/src-tauri/Cargo.toml')) && /"NSButton",/.test(read('mac/src-tauri/Cargo.toml')));
check('feature-settings 위험 명령 기본 OFF', /RISKY_SYSTEM_COMMANDS = \['emptytrash', 'restart', 'shutdown', 'logout'\]/.test(featureJs)
  && /const fallback = !RISKY_SYSTEM_COMMANDS\.includes\(id\)/.test(featureJs));
check('feature-settings 가 설정을 Rust 로 민다', /export async function syncSystemCommands/.test(featureJs) && /invoke\('set_system_commands'/.test(featureJs));
check('app.js 가 시스템 명령 설정을 민다', /syncSystemCommands\(\)/.test(appJs));

// 4. open_local_file — mdfind 결과만 + 스크립트·설치 파일은 Finder 로
const appsRs = read('mac/src-tauri/src/apps.rs');
check('apps.rs 홈 폴더 전체 허용 제거', !/let allowed_root = home_dir\(\)/.test(appsRs) && !/path\.starts_with\("\/Volumes"\)/.test(appsRs));
check('apps.rs 는 FILE_HITS 만 허용', /fn is_openable_file\(path: &Path\) -> bool \{[\s\S]{0,420}set\.contains\(path\)/.test(appsRs));
check('FILE_HITS 를 매 검색마다 교체', /\*slot = Some\(allowed\);/.test(appsRs));
check('스크립트·설치 확장자 목록', /SCRIPT_EXTENSIONS: \[&str; 6\] = \["command", "sh", "tool", "terminal", "workflow", "pkg"\]/.test(appsRs));
check('스크립트 파일은 open -R 만', /if is_script_file\(&path\) \{[\s\S]{0,220}"-R"/.test(appsRs));
check('.app 은 그대로 실행(앱 실행기 UX)', !/SCRIPT_EXTENSIONS[^;]*app/.test(appsRs) && /fn is_openable_app\(/.test(appsRs));
check('거부 문구', /검색 결과에 있는 경로만 열 수 있습니다/.test(appsRs));

/* ---------------------- v1.15.1 환경설정 UX ---------------------- */

const sheetCss = read('css/app.css');
check('시트 고정 높이 클래스', /\.sheet\.is-fixed \{[\s\S]{0,200}height: min\(88vh, 680px\)/.test(sheetCss));
check('시트 본문만 스크롤', /\.sheet-body \{[\s\S]{0,200}overflow-y: auto/.test(sheetCss));
check('탭 줄 sticky', /\.sheet\.is-fixed \.sheet-tabs \{[\s\S]{0,120}position: sticky/.test(sheetCss));
check('app.js 가 is-fixed 를 붙인다', /class: `sheet\$\{TAURI \? ' is-fixed' : ''\}`/.test(appJs));
check('시트 본문 컨테이너', /class: 'sheet-body'/.test(appJs));
// v1.17.0 — '메뉴 막대와 퀵바' 묶음은 '메뉴 막대'(표시 + 반원 배경 불투명도)가 되고, 모듈 순서는 회전 방식 묶음으로 옮겼다.
check('메뉴 막대 묶음(퀵바 이름 없음)', /text: '메뉴 막대' \}/.test(appJs) && /function menuBarSection\(\)/.test(appJs) && !/메뉴 막대와 퀵바/.test(appJs));
check('메뉴 막대 묶음은 노치 탭에만', (appJs.match(/parts\.push\(menuBarSection\(\)\)/g) || []).length === 1
  && /function menuNotchTab\([\s\S]{0,900}parts\.push\(menuBarSection\(\)\)/.test(appJs));
check('메뉴 막대에 불투명도, 모듈 순서는 회전 방식 묶음에', /toggle,\s*\n\s*\]\),\s*\n\s*quickbarOpacityRow\(\),\s*\n\s*\]\);/.test(appJs)
  && /function notchRotationSection\([\s\S]{0,2400}orderRow,/.test(appJs));
check('모듈 탭 검색 칸', /class: 'pt-input sheet-module-search'/.test(appJs) && /moduleQuery = search\.value/.test(appJs));
check('모듈 탭 단축키 표시', /class: 'shortcut-chip module-shortcut'/.test(appJs) && /function moduleShortcutKeys/.test(appJs));
check('모듈 탭 단축키 필터·정렬', /moduleFilterShortcuts/.test(appJs) && /a\.keys\.length \? -1 : 1/.test(appJs));
check('캘린더 필터 비활성 처리', /function calendarFilterAvailable\(\)/.test(appJs) && /notch\.enabled && notch\.widgets && notch\.widgets\.calendar/.test(appJs));
check('캘린더 필터 꺼짐 안내', /노치 아일랜드를 켜고 캘린더 위젯을 표시하면 쓸 수 있습니다/.test(appJs));
check('⌥Space 기호 표기', appJs.includes('⌥Space') && !/Option\+Space/.test(appJs));
check('README 도 ⌥Space 표기', read('README.md').includes('⌥Space') || read('README.md').includes('⌥ Space'));
check('로컬 파일 검색 첫 안내', /filesNoticePending/.test(featureJs) && /markFilesNoticeShown/.test(featureJs)
  && /홈 폴더 파일 이름을 검색합니다/.test(read('js/search.js')) && /filesNoticePending\(\)/.test(read('js/search.js')));
check('README 에 v1.15.1', read('README.md').includes('| v1.15.1 |'));
check('settings-e2e 경로 환경변수화', /TIP_CHROME/.test(read('tools/settings-e2e.mjs')) && /TIP_PLAYWRIGHT|NODE_PATH|PLAYWRIGHT/.test(read('tools/settings-e2e.mjs')));

/* ---------------------- v1.15.2 보안 3종 ---------------------- */

// 1. 앱 커맨드를 창별로 제한 — build.rs 의 AppManifest 와 capabilities 의 allow- 목록
const buildRs = read('mac/src-tauri/build.rs');
check('build.rs 가 AppManifest 를 쓴다', /tauri_build::AppManifest::new\(\)\.commands\(/.test(buildRs)
  && /tauri_build::Attributes::new\(\)[\s\S]{0,80}app_manifest/.test(buildRs));
check('build.rs 가 try_build 로 속성을 넘긴다', /tauri_build::try_build\(attributes\)/.test(buildRs));

// lib.rs 의 invoke_handler 목록과 build.rs 의 선언이 **정확히** 같은지 센다.
const handlerBlock = lib.slice(lib.indexOf('invoke_handler(tauri::generate_handler!['), lib.indexOf('])', lib.indexOf('invoke_handler(tauri::generate_handler![')));
const handlerCommands = [...handlerBlock.matchAll(/^\s{12}([\w:]+),$/gm)]
  .map((match) => match[1].split('::').pop());
const manifestBlock = buildRs.slice(buildRs.indexOf('const APP_COMMANDS'), buildRs.indexOf('];', buildRs.indexOf('const APP_COMMANDS')));
const manifestCommands = [...manifestBlock.matchAll(/^\s{4}"([a-z_]+)",$/gm)].map((match) => match[1]);
check('invoke_handler 커맨드를 모두 읽었다', handlerCommands.length >= 60, String(handlerCommands.length));
check('서로 다른 등록 커맨드가 없다', new Set(handlerCommands).size === handlerCommands.length);
const missingInManifest = handlerCommands.filter((name) => !manifestCommands.includes(name));
const extraInManifest = manifestCommands.filter((name) => !handlerCommands.includes(name));
check('build.rs 가 모든 커맨드를 선언', missingInManifest.length === 0, missingInManifest.join(', '));
check('build.rs 에 없는 커맨드 선언 없음', extraInManifest.length === 0, extraInManifest.join(', '));

const capabilityJson = JSON.parse(capability);
const capabilityPerms = capabilityJson.permissions.filter((permission) => permission.startsWith('allow-') || permission.startsWith('deny-'));
const expectedPerms = manifestCommands.map((name) => `allow-${name.replace(/_/g, '-')}`);
const missingPerms = expectedPerms.filter((permission) => !capabilityJson.permissions.includes(permission));
check('capabilities 에 모든 allow-<command> 권한', missingPerms.length === 0, missingPerms.slice(0, 6).join(', '));
check('capabilities allow- 권한 수가 커맨드 수와 같다', capabilityPerms.filter((p) => p.startsWith('allow-')).length === manifestCommands.length,
  `${capabilityPerms.filter((p) => p.startsWith('allow-')).length}/${manifestCommands.length}`);
check('capabilities 에 deny- 권한 없음', !capabilityPerms.some((permission) => permission.startsWith('deny-')));
// v1.17.0 — quickbar 창이 빠져 앱 창은 5종. v1.35.0 — 메뉴 막대 팝오버를 더해 9종.
// v1.41.0 — 엣지 독(edge-dock)을 더해 10종.
check('capabilities 창 목록 그대로(앱 창만)', ['"main"', '"tool"', '"notch"', '"search"', '"clip"', '"sticky-*"', '"recorder"', '"radial"', '"menubar-popover"', '"edge-dock"']
  .every((window) => capability.includes(window)) && capabilityJson.windows.length === 10, String(capabilityJson.windows.length));
check('postcode·parcel 창은 어떤 권한도 없다', !capabilityJson.windows.includes('postcode') && !capabilityJson.windows.includes('parcel'));

// 2. 우편번호 창 저장소 분리 — incognito + localStorage 미사용
check('postcode 창을 incognito 로 연다', /\.incognito\(true\)/.test(lib));
check('postcode 창이 IPC 전역을 지운다(유지)', /initialization_script\(POSTCODE_HIDE_TAURI\)/.test(lib));
check('postcode.js 가 localStorage 를 쓰지 않는다', !/localStorage/.test(postcodeJs) && !/sessionStorage|indexedDB/.test(postcodeJs));
check('postcode.html 이 저장소를 쓰지 않는다', !/localStorage|sessionStorage/.test(read('postcode.html')));
check('주소 모듈이 우편번호 결과를 저장소에서 읽지 않는다', !/tip\.postcode\.result\.v1/.test(address)
  && !/localStorage\.getItem\(POSTCODE_RESULT_KEY\)/.test(address));
check('우편번호 결과는 조각으로만 넘긴다', /postcode-done\.html#d=/.test(postcodeJs));

// 3. CSP 의 http 프레임·.app 실행 경로
check('CSP frame-src 에 http 우편번호 주소 없음', !/frame-src[^;]*http:\/\/postcode\.map/.test(csp));
check('CSP frame-src 는 https 만', /frame-src 'self' https:\/\/postcode\.map\.daum\.net https:\/\/postcode\.map\.kakao\.com;/.test(csp));
check('apps.rs .app 은 응용 프로그램 폴더만 실행', /fn is_app_in_applications\(/.test(appsRs) && /fn is_app_bundle\(/.test(appsRs)
  && /if is_app_bundle\(&path\) && !is_app_in_applications\(&path\)/.test(appsRs));
check('apps.rs 그 밖의 .app 은 open -R', /is_app_bundle\(&path\) && !is_app_in_applications\(&path\)[\s\S]{0,220}"-R"/.test(appsRs));
check('apps.rs 실행 허용 폴더 3곳', ['/Applications', '/System/Applications', 'Applications'].every((root) => appsRs.includes(root)));

/* ---------------------- v1.15.2 노치 패널 UI/UX ---------------------- */

const notchCssV2 = read('css/notch.css');
check('패널 최대 높이 600 이하', /max-height: min\(100%, 600px\)/.test(notchCssV2));
// v1.17.0 — 반원 판(252 + 노치 높이)까지 내려가도록 최소 높이 300 → 200, 폭 452 → 640.
check('Rust 펼친 높이 한계 200~600', /const NOTCH_OPEN_MAX_H: f64 = 600\.0;/.test(lib) && /const NOTCH_OPEN_MIN_H: f64 = 200\.0;/.test(lib));
check('Rust 펼친 폭 640(반원·전체 보기 같은 판)', /const NOTCH_OPEN_W: f64 = 640\.0;/.test(lib));
check('Rust 기본 펼친 높이 540', /const NOTCH_OPEN_H: f64 = 540\.0;/.test(lib));
check('Rust notch_resize 커맨드', /fn notch_resize\(app: AppHandle, height: f64\)/.test(lib) && /notch_resize,/.test(lib));
check('화면이 잰 높이를 Rust 로', /invoke\('notch_resize', \{ height \}\)/.test(notchJs) && /function panelContentHeight\(/.test(notchJs));
const panelRgba = (notchCssV2.match(/\.panel \{[\s\S]*?background: rgba\(([^)]+)\)/) || [])[1] || '';
const panelAlpha = Number((panelRgba.split(',')[3] || '').trim());
check('다크 패널 불투명도 0.96 이상', panelAlpha >= 0.96, String(panelAlpha));
const lightPanelAlpha = Number(((notchCssV2.match(/:root\[data-theme='light'\] \.panel \{[\s\S]*?background: rgba\(([^)]+)\)/) || [])[1] || '').split(',')[3] || 0);
check('라이트 패널 불투명도 0.96 이상', lightPanelAlpha >= 0.96, String(lightPanelAlpha));
check('회색 막대(.panel-handle) 제거', !notchHtml.includes('panel-handle') && !/\.panel-handle/.test(notchCssV2));
check('위젯은 두 칸 행(.wg-row)으로 쌓인다', /\.wg-row \{ display: flex/.test(notchCssV2) && /function widgetRow\(/.test(notchJs));
check('같은 행 카드 높이 맞힘(stretch)', /align-items: stretch/.test(notchCssV2));
check('음악 없으면 한 줄 접힘', /\.wg-media\.is-compact \.media-body \{ display: none; \}/.test(notchCssV2)
  && /classList\.toggle\('is-compact', !hasTrack\)/.test(notchJs));
check('일정 없으면 한 줄 접힘', /\.wg-calendar\.is-compact \.cal-list \{ display: none; \}/.test(notchCssV2)
  && /card\.classList\.add\('is-compact'\)/.test(notchJs));
check('빈 보관함은 얇은 한 줄', /\.wg-shelf\.is-empty \.shelf-drop \{[\s\S]{0,120}height: 48px/.test(notchCssV2)
  && /classList\.toggle\('is-empty'/.test(notchJs));
check('보관함은 끌어오면 펴진다', /\.shelf-drop\.is-over \{[\s\S]{0,160}height: 72px/.test(notchCssV2)
  && /card\.classList\.toggle\('is-empty', !dragHeld && shelfItems\.length === 0\)/.test(notchJs));
check('미디어 오류는 별도 상태 줄', /id="media-state"/.test(notchJs) && /stateEl\.textContent = permission/.test(notchJs)
  && /\.wg-state \{/.test(notchCssV2));
check('오류 때 제목·아티스트 숨김', /titleEl\.hidden = true;/.test(notchJs) && /artistEl\.hidden = true;/.test(notchJs));
check('재생할 것 없으면 버튼 비활성', /button\.disabled = !hasTrack \|\| !!mediaError/.test(notchJs) && /media-btn:disabled/.test(notchCssV2));
check('미디어 앱 이름 옆 \u2014 제거', !/id="media-app">\u2014</.test(notchJs));
check('타이머 직접 입력은 접어 둔다', /id="timer-custom-row" hidden/.test(notchJs) && /\uC9C1\uC811 \uC785\uB825/.test(notchJs));
check('타이머 \uC774 \uC2DC\uAC04 \u2192 설정', !/\uC774 \uC2DC\uAC04/.test(notchJs) && /id="timer-custom">설정</.test(notchJs));
check('타이머 입력값 = 표시 시간', /display\.textContent = formatClock\(idle \? timerChoice : remainingSeconds\(state\)\)/.test(notchJs)
  && /timerChoice = timerCardSeconds\(\)/.test(notchJs));
check('타이머 세 버튼 모양 통일', /\.timer-btn \{[\s\S]{0,160}flex: 1 1 0;/.test(notchCssV2));
check('빠른 메모 글자 수 표시 제거', !/memo-side/.test(notchJs) && !/\$\{input\.value\.length\}자/.test(notchJs));
// v1.17.0 — '켜 둔 모듈' 한 줄: 양옆 화살표와 위치 표시. (v1.17.2 에서 7칸 창 넘김을 연속 스크롤로 바꿨다 —
// 아래 v1.17.2 묶음이 스크롤 규칙을, 이 검사는 화살표·위치 표시 요소가 남아 있는지를 본다.)
check('켜 둔 모듈 양끝 화살표', /data-launcher="prev"/.test(notchJs) && /data-launcher="next"/.test(notchJs)
  && /function paintLauncher\(/.test(notchJs) && /\.launcher-nav \{/.test(notchCssV2) && /\.launcher-nav\.is-end/.test(notchCssV2));
check('켜 둔 모듈 위치 표시', /id="launcher-pos"/.test(notchJs) && /function paintLauncherScroll\(/.test(notchJs)
  && /id="launcher-row"/.test(notchJs));
check('잘린 이름은 shortName', /mod\.shortName \|\| mod\.name/.test(notchJs));
check('새 스티커는 제목 옆 +', /id="launcher-new"/.test(notchJs) && !/launcher-tile launcher-new/.test(notchJs));
check('README 에 v1.15.3', read('README.md').includes('| v1.15.3 |'));
check('settings-e2e 가 v1.15.3 UI 를 본다', /v1\.15\.3 \u2014 홈 편집 모드/.test(read('tools/settings-e2e.mjs')));


/* ================================================================
   15. v1.15.3 — 웹·Mac 공통 UI 접근성·문구와 스티커·노치 메모 버그
   ================================================================ */

const appCss = read('css/app.css');
const indexHtml = read('index.html');
const uiJs = read('js/ui.js');
const searchHtml = read('search.html');

/** 소스에서 주석을 지운다 — 주석에 적힌 낱말(window.confirm 안내 등)을 코드로 세지 않게. */
function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

/** sRGB 상대 휘도·대비비 (WCAG 2.1). */
function luminance(hex) {
  const n = hex.replace('#', '');
  const full = n.length === 3 ? n.split('').map((c) => c + c).join('') : n;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255);
  const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/* ---------- 15.1 홈 편집 모드 ---------- */
check('상단 편집 버튼', /id="edit-btn"[^>]*aria-pressed="false"[^>]*hidden/.test(indexHtml));
check('홈 편집 상태 변수', /let homeEditing = false;/.test(appJs));
check('편집 모드에서만 순서 핸들', /if \(sortable && homeEditing\) \{/.test(appJs));
check('편집 중 카드 클릭은 실행하지 않음', /const open = \(\) => \{\s*if \(homeEditing\) return;/.test(appJs));
check('편집 버튼이 홈에서만 보임', /function syncEditButton\(\)/.test(appJs) && /editBtn\.hidden = !!hash;/.test(appJs));
check('편집 밖에서는 고정·켜기 숨김', /\.home-sections:not\(\.is-editing\) \.module-controls \.switch,[\s\S]{0,120}\.pin-btn \{ display: none; \}/.test(appCss));
check('편집 모드 버튼 44px 이상', /\.home-sections\.is-editing \.module-controls \.switch,[\s\S]{0,160}min-width: 44px;\s*min-height: 44px;/.test(appCss));

/* ---------- 15.2 글자 크기·대비 ---------- */
const smallFonts = [...appCss.matchAll(/font-size:\s*([\d.]+)px/g)]
  .map((m) => Number(m[1]))
  .filter((size) => size < 12);
check('app.css 에 12px 미만 글자 없음', smallFonts.length === 0, smallFonts.join(', '));

const lightVars = (appCss.match(/:root \{([\s\S]*?)\n\}/) || [, ''])[1];
const darkVars = (appCss.match(/:root\[data-theme='dark'\] \{([\s\S]*?)\n\}/) || [, ''])[1];
const varOf = (block, name) => ((block.match(new RegExp(`--${name}:\\s*(#[0-9A-Fa-f]{3,6})`)) || [])[1] || '');
const lightCard = varOf(lightVars, 'card');
const darkCard = varOf(darkVars, 'card');
const lightMuted2 = varOf(lightVars, 'muted-2');
const darkMuted2 = varOf(darkVars, 'muted-2');
check('라이트 보조 글자 #6C6C70', lightMuted2.toUpperCase() === '#6C6C70', lightMuted2);
check('라이트 보조 글자 대비 4.5:1 이상', contrast(lightMuted2 || '#000000', lightCard || '#FFFFFF') >= 4.5,
  contrast(lightMuted2 || '#000000', lightCard || '#FFFFFF').toFixed(2));
check('다크 보조 글자 대비 4.5:1 이상', contrast(darkMuted2 || '#000000', darkCard || '#000000') >= 4.5,
  contrast(darkMuted2 || '#000000', darkCard || '#000000').toFixed(2));
check('라이트 본문 보조글자 대비 4.5:1 이상', contrast(varOf(lightVars, 'muted') || '#000000', lightCard || '#FFFFFF') >= 4.5);
check('다크 본문 보조글자 대비 4.5:1 이상', contrast(varOf(darkVars, 'muted') || '#000000', darkCard || '#000000') >= 4.5);

/* ---------- 15.3 터치 영역 ---------- */
check('버튼 최소 36px', /\.app-body button \{\s*min-width: 36px;\s*min-height: 36px;/.test(appCss));
check('휴대폰 버튼 최소 44px', /@media \(max-width: 640px\) \{\s*\.app-body button \{ min-width: 44px; min-height: 44px; \}/.test(appCss));

/* ---------- 15.4 아이콘 ---------- */
const imgIcon = (read('modules/img-converter/module.js').match(/icon: `([^`]+)`/) || [, ''])[1];
const photoIcon = (read('modules/photo-privacy/module.js').match(/const ICON = `([^`]+)`/) || [, ''])[1];
check('이미지 컨버터·사진 모자이크 아이콘이 다르다', !!imgIcon && !!photoIcon && imgIcon !== photoIcon);
check('사진 모자이크 아이콘은 산 모양이 아니다', !!photoIcon && !/M21 1[0-9]?l-4/.test(photoIcon) && photoIcon.includes('13'), photoIcon.slice(0, 80));

/* ---------- 15.5 문구 ---------- */
const moduleFiles = [...registry.matchAll(/^import\s+\w+\s+from\s+'\.\/([^/]+)\/module\.js';/gm)].map((m) => m[1]);
const names = [];
const dotted = [];
const jargon = [];
moduleFiles.forEach((id) => {
  const src = read(`modules/${id}/module.js`);
  const name = (src.match(/^\s{2}name: '([^']+)',/m) || [])[1] || '';
  const subtitle = (src.match(/^\s{2}subtitle: '([^']+)',/m) || [])[1] || '';
  const description = (src.match(/^\s{2}description: '([^']+)'/m) || [])[1] || '';
  names.push(name);
  if (!name || name.includes('·')) dotted.push(`${id}:${name}`);
  if (subtitle.includes('·') || description.includes('·')) dotted.push(`${id} 설명`);
  if (subtitle.includes('mdfind') || description.includes('mdfind')) jargon.push(`${id}:mdfind`);
  if (subtitle.includes('GFM') || description.includes('GFM')) jargon.push(`${id}:GFM`);
  if (subtitle.includes('EXIF') || description.includes('EXIF')) jargon.push(`${id}:EXIF`);
});
check('모든 모듈에 이름이 있다', names.every(Boolean));
// v1.34.0 — '네트워크 · 도메인' 은 유동규 님이 새 모듈 이름으로 직접 적어 준 이름이라 그대로 둔다.
const DOTTED_ALLOWED = ['network-domain'];
const dottedRest = dotted.filter((item) => !DOTTED_ALLOWED.some((id) => item.startsWith(`${id}:`)));
check('모듈 이름에 · 없음', dottedRest.length === 0, dottedRest.join(', '));
check('모든 모듈 이름이 다르다', new Set(names).size === names.length, names.join(' '));
check('모듈 부제·설명에서 어려운 용어 제거', jargon.length === 0, jargon.join(', '));
check('홈·검색·설정이 같은 이름(mod.name)', !/mod\.shortName \|\| mod\.name/.test(stripComments(appJs))
  && !/mod\.shortName \|\| mod\.name/.test(stripComments(read('js/search.js'))));
// v1.16.0 — '문서·글' 같은 섹션 제목의 · 는 허용한다. 모듈 문구에는 여전히 없다.
const categoryBlock = registry.slice(registry.indexOf('export const CATEGORIES'), registry.indexOf('export const FALLBACK_CATEGORY'));
check('분류 이름의 · 는 섹션 제목에서만', !/label: '[^']*·/.test(registry.replace(categoryBlock, '')));
check('"기기 안에서만" 안내는 설정 한 곳', (stripComments(appJs).match(/기기 안에서만/g) || []).length === 1
  && !moduleFiles.some((id) => stripComments(read(`modules/${id}/module.js`)).includes('기기 안에서만')));
check('네트워크 모듈에만 인터넷 안내', ['address-search', 'parcel-tracker', 'currency-calc']
  .every((id) => read(`modules/${id}/module.js`).includes('인터넷')));

/* ---------- 15.6 상단 바 ---------- */
const topbar = (indexHtml.match(/<header class="topbar">[\s\S]*?<\/header>/) || [''])[0];
// v1.30.0 — 상단 로고 옆 글자를 이제 TOOL-IN-PACK 으로 보여 준다.
check('상단 바 글자 TOOL-IN-PACK', topbar.includes('<b>TOOL-IN-PACK</b>'));
check('상단 바에 문의 버튼 없음', !topbar.includes('inquiry-btn'));
check('문의는 환경설정 안에', /function dataSection\(\)/.test(appJs) && /text: '메일 보내기'/.test(appJs));

/* ---------- 15.7 스티커 메모 두 버그 ---------- */
check('새 스티커 버튼 아이콘 크기', /\.v16-btn > \.v16-btn-icon svg \{ width: 15px; height: 15px; flex: none; \}/.test(appCss)
  && read('modules/sticky-notes/module.js').includes('v16-btn-icon'));
check('인앱 확인창 헬퍼', /export function confirmDialog\(/.test(uiJs) && /\.confirm-overlay \{/.test(appCss));
const noNativeDialogs = ['js', 'modules'].every((dir) => {
  const walk = (d) => readdirSync(join(ROOT, d), { withFileTypes: true }).flatMap((entry) => {
    const path = join(d, entry.name);
    if (entry.isDirectory()) return walk(path);
    if (!entry.name.endsWith('.js')) return [];
    const code = stripComments(read(path));
    return /window\.(confirm|alert|prompt)\s*\(/.test(code) ? [path] : [];
  });
  return walk(dir).length === 0;
});
check('WKWebView 비호환 window.confirm/alert/prompt 없음', noNativeDialogs);
check('스티커 삭제가 인앱 확인을 거친다', /const ok = await confirmDialog\(\{[\s\S]{0,200}if \(!ok\) return;/.test(read('modules/sticky-notes/module.js'))
  && /confirmDialog\(\{[\s\S]{0,600}sticky_delete/.test(read('js/sticky.js')));
check('스니펫·이름 변경도 인앱 확인', read('modules/snippets/module.js').includes('confirmDialog')
  && read('modules/bulk-rename/module.js').includes('confirmDialog'));

/* ---------- 15.8 노치 빠른 메모 포커스 ---------- */
const notchRsV3 = read('mac/src-tauri/src/notch.rs');
check('make_key 가 첫 응답자를 빼앗지 않는다', !/makeFirstResponder/.test(stripComments(notchRsV3)));
check('make_key 는 이미 key 면 그대로', /if panel\.isKeyWindow\(\) \{/.test(notchRsV3));
check('notch_focus 는 make_key 만', /fn notch_focus\(app: AppHandle\) \{[\s\S]{0,260}notch::make_key\(&win\)/.test(lib)
  && !/fn notch_focus\(app: AppHandle\) \{[\s\S]{0,260}set_focus\(\)/.test(lib));
const memoBlock = (notchJs.match(/function memoCard\(\)[\s\S]*?\n\}/) || [''])[0];
check('빠른 메모는 mousedown 에서 한 번만 notch_focus', (memoBlock.match(/notch_focus/g) || []).length === 1
  && /addEventListener\('mousedown'/.test(memoBlock));
check('빠른 메모는 key 창 뒤에도 초점 유지', /requestAnimationFrame\(\(\) => \{\s*if \(document\.activeElement !== input\) input\.focus\(\{ preventScroll: true \}\);/.test(memoBlock));
check('빠른 메모 blur 는 한 박자 뒤 판단', /addEventListener\('blur', \(\) => \{\s*setTimeout\(\(\) => \{/.test(memoBlock));

/* ================================================================
   16. v1.15.4 — 다크 대비·화면 문구·이름·핀·44px·저장소 정리
   ================================================================ */

/* ---------- 16.1 다크 모드 채움 버튼 4.5:1 ---------- */
const lightAccent = varOf(lightVars, 'accent');
const darkAccent = varOf(darkVars, 'accent');
const lightInk = varOf(lightVars, 'accent-ink');
check('다크 초록 #3F7D68', darkAccent.toUpperCase() === '#3F7D68', darkAccent);
check('다크 버튼(초록 바탕 + 흰 글자) 4.5:1 이상', contrast(darkAccent || '#000000', '#FFFFFF') >= 4.5,
  contrast(darkAccent || '#000000', '#FFFFFF').toFixed(2));
check('라이트 버튼(초록 바탕 + 흰 글자) 4.5:1 이상', contrast(lightAccent || '#000000', '#FFFFFF') >= 4.5,
  contrast(lightAccent || '#000000', '#FFFFFF').toFixed(2));
check('--accent-ink 정의(라이트)', /--accent-ink:\s*var\(--accent\)/.test(lightVars));
check('--accent-ink 는 다크에서 밝은 초록', /--accent-ink:\s*var\(--accent-strong\)/.test(darkVars));
check('다크 글자용 초록(--accent-strong) 4.5:1 이상(카드 위)',
  contrast(varOf(darkVars, 'accent-strong') || '#000000', darkCard || '#000000') >= 4.5,
  contrast(varOf(darkVars, 'accent-strong') || '#000000', darkCard || '#000000').toFixed(2));
check('app.css 글자색은 --accent-ink 로만', !/(?<!-)\bcolor: var\(--accent\);/.test(appCss));
check('brand-mark 바탕은 accent', /\.brand-mark \{[\s\S]{0,200}background: var\(--accent\);/.test(appCss));
check('primary-btn 바탕·글자', /\.primary-btn \{[\s\S]{0,260}background: var\(--accent\);\s*\n?\s*color: var\(--accent-text\);/.test(appCss));
check('v16-btn.primary 바탕·글자', /\.v16-btn\.primary \{[^}]*background: var\(--accent\);[^}]*color: var\(--accent-text\);\s*\}/.test(appCss));
// v1.40.0 — 기준 표시를 '행 배경 + 글자색' 이중 강조에서 왼쪽 3px 띠 + 값 색으로 바꿨다.
//   검사도 새 모양(띠 + 값 색)을 보고, 라벨 글자가 카드 위에서 4.5:1 인지는 그대로 잰다.
check('기준 줄은 왼쪽 띠로만 표시(배경 이중 강조 없음)', /\.uc-row\.is-base \{[\s\S]{0,120}box-shadow: inset 3px 0 0 var\(--accent\)/.test(appCss)
  && /\.uc-row\.is-base \.uc-row-value \{ color: var\(--accent-ink\); \}/.test(appCss)
  && !/\.uc-row\.is-base \{[^}]*background:/.test(appCss));
check('기준 줄 라벨 4.5:1 이상(카드 위)', contrast(varOf(lightVars, 'muted') || '#000000', lightCard || '#FFFFFF') >= 4.5,
  contrast(varOf(lightVars, 'muted') || '#000000', lightCard || '#FFFFFF').toFixed(2));
check('기준 줄 다크는 보조 글자로', /:root\[data-theme='dark'\] \.uc-row\.is-base \.uc-row-value \{ color: var\(--accent-strong\); \}/.test(appCss));

/* ---------- 16.2 화면 문구에 줄표(—) 없음 ---------- */
function stripHtmlComments(source) {
  return source.replace(/<!--[\s\S]*?-->/g, '');
}
function filesUnder(dir, ext = /\.js$/) {
  return readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return entry.name === 'vendor' ? [] : filesUnder(path, ext);
    return ext.test(entry.name) ? [path] : [];
  });
}
const uiFiles = [
  ...filesUnder('js'),
  ...filesUnder('modules'),
  'index.html', 'search.html', 'notch.html', 'sticky.html', 'postcode.html', 'postcode-done.html',
  'address-frame.html',
];
const dashedUi = uiFiles.filter((path) => {
  const code = stripHtmlComments(stripComments(read(path)));
  return code.includes('\u2014');
}).map((path) => {
  const line = stripHtmlComments(stripComments(read(path))).split('\n').find((text) => text.includes('\u2014')) || '';
  return `${path}: ${line.trim().slice(0, 40)}`;
});
check('화면 문구에 줄표(—) 없음', dashedUi.length === 0, dashedUi.slice(0, 3).join(' | '));
['img-converter', 'photo-privacy', 'video-editor', 'doc-scanner', 'icon-gen', 'ocr-reader', 'file-compress'].forEach((id) => {
  check(`${id} 파일 고르기 안내가 문장`, /고르(거나|세요)/.test(read(`modules/${id}/module.js`)));
});
check('빈 값은 줄표 대신 없음', read('modules/address-search/module.js').includes("'없음'")
  && !read('modules/address-search/module.js').includes("'—'"));

/* ---------- 16.3 글자 추출(통합 OCR) 이름 ---------- */
const ocrSrc16 = read('modules/ocr-reader/module.js');
check('OCR 이름 글자 추출', /^  name: '글자 추출',$/m.test(ocrSrc16));
check('OCR shortName 글자 추출', /^  shortName: '글자 추출',$/m.test(ocrSrc16));
check('예전 이름이 남아 있지 않다', !/화면 드래그 OCR/.test(ocrSrc16) && !/이미지 텍스트 추출/.test(ocrSrc16));
check('검색도 같은 이름', /name: '화면에서 글자 읽기'/.test(searchJs) && !/화면 드래그 OCR/.test(searchJs));
const featureSrc = read('js/feature-settings.js');
check('설정도 같은 이름', /label: '화면에서 글자 읽기'/.test(featureSrc));
check('README 에 글자 추출 안내', read('README.md').includes('글자 추출'));

/* ---------- 16.4 GIF (v1.31.0 — 영상 편집 안으로 통합) ---------- */
check('GIF 내보내기가 영상 편집에', /function exportGif\(/.test(read('modules/video-editor/module.js'))
  && /GIFEncoder/.test(read('modules/video-editor/module.js')));
check('예전 GIF 모듈 폴더 없음', !exists('modules/video-gif/module.js'));
check('README 도 GIF나', !read('README.md').includes('GIF 나'));

/* ---------- 16.5 편집 모드 핀 — 채움/선 ---------- */
check('선 핀 아이콘', /pinOutline: '<svg[^']*fill="none"[^']*stroke="currentColor"/.test(uiJs));
check('고정 여부로 아이콘을 고름', /html: state\.pinned \? icons\.pin : icons\.pinOutline,/.test(appJs));
check('핀 이름도 상태를 말함', /'aria-label': `\$\{mod\.name\} \$\{state\.pinned \? '상단 고정 해제' : '상단 고정'\}`/.test(appJs));

/* ---------- 16.6 휴대폰 44px — 검색창·색 선택 ---------- */
// v1.40.0 — 휴대폰 44px 규칙이 여러 @media 블록에 나뉘어 있다(QR 이 먼저 나온다). 모든 블록을 합쳐서 본다.
const mobileBlock = [...appCss.matchAll(/@media \(max-width: 640px\) \{([\s\S]*?)\n\}/g)].map((match) => match[1]).join('\n');
check('휴대폰 클립보드 검색창 44px', /\.clip-search input \{ height: 44px; \}/.test(mobileBlock), mobileBlock.trim().slice(0, 60));
check('휴대폰 클립보드 검색 틀도 44px', /\.clip-search \{ height: 44px; \}/.test(mobileBlock));
check('휴대폰 QR 색 선택 44px', /\.qr-color input\[type='color'\] \{ width: 44px; height: 44px; \}/.test(mobileBlock));

/* ---------- 16.7 저장소 — .dmg 미추적 ---------- */
check('.gitignore 에 downloads/*.dmg', /^downloads\/\*\.dmg$/m.test(read('.gitignore')));
const dmgTracked = exists('.git/index') ? null : null;   // git 색인은 CI 에서 볼 수 없다 — 아래 목록으로 대신한다.
void dmgTracked;
check('downloads/*.dmg 는 gitignore 로 빠짐', read('.gitignore').includes('downloads/*.dmg'));

/* ---------- 16.8 문서·E2E ---------- */
check('README 에 v1.15.4', read('README.md').includes('| v1.15.4 |'));
check('README 에 이름 변경 안내', read('README.md').includes('화면 글자 읽기'));
check('README 에 다크 대비 안내', read('README.md').includes('#3F7D68'));
check('settings-e2e 가 v1.15.4 다크 대비를 잰다', /v1\.15\.4 \u2014 다크 모드 주요 버튼 대비/.test(read('tools/settings-e2e.mjs')));
check('settings-e2e 가 v1.15.4 44px 를 잰다', /v1\.15\.4 \u2014 휴대폰 검색창·색 선택 44px/.test(read('tools/settings-e2e.mjs')));

/* ================================================================
   17. v1.16.0 — 강조색 12조합 · 전체화면 패널 · 카테고리 · 백업 ·
        최근 사용 · 파일 추천 · 이어서 하기 · 새 도구 4종 · 확장 3종
   ================================================================ */

/* ---------- 17.1 강조색 12조합(6색 × 라이트/다크) 4.5:1 ---------- */
function accentBlock(theme, id) {
  if (id === 'green') return theme === 'dark' ? darkVars : lightVars;
  const selector = theme === 'dark'
    ? `:root[data-theme='dark'][data-accent='${id}']`
    : `:root[data-accent='${id}']`;
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return (appCss.match(new RegExp(`${escaped} \\{([\\s\\S]*?)\\n\\}`)) || [, ''])[1];
}
const ACCENT_IDS = ['green', 'blue', 'purple', 'orange', 'rose', 'slate'];
const ACCENT_EXPECT = {
  light: { green: '#2E5E4E', blue: '#0A6CFF', purple: '#7C3AED', orange: '#C2410C', rose: '#E11D48', slate: '#475569' },
  dark: { green: '#3F7D68', blue: '#2563EB', purple: '#7C3AED', orange: '#C2410C', rose: '#E11D48', slate: '#64748B' },
};
ACCENT_IDS.forEach((id) => {
  ['light', 'dark'].forEach((theme) => {
    const value = varOf(accentBlock(theme, id), 'accent').toUpperCase();
    const ratio = value ? contrast(value, '#FFFFFF') : 0;
    check(`${theme} ${id} --accent ${ACCENT_EXPECT[theme][id]}`, value === ACCENT_EXPECT[theme][id], value || '없음');
    check(`${theme} ${id} 채움 위 흰 글자 4.5:1`, ratio >= 4.5, ratio.toFixed(2));
  });
});
check('다크는 --accent 를 글자로 쓰지 않는다(--accent-ink)', /--accent-ink:\s*var\(--accent-strong\)/.test(darkVars)
  && !/(?<!-)\bcolor: var\(--accent\);/.test(appCss));
const swatchBlock = (appJs.match(/const SWATCH_COLORS = \{([\s\S]*?)\n\};/) || [, ''])[1];
ACCENT_IDS.forEach((id) => {
  const pair = (swatchBlock.match(new RegExp(`${id}: \\['(#[0-9A-Fa-f]{6})', '(#[0-9A-Fa-f]{6})'\\]`)) || []);
  check(`미리보기 ${id} 실제 값`, pair[1] && pair[1].toUpperCase() === ACCENT_EXPECT.light[id]
    && pair[2] && pair[2].toUpperCase() === ACCENT_EXPECT.dark[id], `${pair[1]}/${pair[2]}`);
});

/* ---------- 17.2 전체화면 앱 위 검색·퀵바 패널 ---------- */
const notchRs16 = read('mac/src-tauri/src/notch.rs');
check('notch.rs pin_search', /pub fn pin_search\(win: &tauri::WebviewWindow\)/.test(notchRs16));
check('검색·노치가 같은 패널 설정', /fn configure_panel\(win: &tauri::WebviewWindow\)/.test(notchRs16)
  && /pub fn pin\(win: &tauri::WebviewWindow\) -> bool \{\s*configure_panel\(win\)/.test(notchRs16));
check('NonactivatingPanel + 모든 Space + 전체화면', /NSWindowStyleMask::NonactivatingPanel/.test(notchRs16)
  && /CanJoinAllSpaces/.test(notchRs16) && /FullScreenAuxiliary/.test(notchRs16));
check('창 레벨 27', /const NOTCH_WINDOW_LEVEL: objc2_app_kit::NSWindowLevel = 27;/.test(notchRs16));
check('orderFrontRegardless', /window\.orderFrontRegardless\(\)/.test(notchRs16));
const showSearchBlock = (lib.match(/fn show_search\(app: &AppHandle\) \{[\s\S]*?\n\}/) || [''])[0];
check('검색 창을 패널로', /notch::pin_search\(&win\)/.test(showSearchBlock));
check('검색 창은 앱을 활성화하지 않는다', !/win\.set_focus\(\)/.test(showSearchBlock)
  && /notch::order_front\(&win\)/.test(showSearchBlock) && /notch::make_key\(&win\)/.test(showSearchBlock));
check('검색 창은 만들어질 때 초점을 잡지 않음', /\.visible\(false\)(\s*\n\s*\/\/[^\n]*)*\n\s*\.focused\(false\)/.test(lib));
// v1.17.0 — 반원 퀵바 창은 노치 안의 '간단히 보기'로 옮겼다. 메뉴 막대 아이콘은 노치를 연다.
const trayNotchBlock = (lib.match(/fn tray_toggle_notch\(app: &AppHandle\) \{[\s\S]*?\n\}/) || [''])[0];
check('메뉴 막대 아이콘은 노치를 연다(앱 활성화 없이)', /notch::order_front\(&win\)/.test(trayNotchBlock)
  && /tip:\/\/notch-tray/.test(trayNotchBlock) && !/set_focus\(\)/.test(trayNotchBlock));
// v1.30.0 — radial 은 원형 퀵 런처 창으로 돌아왔다(반원 퀵바 창과 다른 것).
check('반원 퀵바 창 없음(원형 런처만)', !/QUICKBAR|show_quickbar/.test(lib) && !capability.includes('"quickbar"') && exists('radial.html'));
check('노치는 바깥 클릭(키 창 잃음)이면 접힌다', /window\.addEventListener\('blur'/.test(read('js/notch.js')));

/* ---------- 17.3 백업과 복원 ---------- */
const backupJs = read('js/backup.js');
check('backup.js 형식·판', /BACKUP_FORMAT = 'tip-backup'/.test(backupJs) && /BACKUP_VERSION = 1/.test(backupJs));
check('설정 키 화이트리스트', /tip\.settings\.v1/.test(backupJs) && /tip\.order\.v1/.test(backupJs)
  && /tip\.snippets\.v1/.test(backupJs) && /tip\.shortcutLetters\.v1/.test(backupJs));
check('클립보드는 기본 제외', /includeClipboard = false/.test(backupJs));
check('백업 파일 이름', /tip-backup-\$\{date\.getFullYear\(\)\}/.test(backupJs));
check('모르는 형식은 이유만', /data\.format !== BACKUP_FORMAT/.test(backupJs) && /formatVersion|version > BACKUP_VERSION/.test(backupJs));
check('적용 전에 전부 검사', /아무것도 바꾸지 않았습니다/.test(backupJs));
check('스티커·클립보드 되돌리기', /sticky_restore/.test(backupJs) && /clipboard_restore/.test(backupJs));
check('설정에 백업과 복원', /function backupSection\(\)/.test(appJs) && /text: '백업 파일 만들기'/.test(appJs)
  && /text: '백업 파일 불러오기'/.test(appJs));
check('미리보기 뒤 확인창', /readBackup\(text\)/.test(appJs) && /title: '백업 파일 불러오기'/.test(appJs)
  && /confirmDialog\(\{/.test(appJs));
check('클립보드 포함 경고', /클립보드 기록에는 비밀번호나 개인 정보가 들어 있을 수 있습니다/.test(appJs));
check('Mac 은 저장·열기 대화상자', /invokeTauri\('save_backup_file'/.test(appJs) && /invokeTauri\('open_backup_file'/.test(appJs));
check('웹은 내려받기·파일 선택', /function downloadText\(/.test(appJs) && /type: 'file', id: 'backup-file'/.test(appJs));
const dialogsRs = read('mac/src-tauri/src/dialogs.rs');
check('dialogs.rs NSSavePanel·NSOpenPanel', /NSSavePanel/.test(dialogsRs) && /NSOpenPanel/.test(dialogsRs));
check('대화상자는 메인 스레드에서', /run_on_main_thread/.test(dialogsRs));
check('백업 파일 12MB 제한', /MAX_BACKUP_BYTES: usize = 12 \* 1024 \* 1024/.test(dialogsRs));
check('Cargo 에 NSSavePanel·NSOpenPanel', /"NSSavePanel",/.test(read('mac/src-tauri/Cargo.toml'))
  && /"NSOpenPanel",/.test(read('mac/src-tauri/Cargo.toml')));

/* ---------- 17.4 최근 사용 ---------- */
const recentJs = read('js/recent.js');
check('recent.js 기록·최대 6', /tip\.recent\.v1/.test(recentJs) && /recentIds\(limit = 6\)/.test(recentJs));
check('같은 모듈은 한 번만', /filter\(\(item\) => item !== value\)/.test(recentJs));
check('홈 고정됨 아래 최근 사용', /homeSection\('recent', '최근 사용'/.test(appJs)
  && /enabled\.find\(\(\{ mod \}\) => mod\.id === id\)[\s\S]{0,80}filter\(\(entry\) => entry && !entry\.state\.pinned\)/.test(appJs));
check('모듈을 열면 기록', /recordRecent\(mod\.id\)/.test(appJs));
check('설정에서 켜고 끄기·기록 지우기', /setRecentEnabled\(next\)/.test(appJs) && /text: '기록 지우기'/.test(appJs));

/* ---------- 17.5 파일 끌어다 놓기 추천 ---------- */
const acceptsCount = total.filter((id) => /^  accepts: \[/m.test(read(`modules/${id}/module.js`))).length;
check('accepts 를 선언한 모듈 15개 이상', acceptsCount >= 15, String(acceptsCount));
[['pdf-tools', 'application/pdf'], ['img-converter', 'image/*'], ['video-editor', 'video/*'], ['doc-scanner', 'image/*'], ['file-compress', '*/*']]
  .forEach(([id, pattern]) => check(`${id} accepts ${pattern}`, read(`modules/${id}/module.js`).includes(`accepts: ['${pattern}'`)));
check('여러 파일만 받는 도구 표시', /acceptsMultiOnly: true/.test(read('modules/bulk-rename/module.js')));
check('파일 종류별 추천 차례', /const DROP_PRIORITY = \[/.test(appJs) && /'pdf-tools', 'doc-reader'/.test(appJs));
check('받을 도구가 없으면 안내', /이 파일을 열 수 있는 도구가 없어요/.test(appJs));
// v1.30.0 — localStorage(5MB) 대신 메모리로 넘기고, 예전 길은 새로고침 fallback 으로만 남긴다.
check('고르면 파일을 얹어 연다', /function handoffFiles\(moduleId, files\)/.test(appJs) && /window\.__tipHandoff = \{ moduleId, files/.test(appJs)
  && /location\.hash = `#\/\$\{moduleId\}`/.test(appJs));
check('여러 파일 핸드오프', /Array\.isArray\(handoff\.files\)/.test(appJs) && /files\.forEach\(\(file\) => transfer\.items\.add\(file\)\)/.test(appJs));
check('홈 [파일로 시작하기]', /text: '파일로 시작하기'/.test(appJs) && /id: 'home-file-input'/.test(appJs) && /readFile|input\.click\(\)/.test(appJs));
check('스크린 리더 안내', /id=\"drop-live\"/.test(indexHtml) && /aria-live=\"assertive\"/.test(indexHtml));

/* ---------- 17.6 이어서 하기 ---------- */
const continueJs = read('js/continue.js');
check('저장소에 남기지 않음', !/localStorage/.test(continueJs) && /let pending = null;/.test(continueJs));
check('한 번 꺼내면 지운다', /export function takeContinue\(moduleId\)[\s\S]{0,160}pending = null;/.test(continueJs));
check('OCR 결과 → 텍스트 도구·마크다운', /id: 'text-tools', label: '텍스트 도구'/.test(read('modules/ocr-reader/module.js'))
  && /id: 'md-editor', label: '마크다운으로 쓰기'/.test(read('modules/ocr-reader/module.js')));
check('이미지 컨버터 → 압축·이미지 편집', /id: 'file-compress', label: '용량 줄이기'/.test(read('modules/img-converter/module.js'))
  && /id: 'image-editor', label: '이미지 편집'/.test(read('modules/img-converter/module.js')));
check('PDF 결과 → 파일 압축', /id: 'file-compress', label: '파일 압축으로'/.test(read('modules/pdf-tools/module.js')));
['text-tools', 'md-editor', 'file-compress', 'image-editor']
  .forEach((id) => check(`${id} 가 넘어온 값 적용`, /takeContinue\(\)/.test(read(`modules/${id}/module.js`))));

/* ---------- 17.7 새 도구 — 글자 수 세기 ---------- */
const counterSrc = read('modules/text-tools/module.js');
check('글자 수 — 공백 포함·제외', /withSpace/.test(counterSrc) && /withoutSpace/.test(counterSrc));
check('글자 수 — 단어·줄', /words: words\(text\)/.test(counterSrc) && /lines: lines\(text\)/.test(counterSrc));
check('글자 수 — UTF-8·EUC-KR', /new TextEncoder\(\)/.test(counterSrc) && /eucKrBytes/.test(counterSrc));
check('글자 수 — 원고지 200자', /Math\.ceil\(all\.length \/ 200\)/.test(counterSrc));
check('글자 수 — Intl.Segmenter', /Intl\.Segmenter/.test(counterSrc) && /granularity: 'grapheme'/.test(counterSrc));
check('글자 수 — 목표·진행 막대', /counter\.target/.test(counterSrc) && /role=\"progressbar\"/.test(counterSrc));

/* ---------- 17.8 새 도구 — 날짜 계산기 ---------- */
const dateSrc = read('modules/date-calc/module.js');
check('날짜 — D-day·더하기·만 나이·근무일', /id: 'dday'/.test(dateSrc) && /id: 'add'/.test(dateSrc)
  && /id: 'age'/.test(dateSrc) && /id: 'work'/.test(dateSrc));
check('날짜 — 공휴일 2024~2027', /2024: \[/.test(dateSrc) && /2027: \[/.test(dateSrc));
check('날짜 — 대체공휴일 포함', /2026-05-25/.test(dateSrc) && /2025-10-08/.test(dateSrc));
check('날짜 — 주말·공휴일 제외 근무일', /export function businessDays\(start, end\)/.test(dateSrc) && /weekend \+= 1/.test(dateSrc)
  && /holiday \+= 1/.test(dateSrc));
check('날짜 — 어느 해까지 반영했는지 표시', /HOLIDAY_RANGE_LABEL/.test(dateSrc) && /공휴일 자료/.test(dateSrc));
check('날짜 — 임시공휴일 제외 안내', /임시공휴일은 넣지 않았습니다/.test(dateSrc));

/* ---------- 17.9 새 도구 — 한영 타자 변환 ---------- */
const typingJs = read('js/typing.js');
check('한영 — 겹받침·이중모음 표', /JONG_COMBINE/.test(typingJs) && /JUNG_COMBINE/.test(typingJs));
check('한영 — 양방향', /export function koToEn/.test(typingJs) && /export function enToKo/.test(typingJs));
check('한영 — 자동 판별', /export function autoConvert/.test(typingJs));
check('한영 — 독립 모듈', /id: 'typing-converter'/.test(read('modules/typing-converter/module.js')));
check('한영 — 클립보드에서 변환해 복사', /한영 변환해서 복사/.test(read('modules/clipboard-history/module.js'))
  && /autoConvert\(source\)/.test(read('modules/clipboard-history/module.js')));

/* ---------- 17.10 새 도구 — 스크린샷 표시 ---------- */
const shotSrc = read('modules/screenshot-annotate/module.js');
check('스크린샷 — Mac 전용', /macOnly: true/.test(shotSrc) && /badge: 'Mac'/.test(shotSrc));
check('스크린샷 — 영역 캡처·권한 안내', /capture_region/.test(shotSrc) && /화면 기록 설정 열기/.test(shotSrc));
check('스크린샷 — 화살표·사각형·글자·모자이크', /id: 'arrow'/.test(shotSrc) && /id: 'rect'/.test(shotSrc)
  && /id: 'text'/.test(shotSrc) && /id: 'mosaic'/.test(shotSrc));
check('스크린샷 — 모자이크 코드 재사용', /import \{ pixelate \} from '..\/..\/js\/mosaic.js'/.test(shotSrc)
  && /export function pixelate/.test(read('js/mosaic.js')));
check('스크린샷 — 복사·저장', /id=\"sa-copy\"/.test(shotSrc) && /id=\"sa-save\"/.test(shotSrc));

/* ---------- 17.11 기존 모듈 확장 ---------- */
const devSrc = read('modules/dev-tools/module.js');
check('툴팩 — 비밀번호 탭', /id: 'pass', label: '비밀번호'/.test(devSrc) && /crypto\.getRandomValues/.test(devSrc));
check('툴팩 — 파일 해시 탭', /id: 'hash', label: '파일 해시'/.test(devSrc) && /SHA-256/.test(devSrc)
  && /SHA-1/.test(devSrc) && /md5Hex/.test(devSrc));
check('툴팩 — 이름 표기 탭', /id: 'case', label: '이름 표기'/.test(devSrc) && /camelCase/.test(devSrc)
  && /snake_case/.test(devSrc) && /kebab-case/.test(devSrc) && /PascalCase/.test(devSrc));
const colorSrc = read('modules/color-tools/module.js');
check('색상 — 사진 대표색 5~8', /function dominantColors\(imageData, max = 8\)/.test(colorSrc)
  && /picked\.slice\(0, Math\.max\(5, Math\.min\(max, picked\.length\)\)\)/.test(colorSrc));
check('색상 — 누르면 대비 검사로', /state\.fg = \{ r: color\.r/.test(colorSrc) && /state\.bg = \{ r: color\.r/.test(colorSrc));
const pdfSrc = read('modules/pdf-tools/module.js');
check('PDF — 사진→PDF', /data-mode=\"image\"/.test(pdfSrc) && /사진→PDF/.test(pdfSrc));
check('PDF — 순서 바꾸기', /function moveImage\(id, delta\)/.test(pdfSrc));
check('PDF — A4 맞춤·원본 크기', /imageFit === 'a4'/.test(pdfSrc) && /data-fit=\"original\"/.test(pdfSrc));

/* ---------- 17.12 문서·캐시 목록 ---------- */
check('버전 1.16.0 이상', (([major, minor]) => major > 1 || (major === 1 && minor >= 16))(VERSION.split('.').map(Number)), VERSION);
['js/backup.js', 'js/recent.js', 'js/continue.js', 'js/typing.js', 'js/mosaic.js']
  .forEach((file) => check(`sw.js 프리캐시 ${file}`, read('sw.js').includes(`'./${file}'`)));
['text-tools', 'date-calc', 'typing-converter', 'screenshot-annotate']
  .forEach((id) => check(`sw.js 프리캐시 ${id}`, read('sw.js').includes(`'./modules/${id}/module.js'`)));
check('README v1.16.0', read('README.md').includes('| v1.16.0 |'));
check('README 새 도구 안내', read('README.md').includes('### 28) 글자 수 세기')
  && read('README.md').includes('### 29) 날짜 계산기') && read('README.md').includes('### 30) 한영 타자 변환'));
check('README 백업 안내', read('README.md').includes('백업과 복원'));

/* ================================================================
   18. v1.17.0 — 반원을 노치 '간단히 보기'로 · 전체 보기 · 시작 화면·회전 설정
   ================================================================ */

const notch17 = read('js/notch.js');
const notchCss17 = read('css/notch.css');
const notchHtml17 = read('notch.html');
const store17 = read('js/store.js');
const dial17 = read('js/dial.js');
check('버전 1.17.0 이상', (([major, minor]) => major > 1 || (major === 1 && minor >= 17))(VERSION.split('.').map(Number)), VERSION);
check('원형 런처 파일(r1.30.0) 준비', exists('radial.html') && exists('js/radial.js') && read('sw.js').includes('radial')
  && read('mac/scripts/collect-web.sh').includes('radial'));
check('js/dial.js 회전 규칙', /export function rowPositionLabel\(/.test(dial17) && /export function clampPos\(/.test(dial17)
  && read('sw.js').includes("'./js/dial.js'"));
check('노치 판은 .notch-sheet(설정 시트 .sheet 와 이름이 겹치지 않게)', notchHtml17.includes('class="notch-sheet" id="sheet"')
  && !/^\.sheet[\s{.,:]/m.test(notchCss17.slice(notchCss17.indexOf('v1.17.0 — 반원 다이얼'))));
check('반원·전체 보기 두 화면', notchHtml17.includes('id="dial"') && notchHtml17.includes('id="to-full"') && notchHtml17.includes('id="to-simple"'));
check('반원 양옆 칸은 숨겨도 자리를 지킨다', /\.dial-top > \[hidden\] \{ display: flex !important; visibility: hidden; \}/.test(notchCss17));
check('저장값 startView·rotation·pillActivity·recent', /startView: NOTCH_START_VIEWS\.includes/.test(store17)
  && /rotation: NOTCH_ROTATIONS\.includes/.test(store17) && /pillActivity: saved\.pillActivity !== false/.test(store17)
  && /recent: true,/.test(store17));
check('불투명도 70~100', /QUICKBAR_OPACITY_MIN = 70;/.test(store17));
check('메뉴 막대 아이콘 → tip://notch-tray', notch17.includes("listen('tip://notch-tray'") && /tray_toggle_notch\(tray\.app_handle\(\)\)/.test(lib));
check('클릭·메뉴 막대로 열 때만 포커스', /openedWithKeys = via === 'click' \|\| via === 'tray';/.test(notch17));
check('달력은 연 화면으로 돌아간다', /if \(!calView\.open\) calReturnTo = view;/.test(notch17) && /calReturnTo === 'simple' \? 'simple' : 'full'/.test(notch17));
check('Esc: 폼 → 달력 → 노치', /if \(calForm\.open\) \{[\s\S]{0,80}closeCalendarForm\(\);[\s\S]{0,200}if \(calView\.open\) \{\s*closeCalendarView\(\);/.test(notch17));
check('접힌 채로 보관함에 담는다', /if \(!expanded\) setPillNote\(`보관함 \+\$\{added\}`, 2000\);/.test(notch17) && !/if \(!expanded\) setExpanded\(true\);\s*\n\s*if \(!panelEl\.querySelector\('#shelf-list'\)\)/.test(notch17));
check('알약: 멈춘 음악 5분·끝난 타이머 5초', /MEDIA_PAUSE_KEEP_MS = 5 \* 60 \* 1000/.test(notch17) && /TIMER_DONE_KEEP_MS = 5000/.test(notch17));
check('닫힌 노치 표시 끄기', /const activity = settings\.pillActivity !== false;/.test(notch17));
check('설정 노치 탭 묶음', /function notchStartViewSection\(/.test(appJs) && /function notchRotationSection\(/.test(appJs)
  && /function notchPillSection\(/.test(appJs) && /function notchWidgetSection\(/.test(appJs));
check('README v1.17.0', read('README.md').includes('| v1.17.0 |'));
check('settings-e2e 가 v1.17.0 노치를 본다', /v1\.17\.0 — 시작 화면대로 반원/.test(read('tools/settings-e2e.mjs')));

/* ================================================================
   19. v1.17.1 — 노치 반원 렌더·호버·영역 버그 3종 + 보관함 높이
   ================================================================ */

check('버전 1.17.1 이상', (([major, minor, patch]) => major > 1 || (major === 1 && (minor > 17 || (minor === 17 && patch >= 1))))(VERSION.split('.').map(Number)), VERSION);
// ① 알약 폭에서 그린 다이얼 — 최소 폭을 지키고, 판 크기가 바뀌면 다시 그린다.
check('반원: 좁은 판에서는 칸을 그리지 않는다', /const DIAL_MIN_W = 200;/.test(notch17) && /if \(width < DIAL_MIN_W\)/.test(notch17));
check('반원: 판 크기가 바뀌면 다시 그린다', /new ResizeObserver\(\(\) => \{/.test(notch17) && /observer\.observe\(dialEl\)/.test(notch17)
  && /watchDialSize\(\);/.test(notch17) && /if \(expanded\) layoutDial\(\);/.test(notch17));
// ② 접힘 — 실제 창 사각형으로 판정하고, 접으면 초점을 놓는다.
check('접기 전에 커서 위치를 Rust 에 묻는다', /invoke\('notch_cursor_inside'\)/.test(notch17) && /fn notch_cursor_inside\(/.test(lib)
  && lib.includes('notch_cursor_inside,') && read('mac/src-tauri/build.rs').includes('"notch_cursor_inside"')
  && read('mac/src-tauri/capabilities/default.json').includes('allow-notch-cursor-inside'));
check('접으면 안쪽 초점을 놓는다', /const active = document\.activeElement;\s*\n\s*if \(active && active !== document\.body && notchEl\.contains\(active\)/.test(notch17));
check('입력 중 표시는 실제로 칠 때만(3초)', /const TYPING_KEEP_MS = 3000;/.test(notch17) && /function typingNow\(\)/.test(notch17)
  && /if \(Date\.now\(\) - typedAt < TYPING_KEEP_MS\) return true;/.test(notch17));
check('마우스 올리기·다른 앱 클릭으로 접힘', /NOTCH_OPEN_HOVER/.test(lib) && /fn frontmost_moved\(\)/.test(lib)
  && /if frontmost_moved\(\) \{/.test(lib) && /NOTCH_ENTERED/.test(lib));
check('커서 감시는 앱이 켜질 때부터', /start_hover_watch\(handle\.clone\(\)\);/.test(lib));
check('커서가 판 안이면 mouseleave 로 접지 않는다', /if \(!\(await cursorOutside\(\)\)\) return;/.test(notch17));
// ③ 보관함이 옆 카드 높이를 채운다.
check('보관함 놓기 상자가 카드 높이를 채움', /\.shelf-drop \{[\s\S]{0,400}flex: 1 1 auto;/.test(notchCss17)
  && !/\.shelf-drop \{[\s\S]{0,300}\n  height: 44px;/.test(notchCss17));
check('빈 보관함은 목록을 숨겨 놓기 상자가 자리를 갖는다', /\.wg-shelf\.is-empty \.shelf-list \{ display: none; \}/.test(notchCss17));
check('README v1.17.1', read('README.md').includes('| v1.17.1 |'));
check('settings-e2e 가 v1.17.1 세 버그를 본다', /v1\.17\.1 — 창이 펼쳐지면 휠 없이 모듈 칸이 보임/.test(read('tools/settings-e2e.mjs'))
  && /v1\.17\.1 — 커서가 창 안이면 mouseleave 로 접지 않음/.test(read('tools/settings-e2e.mjs'))
  && /v1\.17\.1 — 보관함 놓기 상자가 카드 높이를 채움/.test(read('tools/settings-e2e.mjs')));

/* ================================================================
   20. v1.17.2 — 월별 일정 넓히기 · 켜 둔 모듈 가로 스크롤 · 노치 숨기기 단축키 · Spotify · 거울
   ================================================================ */

const settingsE2e = read('tools/settings-e2e.mjs');
check('버전 1.19.0 이상', (([major, minor, patch]) => major > 1 || (major === 1 && (minor > 19 || (minor === 19 && patch >= 0))))(VERSION.split('.').map(Number)), VERSION);
check('버전 1.18.0 이상', (([major, minor, patch]) => major > 1 || (major === 1 && (minor > 18 || (minor === 18 && patch >= 0))))(VERSION.split('.').map(Number)), VERSION);
check('버전 1.17.2 이상', (([major, minor, patch]) => major > 1 || (major === 1 && (minor > 17 || (minor === 17 && patch >= 2))))(VERSION.split('.').map(Number)), VERSION);
// ① 월별 보기 — 달력(왼쪽) · 일정(오른쪽)
check('월별 보기 일정 묶음(HTML)', notchHtml17.includes('id="cal-day-pane"') && notchHtml17.includes('id="cal-day-list"'));
check('월별만 좌우 배치로 바꾼다', /dom\.view\.classList\.toggle\('is-month', calView\.mode === 'month'\)/.test(notch17));
check('월별 2열 그리드 CSS', /\.cal-view\.is-month \{[\s\S]{0,320}grid-template-columns: minmax\(0, 1fr\) minmax\(0, 0\.92fr\);/.test(notchCss17));
check('숨긴 달력이 그리드에 밀리지 않음', /\.cal-view\.is-month\[hidden\] \{ display: none; \}/.test(notchCss17));
check('일정 목록이 판 높이를 쓴다(칸 늘림)', /\.cal-view\.is-month \.cal-grid \{[\s\S]{0,240}repeat\(6, minmax\(44px, 1fr\)\)/.test(notchCss17)
  && /\.cal-view\.is-month \.cal-day-pane \{/.test(notchCss17));
// ② 켜 둔 모듈 가로 스크롤
check('켜 둔 모듈은 가로 스크롤 한 줄', /\.wg-launcher \.launcher-row \{[\s\S]{0,420}overflow-x: auto;/.test(notchCss17)
  && /\.wg-launcher \.launcher-tile \{ flex: none; width: 58px;/.test(notchCss17));
check('휠은 픽셀 단위로 그대로', /row\.scrollLeft \+= delta;/.test(notch17));
check('화살표는 부드러운 scrollBy', /scrollBy\(\{ left: direction \* page, behavior: 'smooth' \}\)/.test(notch17));
check('위치 표시는 보이는 범위로 실시간', /function launcherVisibleRange\(/.test(notch17) && /\.addEventListener\('scroll'/.test(notch17) && /paintLauncherScroll\(/.test(notch17));
check('7칠 창 넘김 코드 제거', !/rowWindow\(all/.test(notch17) && !/launcherStart/.test(notch17));
// ③ 노치 숨기기 단축키(기본 H)
check('노치 숨기기 기본 글자 H', /NOTCH_TOGGLE_KEY = 'notch:toggle'/.test(featureJs) && /NOTCH_TOGGLE_LETTER = 'H'/.test(featureJs));
check('기본 H 는 한 번만·중복 보면 비워 둔다', /ensureNotchToggleLetter\(\)/.test(featureJs) && /tip\.shortcutMigration\.v1172/.test(featureJs)
  && /const owner = shortcutOwner\(acceleratorForLetter\(NOTCH_TOGGLE_LETTER\)/.test(featureJs));
check('설정 → 노치에 숨기기 단축키', /function notchShortcutSection\(/.test(appJs) && /notchShortcutSection\(render\)/.test(appJs)
  && /key: NOTCH_TOGGLE_KEY/.test(appJs));
check('Rust 가 단축키를 받아 숨기고/보인다', /const NOTCH_TOGGLE_KEY: &str = "notch:toggle";/.test(lib)
  && /NOTCH_TOGGLE_KEY => toggle_notch_enabled\(app\)/.test(lib) && /fn toggle_notch_enabled\(/.test(lib)
  && /fn apply_notch_enabled\(/.test(lib));
check('숨김/보임을 화면에 알려 설정이 따라온다', /tip:\/\/notch-enabled/.test(lib) && /listen\('tip:\/\/notch-enabled'/.test(appJs));
// ④ Spotify — 번들 ID · is playing · 권한에 앱 이름
check('실행 중인 앱은 번들 ID 로 확인', /const RUNNING_SCRIPT[\s\S]{0,500}com\.spotify\.client[\s\S]{0,240}com\.apple\.Music/.test(mediaRs));
const mediaCode = stripComments(mediaRs);
check('tell application id 로 부른다', /tell application id/.test(mediaCode) && !/tell application "Spotify"/.test(mediaCode));
check('player state is playing 로 판정', /if player state is playing then/.test(mediaCode) && !/player state as text/.test(mediaCode));
check('권한 거부에 어느 앱인지 밝힌다', /denied\.push\(app\.label\)/.test(mediaRs) && /자동화 권한이 필요합니다/.test(mediaRs));
// ⑤ 거울 높이
check('거울은 16:9·최소 232px', /\.mirror-video\.is-live \{[\s\S]{0,220}aspect-ratio: 16 \/ 9;[\s\S]{0,120}min-height: 232px;/.test(notchCss17));
check('README v1.17.2', read('README.md').includes('| v1.17.2 |'));
check('settings-e2e 가 v1.17.2 다섯 가지를 본다', /v1\.17\.2 — 월별 보기는 달력·일정을 좌우로 나눈다/.test(settingsE2e)
  && /v1\.17\.2 — 가로 휠은 픽셀 단위로 그대로 스크롤/.test(settingsE2e)
  && /v1\.17\.2 — › 는 한 화면씩 부드럽게 넘긴다/.test(settingsE2e)
  && /v1\.17\.2 — 설정 → 노치에 숨기기 단축키/.test(settingsE2e)
  && /v1\.17\.2 — 권한 안내에 앱 이름\(Spotify\)/.test(settingsE2e)
  && /v1\.17\.2 — 거울 영상 높이 232px 이상\(16:9\)/.test(settingsE2e));


/* ================================================================
   21. v1.18.0 — 게임 묶음과 미니게임 3종
   ================================================================ */

const gameFiles = ['draw-lots', 'ladder-game', 'race-game'];
gameFiles.forEach((id) => check(`게임 모듈 파일 ${id}`, exists(`modules/${id}/module.js`)));
check('게임 공통 키트 파일', exists('js/game-kit.js'));

const kit = read('js/game-kit.js');
check('사람 수 2~30', /PEOPLE_MIN = 2;/.test(kit) && /PEOPLE_MAX = 30;/.test(kit));
check('꽝은 사람 수-1까지만', /Math\.min\(Math\.floor\(losers\), total - 1\)/.test(kit));
check('이름이 비면 번호로 채움', /\|\| defaultName\(index\)/.test(kit));
check('설정을 이 기기에 기억', /function readSetup/.test(kit) && /function saveSetup/.test(kit) && /tip\.games\./.test(kit));
check('공정한 난수(crypto)', /crypto\.getRandomValues/.test(kit));
check('설정 화면에 사람 수·꽝·이름', /data-field="people"/.test(kit) && /data-field="losers"/.test(kit)
  && /gm-name-input/.test(kit) && /이름 자동 채우기/.test(kit));
check('결과 요약에 당첨·꽝', /gm-group is-win/.test(kit) && /gm-group is-lose/.test(kit));
check('다시하기·새로 설정하기', /data-act="retry"/.test(kit) && /data-act="setup"/.test(kit)
  && /다시하기/.test(kit) && /새로 설정하기/.test(kit));

const gameSources = gameFiles.map((id) => read(`modules/${id}/module.js`));
check('세 게임 모두 게임 묶음', gameSources.every((src) => /^  category: 'game',$/m.test(src)));
check('세 게임 모두 기본 켜짐', gameSources.every((src) => /^  defaultEnabled: true,$/m.test(src)));
check('세 게임 모두 공통 설정 화면', gameSources.every((src) => /setupScreen\(host/.test(src)));
check('세 게임 모두 꽝을 가른다', gameSources.every((src) => /lose/.test(src))
  && /loserSlots\(/.test(gameSources[0]) && /loserSlots\(/.test(gameSources[1]) && /race\.wins/.test(gameSources[2]));
check('게임 분류가 registry 에 있음', /\{ id: 'game', label: '게임' \}/.test(registry));

// 제비뽑기 — 3D 뒤집기 · 흔들림 · 한 장씩/모두 열기
const lots = read('modules/draw-lots/module.js');
const gameCss = appCss;
check('제비뽑기 이름·id', /^  id: 'draw-lots',$/m.test(lots) && /^  name: '제비뽑기',$/m.test(lots));
check('제비뽑기 3D 뒤집기', /\.dl-card\.is-open \.dl-inner \{ transform: rotateY\(180deg\); \}/.test(gameCss)
  && /transform-style: preserve-3d/.test(gameCss) && /backface-visibility: hidden/.test(gameCss));
check('제비뽑기 봉투 흔들림', /@keyframes dl-wobble/.test(gameCss)
  && /\.dl-card:not\(\.is-open\):hover \.dl-env \{ animation: dl-wobble/.test(gameCss));
check('제비뽑기 한 장씩·모두 열기', /#dl-open-all/.test(lots) && /function openCard/.test(lots) && /function openAll/.test(lots));
check('제비뽑기 남은·당첨·꽝 실시간', /남은 봉투/.test(lots) && /function paintCounts/.test(lots) && /gm-stat-v/.test(lots));

// 사다리타기 — 겹치지 않는 가로대 · 경로 추적 · 결과 가리기
const ladder = read('modules/ladder-game/module.js');
check('사다리 이름·id', /^  id: 'ladder-game',$/m.test(ladder) && /^  name: '사다리타기',$/m.test(ladder));
check('사다리 가로대는 붙지 않는다', /function makeRungs/.test(ladder) && /column \+= 2;/.test(ladder));
check('사다리 HiDPI 캔버스', /devicePixelRatio/.test(ladder) && /setTransform\(ratio, 0, 0, ratio, 0, 0\)/.test(ladder));
check('사다리 이름 눌러 경로 추적', /function trace\(/.test(ladder) && /function strokePath/.test(ladder) && /closest\('\.ld-name'\)/.test(ladder));
check('사다리 가림막 뒤 모두 내려가기', /function traceAll/.test(ladder) && /ld-curtain/.test(ladder)
  && /function revealStart/.test(ladder));
check('사다리 결과 가리기·공개', /function revealResults/.test(ladder) && /function hideResults/.test(ladder) && /#ld-toggle/.test(ladder));

// 선착순 골인 — 4맵 · 60fps · 1x/2x · 순위
const race = read('modules/race-game/module.js');
check('골인 이름·id', /^  id: 'race-game',$/m.test(race) && /^  name: '선착순 골인',$/m.test(race));
check('골인 맵 4종', ['질주 트랙', '장애물 서킷', '핀볼 드롭', '지그재그 레일']
  .every((name) => race.includes(`name: '${name}'`)));
check('골인 requestAnimationFrame', /requestAnimationFrame\(frame\)/.test(race) && /const STEP = 1 \/ 120;/.test(race));
check('골인 1x·2x 속도', /const SPEEDS = \[1, 2\];/.test(race) && /rc-speed-btn/.test(race));
check('골인 핀볼 충돌 물리', /gravity/.test(race) && /function simulatePinball/.test(race) && /Math\.hypot\(dx, dy\)/.test(race));
check('골인 지그재그 레일', /function railX/.test(race) && /Math\.sin\(/.test(race));
check('골인 실시간 순위·도착 알림', /function paintRanking/.test(race) && /등 \$\{racer\.name\} 도착/.test(race));
check('골인 꽝 판정', /function isWinner/.test(race) && /rank <= race\.wins/.test(race)
  && /rank > race\.n - race\.wins/.test(race));

check('게임 길 색 8종(라이트·다크)', /--gm-path-8/.test(gameCss)
  && /:root\[data-theme='dark'\] \{[\s\S]{0,600}--gm-path-2/.test(gameCss));
check('게임 화면 좁은 폭 대응', /@media \(max-width: 560px\) \{[\s\S]{0,400}\.gm-maps \{ grid-template-columns: 1fr; \}/.test(gameCss));
check('sw.js 가 게임 파일을 캐시', ["'./js/game-kit.js'", "'./modules/draw-lots/module.js'", "'./modules/race-game/module.js'"]
  .every((line) => read('sw.js').includes(line)));
// v1.28.0 — 키워드 표는 홈 검색과 함께 쓰는 js/module-keywords.js 로 옮겼다(search.js 가 그대로 import 해 쓴다).
check('검색 키워드에 게임 3종', /'draw-lots':/.test(read('js/module-keywords.js')) && /'ladder-game':/.test(read('js/module-keywords.js'))
  && /'race-game':/.test(read('js/module-keywords.js')));
check('README 게임 3종 설명', read('README.md').includes('제비뽑기') && read('README.md').includes('사다리타기')
  && read('README.md').includes('선착순 골인'));
check('README v1.18.0', read('README.md').includes('| v1.18.0 |'));
check('settings-e2e 가 게임 3종을 실행한다', /v1\.18\.0 — 제비뽑기/.test(settingsE2e)
  && /v1\.18\.0 — 사다리타기/.test(settingsE2e) && /v1\.18\.0 — 골인 맵 4종/.test(settingsE2e));

/* ================================================================
   22. v1.19.0 — 게임 3종 고퀄 업그레이드
   ================================================================ */

const characterBlock = (kit.match(/export const CHARACTERS = \[([\s\S]*?)\n\];/) || ['', ''])[1];
check('공통 키트 캐릭터 12종', (characterBlock.match(/\{ id: '/g) || []).length === 12);
check('캐릭터 표정 5종', /const EXPRESSIONS = \['idle', 'run', 'hit', 'win', 'lose'\];/.test(kit));
check('캐릭터를 캔버스로 그린다', /export function drawCharacter/.test(kit) && /export function drawBadge/.test(kit)
  && /function drawFace/.test(kit) && /export function drawNameTag/.test(kit));
check('당첨 왕관·꽝 땀방울', /function drawCrown/.test(kit) && /땀방울/.test(kit));
check('아바타 캔버스 페인터', /export function paintAvatars/.test(kit) && /export function avatarCanvas/.test(kit));
check('효과음은 Web Audio 로 만든다', /new Ctor\(\)/.test(kit) && /createOscillator/.test(kit)
  && /export const sfx = \{/.test(kit) && /fanfare\(\)/.test(kit) && /boost\(\)/.test(kit));
check('음소거는 기기에 기억', /SOUND_KEY = 'tip\.games\.sound\.v1'/.test(kit) && /export function setSound/.test(kit)
  && /export function bindSound/.test(kit) && /export function soundButton/.test(kit));
check('컨페티·스파클', /export function createConfetti/.test(kit) && /burst\(x, y/.test(kit) && /sparkle\(x, y/.test(kit));
check('시상대(1·2·3등)', /export function podiumHtml/.test(kit) && /rc-pod-\$\{rank\}/.test(kit));

const kitHas = (text) => kit.includes(text);
check('게임마다 소리 단추', gameSources.every((src) => /\$\{soundButton\(\)\}/.test(src) && /bindSound\(host, signal\)/.test(src)));
check('게임마다 캐릭터 아바타', gameSources.every((src) => /paintAvatars|drawCharacter|avatarCanvas/.test(src)));
check('게임마다 컨페티', gameSources.every((src) => /createConfetti\(\)/.test(src)));

// 사다리 — 균형 가로대 · 나무 레일 · 배지 · 캐릭터 하강
check('사다리 쌍마다 가로대 2개 이상', /MIN_RUNGS_PER_PAIR = 2;/.test(ladder) && /countPair\(pair\) < MIN_RUNGS_PER_PAIR/.test(ladder));
check('사다리 곧장 내려감 없음', /walk\(start, grid\)\.steps\.length === 0/.test(ladder));
check('사다리 규칙을 시험할 수 있게 내보냄', /export \{ makeRungs, walk, mixPaths \};/.test(ladder));
check('사다리 나무 레일·반사광', /function drawLadder/.test(ladder) && /--gm-rail/.test(gameCss) && /railHi/.test(ladder));
check('사다리 위 캐릭터 배지·하강 연출', /drawBadge\(ctx2d/.test(ladder) && /function pointOnPath/.test(ladder)
  && /tilt: \(spot\.tilt \|\| 0\)/.test(ladder) && /const mood = state\.done \?/.test(ladder));
check('사다리 도착 배지 팡', /animation: ld-pop/.test(gameCss) && /@keyframes ld-ring/.test(gameCss));

// 골인 — 네 맵의 새 장치
check('골인 질주 트랙 부스터·방해물·순풍', /boostAt/.test(race) && /hazardAt/.test(race)
  && /순풍/.test(race) && /역풍/.test(race) && /race\.tape/.test(race));
check('골인 서킷 허들·게이트·가속 레인', /function simulateCircuit/.test(race) && /props\.hurdles/.test(race)
  && /gateOpen/.test(race) && /speedLane/.test(race));
check('골인 핀볼 범퍼·회전 풍차·가이드', /peg\.kind === 'spinner'/.test(race)
  && /peg\.angle \+= peg\.omega \* dt/.test(race) && /guides\.push/.test(race));
check('골인 레일 왕복 발판·가속 슈트', /platform\.dir \* platform\.speed/.test(race) && /chutes/.test(race)
  && /function railX/.test(race));
check('골인 캐릭터·이름표·궤적', /drawCharacter\(ctx2d, racer\.color/.test(race) && /drawNameTag/.test(race)
  && /racer\.trail\.push/.test(race) && /pushDust/.test(race));
check('골인 시상대와 컨페티', /podiumHtml\(/.test(race) && /function playConfetti/.test(race));
check('시상대 CSS', /\.rc-podium \{/.test(gameCss) && /\.rc-pod-1 \.rc-pod-block/.test(gameCss));

// 제비뽑기 — 아바타 봉투 · 도장 · 스파클
check('제비뽑기 카드 아바타', /avatarCanvas\(who/.test(lots) && /dl-env/.test(lots));
check('제비뽑기 도장 스탬프', /@keyframes dl-stamp/.test(gameCss) && /\.dl-card\.is-open \.dl-verdict \{ animation: dl-stamp/.test(gameCss));
check('제비뽑기 당첨 스파클·컨페티', /dl-face-shine/.test(lots) && /burstAt\(/.test(lots) && /dl-fx/.test(gameCss));

check('README v1.19.0', read('README.md').includes('| v1.19.0 |'));
check('settings-e2e 가 v1.19.0 을 본다', /v1\.19\.0 — 캐릭터 아바타 12종/.test(settingsE2e)
  && /v1\.19\.0 — 사다리 균형 가로대/.test(settingsE2e) && /v1\.19\.0 — 소리 단추/.test(settingsE2e)
  && /v1\.19\.0 — 시상대/.test(settingsE2e));

/* ================================================================
   23. v1.20.0 — 선착순 골인 오리지널 긴 코스 · 끼임 제로 · 슬로우 모션
   ================================================================ */

// 끼임 제로 — 벽 반사 · 틈 없는 가이드 · 선분 전체 풍차 · 참가자 충돌 · 정체 탈출
check('골인 벽 반사', /Math\.abs\(racer\.vx\) \* 0\.78/.test(race)
  && /0\.78/.test(race) && /racer\.x = BOARD_W - racer\.rad/.test(race));
check('골인 가이드는 벽까지', /x1: 0, y1:/.test(race) && /x1: BOARD_W, y1:/.test(race));
check('골인 풍차는 선분 전체 충돌', /peg\.x - cos \* peg\.len/.test(race) && /peg\.x \+ cos \* peg\.len/.test(race)
  && /function collideSegment/.test(race));
check('골인 참가자끼리 탄성 충돌', /function collideRacers/.test(race) && /one\.rad \+ two\.rad/.test(race));
check('골인 정체 탈출 안전장치', /STUCK_TIME = 0\.45/.test(race) && /function rescue/.test(race)
  && /racer\.rescues >= 4/.test(race));
check('골인 여닫는 문·가속/감속 존', /function collideDoor/.test(race) && /zones\.push\(/.test(race)
  && /zone === 'boost'/.test(race) && /zone === 'mud'/.test(race));

// 긴 코스 · 카메라 · 게이지 · 슬로우 모션 · 판정
check('골인 긴 보드', /const PINBALL_H = 2000;/.test(race) && /const RAIL_H = 1980;/.test(race)
  && /const TRACK_LEN = 2600;/.test(race));
check('골인 카메라 추적', /function followCamera/.test(race) && /race\.cam\.y \+=/.test(race) && /race\.cam\.x \+=/.test(race));
check('골인 진행 게이지', /id="rc-progress"/.test(race) && /rc-progress-dots/.test(race)
  && /\.rc-progress \{/.test(gameCss) && /\.rc-progress-dots i \{/.test(gameCss));
check('골인 결승선 슬로우 모션', /SLOW_RATE = 0\.35/.test(race) && /function updatePhoto/.test(race)
  && /function photoOpen/.test(race) && /마지막 승부/.test(race));
check('골인 판정 방식 3종', /VERDICT_MODES/.test(kit) && /mode === 'last'/.test(kit) && /mode === 'solo'/.test(kit)
  && /function modeWins/.test(race) && /function isWinner/.test(race));
check('골인 설정 화면 판정 고르기', /class="gm-mode/.test(kit) && /\.gm-modes \{/.test(gameCss)
  && /function pickMode/.test(kit) && /data-mode=/.test(kit));
check('골인 돌풍·스퍼트 이벤트', /function applyTwists/.test(race) && /스퍼트/.test(race) && /돌풍/.test(race));
check('골인 진단 상태(dataset)', /root\.dataset\.stuck/.test(race) && /root\.dataset\.forced/.test(race)
  && /root\.dataset\.cam/.test(race));
check('선착순 골인 스트레스 도구', exists('tools/race-stress.mjs')
  && /MAPS/.test(read('tools/race-stress.mjs')) && /peakStuck/.test(read('tools/race-stress.mjs')));
check('README v1.20.0', read('README.md').includes('| v1.20.0 |'));
check('README v1.21.0', read('README.md').includes('| v1.21.0 |'));
check('게임 사람 수 30명', /PEOPLE_MAX = 30/.test(read('js/game-kit.js')) && read('js/game-kit.js').includes('2명에서 30명'));
check('자리 색 30종', /SLOT_COLORS/.test(read('js/game-kit.js'))
  && (read('js/game-kit.js').match(/SLOT_COLORS = \[([\s\S]*?)\];/) || ['', ''])[1].split(',').length >= 30);
check('사다리 가림막·셔플', /ld-curtain/.test(read('modules/ladder-game/module.js'))
  && /function shuffleSeats/.test(read('modules/ladder-game/module.js'))
  && /ld-veil/.test(read('modules/ladder-game/module.js')));
check('골인 자리 속도 편향 제거', !/racer\.i % 3/.test(read('modules/race-game/module.js'))
  && /racer\.pace/.test(read('modules/race-game/module.js')));
check('자리 공정성 도구', exists('tools/seat-fairness.mjs')
  && /chiSquare3Survival/.test(read('tools/seat-fairness.mjs'))
  && /personWins/.test(read('tools/seat-fairness.mjs')));
check('settings-e2e 가 v1.21.0 을 본다', /v1\.21\.0 — 시작 전 가림막이 가로대를 덮음/.test(settingsE2e)
  && /v1\.21\.0 — 셔플을 누를 때마다 순서가 바뀜/.test(settingsE2e)
  && /v1\.21\.0 — 시작은 순서를 다시 섞지 않음/.test(settingsE2e)
  && /v1\.21\.0 — 30명 사다리 모두 내려감/.test(settingsE2e)
  && /v1\.21\.0 — 30명 핀볼 전원 골인/.test(settingsE2e));
check('settings-e2e 가 v1.20.0 을 본다', /v1\.20\.0 — 판정 방식 3종/.test(settingsE2e)
  && /v1\.20\.0 — 결승선 앞 슬로우 모션/.test(settingsE2e) && /v1\.20\.0 — 핀볼 양옆 끼임 없음/.test(settingsE2e)
  && /v1\.20\.0 — 레일 12명 전원 골인/.test(settingsE2e));

// 단축키로 여는 모듈 창 — 전체화면 앱 위에서도 Space 전환 없이 (NSPanel)
const notchSrc = read('mac/src-tauri/src/notch.rs');
const libSrc = read('mac/src-tauri/src/lib.rs');
check('모듈 창 패널 함수', /pub fn pin_tool/.test(notchSrc) && /pub fn order_front_tool/.test(notchSrc)
  && /fn order_front_level/.test(notchSrc));
check('모든 Space·전체화면 패널 동작', /CanJoinAllSpaces/.test(notchSrc)
  && /FullScreenAuxiliary/.test(notchSrc) && /Stationary/.test(notchSrc));
// v1.21.0 — 창 클래스를 NSPanel 로 바꾸던 방식이 닫을 때(dealloc) EXC_BAD_ACCESS 강제종료를 냈다.
// pin_tool 블록만 잘라서 본다(노치 창 configure_panel 은 그대로 TipNotchPanel 을 쓴다).
const toolBlock = notchSrc.slice(notchSrc.indexOf('pub fn pin_tool'), notchSrc.indexOf('fn configure_panel'));
const toolCode = toolBlock.split('\n').filter((line) => !line.trim().startsWith('//')).join('\n');
check('모듈 창은 창 클래스를 바꾸지 않는다(강제종료 원인 제거)',
  !/AnyObject::set_class/.test(toolCode) && !/setFloatingPanel/.test(toolCode)
  && !/setBecomesKeyOnlyIfNeeded/.test(toolCode), toolCode.slice(0, 40));
check('모듈 창은 NSWindow 메서드만으로 띄운다',
  /window\.setLevel\(TOOL_WINDOW_LEVEL\)/.test(toolCode)
  && /window\.setCollectionBehavior\(nonactivating_behavior\(\)\)/.test(toolCode)
  && /window\.setHidesOnDeactivate\(false\)/.test(toolCode)
  && /window\.setReleasedWhenClosed\(false\)/.test(toolCode));
// v1.23.0 — open_tool 본문 안에서 확인한다(클립 패널에도 같은 CloseRequested 처리가 생겨 위치 비교가 흐려졌다).
const openToolBody = libSrc.slice(libSrc.indexOf('fn open_tool'), libSrc.indexOf('fn open_parcel_webview'));
check('모듈 창 닫기는 숨기기로(다시 열면 재사용)',
  /WindowEvent::CloseRequested \{ api, \.\. \}/.test(openToolBody) && /api\.prevent_close\(\);/.test(openToolBody)
  && /let _ = handle\.hide\(\);/.test(openToolBody));
check('open_tool 이 패널로 띄운다', /notch::pin_tool\(&win\)/.test(libSrc)
  && /notch::order_front_tool\(&win\)/.test(libSrc) && /notch::make_key\(&win\)/.test(libSrc)
  && /let pinned = notch::pin_tool\(&win\);/.test(libSrc));

// 클립보드 — ↑↓ 로 골라 Enter 로 다시 복사
const clipboard = read('modules/clipboard-history/module.js');
check('클립보드 ↑↓ 이동', /'ArrowDown'/.test(clipboard) && /'ArrowUp'/.test(clipboard)
  && /function moveActive/.test(clipboard));
check('클립보드 Enter 다시 복사', /function copyActive/.test(clipboard) && /'Enter'/.test(clipboard)
  && /copyItem\(item\)/.test(clipboard));
check('클립보드 선택 표시·스크롤', /classList\.toggle\('is-active'/.test(clipboard)
  && /scrollIntoView\(\{ block: 'nearest' \}\)/.test(clipboard)
  && /aria-current/.test(clipboard) && /\.clip-item\.is-active \{/.test(gameCss));
check('settings-e2e 가 클립보드 키를 본다', /v1\.20\.0 — ↓ 로 다음 항목/.test(settingsE2e)
  && /v1\.20\.0 — Enter 로 선택 항목 다시 복사/.test(settingsE2e));

// 주소 검색 창·모달 — 안쪽 카카오 UI 와 상자 크기를 맞춤
check('주소 상자 높이를 UI 에 맞춤', /\.addr-embed \{[\s\S]{0,260}height: 452px/.test(gameCss)
  && /@media \(max-width: 560px\) \{\s*\n  \.addr-embed \{ height: 462px; \}/.test(gameCss)
  && /\.addr-embed \{ height: 474px; \}/.test(gameCss));
check('주소 프레임이 상자를 100% 채움', /\.addr-embed \.addr-frame \{ width: 100% !important; height: 100% !important/.test(gameCss)
  && /frame\.style\.height = '100%'/.test(read('modules/address-search/module.js')));
check('우편번호 창 크기', /const POSTCODE_W: f64 = 500\.0;/.test(libSrc)
  && /const POSTCODE_H: f64 = 460\.0;/.test(libSrc));


/* ================================================================
   24. v1.22.0 — 녹음 모듈 · 단축키 토글 · 노치/반원 표시
   ================================================================ */

const voiceRs = read('mac/src-tauri/src/voice.rs');
const voiceJs = read('js/voice.js');
const recorderJs = read('js/recorder.js');
const voiceModule = read('modules/voice-recorder/module.js');
const voiceBuild = read('mac/src-tauri/build.rs');
const voiceCapability = read('mac/src-tauri/capabilities/default.json');
const voiceFeature = read('js/feature-settings.js');
const voiceNotchHtml = read('notch.html');
const voiceNotchJs = read('js/notch.js');
const voiceNotchCss = read('css/notch.css');
const voiceAppCss = read('css/app.css');
const voiceLib = read('mac/src-tauri/src/lib.rs');

check('버전 1.22.0 이상', (([major, minor]) => major > 1 || (major === 1 && minor >= 22))(VERSION.split('.').map(Number)), VERSION);

// ① 녹음 엔진 — 숨은 상주 창 + Rust 가 상태의 주인
['recorder.html', 'js/recorder.js', 'js/voice.js', 'modules/voice-recorder/module.js']
  .forEach((file) => check(`녹음 파일 ${file}`, exists(file)));
check('녹음 모듈이 registry 에 있음', /import voiceRecorder from '\.\/voice-recorder\/module\.js';/.test(read('modules/registry.js'))
  && /^\s*voiceRecorder,/m.test(read('modules/registry.js')));
check('녹음 창은 숨은 상주 창이고 닫기는 숨기기', /const RECORDER: &str = "recorder";/.test(voiceRs)
  && /WebviewWindowBuilder::new\(app, RECORDER, WebviewUrl::App\("recorder\.html"/.test(voiceRs)
  && /\.visible\(false\)/.test(voiceRs) && /WindowEvent::CloseRequested/.test(voiceRs)
  && /api\.prevent_close\(\);/.test(voiceRs));
check('녹음 조각을 곧바로 파일에 덧붙임', /fn voice_chunk/.test(voiceRs)
  && /\.create\(true\)/.test(voiceRs) && /\.append\(true\)/.test(voiceRs));
check('저장 폴더는 ~/Music/TIP Recordings', /const VOICE_DIR_NAME: &str = "TIP Recordings";/.test(voiceRs)
  && /audio_dir\(\)/.test(voiceRs));
check('파일 이름은 화면의 지역 시각으로', /fn voice_started\(app: AppHandle, mime: String, file_name: String\)/.test(voiceRs)
  && /function stamp\(\)/.test(recorderJs));
check('빈 녹음은 지우고 실패로 알림', /const VOICE_MIN_BYTES: u64 = 1024;/.test(voiceRs)
  && /fs::remove_file\(path\)/.test(voiceRs));
check('녹음 파일 이름 검사(폴더 밖 금지)', /fn checked_path/.test(voiceRs)
  && /value\.contains\('\/'\) \|\| value\.contains\('\\\\'\) \|\| value\.contains\("\.\."\)/.test(voiceRs));
check('Rust 가 상태를 모든 창에 알림', /app\.emit\("tip:\/\/voice-state", snapshot\(app\)\)/.test(voiceRs)
  && /listen\('tip:\/\/voice-state'/.test(voiceNotchJs) && /subscribeVoice\(/.test(voiceModule));
check('녹음 시작·중지·일시정지 커맨드', ['voice_start', 'voice_stop', 'voice_pause', 'voice_resume', 'voice_toggle', 'voice_list', 'voice_read', 'voice_delete']
  .every((name) => new RegExp(`#\\[tauri::command\\]\\npub fn ${name}\\(`).test(voiceRs)));
check('build.rs·capabilities 에 녹음 커맨드', ['voice_ready', 'voice_status', 'voice_start', 'voice_stop', 'voice_toggle',
  'voice_pause', 'voice_resume', 'voice_started', 'voice_chunk', 'voice_level', 'voice_finished', 'voice_failed',
  'voice_list', 'voice_read', 'voice_delete', 'voice_reveal', 'voice_mic_status', 'voice_mic_request']
  .every((name) => voiceBuild.includes(`"${name}"`) && voiceCapability.includes(`"allow-${name.replace(/_/g, '-')}"`)));
check('invoke_handler 에 녹음 커맨드', /voice::voice_start,/.test(voiceLib) && /voice::voice_chunk,/.test(voiceLib)
  && /voice::voice_mic_status,/.test(voiceLib));

// ② 단축키 한 번으로 시작, 한 번 더 누르면 중지 (기본 ⌃⇧R, 바꿀 수 있음)
check('녹음 단축키 기본 R', /export const VOICE_ACTION_KEY = 'voice:record';/.test(voiceFeature)
  && /export const VOICE_LETTER = 'R';/.test(voiceFeature)
  && /function ensureVoiceLetter\(\)/.test(voiceFeature) && /tip\.shortcutMigration\.v1220/.test(voiceFeature));
check('녹음 단축키는 한 글자·중복 검사를 그대로', /ensureVoiceLetter\(\);/.test(voiceFeature)
  && /const owner = shortcutOwner\(acceleratorForLetter\(VOICE_LETTER\), VOICE_ACTION_KEY\);/.test(voiceFeature));
check('설정 → 모듈 → 녹음에 시작/중지 단축키', /'voice-recorder': \{/.test(voiceFeature)
  && /key: VOICE_ACTION_KEY/.test(voiceFeature) && /label: '일반 녹음 시작 \/ 중지'/.test(voiceFeature));
check('Rust 단축키는 토글', /const VOICE_ACTION_KEY: &str = "voice:record";/.test(voiceRs)
  && /voice::VOICE_ACTION_KEY =>/.test(voiceLib) && /voice::voice_toggle\(app\.clone\(\), Some\("normal"\.to_string\(\)\)\)/.test(voiceLib));
check('단축키를 다시 누르면 중지·저장', /pub fn voice_toggle\(app: AppHandle, mode: Option<String>\)/.test(voiceRs)
  && /if phase == Phase::Idle \{\s*\n\s*begin\(&app, requested\)\?;/.test(voiceRs.replace(/\r/g, '')));

// ③ 마이크 권한 — Entitlements · Info.plist · Rust(AVCaptureDevice) · 설정 → 권한 탭
check('Entitlements audio-input', read('mac/src-tauri/Entitlements.plist').includes('<key>com.apple.security.device.audio-input</key>'));
check('Info.plist 마이크 사용 설명', read('mac/src-tauri/Info.plist').includes('<key>NSMicrophoneUsageDescription</key>'));
check('Rust 가 AVCaptureDevice 로 권한 확인', /authorizationStatusForMediaType/.test(voiceRs)
  && /requestAccessForMediaType/.test(voiceRs)
  && /#\[link\(name = "AVFoundation", kind = "framework"\)\]/.test(voiceRs));
// v1.30.0 — 권한은 일반 탭에 모았다.
check('설정 → 일반 탭에 권한', /parts\.push\(microphoneSection\(\)\)/.test(read('js/app.js'))
  && /function microphoneSection\(\)/.test(read('js/app.js')) && /function permissionSection\(\)/.test(read('js/app.js')));
check('마이크 상태·요청·설정 열기 버튼', /perm-mic-chip/.test(read('js/app.js')) && /perm-mic-ask/.test(read('js/app.js'))
  && /voiceMicRequest\(\)/.test(read('js/app.js')) && /kind: 'microphone'/.test(read('js/app.js')));
check('Rust 가 마이크 설정 화면을 연다', /"microphone" => "x-apple\.systempreferences:com\.apple\.preference\.security\?Privacy_Microphone"/.test(voiceLib));
check('녹음 모듈에 마이크 권한 항목', /id="vr-perm"/.test(voiceModule) && /voiceMicStatus\(\)/.test(voiceModule));

// ④ 노치 — 알약 · 반원 · 펼친 패널
check('알약에 녹음 칩(빨간 점·REC·시간)', /id="pill-rec"/.test(voiceNotchHtml) && /id="pill-rec-clock"/.test(voiceNotchHtml)
  && /\.pill-rec-dot \{/.test(voiceNotchCss) && /@keyframes pill-rec/.test(voiceNotchCss));
check('알약 녹음 표시는 화면이 그린다', /pillEl\.classList\.toggle\('has-rec'/.test(voiceNotchJs)
  && /formatVoiceClock\(voiceElapsed\(\)\)/.test(voiceNotchJs));
check('알약 폭을 Rust 가 넓힌다(rec)', /const NOTCH_PILL_REC_W: f64 = 86\.0;/.test(voiceLib)
  && /fn set_notch_pill\(app: AppHandle, media: bool, timer: bool, rec: Option<bool>\)/.test(voiceLib)
  && /PILL_REC\.swap\(rec, Ordering::Relaxed\)/.test(voiceLib)
  && /invoke\('set_notch_pill', \{ media: !!hasMedia, timer: !!hasTimer, rec: !!hasRec \}\)/.test(voiceNotchJs));
check('반원에 녹음 칩', /id="dial-rec"/.test(voiceNotchHtml) && /id="dial-rec-clock"/.test(voiceNotchHtml)
  && /\.dial-rec \{/.test(voiceNotchCss) && /const recBtn = document\.getElementById\('dial-rec'\)/.test(voiceNotchJs));
check('펼친 패널에 녹음 카드(경과 시간·중지)', /function recCard\(\)/.test(voiceNotchJs)
  && /id="rec-stop"/.test(voiceNotchJs) && /function paintRecordingCard\(\)/.test(voiceNotchJs)
  && /voiceStop\(\)\.then/.test(voiceNotchJs));
check('노치에서 한 번에 중지', /event\.target\.closest\('#rec-stop'\)[\s\S]{0,120}voiceStop\(\)/.test(voiceNotchJs));
check('녹음 카드는 녹음 중에만 보인다', /\.wg-row-rec\[hidden\] \{ display: none; \}/.test(voiceNotchCss)
  && /row\.hidden = !on;/.test(voiceNotchJs));

// ⑤ 웹(PWA) 녹음 — 이 화면 안에서만
check('웹 녹음은 IndexedDB 에 보관', /const WEB_DB = 'tip-voice\.v1';/.test(voiceJs) && /indexedDB\.open/.test(voiceJs));
check('웹 녹음도 재생·저장·삭제', /export async function voiceDownload/.test(voiceJs) && /export async function voiceDelete/.test(voiceJs)
  && /export async function voiceUrl/.test(voiceJs));
check('MediaRecorder 형식 고르기(mp4 우선)', /audio\/mp4;codecs=mp4a\.40\.2/.test(recorderJs)
  && /isTypeSupported/.test(recorderJs));

// ⑥ 문서·캐시·시험
check('sw.js 프리캐시(녹음)', ["'./recorder.html'", "'./js/voice.js'", "'./js/recorder.js'", "'./modules/voice-recorder/module.js'"]
  .every((entry) => read('sw.js').includes(entry)));
check('Mac 앱 웹 자산에 recorder.html', read('mac/scripts/collect-web.sh').includes('recorder.html'));
check('README v1.22.0', read('README.md').includes('| v1.22.0 |'));
check('README 녹음 안내', read('README.md').includes('### 34) 녹음'));
check('settings-e2e 가 녹음 모듈을 본다', /녹음 — 시작 호출/.test(settingsE2e) && /녹음 — 일시정지 호출/.test(settingsE2e)
  && /녹음 — 삭제는 한 번 더 확인/.test(settingsE2e));
check('settings-e2e 가 노치 녹음 표시를 본다', /v1\.22\.0 — 알약에 녹음 표시/.test(settingsE2e)
  && /v1\.22\.0 — 반원에 녹음 칩/.test(settingsE2e) && /v1\.22\.0 — 노치에서 한 번에 중지/.test(settingsE2e));
check('settings-e2e 가 권한 탭을 본다', /권한 — 마이크 권한 요청 호출/.test(settingsE2e)
  && /권한 — 마이크 시스템 설정 열기/.test(settingsE2e));


/* ==================================================================
   v1.23.0 — 영상 편집 · 클립보드 Spotlight 패널 · 창 다시 열기 버그
   ================================================================== */

const veModule = read('modules/video-editor/module.js');
const veModel = read('modules/video-editor/model.js');
const videoRs = read('mac/src-tauri/src/video.rs');
const graphRs = read('mac/src-tauri/src/video_graph.rs');
const clipboardPanel = read('js/clipboard-panel.js');
const clipboardHtml = read('clipboard.html');
const tauriConf = JSON.parse(read('mac/src-tauri/tauri.conf.json'));

// ① 영상 편집 — 등록·3단 작업실·타임라인
check('video-editor 를 registry 에 등록', read('modules/registry.js').includes("import videoEditor from './video-editor/module.js';")
  && /^\s{2}videoEditor,$/m.test(read('modules/registry.js')));
check('video-editor 카테고리 media', /id: 'video-editor',[\s\S]{0,160}category: 'media',/.test(veModule));
check('영상 편집 도구 탭(미디어·전환·자막·오디오·필터·모자이크·스티커)', ['미디어', '전환', '자막', '오디오', '필터', '모자이크', '스티커']
  .every((label) => veModule.includes(`label: '${label}'`)) && /TAB_LABELS/.test(veModule));
check('멀티 트랙 타임라인(영상·오버레이·모자이크·스티커·자막·오디오)', /\['video', 'overlay', 'mask', 'shape', 'subtitle', 'audio'\]/.test(veModule)
  && /ve-track-subtitle/.test(read('css/app.css')) && /ve-track-overlay/.test(read('css/app.css'))
  && /ve-track-mask/.test(read('css/app.css')) && /ve-track-shape/.test(read('css/app.css')));
check('클립 나누기·트림·순서 이동·삭제·되돌리기', /function splitAtPlayhead/.test(veModule)
  && /data-trim/.test(veModule) && /function deleteSelected/.test(veModule)
  && /undoStack/.test(veModule) && /redoStack/.test(veModule) && /project\.clips\.splice\(target, 0/.test(veModule));
check('키보드 Space·S·⌫·⌘Z', /event\.code === 'Space'/.test(veModule) && /splitAtPlayhead\(\)/.test(veModule)
  && /event\.key === 'Delete' \|\| event\.key === 'Backspace'/.test(veModule)
  && /meta && event\.key\.toLowerCase\(\) === 'z'/.test(veModule));
check('전환 30종(id 가 xfade 이름)', (() => {
  const start = veModel.indexOf('export const TRANSITIONS');
  const blockText = veModel.slice(start, veModel.indexOf('];', start));
  return (blockText.match(/\{ id: '/g) || []).length === 30;
})());
check('전환 없는 경계도 짧은 겹침(0.04초)', /export const CUT = 0\.04;/.test(veModel) && /boundaryDuration/.test(veModel));
check('해상도 HD·FHD·2K·4K(2K·4K 는 Mac 전용)', /id: '2k'[\s\S]{0,80}macOnly: true/.test(veModel)
  && /id: '4k'[\s\S]{0,80}macOnly: true/.test(veModel) && /id: 'hd'[\s\S]{0,60}macOnly: false/.test(veModel));
check('프레임 24·30·60', /FPS_OPTIONS = \[24, 30, 60\]/.test(veModel));
check('자막 글꼴 Pretendard + 시스템 글꼴 + ttf 업로드', /id: 'pretendard'/.test(veModel)
  && /System\/Library\/Fonts\/Supplemental\/AppleGothic\.ttf/.test(veModel) && /video_pick_font/.test(veModule));
check('자막 미리보기에서 끌어 옮기기', /let canvasDrag = null/.test(veModule) && /item\.x = centered\.x/.test(veModule)
  && /state\.selected = \{ kind: 'subtitle', id: hit\.subtitle\.id \}/.test(veModule));
check('웹 내보내기 canvas + MediaRecorder(최대 FHD)', /captureStream/.test(veModule) && /new MediaRecorder/.test(veModule)
  && /if \(res\.macOnly\) return;/.test(veModule));
check('미리보기 캔버스에 필터(밝기·대비·채도)', /fillFilter\(filter\)/.test(veModule) && /context\.filter = filter/.test(veModule)
  && /FILTER_PRESETS/.test(veModel));

// ② 온디맨드 ffmpeg 엔진
check('엔진 탐색 순서 — 앱 폴더 → Homebrew', /BIN_DIR: &str = "bin"/.test(videoRs)
  && /"\/opt\/homebrew\/bin\/ffmpeg"/.test(videoRs) && /"\/usr\/local\/bin\/ffmpeg"/.test(videoRs));
check('정적 빌드 출처(ffmpeg-static b6.0)', /ENGINE_TAG: &str = "b6\.0"/.test(videoRs)
  && /github\.com\/eugeneware\/ffmpeg-static\/releases\/download/.test(videoRs));
check('내려받는 자산 4종의 SHA-256 64자리', ['FFMPEG_ARM64', 'FFMPEG_X64', 'FFPROBE_ARM64', 'FFPROBE_X64']
  .every((name) => {
    const at = videoRs.indexOf(name);
    return at > 0 && /"[0-9a-f]{64}"/.test(videoRs.slice(at, at + 400));
  }));
check('해시가 다르면 저장하지 않는다', /crate::sha256_file\(&temp\)/.test(videoRs)
  && /eq_ignore_ascii_case\(expected\)/.test(videoRs) && /안전을 위해 저장하지 않았습니다/.test(videoRs));
check('실행 권한 0755', /from_mode\(0o755\)/.test(videoRs));
check('다운로드 진행률 이벤트', /tip:\/\/video-engine-progress/.test(videoRs));
check('인코더 videotoolbox → libx264', /h264_videotoolbox/.test(videoRs) && /libx264/.test(videoRs)
  && /attempts\.push\(/.test(videoRs));
check('xfade·acrossfade·drawtext·amix', /xfade=transition=/.test(graphRs) && /acrossfade=d=/.test(graphRs)
  && /drawtext=/.test(graphRs) && /amix=inputs=/.test(graphRs));
check('배속·페이드·색감 필터', /atempo/.test(graphRs) && /afade=t=in/.test(graphRs)
  && /eq=brightness=/.test(graphRs));
check('진행률·완료 이벤트', /tip:\/\/video-export-progress/.test(videoRs) && /tip:\/\/video-export-done/.test(videoRs));
check('고른 파일만 읽는다(허용 목록)', /static PICKED: Mutex<Option<HashSet<PathBuf>>>/.test(videoRs)
  && /fn check_allowed/.test(videoRs) && /이번 작업에서 고른 파일이 아닙니다/.test(videoRs));
check('오디오 분리(m4a)', /video_extract_audio/.test(videoRs) && /clip-audio-/.test(videoRs));
check('Pretendard OTF 를 앱에 담아 자막에 쓴다', /include_bytes!\("\.\.\/assets\/Pretendard-Regular\.otf"\)/.test(videoRs)
  && exists('mac/src-tauri/assets/Pretendard-Regular.otf') && exists('mac/src-tauri/assets/Pretendard-OFL.txt'));

// ③ 클립보드 히스토리 Spotlight 패널
check('클립 패널 창 640×520·화면 위 120px', /const CLIP_W: f64 = 640\.0;/.test(lib) && /const CLIP_H: f64 = 520\.0;/.test(lib)
  && /place_top_center\(app, &win, CLIP_W, CLIP_H, 120\.0\)/.test(lib));
check('클립 패널은 NSPanel 로 띄운다(pin_search)', /fn show_clipboard\(app: &AppHandle\)[\s\S]{0,400}notch::pin_search\(&win\)/.test(lib)
  && /notch::order_front\(&win\)/.test(lib) && /notch::make_key\(&win\)/.test(lib));
check('클립 패널은 닫지 않고 숨긴다', /fn clipboard_window\(app: &AppHandle\)[\s\S]{0,1400}api\.prevent_close\(\)[\s\S]{0,200}hide\(\)/.test(lib)
  && /WindowEvent::Focused\(false\)/.test(lib));
check('단축키가 클립 패널을 토글', /"clipboard-history" => toggle_clipboard\(app\)/.test(lib)
  && /fn toggle_clipboard/.test(lib));
check('클립 패널 화면 — ↑↓·Enter·Esc·P·⌫', clipboardHtml.includes('js/clipboard-panel.js')
  && /ArrowDown/.test(clipboardPanel) && /ArrowUp/.test(clipboardPanel) && /clipboard_copy/.test(clipboardPanel)
  && /hide_clipboard/.test(clipboardPanel) && /(event\.key|key) === 'Escape'/.test(clipboardPanel)
  && /(event\.key|key) === 'Backspace' \|\| (event\.key|key) === 'Delete'/.test(clipboardPanel)
  && /togglePin/.test(clipboardPanel));
check('클립 패널 새로고침 이벤트', /tip:\/\/clipboard-refresh/.test(lib) && /tip:\/\/clipboard-refresh/.test(clipboardPanel));
check('clip 창 권한·CSS·SW 등록', read('mac/src-tauri/capabilities/default.json').includes('"clip"')
  && exists('css/clipboard.css') && read('sw.js').includes("'./clipboard.html'")
  && read('sw.js').includes("'./js/clipboard-panel.js'") && read('sw.js').includes("'./css/clipboard.css'"));
check('Mac 앱 웹 자산에 clipboard.html', read('mac/scripts/collect-web.sh').includes('clipboard.html'));

// ④ 다시 열 때 설정 시트가 덮이던 버그
check('창을 숨기기 전에 설정을 닫는다(main·tool)', /fn emit_close_settings/.test(lib)
  && (lib.match(/emit_close_settings\(&/g) || []).length >= 2 && /tip:\/\/close-settings/.test(lib));
check('app.js 가 신호를 듣고 closeSheet', /listen\('tip:\/\/close-settings', \(\) => closeSheet\(\)\)/.test(read('js/app.js')));
check('route() 진입 시 closeSheet', /function route\(\) \{[\s\S]{0,300}closeSheet\(\);/.test(read('js/app.js')));
check('open-module·open-home 도 closeSheet', /listen\('tip:\/\/open-module'[\s\S]{0,400}closeSheet\(\);/.test(read('js/app.js'))
  && /listen\('tip:\/\/open-home', \(\) => \{ closeSheet\(\);/.test(read('js/app.js')));

// ⑤ 단축키 모듈 창 — 전체화면 Space·영상 편집 크기
check('모듈 창을 focused(false) 로 만든다', /\.inner_size\(width, height\)[\s\S]{0,400}\.focused\(false\)/.test(lib));
check('영상 편집은 1180×780(최소 900×620)', /VIDEO_TOOL_W: f64 = 1180\.0/.test(lib) && /VIDEO_TOOL_H: f64 = 780\.0/.test(lib)
  && /VIDEO_TOOL_MIN_W: f64 = 900\.0/.test(lib) && /VIDEO_TOOL_MIN_H: f64 = 620\.0/.test(lib)
  && /fn tool_size_for/.test(lib) && /win\.set_size\(Size::Logical\(LogicalSize::new\(width, height\)\)\)/.test(lib));
check('order_front_tool + make_key 로 연다', /if !notch::order_front_tool\(&win\)/.test(lib) && /notch::make_key\(&win\)/.test(lib));

// ⑥ 미리보기용 asset 프로토콜(읽기 전용)
check('asset 프로토콜 켜고 protocol-asset 기능', tauriConf.app.security.assetProtocol && tauriConf.app.security.assetProtocol.enable === true
  && /"protocol-asset"/.test(read('mac/src-tauri/Cargo.toml')));
check('CSP 가 asset 주소를 허용(media·img)', /media-src [^;]*asset:/.test(tauriConf.app.security.csp)
  && /img-src [^;]*asset:/.test(tauriConf.app.security.csp));

// ⑦ 문서
check('README 영상 편집 안내', read('README.md').includes('### 35) 영상 편집') && read('README.md').includes('| v1.23.0 |'));
check('README 편집 엔진 출처·해시 안내', read('README.md').includes('ffmpeg-static') && read('README.md').includes('SHA-256'));
check('sw.js 프리캐시(영상 편집)', read('sw.js').includes("'./modules/video-editor/module.js'")
  && read('sw.js').includes("'./modules/video-editor/model.js'"));

/* ==================================================================
   v1.24.0 — 영상 편집 고도화
   자동 저장·이어서 편집 · 로컬 Whisper 자동 자막 · 오버레이(PIP) · 클립 줌/팬 ·
   자막 프리셋·등장 애니메이션 · 복사·붙여넣기·복제 · 일괄 적용 · 자석 스냅 · 1프레임 이동
   ================================================================== */

const veCss = read('css/app.css');
const capJson = JSON.parse(read('mac/src-tauri/capabilities/default.json'));
const appBuildRs = read('mac/src-tauri/build.rs');

// ① 자동 저장 & 이어서 편집 & 프로젝트 파일
check('v1.24.0 — IndexedDB 자동 저장(0.7초)', /DB_NAME = 'tip-video-editor'/.test(veModule)
  && /indexedDB\.open/.test(veModule) && /function scheduleSave/.test(veModule) && /\}, 700\)/.test(veModule));
check('v1.24.0 — 이어서 편집 / 새로 시작 물음', /async function offerResume/.test(veModule)
  && veModule.includes("'이어서 편집'") && veModule.includes("'새로 시작'"));
check('v1.24.0 — .tipproj 프로젝트 저장·열기', /function saveProjectFile/.test(veModule)
  && /function openProjectFile/.test(veModule) && /\.tipproj/.test(veModule)
  && /save_backup_file/.test(veModule) && /open_backup_file/.test(veModule));
check('v1.24.0 — 프로젝트 경로 재허용(확장자 검사)', /fn video_project_media/.test(videoRs)
  && /fn has_media_extension/.test(videoRs) && /video_project_media/.test(lib));
check('v1.24.0 — 웹은 다시 연결 안내', /function relinkMedia/.test(veModule) && /function missingNotice/.test(veModule));

// ② 로컬 Whisper 자동 자막
check('v1.24.0 — whisper 자산 2종 SHA-256 64자리', ['WHISPER_ARM64', 'WHISPER_X64'].every((name) => {
  const at = videoRs.indexOf(name);
  return at > 0 && /"[0-9a-f]{64}"/.test(videoRs.slice(at, at + 300));
}));
check('v1.24.0 — ggml 모델 해시·크기 고정', /60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe/.test(videoRs)
  && /MODEL_BYTES: u64 = 147_951_465/.test(videoRs));
check('v1.24.0 — 해시가 다르면 저장하지 않는다(whisper·모델)', /내려받은 자동 자막 엔진의 해시가 다릅니다/.test(videoRs)
  && /모델의 해시가 다릅니다/.test(videoRs) && /모델 크기가 다릅니다/.test(videoRs));
check('v1.24.0 — whisper-cli 실행 옵션(-oj·--print-progress·-l)', /whisper-cli/.test(videoRs)
  && /"-oj"/.test(videoRs) && /--print-progress/.test(videoRs) && /command\.arg\("-l"\)/.test(videoRs));
check('v1.24.0 — 자동 자막 진행률 이벤트', /tip:\/\/video-whisper-progress/.test(videoRs)
  && /tip:\/\/video-whisper-progress/.test(veModule) && /fn fetch_asset/.test(videoRs));
check('v1.24.0 — 16kHz 모노 WAV 추출(내보내기와 같은 겹침)', /fn build_speech_wav/.test(videoRs)
  && /pcm_s16le/.test(videoRs) && /channel_layouts=mono/.test(videoRs) && /acrossfade=d=/.test(videoRs));
check('v1.24.0 — 받아 적은 구간을 자막으로 삽입', /function whisperDialog/.test(veModule)
  && /video_transcribe/.test(veModule) && /segments\.map/.test(veModule));
check('v1.24.0 — 웹은 자동 자막 Mac 전용 안내', /자동 자막은 Mac 앱에서 됩니다/.test(veModule));
check('v1.24.0 — 자동 자막 취소', /video_cancel_transcribe/.test(videoRs) && /video_cancel_transcribe/.test(veModule)
  && /TRANSCRIBE_CANCEL/.test(videoRs));
check('v1.24.0 — 새 커맨드 등록(build.rs·capabilities·invoke_handler)', [
  'video_whisper_status', 'video_whisper_download', 'video_transcribe', 'video_cancel_transcribe', 'video_project_media',
].every((name) => appBuildRs.includes(`"${name}"`)
  && lib.includes(`video::${name}`)
  && capJson.permissions.includes(`allow-${name.replace(/_/g, '-')}`)));

// ③ 오버레이(PIP) · 줌/팬
check('v1.24.0 — 오버레이 트랙과 블록', /if \(kind === 'overlay'\)/.test(veModule)
  && /\.ve-track-overlay \{/.test(veCss) && /\.ve-overlay-block \{/.test(veCss));
check('v1.24.0 — 오버레이 내보내기(overlay 필터·불투명도)', /overlay=x='W\*/.test(graphRs)
  && /eof_action=pass/.test(graphRs) && /colorchannelmixer=aa=/.test(graphRs) && /struct ExportOverlay/.test(graphRs));
check('v1.24.0 — 미리보기에서 오버레이 끌기', /let canvasDrag = null/.test(veModule)
  && /overlayBoxes\.find/.test(veModule) && /function drawOverlay/.test(veModule));
check('v1.24.0 — 클립 줌/팬 프리셋 5종', ['줌인', '줌아웃', '좌→우 팬', '우→좌 팬', '직접 설정']
  .every((label) => veModel.includes(`label: '${label}'`)) && /export const MOTIONS/.test(veModel));
check('v1.24.0 — 줌/팬 내보내기(zoompan·중심 식)', /zoompan=z='/.test(graphRs)
  && /\(iw\/zoom\)\/2/.test(graphRs) && /struct ExportMotion/.test(graphRs)
  && /motion: clip\.motion && clip\.motion\.kind/.test(veModule));
check('v1.24.0 — 줌/팬 보간 함수', /export function motionAt/.test(veModel) && /function applyMotionPreset/.test(veModel));

// ④ 자막 프리셋·애니메이션
check('v1.24.0 — 자막 프리셋 5종', (() => {
  const at = veModel.indexOf('export const SUBTITLE_PRESETS');
  const block = veModel.slice(at, veModel.indexOf('];', at));
  return (block.match(/id: '/g) || []).length === 5;
})());
check('v1.24.0 — 등장 애니메이션 4종', (() => {
  const at = veModel.indexOf('export const SUBTITLE_ANIMATIONS');
  const block = veModel.slice(at, veModel.indexOf('];', at));
  return ['none', 'fade', 'pop', 'slideup'].every((id) => block.includes(`id: '${id}'`));
})());
check('v1.24.0 — drawtext 가 alpha·fontsize·y 로 애니메이션', /min\(1,max\(0,\(t-\{start/.test(graphRs)
  && /alpha='\{expression\}'/.test(graphRs) && /fontsize='\{fontsize\}'/.test(graphRs)
  && /0\.86\+0\.14\*min\(1,max\(0,\(t-\{start/.test(graphRs) && /\*max\(0,1-\(t-\{start/.test(graphRs));
check('v1.24.0 — 애니메이션 값을 내보내기 spec 에 싣는다', /animation: subtitle\.animation \|\| 'none'/.test(veModule)
  && /pub animation: String/.test(graphRs));

// ⑤ 복사·붙여넣기·복제(자막·클립·오디오·오버레이)
check('v1.24.0 — ⌘C/⌘V 복사·붙여넣기', /function copySelected/.test(veModule)
  && /function pasteClipboard/.test(veModule) && /event\.key\.toLowerCase\(\) === 'c'/.test(veModule)
  && /event\.key\.toLowerCase\(\) === 'v'/.test(veModule));
check('v1.24.0 — 입력칸에서는 평소 복붙', /const typing = target instanceof HTMLElement/.test(veModule)
  && /if \(typing\) return;/.test(veModule));
check('v1.24.0 — 붙여넣기 자리(플레이헤드·겹치면 뒤로)', /function pasteAt/.test(veModule)
  && /freeSpan\(items, Math\.max\(0, state\.playhead\)/.test(veModule));
check('v1.24.0 — 클립은 고른 클립 바로 뒤', /findIndex\(\(item\) => item\.id === state\.selected\.id\) \+ 1/.test(veModule)
  && /project\.clips\.splice\(Math\.max\(0, at\), 0, clip\)/.test(veModule));
check('v1.24.0 — 복제 버튼 4종·⌘D', /'자막 복제'/.test(veModule) && /'클립 복제'/.test(veModule)
  && /'오디오 복제'/.test(veModule) && /'오버레이 복제'/.test(veModule)
  && /function duplicateSelected/.test(veModule) && /event\.key\.toLowerCase\(\) === 'd'/.test(veModule));
check('v1.24.0 — 복제 도우미(자막·클립·오디오·오버레이)', ['cloneSubtitle', 'cloneClip', 'cloneAudio', 'cloneOverlay']
  .every((name) => new RegExp(`export function ${name}`).test(veModel) && veModule.includes(name)));

// ⑥ 일괄 적용
check('v1.24.0 — 모든 자막에 적용(스타일만)', /function applySubtitleToAll/.test(veModule)
  && /'모든 자막에 적용'/.test(veModule) && /function applySubtitleStyle/.test(veModel)
  && /export function subtitleStyle/.test(veModel));
check('v1.24.0 — 모든 클립에 적용(포맷만)', /function applyClipToAll/.test(veModule)
  && /'모든 클립에 적용'/.test(veModule) && /export function clipFormat/.test(veModel)
  && /export function applyClipFormat/.test(veModel));
check('v1.24.0 — 일괄 적용도 ⌘Z 한 번에', /function applySubtitleToAll\(\)[\s\S]{0,700}commit\(\)/.test(veModule)
  && /function applyClipToAll\(\)[\s\S]{0,700}commit\(\)/.test(veModule));

// ⑦ 자석 스냅 · 1프레임 이동
check('v1.24.0 — 자석 스냅 8px·가이드선', /SNAP_PIXELS = 8/.test(veModel) && /export function snapTime/.test(veModel)
  && /export function snapRange/.test(veModel) && /export function snapTargets/.test(veModel)
  && /\.ve-snap-guide \{/.test(veCss) && /function showSnapGuide/.test(veModule));
check('v1.24.0 — 스냅 켜고 끄기 버튼', /'aria-label': '자석 스냅'/.test(veModule) && /state\.snap = !state\.snap/.test(veModule));
check('v1.24.0 — 스냅은 자막·오버레이·오디오에', /snapCandidates\('subtitle'/.test(veModule)
  && /snapCandidates\('overlay'/.test(veModule) && /snapCandidates\('audio'/.test(veModule));
check('v1.24.0 — 끌어 옮긴 것도 ⌘Z', /처음 움직이는 순간의 모습을 남긴다/.test(veModule) && /window.addEventListener\('pointermove'/.test(veModule));
check('v1.24.0 — ←/→ 1프레임·Shift 0.5초', /FRAME_STEP = 1 \/ 30/.test(veModel)
  && /event\.shiftKey \? 0\.5 : FRAME_STEP/.test(veModule) && /1프레임 이동/.test(veModule)
  && /0\.5초 이동/.test(veModule));

// ⑧ 버그 수정·문서
check('v1.24.0 — 웹 상단 안내 띠 버그 수정', /async function loadEngine\(\) \{[\s\S]{0,220}engineNotice\(\);/.test(veModule));
check('v1.24.0 — README 안내', read('README.md').includes('| v1.24.0 |')
  && read('README.md').includes('.tipproj') && read('README.md').includes('자동 자막'));
check('v1.24.0 — settings-e2e 가 새 기능을 본다', /v1\.24\.0 — 자막 복사·붙여넣기/.test(settingsE2e)
  && /v1\.24\.0 — 모든 자막에 적용/.test(settingsE2e) && /v1\.24\.0 — 자석 스냅/.test(settingsE2e)
  && /v1\.24\.0 — 1프레임 이동/.test(settingsE2e) && /v1\.24\.0 — 오버레이/.test(settingsE2e));

/* ==================================================================
   v1.25.0 — 영상 편집 캡컷·블로급 10종
   가운데 자석·쇼츠 안전영역 · 맞춤/채움/블러 · 회전·반전 · Q/W · 음소거 · 자막 정렬/줄간격 ·
   스틸컷 · 무음 자동 컷 · 부분 모자이크/블러 · 프리즈/역재생 · 색감·비네트 · 노이즈 제거/변조 ·
   도형·말풍선·이모지
   ================================================================== */

// ① 모델 — 새 기능의 값과 셈
check('v1.25.0 — 맞춤 3종(맞춤·채움·블러 배경)', /export const FIT_MODES/.test(veModel)
  && ['fit', 'fill', 'blur'].every((id) => veModel.includes(`id: '${id}'`)));
check('v1.25.0 — 회전 90° 단위 + 미세 회전', /export const ROTATIONS = \[0, 90, 180, 270\]/.test(veModel)
  && /ROTATE_FREE_MIN = -180/.test(veModel) && /ROTATE_FREE_MAX = 180/.test(veModel));
check('v1.25.0 — 색감 기본값 6종', /export const COLOR_DEFAULTS = \{ brightness: 1, contrast: 1, saturation: 1, temperature: 0, sharpen: 0, vignette: 0 \}/.test(veModel));
check('v1.25.0 — 노이즈 제거 3단계', /export const DENOISE_LEVELS/.test(veModel)
  && ['off', 'light', 'strong'].every((id) => veModel.includes(`id: '${id}'`)));
check('v1.25.0 — 음성 변조 5종(원본·헬륨·저음·로봇·에코)', (() => {
  const at = veModel.indexOf('export const VOICE_PRESETS');
  const block = veModel.slice(at, veModel.indexOf('];', at));
  return ['original', 'helium', 'deep', 'robot', 'echo'].every((id) => block.includes(`id: '${id}'`));
})());
check('v1.25.0 — 모자이크 2종·모양 2종', /export const MASK_KINDS/.test(veModel)
  && ['mosaic', 'blur'].every((id) => veModel.includes(`id: '${id}'`))
  && /export const MASK_SHAPES/.test(veModel) && ['rect', 'ellipse'].every((id) => veModel.includes(`id: '${id}'`)));
check('v1.25.0 — 도형 5종·이모지 8종', (() => {
  const at = veModel.indexOf('export const SHAPE_KINDS');
  const block = veModel.slice(at, veModel.indexOf('];', at));
  return ['arrow', 'rect', 'ellipse', 'bubble', 'emoji'].every((id) => block.includes(`id: '${id}'`))
    && /export const SHAPE_EMOJIS/.test(veModel);
})());
check('v1.25.0 — 가운데 스냅 6px·쇼츠 안전영역', /CENTER_SNAP_PIXELS = 6/.test(veModel)
  && /export const SAFE_AREA = \{ top: 0\.13, bottom: 0\.2, right: 0\.15/.test(veModel));
check('v1.25.0 — 무음 → 타임라인 변환·일괄 자르기', /export function mapSilence/.test(veModel)
  && /export function cutSilence/.test(veModel) && /newId\('clip'\)/.test(veModel));
check('v1.25.0 — 역재생 원본 시각 계산', /export function localTimeOf/.test(veModel)
  && /clip\.reverse && clip\.kind !== 'image'/.test(veModel));
check('v1.25.0 — 새 클립 기본값(맞춤·회전·반전·음소거·역재생·색감·오디오)', /export function createClipLook/.test(veModel)
  && ['fit: ', 'rotate: ', 'flipH:', 'flipV:', 'muted:', 'reverse:', 'denoise:', 'voice:'].every((key) => veModel.includes(key)));
check('v1.25.0 — 프로젝트에 모자이크·스티커 저장', /masks: \[\],\n    shapes: \[\]/.test(veModel)
  && /export function createMask/.test(veModel) && /export function createShape/.test(veModel));

// ② 화면 — 미리보기·도구·타임라인
check('v1.25.0 — 도구 탭 7개(모자이크·스티커)', /label: '모자이크'/.test(veModule) && /label: '스티커'/.test(veModule)
  && /state\.tab === 'mask' \? renderMaskTab/.test(veModule) && /state\.tab === 'shape' \? renderShapeTab/.test(veModule));
check('v1.25.0 — 가운데 자석 스냅·보조선', /function snapCenter/.test(veModule) && /CENTER_SNAP_PIXELS/.test(veModule)
  && /function drawGuides/.test(veModule));
check('v1.25.0 — 쇼츠 안전영역 오버레이', /function drawSafeArea/.test(veModule) && /state\.safeArea/.test(veModule)
  && /'aria-label': '쇼츠 안전영역'/.test(veModule));
check('v1.25.0 — 맞춤·회전·반전 미리보기', /const fit = \(clip && clip\.fit\)/.test(veModule)
  && /function drawRotated/.test(veModule) && /context\.filter = `blur\(/.test(veModule));
check('v1.25.0 — 색온도·비네트·선명도 미리보기', /globalCompositeOperation = 'overlay'/.test(veModule)
  && /createRadialGradient/.test(veModule) && /ve-sharpen/.test(veModule));
check('v1.25.0 — Q/W 한 방 컷', /function trimAtPlayhead/.test(veModule)
  && /event\.key === 'q'/.test(veModule) && /event\.key === 'w'/.test(veModule)
  && /trimAtPlayhead\('start'\)/.test(veModule) && /trimAtPlayhead\('end'\)/.test(veModule));
check('v1.25.0 — 원클릭 음소거(버튼·M)', /function toggleMute/.test(veModule) && /event\.key === 'm'/.test(veModule)
  && /'aria-label': '음소거'/.test(veModule));
check('v1.25.0 — 자막 정렬·줄간격', /subtitle\.align/.test(veModule) && /subtitle\.lineHeight/.test(veModule)
  && /'글자 정렬'/.test(veModule) && /'줄간격'/.test(veModule));
check('v1.25.0 — 스틸컷 저장(1080p PNG)', /async function saveStill/.test(veModule)
  && /outputSize\(project\.aspect, 1080\)/.test(veModule) && /'스틸컷 저장'/.test(veModule));
check('v1.25.0 — 부분 모자이크·블러 그리기', /function drawMasks/.test(veModule) && /imageSmoothingEnabled = false/.test(veModule)
  && /context\.ellipse/.test(veModule));
check('v1.25.0 — 도형·말풍선·이모지 그리기', /function paintShape/.test(veModule) && /function shapePng/.test(veModule)
  && /Apple Color Emoji/.test(veModule));
check('v1.25.0 — 프리즈 프레임 삽입', /function insertFreeze/.test(veModule) && /function freezeDialog/.test(veModule)
  && /captureClipFrame/.test(veModule));
check('v1.25.0 — 무음 구간 자동 컷(웹 Web Audio)', /function silenceDialog/.test(veModule) && /async function detectSilence/.test(veModule)
  && /Math\.sqrt\(sum \/ Math\.max\(1, end - offset\)\)/.test(veModule) && /'무음 일괄 자르기'/.test(veModule));
check('v1.25.0 — 모자이크·스티커 타임라인 트랙', /kind === 'mask'/.test(veModule) && /kind === 'shape'/.test(veModule)
  && /'video', 'overlay', 'mask', 'shape', 'subtitle', 'audio'/.test(veModule)
  && /\.ve-mask-block \{/.test(veCss) && /\.ve-shape-block \{/.test(veCss));

// ③ 내보내기 spec — 화면과 ffmpeg 가 같은 값
check('v1.25.0 — spec 맞춤·회전·반전·음소거·역재생', /fit: clip\.fit \|\| 'fit'/.test(veModule)
  && /rotate: Number\(clip\.rotate\)/.test(veModule) && /flipH: !!clip\.flipH/.test(veModule)
  && /muted: !!clip\.muted/.test(veModule) && /reverse: !!clip\.reverse/.test(veModule));
check('v1.25.0 — spec 색감·오디오 효과', /temperature: Number\(\(clip\.color/.test(veModule)
  && /sharpen: Number\(\(clip\.color/.test(veModule) && /vignette: Number\(\(clip\.color/.test(veModule)
  && /denoise: clip\.denoise \|\| 'off'/.test(veModule) && /voice: clip\.voice \|\| 'original'/.test(veModule));
check('v1.25.0 — spec 모자이크·스티커·자막 줄', /masks: \(project\.masks \|\| \[\]\)\.map/.test(veModule)
  && /shapes: \(project\.shapes \|\| \[\]\)\.map/.test(veModule) && /subtitleExportMetrics/.test(veModule)
  && /lines: metrics\.lines/.test(veModule) && /align: subtitle\.align \|\| 'center'/.test(veModule));

// ④ Rust — 필터 그래프(video_graph.rs)
check('v1.25.0 — 그래프 빌더 분리(video_graph.rs, tauri 없음)', exists('mac/src-tauri/src/video_graph.rs')
  && /pub fn build_graph/.test(graphRs) && !/use tauri::/.test(graphRs) && !/AppHandle/.test(graphRs.replace(/\/\/.*$/gm, ''))
  && /mod video_graph;/.test(lib));
check('v1.25.0 — 맞춤/채움/블러 배경 필터', /force_original_aspect_ratio=decrease/.test(graphRs)
  && /force_original_aspect_ratio=increase/.test(graphRs) && /boxblur=\{sigma/.test(graphRs)
  && /overlay=\(W-w\)\/2:\(H-h\)\/2/.test(graphRs));
check('v1.25.0 — 회전·반전 필터', /transpose=1/.test(graphRs) && /transpose=2/.test(graphRs)
  && /rotate=\{angle/.test(graphRs) && /hflip/.test(graphRs) && /vflip/.test(graphRs));
check('v1.25.0 — 음소거·역재생', /if clip\.muted \{ 0\.0 \}/.test(graphRs) && /"reverse"/.test(graphRs)
  && /"areverse"/.test(graphRs));
check('v1.25.0 — 색감·비네트 필터', /eq=brightness=/.test(graphRs) && /colorbalance=rs=/.test(graphRs)
  && /unsharp=5:5:/.test(graphRs) && /vignette=angle=PI\//.test(graphRs));
check('v1.25.0 — 노이즈 제거·음성 변조 필터', /afftdn=nr=24/.test(graphRs) && /afftdn=nr=12/.test(graphRs)
  && /asetrate=48000\*1\.28/.test(graphRs) && /asetrate=48000\*0\.82/.test(graphRs)
  && /tremolo=f=32/.test(graphRs) && /aecho=0\.8:0\.9/.test(graphRs));
check('v1.25.0 — 부분 모자이크·블러(구간 제한)', /crop=\{box_w\}:\{box_h\}:\{box_x\}:\{box_y\}/.test(graphRs)
  && /flags=neighbor/.test(graphRs) && /geq=r='r\(X,Y\)'/.test(graphRs)
  && /enable='between\(t,\{start:\.3\},\{end:\.3\}\)'/.test(graphRs) && /pub struct ExportMask/.test(graphRs));
check('v1.25.0 — 스티커 PNG 오버레이', /pub struct ExportShape/.test(graphRs) && /fn base64_decode/.test(graphRs)
  && /tip-shape-\{stamp\}/.test(graphRs) && /colorchannelmixer=aa=/.test(graphRs));
check('v1.25.0 — 자막 줄마다 drawtext·정렬·줄간격', /fn drawtext_line/.test(graphRs)
  && /"left" => format!\("w\*\{:\.4\}-\{:\.1\}"/.test(graphRs)
  && /"right" => format!\("w\*\{:\.4\}\+\{:\.1\}-text_w"/.test(graphRs)
  && /item\.line_height\.clamp/.test(graphRs) && /tip-subtitle-\{stamp\}-\{index\}-\{line_index\}/.test(graphRs));
check('v1.25.0 — SAR 1:1 고정', /setsar=1,null\[vout\]/.test(graphRs));
check('v1.25.0 — 새 커맨드(video_silence·video_save_png) 등록', [
  'video_silence', 'video_save_png',
].every((name) => appBuildRs.includes(`"${name}"`) && lib.includes(`video::${name}`)
  && capJson.permissions.includes(`allow-${name.replace(/_/g, '-')}`)));
check('v1.25.0 — silencedetect 파싱', /silencedetect=noise=\{noise:\.0\}dB:d=\{minimum:\.2\}/.test(videoRs)
  && /silence_start: /.test(videoRs) && /silence_end: /.test(videoRs));
check('v1.25.0 — 무음 찾기는 화면을 막지 않는다(spawn_blocking)', /pub async fn video_silence/.test(videoRs)
  && /spawn_blocking\(move \|\| run_silence/.test(videoRs));
check('v1.25.0 — 스틸컷 PNG 저장(저장 창·임시 파일)', /fn video_save_png/.test(videoRs)
  && /fn save_png_panel/.test(videoRs) && /fn decode_png/.test(graphRs));

// ⑤ 문서·검사
check('v1.25.0 — README 기능·버전', read('README.md').includes('| v1.25.0 |')
  && read('README.md').includes('무음 구간 자동 컷') && read('README.md').includes('프리즈 프레임')
  && read('README.md').includes('부분 모자이크'));
check('v1.25.0 — settings-e2e 가 새 기능을 본다', /v1\.25\.0 — 모자이크 블록/.test(settingsE2e)
  && /v1\.25\.0 — 스티커 블록/.test(settingsE2e) && /v1\.25\.0 — W 로 뒷부분 자르기/.test(settingsE2e)
  && /v1\.25\.0 — 무음 일괄 자르기/.test(settingsE2e) && /v1\.25\.0 — spec 모자이크·스티커/.test(settingsE2e));
check('v1.25.0 — 필터 그래프 검증 도구', exists('tools/video-graph-test.mjs') && exists('tools/ve-graph-test/Cargo.toml')
  && read('tools/video-graph-test.mjs').includes('video_graph.rs'));

/* --------------------- v1.26.0 — 문서 리더 확장자 대폭 확장 --------------------- */

const docReader = read('modules/doc-reader/module.js');
const DOC_EXTS = ['pdf', 'hwp', 'hwpx', 'xlsx', 'xls', 'xlsm', 'csv', 'tsv', 'ods',
  'docx', 'doc', 'odt', 'rtf', 'epub', 'pptx', 'txt', 'md', 'json', 'yaml', 'yml', 'xml', 'log'];
check('v1.26.0 — 문서 리더가 22개 확장자를 받는다',
  DOC_EXTS.every((extension) => docReader.includes(`'${extension}'`)), DOC_EXTS.join(','));
check('v1.26.0 — 모듈 설명·부제 갱신', /subtitle: 'PDF, HWP, Excel, Word, PPT, EPUB'/.test(docReader)
  && docReader.includes('엑셀·워드·파워포인트'));
check('v1.26.0 — 웹에서는 .doc 을 Mac 앱 안내로', docReader.includes('Mac 앱에서 .doc 열람 가능'));

const DOC_FILES = ['spreadsheet.js', 'docx.js', 'odt.js', 'rtf.js', 'epub.js', 'pptx.js',
  'textdoc.js', 'findbar.js', 'ooxml.js', 'sanitize.js', 'legacy-doc.js'];
DOC_FILES.forEach((file) => {
  check(`v1.26.0 — modules/doc-reader/${file}`, exists(`modules/doc-reader/${file}`)
    && read('sw.js').includes(`'./modules/doc-reader/${file}'`));
});

// 라이브러리는 레포 안에만 — CDN·외부 호출 금지
check('v1.26.0 — SheetJS 로컬 번들(Apache-2.0)', exists('vendor/xlsx/xlsx.mjs') && exists('vendor/xlsx/LICENSE')
  && read('vendor/xlsx/LICENSE').includes('Apache License')
  && read('sw.js').includes("'./vendor/xlsx/xlsx.mjs'"));
check('v1.26.0 — 새 파서가 외부 CDN 을 부르지 않는다',
  [...DOC_FILES, 'module.js'].every((file) => {
    const source = read(`modules/doc-reader/${file}`);
    return !/from\s+['"]https?:/.test(source) && !/fetch\(\s*['"]https?:/.test(source)
      && !/cdn\./.test(source);
  }));
check('v1.26.0 — SheetJS 를 처음 열 때만 불러온다', /await import\('\.\.\/\.\.\/vendor\/xlsx\/xlsx\.mjs'\)/.test(read('modules/doc-reader/spreadsheet.js')));

// 새니타이즈 — script·onerror·javascript: 차단
const sanitizer = read('modules/doc-reader/sanitize.js');
check('v1.26.0 — DOMPurify 새니타이즈', sanitizer.includes('window.DOMPurify')
  && sanitizer.includes("'script'") && sanitizer.includes("'iframe'"));
check('v1.26.0 — 허용 URL 은 blob·상대·https 만', sanitizer.includes('ALLOWED_URI_REGEXP')
  && /blob\|\(\?:\(\?:f\|ht\)tps\?/.test(sanitizer));
check('v1.26.0 — docx·odt·rtf·epub·md·doc 모두 새니타이즈 경유',
  ['docx.js:sanitizeBody', 'odt.js:sanitizeBody', 'rtf.js:sanitizeBody', 'epub.js:sanitizeChapter',
    'textdoc.js:sanitizeBody', 'legacy-doc.js:sanitizeConverted']
    .every((entry) => {
      const [file, fn] = entry.split(':');
      return read(`modules/doc-reader/${file}`).includes(fn);
    }));

// 스프레드시트 — 시트 탭·병합·고정 머리글·쪽 나눔·찾기
const sheet = read('modules/doc-reader/spreadsheet.js');
check('v1.26.0 — 200행씩 나눠 그린다', /ROWS_PER_PAGE = 200/.test(sheet));
check('v1.26.0 — 시트 탭·병합 셀', /dr-sheet-tab/.test(sheet) && /colspan/.test(sheet) && /rowspan/.test(sheet));
check('v1.26.0 — 시트 안 찾기(셀 강조·쪽 이동)', /is-current/.test(sheet) && /goToMatch/.test(sheet)
  && /computeMatches/.test(sheet));
check('v1.26.0 — 열 너비 반영', /'!cols'/.test(sheet) || /!cols/.test(sheet));
check('v1.26.0 — 고정 머리글 CSS', /\.dr-sheet thead th \{[\s\S]{0,120}position: sticky/.test(read('css/app.css')));

// 문서·전자책·프레젠테이션
check('v1.26.0 — docx 제목·목록(스타일 numPr)·표 병합·그림',
  /outlineLvl/.test(read('modules/doc-reader/docx.js')) && /numpr/.test(read('modules/doc-reader/docx.js'))
  && /gridspan/.test(read('modules/doc-reader/docx.js')) && /bllip|blip/i.test(read('modules/doc-reader/docx.js')));
const epub = read('modules/doc-reader/epub.js');
check('v1.26.0 — epub 목차(EPUB3 nav · EPUB2 NCX)', epub.includes('nav[epub') && epub.includes('navpoint'));
check('v1.26.0 — epub 장 이동·그림', /dr-epub-prev/.test(epub) && /dr-epub-next/.test(epub) && /blobUrl/.test(epub));
const pptx = read('modules/doc-reader/pptx.js');
check('v1.26.0 — pptx 슬라이드·표·그림·노트', /sldsz/.test(pptx) && /dr-pptx-table/.test(pptx)
  && /notesSlide/.test(pptx) && /dr-slide-jump/.test(pptx));
check('v1.26.0 — pptx 자리표시자를 마스터까지 물려받는다', /slideMaster/.test(pptx) && /placeholderMap\(layoutDoc, masterMap\)/.test(pptx));

// 텍스트·개발 포맷
const textdoc = read('modules/doc-reader/textdoc.js');
check('v1.26.0 — md 는 marked + 새니타이즈', /from '\.\.\/\.\.\/vendor\/marked\/marked\.esm\.js'/.test(textdoc)
  && /sanitizeBody\(raw\)/.test(textdoc));
check('v1.26.0 — json 트리·유효성·원문 전환', /jsonTree/.test(textdoc) && /올바른 JSON/.test(textdoc)
  && /원문 보기/.test(textdoc));
check('v1.26.0 — 줄 번호 코드 뷰·로그 색', /dr-ln/.test(textdoc) && /is-error/.test(textdoc));
check('v1.26.0 — 찾기 막대(이전/다음·개수)', /dr-find-count/.test(read('modules/doc-reader/findbar.js'))
  && /dr-hit/.test(read('modules/doc-reader/findbar.js')));

// Mac .doc — textutil IPC
check('v1.26.0 — Rust doc.rs(textutil)', exists('mac/src-tauri/src/doc.rs')
  && read('mac/src-tauri/src/doc.rs').includes('/usr/bin/textutil')
  && /"-convert", "html", "-stdout"/.test(read('mac/src-tauri/src/doc.rs')));
check('v1.26.0 — doc 변환 확장자 허용 목록·크기 제한·시간 제한',
  /const ALLOWED: &\[&str\] = &\["doc"/.test(read('mac/src-tauri/src/doc.rs'))
  && /MAX_BYTES: usize = 24 \* 1024 \* 1024/.test(read('mac/src-tauri/src/doc.rs'))
  && /TIMEOUT: Duration = Duration::from_secs\(15\)/.test(read('mac/src-tauri/src/doc.rs')));
check('v1.26.0 — doc_convert_html 등록(build.rs·capabilities·invoke)',
  read('mac/src-tauri/build.rs').includes('"doc_convert_html"')
  && read('mac/src-tauri/capabilities/default.json').includes('"allow-doc-convert-html"')
  && read('mac/src-tauri/src/lib.rs').includes('doc::doc_convert_html')
  && read('mac/src-tauri/src/lib.rs').includes('mod doc;'));

// 샘플·검사 도구
const SAMPLE_FILES = ['sheet-basic.xlsx', 'legacy-excel.xls', 'sheet-macro.xlsm', 'table.csv', 'table.tsv',
  'budget.ods', 'report.docx', 'unsafe.docx', 'notes.odt', 'letter.rtf', 'book.epub', 'deck.pptx',
  'readme.md', 'config.json', 'broken.json', 'settings.yaml', 'feed.xml', 'app.log', 'notes.txt'];
check('v1.26.0 — 실제 샘플 문서 19종', SAMPLE_FILES.every((file) => exists(`samples/doc-reader/${file}`)),
  SAMPLE_FILES.filter((file) => !exists(`samples/doc-reader/${file}`)).join(','));
check('v1.26.0 — 샘플 생성 스크립트', exists('tools/make-doc-samples.py'));
check('v1.26.0 — 문서 리더 E2E 도구', exists('tools/doc-reader-e2e.mjs')
  && read('tools/doc-reader-e2e.mjs').includes("'samples', 'doc-reader'")
  && read('tools/doc-reader-e2e.mjs').includes('390px'));
check('v1.26.0 — settings-e2e 가 문서 리더 구간을 본다', /v1\.26\.0 — 문서 리더가 xlsx 를 연다/.test(read('tools/settings-e2e.mjs')));

// 홈 드롭 추천
const docAppJs = read('js/app.js');
check('v1.26.0 — 끌어다 놓기 확장자 매핑', /xlsx: 'application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet'/.test(appJs)
  && /docx: 'application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document'/.test(docAppJs)
  && /pptx: 'application\/vnd\.openxmlformats-officedocument\.presentationml\.presentation'/.test(docAppJs)
  && /epub: 'application\/epub\+zip'/.test(docAppJs));
check('v1.26.0 — 찾기 검색어에 새 형식', /doc-reader': 'pdf hwp hwpx xlsx/.test(read('js/module-keywords.js')));

// README
check('v1.26.0 — README 기능·버전', read('README.md').includes('| v1.26.0 |')
  && read('README.md').includes('스프레드시트') && read('README.md').includes('EPUB')
  && read('README.md').includes('.pptx'));

/* --------------------- v1.27.1 — 택시 미터기 전체화면·디지털 숫자·GPS 전용 --------------------- */

const fareJs = read('modules/taxi-meter/fare.js');
const geofenceJs = read('modules/taxi-meter/geofence.js');
const panelJs = read('modules/taxi-meter/panel.js');
const taxiJs = read('modules/taxi-meter/module.js');
const taxiCss = read('css/app.css');
const blockOf = (source, start, end) => {
  const from = source.indexOf(start);
  const to = source.indexOf(end);
  return from >= 0 && to > from ? source.slice(from, to) : '';
};
const seoulRules = blockOf(fareJs, "id: 'seoul'", "id: 'incheon'");
const gyeonggiRules = blockOf(fareJs, "id: 'gyeonggi'", "id: 'seoul'");
const yonginRules = blockOf(fareJs, "id: 'yongin'", "id: 'gyeonggi'");
const incheonRules = blockOf(fareJs, "id: 'incheon'", "id: 'busan'");
const busanRules = blockOf(fareJs, "id: 'busan'", 'export const NIGHT_CHOICES');

check('v1.27.1 — registry 에 게임 분류로 등록', /import taxiMeter from '\.\/taxi-meter\/module\.js'/.test(registry)
  && /^\s{2}taxiMeter,$/m.test(registry));
check('v1.27.1 — 모듈 정보(택시 미터기 · game · 1.27.1)', /id: 'taxi-meter'/.test(taxiJs)
  && /name: '택시 미터기'/.test(taxiJs) && /category: 'game'/.test(taxiJs) && /version: '1\.27\.1'/.test(taxiJs));
['module.js', 'fare.js', 'geofence.js', 'panel.js'].forEach((file) => {
  check(`v1.27.1 — sw.js 프리캐시 modules/taxi-meter/${file}`, read('sw.js').includes(`'./modules/taxi-meter/${file}'`));
});

// 지역 요금표
check('v1.27.1 — 서울 기본 1.6km 4,800원 · 131m · 30초', /baseFare: 4800/.test(seoulRules)
  && /baseMeters: 1600/.test(seoulRules) && /stepMeters: 131/.test(seoulRules) && /stepSeconds: 30/.test(seoulRules));
check('v1.27.1 — 서울 심야 3구간(22~23 +20 · 23~02 +40 · 02~04 +20)',
  /\{ from: 22, to: 23, rate: 0\.2 \}/.test(seoulRules) && /\{ from: 23, to: 2, rate: 0\.4 \}/.test(seoulRules)
  && /\{ from: 2, to: 4, rate: 0\.2 \}/.test(seoulRules));
check('v1.27.1 — 서울 시계외 +20% · 복합 상한 +60%', /outOfAreaRate: 0\.2/.test(seoulRules) && /maxSurcharge: 0\.6/.test(seoulRules));
check('v1.27.1 — 경기 표준 1.6km · 131m · 30초 · 심야 30%', /baseMeters: 1600/.test(gyeonggiRules)
  && /stepMeters: 131/.test(gyeonggiRules) && /\{ from: 23, to: 4, rate: 0\.3 \}/.test(gyeonggiRules));
check('v1.27.1 — 경기 가형 1.8km · 104m · 25초', /baseMeters: 1800/.test(yonginRules)
  && /stepMeters: 104/.test(yonginRules) && /stepSeconds: 25/.test(yonginRules));
check('v1.27.1 — 경기 시계외 +20% · 복합 상한 +50%', /outOfAreaRate: 0\.2/.test(yonginRules) && /maxSurcharge: 0\.5/.test(yonginRules)
  && /maxSurcharge: 0\.5/.test(gyeonggiRules));
check('v1.27.1 — 인천 135m · 33초 · 시계외 30%', /stepMeters: 135/.test(incheonRules)
  && /stepSeconds: 33/.test(incheonRules) && /outOfAreaRate: 0\.3/.test(incheonRules));
check('v1.27.1 — 부산 2.0km · 132m · 33초 · 복합 상한 50%', /baseMeters: 2000/.test(busanRules)
  && /stepMeters: 132/.test(busanRules) && /\{ from: 0, to: 2, rate: 0\.3 \}/.test(busanRules) && /maxSurcharge: 0\.5/.test(busanRules));
check('v1.27.1 — 지역 5곳', (fareJs.match(/^    id: '/gm) || []).length === 5);

// 계산
check('v1.27.1 — 100원 단위 · 저속 15.72km/h', /export const UNIT = 100;/.test(fareJs) && /LOW_SPEED_KMH = 15\.72/.test(fareJs));
check('v1.27.1 — 거리·시간 요금을 100원 단위로 센다', /Math\.floor\(overMeters \/ region\.stepMeters\) \* UNIT/.test(fareJs)
  && /Math\.floor\(slowSeconds \/ region\.stepSeconds\) \* UNIT/.test(fareJs));
check('v1.27.1 — 할증은 지역 상한에서 자른다', /Math\.min\(requested, region\.maxSurcharge\)/.test(fareJs)
  && /capped: requested > rate/.test(fareJs));
check('v1.27.1 — 자정을 넘는 심야 구간', /hour >= window\.from \|\| hour < window\.to/.test(fareJs));
check('v1.27.1 — 1/N 정산은 10원 올림', /Math\.ceil\(\(Number\(total\) \|\| 0\) \/ count \/ 10\) \* 10/.test(fareJs));

// 시계 외 자동 감지
check('v1.27.1 — 역지오코딩은 OpenStreetMap(Nominatim) reverse', /REVERSE_ENDPOINT = 'https:\/\/nominatim\.openstreetmap\.org\/reverse'/.test(geofenceJs)
  && /zoom=10/.test(geofenceJs));
check('v1.27.1 — 4초 시간 제한 · 실패는 조용히', /timeoutMs\) > 0 \? Number\(options\.timeoutMs\) : 4000/.test(geofenceJs)
  && !/console\.(log|error|warn)/.test(geofenceJs));
check('v1.27.1 — 500m · 60초마다 확인', /minMoveM = Number\(options\.minMoveM\) > 0 \? Number\(options\.minMoveM\) : 500/.test(geofenceJs)
  && /Number\(options\.minIntervalMs\) >= 0/.test(geofenceJs));
check('v1.27.1 — 세 번 실패하면 수동으로', /this\.failures >= 3/.test(geofenceJs) && /takeManual/.test(geofenceJs));
check('v1.27.1 — 시·군·구 이름 뽑기', /DISTRICT_KEYS = \['city', 'county'/.test(geofenceJs) && /DISTRICT_SUFFIX/.test(geofenceJs));
check('v1.27.1 — 수동 설정이 자동 감지를 이긴다', /if \(!this\.manual\) this\.out = out;/.test(geofenceJs));
check('v1.27.1 — CSP 가 Nominatim 을 허용', read('mac/src-tauri/tauri.conf.json').includes('https://nominatim.openstreetmap.org'));

// 모듈 동작
check('v1.27.1 — 실제 GPS(watchPosition · 현재 위치 재확인)', /navigator\.geolocation\.watchPosition/.test(taxiJs)
  && /navigator\.geolocation\.getCurrentPosition/.test(taxiJs));
check('v1.27.1 — 정지 오차·순간이동 걸러내기', /point\.accuracy > 120/.test(taxiJs) && /implied > 250/.test(taxiJs)
  && /Math\.max\(4, point\.accuracy \* 0\.7\)/.test(taxiJs));
check('v1.27.1 — 화면 꺼짐 방지(Wake Lock) 요청·해제', /navigator\.wakeLock\.request\('screen'\)/.test(taxiJs)
  && /sentinel\.release\(\)/.test(taxiJs) && /visibilitychange/.test(taxiJs));
check('v1.27.1 — GPS 전용(시뮬레이션 모드·슬라이더·프리셋·시 경계 통과 없음)', !/txm-range/.test(taxiJs)
  && !/txm-presets/.test(taxiJs) && !/txm-cross/.test(taxiJs) && !/txm-mode/.test(taxiJs)
  && !/시뮬레이션 주행/.test(taxiJs) && !/data-speed=/.test(taxiJs)
  && !/\.txm-sim\b/.test(taxiCss) && !/\.txm-modes\b/.test(taxiCss));
check('v1.27.1 — 전체화면 단추(전광판 오른쪽 · 나가기로 바뀜)', /id="txm-fs"/.test(taxiJs)
  && /전체화면으로 보기/.test(taxiJs) && /전체화면에서 나가기/.test(taxiJs) && /나가기/.test(taxiJs));
check('v1.27.1 — requestFullscreen 지원 시 네이티브 · 실패해도 오버레이', /typeof target\.requestFullscreen !== 'function'/.test(taxiJs)
  && /target\.requestFullscreen\(\{ navigationUI: 'hide' \}\)/.test(taxiJs) && /classList\.toggle\('txm-fs', on\)/.test(taxiJs)
  && /catch \{ \/\* 오버레이가 대신한다 \*\/ \}/.test(taxiJs));
check('v1.27.1 — Esc·fullscreenchange·나가기로 복귀', /event\.key !== 'Escape'/.test(taxiJs)
  && /addEventListener\('fullscreenchange'/.test(taxiJs) && /function leaveFullscreen\(\)/.test(taxiJs)
  && /document\.exitFullscreen\(\)/.test(taxiJs));
check('v1.27.1 — 전체화면 CSS(고정 오버레이 · 안전 영역 · 하단 단추)', /\.txm\.txm-fs \{[\s\S]{0,200}position: fixed; inset: 0/.test(taxiCss)
  && /env\(safe-area-inset-top\)/.test(taxiCss) && /env\(safe-area-inset-bottom\)/.test(taxiCss)
  && /\.txm\.txm-fs \.txm-actions/.test(taxiCss) && /html\.txm-fs-open/.test(taxiCss));
check('v1.27.1 — 전체화면에서 영수증이 단추를 가리지 않는다', /\.txm\.txm-fs \.txm-receipt \{[\s\S]{0,260}position: absolute/.test(taxiCss)
  && /max-height: calc\(100dvh - 168px/.test(taxiCss));
check('v1.27.1 — 할증 튜너(자동/0/20/30/40 · 시계외 · 통행료 · 추가 요금)', ['data-night="auto"', 'data-night="40"', 'id="txm-out"', 'id="txm-toll"', 'id="txm-extra"']
  .every((token) => taxiJs.includes(token)));
check('v1.27.1 — 조작 4종(빈 차 · 주행 시작 · 일시 정지 · 요금 결제 1/N)', ['id="txm-clear"', 'id="txm-go"', 'id="txm-hold"', 'id="txm-pay"']
  .every((token) => taxiJs.includes(token)) && /요금 결제/.test(taxiJs) && /1\/N/.test(taxiJs));
check('v1.27.1 — 1/N 영수증(1~20명 · 1인당 · 복사)', /Math\.min\(20, Math\.max\(1/.test(taxiJs)
  && /1인당/.test(taxiJs) && /clipboard\.writeText/.test(taxiJs) && /txm-copy/.test(taxiJs));
check('v1.27.1 — 지역 변경은 빈 차에서만', /주행 중에는 지역을 바꿀 수 없어요/.test(taxiJs));
check('v1.27.1 — macOS 에서 막히는 확인창을 쓰지 않는다', !/window\.(confirm|alert|prompt)\(/.test(taxiJs));
check('v1.27.1 — 안내 문구', /실제 영업용 미터기가 아닌 재미·참고용 시뮬레이터예요\./.test(taxiJs));
check('v1.27.1 — 화면 읽기(aria-live · 캔버스 이름)', /aria-live="polite"/.test(taxiJs) && /role="img"/.test(taxiJs));

// 전광판 — 7.5° 기운 7세그먼트와 자릿수 가변 길이
check('v1.27.1 — 7.5° 기운 세그먼트(기울기 상수)', /const SKEW = Math\.tan\(\(7\.5 \* Math\.PI\) \/ 180\)/.test(panelJs));
check('v1.27.1 — 획 비율(두께 0.14h · 폭 0.58h · 안쪽 여백)', /STROKE_RATIO = 0\.14/.test(panelJs)
  && /DIGIT_WIDTH_RATIO = 0\.58/.test(panelJs) && /INNER_GAP_RATIO = 0\.028/.test(panelJs));
check('v1.27.1 — 켜진 획 #FF3B30 + 번짐, 꺼진 획은 아주 흐리게', /fillStyle = '#FF3B30'/.test(panelJs)
  && /shadowColor = 'rgba\(255, 59, 48, 0\.55\)'/.test(panelJs) && /rgba\(255, 59, 48, 0\.065\)/.test(panelJs));
check('v1.27.1 — 자릿수 가변 길이(글자 수로 폭·높이 계산)', /const units = totalWidthUnits\(chars\)/.test(panelJs)
  && /const height = Math\.min\(heightLimit, widthLimit \/ units\)/.test(panelJs)
  && /function totalWidthUnits/.test(panelJs) && /function cellMetrics/.test(panelJs));
check('v1.27.1 — 쉼표는 획으로 그린다', /function commaPolygon/.test(panelJs) && /COMMA_WIDTH_RATIO/.test(panelJs));
check('v1.27.1 — 캔버스 배율·크기 변화 대응', /devicePixelRatio/.test(panelJs) && /new ResizeObserver/.test(taxiJs));
check('v1.27.1 — 도트 말(관절 · 달리기 위상 · 먼지)', /export function createDotHorse/.test(panelJs)
  && /legJoints/.test(panelJs) && /tailStrands/.test(panelJs) && /phase/.test(panelJs));

// 스타일
check('v1.27.1 — 전광판은 두 테마 모두 어두운 판', /\.txm-board \{[\s\S]{0,220}background: var\(--txm-panel\)/.test(taxiCss)
  && /--txm-panel: #0F1114/.test(taxiCss));
check('v1.27.1 — 라이트/다크 토큰', /:root\[data-theme='dark'\] \{[\s\S]{0,200}--txm-hold-bg/.test(taxiCss));
check('v1.27.1 — 44px 조작 영역 · 좁은 화면 대응', /\.txm-switch \{[\s\S]{0,120}height: 44px/.test(taxiCss)
  && /\.txm-fs \{[\s\S]{0,120}min-height: 44px/.test(taxiCss) && /@media \(min-width: 700px\)/.test(taxiCss));

// 문서 · 검사
check('v1.27.1 — README 모듈 표', /^\| 게임 \| 택시 미터기 \|/m.test(read('README.md')));
check('v1.27.1 — README 사용법·버전', read('README.md').includes('### 36) 택시 미터기')
  && read('README.md').includes('| v1.27.1 |') && read('README.md').includes('**전체화면**'));
check('v1.27.1 — settings-e2e 가 택시 미터기를 본다', /v1\.27\.1 — 택시 미터기 화면이 열린다/.test(settingsE2e)
  && /v1\.27\.1 — 전체화면이 화면을 꽉 채운다/.test(settingsE2e));
check('v1.27.1 — 택시 미터기 E2E 도구', exists('tools/taxi-meter-e2e.mjs')
  && read('tools/taxi-meter-e2e.mjs').includes('390px') && read('tools/taxi-meter-e2e.mjs').includes('오프라인')
  && read('tools/taxi-meter-e2e.mjs').includes('__geo.push') && read('tools/taxi-meter-e2e.mjs').includes('requestFullscreen 이 없어도'));

/* --------------- v1.28.0 — 홈 상단 검색·분류 필터·접기/펼치기·상태 저장 --------------- */

const homeViewJs = read('js/home-view.js');
const keywordsJs = read('js/module-keywords.js');

// 상태 저장 — localStorage + 쿠키 양쪽, 1년, SameSite=Lax, 막혀도 계속
check('v1.28.0 — 홈 보기 상태 파일', exists('js/home-view.js'));
check('v1.28.0 — 저장 키 tip.home.v1 · 쿠키 tip_home', /HOME_VIEW_KEY = 'tip\.home\.v1'/.test(homeViewJs)
  && /HOME_VIEW_COOKIE = 'tip_home'/.test(homeViewJs));
check('v1.28.0 — 쿠키 1년 · SameSite=Lax', /HOME_VIEW_COOKIE_MAX_AGE = 60 \* 60 \* 24 \* 365/.test(homeViewJs)
  && /SameSite=Lax/.test(homeViewJs));
check('v1.28.0 — localStorage·쿠키 모두 try/catch', /function writeStorage[\s\S]{0,260}catch/.test(homeViewJs)
  && /function writeCookie[\s\S]{0,400}catch/.test(homeViewJs) && /function readCookie[\s\S]{0,400}catch/.test(homeViewJs));
check('v1.28.0 — 한쪽이 비면 다른 쪽에서 채운다', /if \(parsed\) writeStorage\(normalize\(parsed\)\)/.test(homeViewJs)
  && /writeCookie\(normalize\(parsed\)\)/.test(homeViewJs));
check('v1.28.0 — 저장 값은 필터와 접힌 분류뿐(검색어 저장 없음)', /return \{ filter, collapsed, view \}/.test(homeViewJs)
  && !/homeQuery|query:/.test(homeViewJs));

// 상단 검색
check('v1.28.0 — 홈 검색 입력창', /id: 'home-search'/.test(appJs) && /placeholder: '모듈 검색'/.test(appJs)
  && /'aria-label': '모듈 검색'/.test(appJs));
check('v1.28.0 — 지우기(reason ✕) 단추와 Esc', /class: 'home-search-clear'[\s\S]{0,120}'aria-label': '검색어 지우기'/.test(appJs)
  && /event\.key === 'Escape' && homeQuery/.test(appJs));
check('v1.28.0 — 검색은 이름·부제·설명·키워드·분류', /moduleSearchText[\s\S]{0,200}subtitle[\s\S]{0,120}KEYWORDS/.test(keywordsJs)
  && /scoreModuleQuery/.test(appJs));
check('v1.28.0 — 키워드 표는 검색과 한 곳에서', /import \{ KEYWORDS \} from '\.\/module-keywords\.js'/.test(searchJs)
  && !/const KEYWORDS = \{/.test(searchJs));
check('v1.28.0 — 새 모듈도 키워드에 있다', ['video-editor', 'voice-recorder', 'taxi-meter']
  .every((id) => new RegExp(`'${id}':`).test(keywordsJs)));
check('v1.28.0 — 접힌 분류 안의 모듈도 검색 결과에', /검색 중 — 접힌 분류도 결과에 넣는다/.test(appJs)
  && /homeSection\('search'/.test(appJs));
check('v1.28.0 — 검색 결과 없음 안내와 지우기', /home-empty-text/.test(appJs) && /검색어 지우기/.test(appJs));

// 분류 필터
check('v1.28.0 — 필터 바(전체 + 고정됨 + 보이는 분류 + 개수)', /class: 'home-filters', role: 'group'/.test(appJs)
  && /\{ id: 'all', label: '전체', count: enabled\.length \}/.test(appJs)
  && /\{ id: 'pinned', label: '고정됨', count: pinned\.length \}/.test(appJs)
  && /orderedCategories\(\)\.forEach\(\(\{ id, label \}\) => \{/.test(appJs));
check('v1.28.0 — 선택 상태 aria-pressed · #2E5E4E 강조', /'aria-pressed': String\(homeFilter === tab\.id\)/.test(appJs)
  && /\.home-filter\[aria-pressed='true'\] \{[\s\S]{0,120}border-bottom-color: var\(--accent\)/.test(appCss));
check('v1.28.0 — 분류를 고르면 그 분류만', /else if \(homeFilter !== 'all'\) \{/.test(appJs)
  && /enabled\.filter\(\(\{ mod, state \}\) => categoryOf\(mod\) === category\.id && !state\.pinned\)/.test(appJs));
check('v1.28.0 — 웹에는 Mac 분류 탭이 없다(동적)', /const shownCategories = new Set\(visibleCategories\(\)/.test(appJs)
  && /shownCategories\.has\(categoryOf\(mod\)\)/.test(appJs));
check('v1.28.0 — 필터·검색이 저장된 필터를 따른다', /const savedHomeView = getHomeView\(\)/.test(appJs)
  && /setHomeFilter\(homeFilter\)/.test(appJs));
check('v1.28.0 — 가로 스크롤 · 넘침 없음', /\.home-filters \{[\s\S]{0,200}overflow-x: auto/.test(appCss)
  && /\.home-filters \{[\s\S]{0,200}overscroll-behavior-x: contain/.test(appCss));

// 접기/펼치기
check('v1.28.0 — 제목 줄이 접기 버튼(aria-expanded · aria-controls)', /class: 'section-toggle'/.test(appJs)
  && /'aria-expanded': String\(open\)/.test(appJs) && /'aria-controls': `home-body-\$\{id\}`/.test(appJs));
check('v1.28.0 — 접으면 몸통을 inert 로', /body\.setAttribute\('inert', ''\)/.test(appJs)
  && /body\.removeAttribute\('inert'\)/.test(appJs));
check('v1.28.0 — 부드러운 접힘(grid-template-rows 전환)', /\.home-section-body \{[\s\S]{0,180}grid-template-rows: 1fr[\s\S]{0,120}transition: grid-template-rows/.test(appCss)
  && /\.home-section-body\.is-collapsed \{ grid-template-rows: 0fr; \}/.test(appCss));
check('v1.28.0 — 움직임 줄이기 설정 존중', /@media \(prefers-reduced-motion: reduce\) \{\s*\.home-section-body \{ transition: none; \}/.test(appCss));
check('v1.28.0 — 편집 중에는 펼치고 검색·필터는 내린다', /open: homeEditing \|\| !collapsedSections\.has\(id\)/.test(appJs)
  && /\.home-shell\.is-editing \.home-search,[\s\S]{0,80}\.home-filters \{ display: none; \}/.test(appCss));
check('v1.28.0 — 접힘도 저장된다', /setHomeCollapsed\(\[\.\.\.collapsedSections\]\)/.test(appJs));

// 접근성 · 반응형
check('v1.28.0 — 12px 이상 글자', ![...appCss.slice(appCss.indexOf('v1.28.0 — 홈 상단')).matchAll(/font-size:\s*([\d.]+)px/g)].some((m) => Number(m[1]) < 12));
check('v1.28.0 — 390px 손가락 크기', /@media \(max-width: 640px\) \{[\s\S]{0,320}\.home-filter \{ height: 44px; \}/.test(appCss)
  && /\.home-search-input \{ height: 44px; \}/.test(appCss));
check('v1.28.0 — 라이트/다크 토큰만 사용', /\.home-search-input \{[\s\S]{0,220}background: var\(--card\)/.test(appCss)
  && /\.section-toggle \{[\s\S]{0,400}color: var\(--text\)/.test(appCss));
check('v1.28.0 — 키보드 초점 표시', /\.home-filter:focus-visible \{ outline: 2px solid var\(--accent\)/.test(appCss)
  && /\.section-toggle:focus-visible \{ outline: 2px solid var\(--accent\)/.test(appCss));

// 백업 · 오프라인 · 문서
check('v1.28.0 — 백업에 홈 보기 상태 포함', /'tip\.home\.v1'/.test(read('js/backup.js')));
check('v1.28.0 — sw.js 프리캐시', read('sw.js').includes("'./js/home-view.js'") && read('sw.js').includes("'./js/module-keywords.js'"));
check('v1.28.0 — README 버전·기능', read('README.md').includes('| v1.28.0 |')
  && read('README.md').includes('모듈 검색') && read('README.md').includes('접기'));
check('v1.28.0 — settings-e2e 가 실제로 눌러 본다', /v1\.28\.0 — 검색창과 분류 필터가 홈 위에 있다/.test(settingsE2e)
  && /v1\.28\.0 — 접힌 분류 안의 모듈도 검색에 나온다/.test(settingsE2e)
  && /v1\.28\.0 — 새로고침 뒤 필터·접힘이 남는다/.test(settingsE2e)
  && /v1\.28\.0 — 쿠키와 localStorage 양쪽에 저장/.test(settingsE2e)
  && /v1\.28\.0 — 390px 가로 넘침 없음/.test(settingsE2e));


/* ================================================================
   34. v1.29.0 — 녹음 3모드 · 화자 분리 · 숫자 단축키 · Apple Vision OCR · HEIC
   ================================================================ */

const v129Voice = read('modules/voice-recorder/module.js');
const v129VoiceJs = read('js/voice.js');
const v129Feature = read('js/feature-settings.js');
const v129App = read('js/app.js');
const v129Ocr = read('modules/ocr-reader/module.js');
const v129Img = read('modules/img-converter/module.js');
const v129Native = read('mac/src-tauri/src/native.rs');
const v129Swift = read('mac/src-tauri/native/tip-native.swift');
const v129Build = read('mac/src-tauri/build.rs');
const v129E2e = exists('tools/v129-e2e.mjs') ? read('tools/v129-e2e.mjs') : '';

check('v1.29.0 — 버전', (([major, minor]) => major > 1 || (major === 1 && minor >= 29))(VERSION.split('.').map(Number)), VERSION);

// ① 녹음 3모드 — 화면
MODES_CHECK: {
  check('v1.29.0 — 녹음 모드 3개(일반·대면·화상)', /id: 'normal',/.test(v129Voice) && /id: 'inperson',/.test(v129Voice)
    && /id: 'online',/.test(v129Voice) && /label: '일반 녹음'/.test(v129Voice) && /label: '대면 회의'/.test(v129Voice)
    && /label: '화상 회의'/.test(v129Voice));
  check('v1.29.0 — 모드 탭은 tablist/tab', /class="ic-segment vr-modes" id="vr-modes" role="tablist"/.test(v129Voice)
    && /setAttribute\('role', 'tab'\)/.test(v129Voice) && /aria-selected/.test(v129Voice));
  check('v1.29.0 — 모드는 녹음 중에 바꾸지 않는다', /if \(busy \|\| live\(\)\) return;/.test(v129Voice));
  check('v1.29.0 — 녹음 시작에 모드를 넘긴다', /export async function voiceStart\(mode\)/.test(v129VoiceJs)
    && /invoke\('voice_start', mode \? \{ mode \} : \{\}\)/.test(v129VoiceJs)
    && /export async function voiceToggle\(mode\)/.test(v129VoiceJs));
  check('v1.29.0 — 상태에 mode·partner·notice', /mode: String\(state\.mode \|\| 'normal'\)/.test(v129VoiceJs)
    && /partner: state\.partner \? String\(state\.partner\) : null/.test(v129VoiceJs)
    && /notice: state\.notice \? String\(state\.notice\) : null/.test(v129VoiceJs));
  check('v1.29.0 — 모듈이 voiceStart\(mode\) 로 시작', /return voiceStart\(mode\);/.test(v129Voice));
  check('v1.29.0 — 웹에서는 화자 분리·받아 적기를 Mac 안내', /화자 분리와 받아 적기는 Mac 앱에서 됩니다/.test(v129Voice));
  check('v1.29.0 — 모듈 판올림', /version: '1\.29\.0',/.test(v129Voice) && /version: '1\.29\.0',/.test(v129Ocr)
    && /version: '1\.29\.0',/.test(v129Img));
}

// ② Rust — 모드·시스템 오디오·대화록
check('v1.29.0 — Rust Mode enum', /pub enum Mode \{/.test(voiceRs) && /Mode::InPerson => "inperson"/.test(voiceRs)
  && /Mode::Online => "online"/.test(voiceRs) && /fn parse\(value: &str\) -> Mode/.test(voiceRs));
check('v1.29.0 — 상태에 mode·partner·notice', /mode: voice\.mode\.as_str\(\)\.to_string\(\)/.test(voiceRs)
  && /partner: voice\.system_name\.clone\(\)/.test(voiceRs) && /notice: voice\.notice\.clone\(\)/.test(voiceRs));
check('v1.29.0 — 화상 회의는 마이크를 (나) 로 저장', /base = format!\("\{base\} \(나\)"\);/.test(voiceRs));
check('v1.29.0 — 시스템 오디오는 (상대방).wav', /let file_name = format!\("\{base\} \(상대방\)\.wav"\);/.test(voiceRs));
check('v1.29.0 — 시스템 오디오 도우미를 띄우고 SIGTERM 으로 끝낸다', /crate::native::start_audio\(app, &path\)/.test(voiceRs)
  && /Command::new\("\/bin\/kill"\)/.test(voiceRs) && /arg\("-TERM"\)/.test(voiceRs)
  && /fn stop_system\(app: &AppHandle\)/.test(voiceRs));
check('v1.29.0 — 화면 기록 권한을 먼저 확인', /crate::capture::ensure_screen_access\(\)/.test(voiceRs));
check('v1.29.0 — 저장이 끝나면 회의록 작업을 이어서', /if mode\.meeting\(\) \{\s*\n\s*start_job\(app, name, mode\);/.test(voiceRs));
check('v1.29.0 — 대화록은 녹음 옆에 .json·.txt', /fn transcript_files/.test(voiceRs)
  && /dir\.join\(format!\("\{base\}\.json"\)\)/.test(voiceRs) && /dir\.join\(format!\("\{base\}\.txt"\)\)/.test(voiceRs)
  && /fn transcript_text/.test(voiceRs));
check('v1.29.0 — 녹음을 지우면 대화록·상대방 트랙도 지운다', /if let Ok\(\(json, text\)\) = transcript_files\(&app, &name\)/.test(voiceRs)
  && /let partner = folder\(&app\)\.join\(format!\("\{base\} \(상대방\)\.wav"\)\);/.test(voiceRs));
check('v1.29.0 — 화자 이름은 화면이 기억(localStorage)', /const SPEAKER_KEY = 'tip\.voice\.speakers\.v1'/.test(v129Voice)
  && /function renameSpeaker/.test(v129Voice));

// ③ 화자 분리 — sherpa-onnx (Apache-2.0) 를 받아 100% 로컬로
check('v1.29.0 — sherpa-onnx 내려받기 주소', /sherpa-onnx\/releases\/download\/v2\.0\.3\/sherpa-onnx-v2\.0\.3-osx-universal2-shared-no-tts\.tar\.bz2/.test(voiceRs)
  && /speaker-segmentation-models\/sherpa-onnx-pyannote-segmentation-3-0\.tar\.bz2/.test(voiceRs)
  && /speaker-recongition-models\/3dspeaker_speech_campplus_sv_zh_en_16k-common_advanced\.onnx/.test(voiceRs));
check('v1.29.0 — 내려받은 자산은 크기와 SHA-256 을 함께 본다', /fn check_asset\(path: &Path, size: u64, hash: &str\)/.test(voiceRs)
  && /actual_size != size/.test(voiceRs) && /crate::sha256_file\(path\)\?/.test(voiceRs)
  && (voiceRs.match(/"[0-9a-f]{64}"/g) || []).length >= 3);
check('v1.29.0 — tar.bz2 는 macOS 기본 tar 로 푼다', /Command::new\("\/usr\/bin\/tar"\)/.test(voiceRs)
  && /arg\("-xjf"\)/.test(voiceRs));
check('v1.29.0 — @rpath 라이브러리를 위해 rpath 를 넣고 다시 서명', /install_name_tool/.test(voiceRs)
  && /"-add_rpath", "@executable_path\/lib"/.test(voiceRs) && /fn sign\(path: &Path\)/.test(voiceRs));
check('v1.29.0 — 화자 분리 실행 인자', /--clustering\.num-clusters=\{\}/.test(voiceRs)
  && /--segmentation\.pyannote-model=\{\}/.test(voiceRs) && /--embedding\.model=\{\}/.test(voiceRs)
  && /\.env\("DYLD_LIBRARY_PATH", &lib\)/.test(voiceRs));
check('v1.29.0 — 화자 구간은 "0.00 -- 3.00 speaker_0" 꼴을 읽는다', /split\(" -- "\)/.test(voiceRs)
  && /name\.strip_prefix\("speaker_"\)/.test(voiceRs));
check('v1.29.0 — 화자 1·2… 이름을 붙인다', /format!\("화자 \{\}", labels\.len\(\) \+ 1\)/.test(voiceRs));
check('v1.29.0 — 음성 인식은 영상 편집과 같은 whisper 엔진', /crate::video::whisper_paths\(app\)/.test(voiceRs)
  && /\("-oj"\)/.test(voiceRs) && /"transcription"/.test(voiceRs));
check('v1.29.0 — 16kHz 모노 WAV 는 afconvert', /Command::new\("\/usr\/bin\/afconvert"\)/.test(voiceRs)
  && /"LEI16@16000", "-c", "1"/.test(voiceRs));
check('v1.29.0 — 화상 회의는 나/상대방 두 트랙을 시간순으로', /let me = "나"\.to_string\(\);/.test(voiceRs)
  && /let them = "상대방"\.to_string\(\);/.test(voiceRs) && /fn merge_utterances/.test(voiceRs));

// ④ 명령 등록·단축키
check('v1.29.0 — 회의록 커맨드 4종 등록', ['voice_engine_status', 'voice_engine_download', 'voice_transcribe', 'voice_transcript']
  .every((name) => v129Build.includes(`"${name}"`) && read('mac/src-tauri/capabilities/default.json').includes(`"allow-${name.replace(/_/g, '-')}"`)
    && voiceLib.includes(`${name},`)));
check('v1.29.0 — 네이티브 커맨드 2종 등록', ['ocr_vision', 'img_heic_to_png']
  .every((name) => v129Build.includes(`"${name}"`) && read('mac/src-tauri/capabilities/default.json').includes(`"allow-${name.replace(/_/g, '-')}"`)));
check('v1.29.0 — 모드별 단축키 3개를 설정에', /export const VOICE_INPERSON_KEY = 'voice:meeting-inperson';/.test(v129Feature)
  && /export const VOICE_ONLINE_KEY = 'voice:meeting-online';/.test(v129Feature)
  && /export const VOICE_INPERSON_LETTER = 'M';/.test(v129Feature)
  && /export const VOICE_ONLINE_LETTER = 'O';/.test(v129Feature)
  && /tip\.shortcutMigration\.v1290/.test(v129Feature));
check('v1.29.0 — 세 단축키가 모두 토글', /voice::VOICE_INPERSON_KEY =>/.test(voiceLib)
  && /voice::VOICE_ONLINE_KEY =>/.test(voiceLib)
  && /voice_toggle\(app\.clone\(\), Some\("inperson"\.to_string\(\)\)\)/.test(voiceLib)
  && /voice_toggle\(app\.clone\(\), Some\("online"\.to_string\(\)\)\)/.test(voiceLib));
check('v1.29.0 — 설정 화면에 모드별 단축키·화자 수', /label: '대면 회의 녹음 시작 \/ 중지'/.test(v129Feature)
  && /label: '화상 회의 녹음 시작 \/ 중지'/.test(v129Feature) && /key: 'voice\.speakers'/.test(v129Feature));

// ⑤ 숫자 단축키(0~9 · Numpad0~9)
// v1.34.1 — 입력칸이 '키로 정하기'로 바뀌어, 숫자 키패드는 캡처에서 DigitN 으로 바꾸고 안내 문구도 '키'로.
check('v1.29.0 — 숫자 키패드도 DigitN 으로', v129App.includes("const code = /^Numpad[0-9]$/.test(event.code || '') ? `Digit${event.code.slice(6)}` : (event.code || '');"));
check('v1.29.0 — 검색 단축키도 Numpad→Digit', /if \(\/\^Numpad\[0-9\]\$\/\.test\(code\)\) code = `Digit\$\{code\.slice\(6\)\}`;/.test(v129App));
check('v1.29.0 — 단축키 안내는 영문·숫자', v129App.includes('영문 A~Z 또는 숫자 0~9 키를 누르세요')
  && /영문·숫자 키\(A~Z, 0~9\)/.test(v129App));

// ⑥ Apple Vision OCR — Mac
check('v1.29.0 — Mac 은 Vision 으로 읽는다', /ocr_vision/.test(v129Ocr) && /async function recognizeWithVision\(lang\)/.test(v129Ocr)
  && /languages: lang\.vision/.test(v129Ocr));
check('v1.29.0 — Vision 이 안 되면 Tesseract 로 물러난다', /recognizeWithTesseract/.test(v129Ocr)
  && /Vision 으로 읽지 못해 Tesseract 로 다시 시도합니다/.test(v129Ocr));
check('v1.29.0 — 언어는 Vision 언어 코드로', /vision: \['ko-KR', 'en-US'\]/.test(v129Ocr) && /vision: \['ja-JP'\]/.test(v129Ocr));
check('v1.29.0 — Mac 은 내려받는 것이 없다고 안내', /내려받는 것이 없고, 사진은 기기 밖으로 나가지 않습니다/.test(v129Ocr));
check('v1.29.0 — Swift 도우미가 Vision 을 부른다', /import Vision/.test(v129Swift)
  && /VNRecognizeTextRequest\(\)/.test(v129Swift) && /recognitionLevel = \.accurate/.test(v129Swift)
  && /supportedRecognitionLanguages/.test(v129Swift) && /VNImageRequestHandler\(url: url/.test(v129Swift));
check('v1.29.0 — Rust 는 임시 파일로만 Vision 에 넘긴다', /fn ocr\(app: &AppHandle, bytes: &\[u8\], languages: &\[String\]\)/.test(v129Native)
  && /let _ = fs::remove_dir_all\(&dir\);/.test(v129Native) && /MAX_IMAGE_BYTES/.test(v129Native));

// ⑦ HEIC — Mac 은 sips
check('v1.29.0 — HEIC 는 sips 로 PNG', /fn img_heic_to_png\(data: String\)/.test(v129Native)
  && /Command::new\("\/usr\/bin\/sips"\)/.test(v129Native) && /"format", "png"/.test(v129Native)
  && /b"heic" \| b"heix"/.test(v129Native));
check('v1.29.0 — Mac 이미지 컨버터가 HEIC 를 먼저 sips 로', /async function decodeHEICOnMac\(file\)/.test(v129Img)
  && /invoke\('img_heic_to_png', \{ data: btoa\(text\) \}\)/.test(v129Img));
check('v1.29.0 — 웹에는 Mac 안내', /HEIC 변환은 Mac 앱에서 더 확실합니다/.test(v129Img));

// ⑧ 도우미 빌드·설치
// v1.36.0 — 빌드를 build_swift(source, output, minos) 하나로 모았다. 두 도우미(native·translate)가
// 같은 길로 컴파일되는지 함께 본다(번역 도우미만 macOS 15.0).
check('v1.29.0 — build.rs 가 swiftc 로 컴파일', /xcrun/.test(v129Build) && /swiftc/.test(v129Build)
  && /build_swift\(/.test(v129Build)
  && /build_swift\("native\/tip-native\.swift", "tip-native", "macos11\.0"\)/.test(v129Build));
check('v1.29.0 — macOS 가 아니면 빈 파일로 통과', /if !cfg!\(target_os = "macos"\) \{/.test(v129Build)
  && /cargo:rerun-if-changed=\{source\}/.test(v129Build));
check('v1.29.0 — 도우미는 include_bytes 로 들어가 처음 쓸 때 꺼낸다', /include_bytes!\(concat!\(env!\("OUT_DIR"\), "\/tip-native"\)\)/.test(v129Native)
  && /dir\.join\(name\)/.test(v129Native) && /from_mode\(0o755\)/.test(v129Native));
check('v1.29.0 — Swift 는 ScreenCaptureKit 시스템 오디오', /import ScreenCaptureKit/.test(v129Swift)
  && /config\.capturesAudio = true/.test(v129Swift) && /config\.excludesCurrentProcessAudio = true/.test(v129Swift)
  && /addStreamOutput\(sink, type: \.audio/.test(v129Swift) && /SIGTERM/.test(v129Swift));
check('v1.29.0 — 시스템 오디오는 48kHz 모노 WAV 로', /sampleRate: 48000/.test(v129Swift) && /u16\(1\); u16\(channels\)/.test(v129Swift));

// ⑨ 화면·접근성
check('v1.29.0 — 대화록 CSS(12px 이상·줄바꿈)', /\.vr-lines \{/.test(appCss) && /\.vr-line \{/.test(appCss)
  && /\.vr-speaker \{/.test(appCss) && /\.vr-text \{ color: var\(--text\); overflow-wrap: anywhere; \}/.test(appCss));
check('v1.29.0 — 작은 화면에서 한 줄로', /@media \(max-width: 420px\) \{\s*\.vr-line \{ grid-template-columns: 1fr;/.test(appCss));
check('v1.29.0 — 화자 칩은 --accent-ink 글자', /\.vr-speaker \{[\s\S]{0,200}color: var\(--accent-ink\);/.test(appCss));

// ⑩ 문서·검사
check('v1.29.0 — README 버전·기능', read('README.md').includes('| v1.29.0 |')
  && read('README.md').includes('대면 회의') && read('README.md').includes('화상 회의')
  && read('README.md').includes('화자 분리'));
check('v1.29.0 — 전용 E2E 가 실제로 눌러 본다', /v1\.29\.0 — 모드 탭 세 개/.test(v129E2e)
  && /v1\.29\.0 — 숫자 1 이 Digit1 로 등록/.test(v129E2e) && /v1\.29\.0 — Vision OCR 호출/.test(v129E2e)
  && /v1\.29\.0 — HEIC/.test(v129E2e) && /v1\.29\.0 — 390px/.test(v129E2e));


/* ================================================================
   35. v1.30.0 — 원형 퀵 런처 · 이미지 편집 · 모바일 영상편집 · 설정 2단 · 홈 그리드
   ================================================================ */

const v130RadialHtml = exists('radial.html') ? read('radial.html') : '';
const v130RadialJs = exists('js/radial.js') ? read('js/radial.js') : '';
const v130Editor = exists('modules/image-editor/module.js') ? read('modules/image-editor/module.js') : '';
const v130Registry = read('modules/registry.js');
const v130App = read('js/app.js');
const v130HomeView = read('js/home-view.js');
const v130Store = read('js/store.js');
const v130Backup = read('js/backup.js');
const v130Ve = read('modules/video-editor/module.js');
const v130Index = read('index.html');
const v130E2e = exists('tools/v130-e2e.mjs') ? read('tools/v130-e2e.mjs') : '';
const v130Lib = read('mac/src-tauri/src/lib.rs');
const v130Notch = read('mac/src-tauri/src/notch.rs');
const v130Caps = read('mac/src-tauri/capabilities/default.json');
const v130Sw = read('sw.js');
const v130Css = read('css/app.css');

check('v1.30.0 — 버전', (([major, minor]) => major > 1 || (major === 1 && minor >= 30))(VERSION.split('.').map(Number)), VERSION);

// ① 원형 퀵 런처 — 화면
check('v1.30.0 — 원형 런처 화면 파일', v130RadialHtml.includes('./js/radial.js') && v130RadialJs.length > 1000);
check('v1.30.0 — 8조각·즐겨찾기·시계 방향', /RADIAL_SLOTS/.test(v130RadialJs) && /getRadialFavorites/.test(v130RadialJs)
  && /-90 \+ index \* step/.test(v130RadialJs) && /radial-sector/.test(v130RadialHtml));
check('v1.30.0 — 조각 hover 는 딥그린·가운데 이름', /#2E5E4E/.test(v130RadialHtml) && /is-hot/.test(v130RadialJs)
  && /radial-center-name/.test(v130RadialJs));
check('v1.30.0 — 클릭은 hide_radial → open_tool', /hide_radial/.test(v130RadialJs) && /open_tool/.test(v130RadialJs));
check('v1.30.0 — 원 밖·Esc 로 닫기', /OUTER \+ 14/.test(v130RadialJs) && /event\.key === 'Escape'/.test(v130RadialJs));
check('v1.30.0 — 캐시에 radial 등록', v130Sw.includes("'./radial.html'") && v130Sw.includes("'./js/radial.js'"));

// ② 원형 퀵 런처 — macOS 창
// v1.38.0 — 2단 가지치기가 잘리지 않게 창을 380 → 640 으로 넓혔다(가운데 링은 그대로).
check('v1.30.0 — radial 창은 radial.html·380pt(이후 640 확장)', /WebviewUrl::App\("radial\.html"\.into\(\)\)/.test(v130Lib)
  && /const RADIAL_W: f64 = (380|640)\.0/.test(v130Lib));
check('v1.30.0 — NSPanel(Nonactivating·AllSpaces·FullScreenAuxiliary)', /pub fn pin_radial/.test(v130Notch)
  && /NonactivatingPanel/.test(v130Notch) && /CanJoinAllSpaces/.test(v130Notch) && /FullScreenAuxiliary/.test(v130Notch));
check('v1.30.0 — 절대 닫지 않고 hide 만', /api\.prevent_close\(\)/.test(v130Lib) && /fn hide_radial\(app: AppHandle\)/.test(v130Lib));
check('v1.30.0 — 커서 자리에 클램핑', /NSEvent::mouseLocation/.test(v130Notch) && /fn place_radial_at_cursor/.test(v130Lib)
  && /clamp\(fx \+ 6\.0, fx \+ fw - RADIAL_W - 6\.0\)/.test(v130Lib));
check('v1.30.0 — 커서가 원 밖/다른 앱이면 숨김', /RADIAL_RADIUS \+ 8\.0/.test(v130Lib) && /moved_app/.test(v130Lib));
check('v1.30.0 — 전용 단축키 기본 ⌃⇧Space · 등록·저장', /DEFAULT_RADIAL_SHORTCUT: &str = "Control\+Shift\+Space"/.test(v130Lib)
  && /fn set_radial_shortcut/.test(v130Lib) && /RADIAL_KEY => toggle_radial/.test(v130Lib));
check('v1.30.0 — capabilities 에 radial·hide_radial', v130Caps.includes('"radial"') && v130Caps.includes('"allow-hide-radial"')
  && read('mac/src-tauri/build.rs').includes('"set_radial_shortcut"'));
check('v1.30.0 — 모듈 창은 전체화면 위', /order_front_tool\(&win\)/.test(v130Lib) && /TOOL_WINDOW_LEVEL/.test(v130Notch));

// ③ 이미지 편집
check('v1.30.0 — 이미지 편집 등록(모자이크 카드 없음)', /imageEditor/.test(v130Registry) && !/photoPrivacy,/.test(v130Registry)
  && /id: 'image-editor'/.test(v130Editor) && /version: '1\.3[0-9]\.[0-9]'/.test(v130Editor));
check('v1.30.0 — 편집 탭(자르기·색감·가리기·콜라주·저장)', /자르기<\/button>/.test(v130Editor) && /색감<\/button>/.test(v130Editor)
  && /가리기<\/button>/.test(v130Editor) && /콜라주<\/button>/.test(v130Editor)
  && /저장<\/button>/.test(v130Editor));
check('v1.30.0 — 자르기 비율 1:1·4:5·9:16·16:9·3:4', /id: '1:1'/.test(v130Editor) && /id: '4:5'/.test(v130Editor)
  && /id: '9:16'/.test(v130Editor) && /id: '16:9'/.test(v130Editor) && /id: '3:4'/.test(v130Editor));
check('v1.30.0 — 90° 회전·미세 각도·반전', /rotate\(-90\)/.test(v130Editor) && /rotate\(90\)/.test(v130Editor)
  && /flip\('h'\)/.test(v130Editor) && /flip\('v'\)/.test(v130Editor) && /미세 각도/.test(v130Editor));
check('v1.30.0 — 색감 프리셋·여섯 슬라이더', /const PRESETS = \[/.test(v130Editor) && /rangeOpt\('밝기'/.test(v130Editor)
  && /rangeOpt\('대비'/.test(v130Editor) && /rangeOpt\('채도'/.test(v130Editor) && /rangeOpt\('색온도'/.test(v130Editor)
  && /rangeOpt\('선명도'/.test(v130Editor) && /rangeOpt\('비네트'/.test(v130Editor));
check('v1.30.0 — 모자이크·블러·EXIF 제거', /maskTool: 'mosaic'/.test(v130Editor) && /kind: maskTool/.test(v130Editor)
  && /id: 'mosaic'/.test(v130Editor) && /id: 'blur'/.test(v130Editor)
  && /parseMetadata/.test(v130Editor) && /촬영 정보/.test(v130Editor));
check('v1.30.0 — 콜라주 2·3·4·6·9분할', /label: '2분할'/.test(v130Editor) && /label: '3분할'/.test(v130Editor)
  && /label: '4분할'/.test(v130Editor) && /label: '6분할'/.test(v130Editor) && /label: '9분할'/.test(v130Editor)
  && /collage\.zoom/.test(v130Editor) && /collage\.offset/.test(v130Editor));
check('v1.30.0 — 텍스트·펜·형광펜·도형', /글자 넣기/.test(v130Editor) && /id: 'marker'/.test(v130Editor)
  && /id: 'arrow'/.test(v130Editor) && /id: 'bubble'/.test(v130Editor) && /drawBubble/.test(v130Editor));
check('v1.30.0 — ⌘Z·⌘⇧Z·비교', /event\.key\.toLowerCase\(\) === 'z'/.test(v130Editor) && /redo\(\)/.test(v130Editor)
  && /ie-compare/.test(v130Editor) && /compareBadge/.test(v130Editor));
check('v1.30.0 — 선명도는 언샤프 마스크', /function applySharpen/.test(v130Editor) && /applySharpen\(context, outW, outH, state\.color\.sharpen\)/.test(v130Editor));
check('v1.30.0 — JPEG·PNG·WebP 내보내기', /id: 'jpeg'/.test(v130Editor) && /id: 'webp'/.test(v130Editor)
  && /image\/jpeg/.test(v130Editor) && /quality \/ 100/.test(v130Editor) && /EXPORT_MAX/.test(v130Editor));
check('v1.30.0 — #/photo-privacy 는 가리기 탭으로', /'photo-privacy': \{ id: 'image-editor', intent: \{ tab: 'mask' \} \}/.test(v130App)
  && /tab: 'mask'/.test(v130App));

// ④ 영상 편집 — 0.1초 끊김·스크러버·모바일
check('v1.30.0 — 재생은 video 시계를 따른다', /0\.1초 끊김 수정/.test(v130Ve) && /followed = true/.test(v130Ve)
  && /Math\.abs\(next - state\.playhead\) <= 0\.35/.test(v130Ve) && /drift > 0\.35/.test(v130Ve));
check('v1.30.0 — 스크러버 재생바·시간코드', /ve-scrub-range/.test(v130Ve) && /ve-scrub-time/.test(v130Ve) && /updateScrubber/.test(v130Ve));
check('v1.30.0 — 미리보기를 누르면 재생', /canvas\.addEventListener\('click'/.test(v130Ve) && /ve-tap-icon/.test(v130Ve));
check('v1.30.0 — 모바일 1줄 툴바·하단 시트', /ve-mobile-tools/.test(v130Ve) && /MOBILE_TOOLS/.test(v130Ve)
  && /function openSheet/.test(v130Ve) && /ve-sheet-backdrop/.test(v130Ve));
check('v1.30.0 — 빈 트랙 숨김·타임라인 260px', /track\.classList\.toggle\('is-empty'/.test(v130Ve) && /wa_map/.test('wamap') === false
  && /\.ve-track\.is-empty \{ display: none; \}/.test(v130Css) && /height: 300px; min-height: 260px;/.test(v130Css));

// ⑤ 환경설정 2단·검색
check('v1.30.0 — 설정 탭 4개', /label: '일반'/.test(v130App) && /label: '바로가기'/.test(v130App)
  && /label: '메뉴·노치', mac: true/.test(v130App) && /label: '데이터·백업'/.test(v130App));
check('v1.30.0 — 2단 모달·검색·1줄 카드', /class: 'sheet-pane'/.test(v130App) && /sheet-search-input/.test(v130App)
  && /function applySheetSearch/.test(v130App) && /sheet-search-empty/.test(v130App));
check('v1.30.0 — 원형 런처 설정 8칸·단축키', /function radialLauncherSection/.test(v130App)
  && /function setRadialFavorite/.test(read('js/store.js')) && /set_radial_shortcut/.test(v130App) && /radial-shortcut-change/.test(v130App));

// ⑥ 상단 글자·홈 그리드·분류 순서
check('v1.30.0 — 상단 TOOL-IN-PACK', /<b>TOOL-IN-PACK<\/b>/.test(v130Index) && /max-width: 430px/.test(v130Css));
check('v1.30.0 — 홈 그리드 전환·기억', /getHomeLayout/.test(v130HomeView) && /setHomeLayout/.test(v130HomeView)
  && /home-layout-btn/.test(v130App) && /\.home-sections\.is-grid \.module-list/.test(v130Css));
check('v1.30.0 — 분류 순서 저장·백업', /getCategoryOrder/.test(v130Store) && /setCategoryOrder/.test(v130Store)
  && /function moveCategory/.test(v130App) && /tip\.categoryOrder\.v1/.test(v130Backup));
check('v1.30.0 — 데이터 탭에 백업·초기화', /function dataTab/.test(v130App) && /분류 순서 초기화/.test(v130App));

// ⑦ 파일로 시작하기 버그수정
check('v1.30.0 — drop-overlay 로 감싼다', /const overlay = el\('div', \{ class: 'drop-overlay' \}\)/.test(v130App)
  && /overlay\.append\(panel\)/.test(v130App) && /\.drop-overlay \{/.test(v130Css));
check('v1.30.0 — 메모리로 파일 전달', /window\.__tipHandoff/.test(v130App) && /deliverFilesTo/.test(v130App));
check('v1.30.0 — 닫기·배경·Esc·모듈 선택', /event\.target === overlay\) closeDropChooser/.test(v130App)
  && /event\.key === 'Escape'/.test(v130App) && /handoffFiles\(mod\.id, droppedFiles\)/.test(v130App));

// ⑧ 문서·검사
check('v1.30.0 — README 버전·기능', read('README.md').includes('| v1.30.0 |') && read('README.md').includes('원형 퀵 런처')
  && read('README.md').includes('이미지 편집') && read('README.md').includes('releases/latest'));
check('v1.30.0 — 전용 E2E 가 실제로 눌러 본다', /v1\.30\.0 — 원형 8조각/.test(v130E2e) && /v1\.30\.0 — 조각 클릭이 hide_radial/.test(v130E2e)
  && /v1\.30\.0 — JPEG 로 저장/.test(v130E2e) && /v1\.30\.0 — 미리보기를 누르면 재생/.test(v130E2e)
  && /v1\.30\.0 — 설정 탭 4개/.test(v130E2e) && /v1\.30\.0 — 분류 순서 저장/.test(v130E2e)
  && /v1\.30\.0 — 파일로 시작하기: 배경/.test(v130E2e));
check('v1.30.0 — settings-e2e 도 새 탭으로 돈다', /TAB_ALIAS/.test(settingsE2e) && /menunotch/.test(settingsE2e)
  && /설정 탭 5개\(일반·바로가기·메뉴·노치·데이터·백업·API·오픈소스\)/.test(settingsE2e));

/* ================================================================
   v1.31.0 — 이미지·영상 보강 · 모듈 통합 · 서류 스캔 · PDF 서명 · 공통 UI
   ================================================================ */

const v131Editor = read('modules/image-editor/module.js');
const v131Pixels = read('modules/image-editor/pixels.js');
const v131Ve = read('modules/video-editor/module.js');
const v131Scanner = read('modules/doc-scanner/module.js');
const v131Pdf = read('modules/pdf-tools/module.js');
const v131Text = read('modules/text-tools/module.js');
const v131E2e = read('tools/v131-e2e.mjs');

// ① 이미지 편집 — 0을 falsy 로 덮지 않는 픽셀 보정
check('v1.31.0 — 색감은 픽셀 보정(applyColorData)', /export function applyColorData/.test(v131Pixels)
  && /export function applyColor\(/.test(v131Pixels) && /applyColor\(context, outW, outH, state\.color\)/.test(v131Editor));
check('v1.31.0 — 채도 0 이 R=G=B (luma 한 값)', /const luma = 0\.2126 \* r \+ 0\.7152 \* g \+ 0\.0722 \* b;/.test(v131Pixels)
  && /data\[index\] = r;/.test(v131Pixels));
check('v1.31.0 — 0 을 기본값으로 덮지 않음(num)', /export function num\(value, fallback\)/.test(v131Pixels)
  && /if \(value === null \|\| value === undefined \|\| value === ''\) return fallback;/.test(v131Pixels));
check('v1.31.0 — 캔버스 filter 에 기대지 않음', !/context\.filter = colorFilter\(\)/.test(v131Editor)
  && !/function colorFilter\(/.test(v131Editor));
check('v1.31.0 — iOS 블러도 픽셀 상자 블러', /export function blurRegion/.test(v131Pixels)
  && /blurRegion\(context, area, Math\.max\(1, strength\)\)/.test(v131Editor));
check('v1.31.0 — 두 손가락 핀치·이동', /function startPinch\(/.test(v131Editor) && /function movePinch\(/.test(v131Editor)
  && /pointers\.size === 2/.test(v131Editor) && /Math\.min\(6, pinchStart\.scale/.test(v131Editor));
check('v1.31.0 — 콜라주 칸 핀치', /pinchStart\.cell = \{/.test(v131Editor) && /state\.collage\.zoom\[cell\.index\]/.test(v131Editor));
check('v1.31.0 — 사진 추가·삭제 버튼', /id="ie-add"/.test(v131Editor) && /id="ie-remove"/.test(v131Editor)
  && /function removeCurrentPhoto\(/.test(v131Editor) && /inputMode = 'append'/.test(v131Editor));
check('v1.31.0 — 되돌리기·다시실행 라벨 버튼(아이콘 SVG + 글자)', /icons\.undo\}<\/span> 되돌리기/.test(v131Editor) && /icons\.redo\}<\/span> 다시실행/.test(v131Editor)
  && /undoBtn\.disabled = historyIndex <= 0/.test(v131Editor));

// ② 영상 편집 — + 추가 · GIF · 통합
check('v1.31.0 — 트랙 끝 + 추가 버튼', /ve-track-add/.test(v131Ve) && /title: '영상·이미지 추가'/.test(v131Ve));
check('v1.31.0 — 모바일 첫 탭 + 추가', /\{ id: 'media', label: '\+ 추가' \}/.test(v131Ve)
  && v131Ve.indexOf("{ id: 'media', label: '+ 추가' }") < v131Ve.indexOf("{ id: 'split', label: '분할' }"));
check('v1.31.0 — 모바일 툴바 GIF', /\{ id: 'gif', label: 'GIF' \}/.test(v131Ve));
check('v1.31.0 — 내보내기 형식 동영상·GIF', /GIF \(움짤\)/.test(v131Ve) && /function exportGif\(/.test(v131Ve)
  && /from '\.\.\/\.\.\/vendor\/gifenc\/gifenc\.esm\.js'/.test(v131Ve));
check('v1.31.0 — GIF 최대 300칸', /Math\.min\(300, Math\.max\(1, Math\.round\(total \* frameRate\)\)\)/.test(v131Ve));
check('v1.31.0 — 통합 포워딩 표', /'video-gif': \{ id: 'video-editor'/.test(appJs) && /'video-mosaic': \{ id: 'video-editor'/.test(appJs)
  && /'text-counter': \{ id: 'text-tools'/.test(appJs) && /'text-diff': \{ id: 'text-tools'/.test(appJs));
check('v1.31.0 — 합쳐진 모듈의 켜기/고정을 이어받음', /const LEGACY_MODULE_IDS = \{/.test(store)
  && /'video-editor': \['video-gif', 'video-mosaic'\]/.test(store) && /'text-tools': \['text-counter', 'text-diff'\]/.test(store));
check('v1.31.0 — 합쳐진 모듈의 단축키를 이어받음', /ensureMergedLetters/.test(featureSrc)
  && /'text-tools': \['text-counter', 'text-diff'\]/.test(featureSrc));
check('v1.31.0 — 이어서 하기가 옛 id 도 받음', /ID_ALIASES = \{/.test(continueJs) && /'text-tools': \['text-diff', 'text-counter'\]/.test(continueJs));
check('v1.31.0 — 영상 편집에 모자이크 탭', /id: 'mask', label: '모자이크'/.test(v131Ve) && /function renderMaskTab\(/.test(v131Ve));
check('v1.31.0 — 영상 편집 드롭·드래그', /function addDroppedFiles\(/.test(v131Ve) && /ve-empty-dz/.test(v131Ve));

// ③ 서류 스캔
check('v1.31.0 — 서류 스캔 모듈 등록', /docScanner/.test(registry) && /id: 'doc-scanner'/.test(v131Scanner)
  && /category: 'docs'/.test(v131Scanner));
check('v1.31.0 — 원근 보정(호모그래피)', /function homographyToSource\(/.test(v131Scanner)
  && /function warpQuad\(/.test(v131Scanner) && /function solveLinear\(/.test(v131Scanner));
check('v1.31.0 — 스캔 필터 컬러·흑백·고대비', /label: '흑백'/.test(v131Scanner) && /label: '고대비'/.test(v131Scanner)
  && /function applyScanFilter\(/.test(v131Scanner));
check('v1.31.0 — PDF·JPG 저장', /id="ds-save-pdf"/.test(v131Scanner) && /id="ds-save-jpg"/.test(v131Scanner)
  && /PDFDocument/.test(v131Scanner));
check('v1.31.0 — 꼭짓점 44px 히트·touch-action', /HANDLE_HIT = 22/.test(v131Scanner)
  && /touch-action: none/.test(appCss) && /\.ds-overlay \{/.test(appCss));
check('v1.31.0 — 단계 막대 3단계', /data-step="1"/.test(v131Scanner) && /data-step="2"/.test(v131Scanner) && /data-step="3"/.test(v131Scanner));

// ④ PDF 도구 — 3탭·서명·도장
check('v1.31.0 — PDF 도구 세 탭', /합치기·추출<\/button>/.test(v131Pdf) && /사진→PDF<\/button>/.test(v131Pdf)
  && /서명·도장<\/button>/.test(v131Pdf));
check('v1.31.0 — 서명 캔버스·touch-action none', /id="pt-sign-canvas"/.test(v131Pdf) && /\.pt-draw \{[\s\S]{0,220}touch-action: none/.test(appCss));
check('v1.31.0 — 이름 막도장 원형·사각', /data-shape="circle"/.test(v131Pdf) && /data-shape="square"/.test(v131Pdf)
  && /function drawStamp\(/.test(v131Pdf));
check('v1.31.0 — 서명 PNG 저장·올리기', /id="pt-sign-save"/.test(v131Pdf) && /trimmedDataUrl/.test(v131Pdf)
  && /page\.drawImage\(png, \{ x, y, width: drawW, height: drawH \}\)/.test(v131Pdf));
check('v1.31.0 — 서명 끌기·두 손가락 크기', /markDrag/.test(v131Pdf) && /markPinch/.test(v131Pdf)
  && /id="pt-s-size"/.test(v131Pdf));

// ⑤ 텍스트 도구
check('v1.31.0 — 텍스트 도구 두 탭', /label: '글자 수 세기'/.test(v131Text) && /label: '비교·줄 정리'/.test(v131Text)
  && /id: 'text-tools'/.test(v131Text));
check('v1.31.0 — 글자 수·비교·줄 정리 기능 유지', /withoutSpace/.test(v131Text) && /Math\.ceil\(all\.length \/ 200\)/.test(v131Text)
  && /function diffLines\(/.test(v131Text) && /id="td-dup"/.test(v131Text));
check('v1.31.0 — 모바일 두 칸 카드', /\.tt-grid \{[\s\S]{0,120}repeat\(2, minmax\(0, 1fr\)\)/.test(appCss)
  && /\.tip-tab \{[\s\S]{0,200}height: 36px/.test(appCss));

// ⑥ 공통 UI
check('v1.31.0 — 점선 드롭존 여섯 모듈', ['doc-reader/module.js', 'image-editor/module.js', 'img-converter/module.js',
  'pdf-tools/module.js', 'doc-scanner/module.js', 'video-editor/module.js']
  .every((file) => /dz dr-empty|ve-empty-dz/.test(read(`modules/${file}`)))
  && (read('modules/doc-reader/module.js').match(/파일을 끌어다 놓거나 눌러서 고르세요/g) || []).length >= 1);
check('v1.31.0 — 웹에서는 이 기기 안에만', /const WHERE = IS_MAC \? '이 Mac' : '이 기기';/.test(read('modules/voice-recorder/module.js')));
check('v1.31.0 — 웹 타이머는 ⌥Space·노치 안내를 감춤', /const IS_MAC = !!\(window\.__TAURI__ && window\.__TAURI__\.core\);/.test(read('modules/timer/module.js'))
  && /\$\{IS_MAC\s*\? '[^']*⌥Space/.test(read('modules/timer/module.js')));
check('v1.31.0 — 본문 폭 두 단계·헤더 고정', /\.screen-bar \{[\s\S]{0,120}max-width: 1080px/.test(appCss)
  && /\.module-screen\.is-form \{ max-width: 760px; \}/.test(appCss)
  && /\.module-screen\.is-studio \{ max-width: 1280px; \}/.test(appCss)
  && /is-\$\{mod\.width === 'form'/.test(appJs));
check('v1.31.0 — 홈 숫자 기준 통일(고정됨 탭)', /id: 'pinned', label: '고정됨'/.test(appJs)
  && /categoryOf\(mod\) === id && !pinnedIds\.has\(mod\.id\)/.test(appJs)
  && /FILTERS = \['all', 'pinned'/.test(read('js/home-view.js')));

// ⑦ 문서·검사·버전
check('v1.31.0 — README 버전·기능', read('README.md').includes('| v1.31.0 |')
  && read('README.md').includes('서류 스캔') && read('README.md').includes('서명 · 도장')
  && read('README.md').includes('텍스트 도구') && read('README.md').includes('GIF'));
check('v1.31.0 — sw.js 프리캐시(통합·신규)', ['doc-scanner', 'text-tools', 'video-editor', 'pdf-tools', 'image-editor']
  .every((id) => read('sw.js').includes(`'./modules/${id}/module.js'`))
  && read('sw.js').includes("'./modules/image-editor/pixels.js'")
  && !read('sw.js').includes('video-gif') && !read('sw.js').includes('text-counter'));
check('v1.31.0 — 전용 E2E 가 실제로 눌러 본다', /v1\.31\.0 — 채도 0 이면 모든 픽셀 R=G=B/.test(v131E2e)
  && /v1\.31\.0 — GIF 파일이 만들어짐/.test(v131E2e) && /v1\.31\.0 — 서명이 들어간 PDF 저장/.test(v131E2e)
  && /v1\.31\.0 — 꼭짓점을 끌면 펴진 판이 바뀜/.test(v131E2e) && /v1\.31\.0 — 홈 탭 숫자 = 섹션 숫자/.test(v131E2e));
check('v1.31.0 — 390px 넘침 검사', /390px 모든 화면 가로 넘침 0/.test(v131E2e));

/* ================================================================
   v1.32.0 — 인스타형 이미지 편집 · 포토 스티커 · 오프라인 글꼴 8종 · iOS PWA 줌 방지
   ================================================================ */

const v132Editor = read('modules/image-editor/module.js');
const v132Css = read('css/app.css');
const v132App = read('js/app.js');
const v132E2e = read('tools/v132-e2e.mjs');

check('v1.32.0 — 이미지 편집 버전·탭 10개', /version: '1\.32\.0'/.test(v132Editor)
  && ['crop', 'frame', 'color', 'mask', 'collage', 'photo', 'text', 'draw', 'sticker', 'save']
    .every((tab) => v132Editor.includes(`data-tab="${tab}"`)));
check('v1.32.0 — 축소 여백 20~600% · 회전 -180~180 · 자유 이동', /rangeOpt\('사진 크기', 20, 600/.test(v132Editor)
  && /rangeOpt\('회전', -180, 180/.test(v132Editor) && /kind: 'frame'/.test(v132Editor));
check('v1.32.0 — 여백 배경 5종', ['blur', 'white', 'black', 'gradient', 'solid']
  .every((id) => new RegExp(`id: '${id}'`).test(v132Editor)) && /function drawBackground\(/.test(v132Editor));
check('v1.32.0 — 모서리 둥글기·테두리', /rangeOpt\('모서리', 0, 160/.test(v132Editor) && /rangeOpt\('테두리', 0, 40/.test(v132Editor));
check('v1.32.0 — 가운데 수평·수직 점선 자석 스냅', /function drawGuides\(/.test(v132Editor)
  && /guides\.v = snapX/.test(v132Editor) && /function snapFrame\(/.test(v132Editor));
check('v1.32.0 — 포토 스티커 5종 순환(사각→둥근→원→하트→별)', /PHOTO_SHAPE_ORDER = PHOTO_SHAPES\.map/.test(v132Editor)
  && /function cyclePhotoShape\(/.test(v132Editor) && /function drawPhotoSticker\(/.test(v132Editor)
  && /'heart'/.test(v132Editor) && /'star'/.test(v132Editor));
check('v1.32.0 — 도형 안 사진 확대·이동·테두리', /rangeOpt\('사진 확대', 100, 400/.test(v132Editor)
  && /rangeOpt\('사진 가로', -50, 50/.test(v132Editor) && /sticker\.border/.test(v132Editor));
check('v1.32.0 — 글꼴 8종(오프라인 woff2 동봉)', ['TipSans', 'TipMyeongjo', 'TipBlack', 'TipRound', 'TipBrush', 'TipPixel', 'TipMono', 'TipGowun']
  .every((family) => new RegExp(`font-family: '${family}'`).test(v132Css))
  && ['TipMyeongjo', 'TipBlack', 'TipRound', 'TipBrush', 'TipPixel', 'TipMono', 'TipGowun']
    .every((name) => exists(`vendor/fonts/${name}.woff2`)));
check('v1.32.0 — 글자 효과 4종·배경 띠 3종', ['outline', 'shadow', 'neon', 'marker']
  .every((id) => new RegExp(`id: '${id}'`).test(v132Editor)) && ['none', 'solid', 'soft'].every((id) => new RegExp(`id: '${id}'`).test(v132Editor))
  && /function drawText\(context, text, outW\)/.test(v132Editor));
check('v1.32.0 — 글자 자간·정렬·두 손가락 크기/회전', /function measureLine\(context, line, spacing\)/.test(v132Editor)
  && /target\.kind === 'text'/.test(v132Editor) && /rangeOpt\('자간', -5, 30/.test(v132Editor));
check('v1.32.0 — 그리기 탭은 펜·형광펜·지우개만', /function drawOptions\(/.test(v132Editor)
  && /id: 'eraser'/.test(v132Editor) && !/drawOptions[\s\S]{0,600}STICKER_SHAPES/.test(v132Editor));
check('v1.32.0 — 스티커 탭 도형 4종·위치/날짜·이모지', ['rect', 'circle', 'arrow', 'bubble'].every((id) => new RegExp(`id: '${id}'`).test(v132Editor))
  && v132Editor.includes('📍 위치') && v132Editor.includes('📅 날짜') && /const EMOJIS = \[/.test(v132Editor));
check('v1.32.0 — iOS PWA 입력 16px·touch-action·확대 제스처 차단', /\.app-body input,[\s\S]{0,120}font-size: 16px/.test(v132Css)
  && /touch-action: manipulation;/.test(v132Css) && /gesturestart/.test(v132App) && /gesturestart/.test(v132Editor) === false);
check('v1.32.0 — sw.js 글꼴 7종 프리캐시', ['TipMyeongjo', 'TipBlack', 'TipRound', 'TipBrush', 'TipPixel', 'TipMono', 'TipGowun']
  .every((name) => read('sw.js').includes(`./vendor/fonts/${name}.woff2`)) && read('sw.js').includes(`tip-v${VERSION}`));
check('v1.32.0 — README 버전·기능', read('README.md').includes('| v1.32.0 |') && read('README.md').includes('포토 스티커')
  && read('README.md').includes('여백') && read('README.md').includes('오프라인 글꼴'));
check('v1.32.0 — 전용 E2E 가 실제로 눌러 본다', /v1\.32\.0 — 20% 축소 \+ 화이트 배경이면 귀퉁이가 흰색/.test(v132E2e)
  && /v1\.32\.0 — 누를 때마다 사각→둥근사각→원형→하트→별 순환/.test(v132E2e)
  && /v1\.32\.0 — 글자 효과 4종이 서로 다른 픽셀/.test(v132E2e)
  && /v1\.32\.0 — 그리기 탭은 펜·형광펜·지우개만/.test(v132E2e)
  && /v1\.32\.0 — 390px 모든 input·select·textarea 16px 이상/.test(v132E2e)
  && /v1\.32\.0 — 390px 모든 탭 가로 넘침 0/.test(v132E2e));

/* ================================================================
   v1.33.0 — Rectangle 식 창 분할 23가지 · 전용 단축키 · 메뉴 막대 아이콘 7종
   ================================================================ */

const v133Snap = read('modules/window-snap/module.js');
const v133Actions = read('js/snap-actions.js');
const v133Settings = read('js/feature-settings.js');
const v133Menubar = read('js/menubar.js');
const v133App = read('js/app.js');
const v133Geom = read('mac/src-tauri/src/snapgeom.rs');
const v133Capture = read('mac/src-tauri/src/capture.rs');
const v133MenubarRs = read('mac/src-tauri/src/menubar.rs');
const v133E2e = read('tools/v133-e2e.mjs');
const v133Css = read('css/app.css');

check('v1.33.0 — 창 분할 모듈 버전·이름', /version: '1\.33\.0'/.test(v133Snap) && v133Snap.includes('Rectangle'));
const v133ActionRows = (v133Actions.slice(v133Actions.indexOf('export const SNAP_ACTIONS'), v133Actions.indexOf('export function snapAction'))
  .match(/\{ id: '[a-z-]+', label:/g) || []).length;
check('v1.33.0 — 배치 23종 표(snap-actions)', v133ActionRows === 23, String(v133ActionRows));
check('v1.33.0 — 8묶음(2분할·3분할·2:1·1:2·모서리·최대가운데·모니터·크기)',
  ['halves', 'thirds', 'two-one', 'one-two', 'corners', 'size', 'monitor', 'tune'].every((id) => v133Actions.includes(`id: '${id}'`)));
check('v1.33.0 — 기본 키(Q·W·E·A·S·Z·X·R·T·F·G·⏎·C·V·D·B·=·-·⌫)',
  ["code: 'KeyQ'", "code: 'KeyW'", "code: 'KeyE'", "code: 'KeyA'", "code: 'KeyS'", "code: 'KeyZ'", "code: 'KeyX'",
    "code: 'KeyR'", "code: 'KeyT'", "code: 'KeyF'", "code: 'KeyG'", "code: 'Enter'", "code: 'KeyC'", "code: 'KeyV'",
    "code: 'KeyD'", "code: 'KeyB'", "code: 'Equal'", "code: 'Minus'", "code: 'Backspace'"].every((code) => v133Actions.includes(code)));
check('v1.33.0 — 모듈 화면이 23장 카드와 단축키를 그린다', v133Snap.includes('SNAP_ACTIONS.map(card') || v133Snap.includes('.map(card)')
  ? v133Snap.includes('snap-card') && v133Snap.includes('snapShortcutLabel') && v133Snap.includes('snap_active_window')
  : false);
check('v1.33.0 — Rust 좌표는 순수 함수(snapgeom) + 단위 시험', v133Geom.includes('pub fn layout_frame') && v133Geom.includes('mod tests')
  && v133Geom.includes('#[test]') && v133Geom.includes('thirds_tile_the_area_without_gap')
  && v133Geom.includes('corners_are_quarters') && v133Geom.includes('monitor_move_keeps_the_ratio'));
check('v1.33.0 — 좌표 경계를 한 번만 반올림(틈·겹침 0)', v133Geom.includes('pub fn edges') && v133Geom.includes('round()')
  && v133Geom.includes('pub struct Edges'));
check('v1.33.0 — 가운데 75% · 10% 미세 조절 · 화면 비율 모니터 이동',
  /CENTER_RATIO: f64 = 0\.75/.test(v133Geom) && /STEP_RATIO: f64 = 0\.10/.test(v133Geom) && v133Geom.includes('pub fn move_between'));
check('v1.33.0 — 화면마다 visibleFrame(메뉴 막대·Dock 제외)', v133Capture.includes('fn screen_areas')
  && v133Capture.includes('visibleFrame()') && v133Capture.includes('primary_height'));
check('v1.33.0 — 되돌리기는 창마다 한 칸 기록(SNAP_HISTORY)', v133Capture.includes('SNAP_HISTORY')
  && v133Capture.includes('fn snap_history_put') && v133Capture.includes('"restore"'));
check('v1.33.0 — 모니터 이동·되돌리기·23배치를 snap 이 처리', v133Capture.includes('"next-monitor" | "prev-monitor"')
  && v133Capture.includes('snapgeom::layout_frame') && v133Capture.includes('snapgeom::neighbor_screen'));
check('v1.33.0 — 메뉴 막대 아이콘 7종 정의', (v133MenubarRs.match(/\("(window-snap|calendar|clipboard-history|snippets|timer|voice-recorder|shelf)",/g) || []).length === 7);
check('v1.33.0 — 아이콘을 누르면 바로 드롭다운(새 창 없음)', v133MenubarRs.includes('show_menu_on_left_click(true)'));
check('v1.33.0 — 재시작 없이 만들고 없앤다', v133MenubarRs.includes('remove_tray_by_id') && v133MenubarRs.includes('TrayIconBuilder::with_id'));
check('v1.33.0 — 타이머 남은 시간·REC 를 아이콘 옆에', v133MenubarRs.includes('pub fn clock_text') && v133MenubarRs.includes('"timer"')
  && v133MenubarRs.includes('"REC"') && v133MenubarRs.includes('fn refresh_titles'));
check('v1.33.0 — 아이콘·메뉴 처리에서 앱을 끝내지 않는다', !/app\.exit\(/.test(v133MenubarRs));
check('v1.33.0 — 메뉴 항목은 화면이 정하고 Rust 는 그린다(menubar_sync)',
  v133MenubarRs.includes('pub fn menubar_sync') && v133MenubarRs.includes('pub struct Entry') && v133MenubarRs.includes('pub struct MenuSpec'));
check('v1.33.0 — 템플릿 아이콘 7장 동봉', ['snap', 'calendar', 'clipboard', 'snippets', 'timer', 'voice', 'shelf']
  .every((name) => exists(`mac/src-tauri/icons/menubar/${name}.png`))
  && v133MenubarRs.includes('include_bytes!("../icons/menubar/snap.png")'));
check('v1.33.0 — 메뉴 막대에 켤 7종 설정 저장', v133Menubar.includes("tip.menubarIcons.v1") && v133Menubar.includes('MENUBAR_MODULES')
  && v133App.includes('menubarIconsSection') && v133App.includes('startMenubar('));
check('v1.33.0 — 메뉴 항목으로 복사·타이머·녹음이 실제로 동작', v133Menubar.includes("'tip://menubar'")
  && v133Menubar.includes('clipboard_copy') && v133Menubar.includes('startTimer') && v133Menubar.includes('voice_toggle'));
const v133PrefixBlock = v133Settings.slice(v133Settings.indexOf('export const SNAP_PREFIXES'), v133Settings.indexOf('export const DEFAULT_SNAP_PREFIX'));
const v133PrefixRows = (v133PrefixBlock.match(/short: '/g) || []).length;
check('v1.33.0 — 창 분할 전용 조합 5가지(⌃⌥ 기본)', v133PrefixRows === 5
  && v133PrefixBlock.includes("short: '⌃⌥'") && v133Settings.includes("DEFAULT_SNAP_PREFIX = 'Control+Alt'"),
  String(v133PrefixRows));
check('v1.33.0 — 동작마다 키 지정·해제·기본값 복원', v133Settings.includes('export function setSnapKey')
  && v133Settings.includes('export function clearSnapKey') && v133Settings.includes('export function resetSnapShortcuts'));
check('v1.33.0 — 겹치는 키는 등록하지 않는다', v133Settings.includes('export function snapOwner')
  && v133Settings.includes("reason: 'duplicate'"));
check('v1.33.0 — 창 분할 단축키가 모듈 단축키와 분리 저장', v133Settings.includes("const SNAP_KEY = 'tip.snapShortcuts.v1'")
  && v133Settings.includes('globalShortcutEntries') && v133Settings.includes('snapShortcutEntries'));
check('v1.33.0 — 예전 snap:* 직접 조합을 새 저장소로 옮긴다', v133Settings.includes('ensureSnapShortcuts')
  && v133Settings.includes("tip.shortcutMigration.v1330"));
check('v1.33.0 — 설정 화면에 창 분할 표·메뉴 막대 8종', v133App.includes('function snapShortcutSection')
  && v133App.includes('snap-set-row') && v133App.includes('모듈 아이콘 8종') && v133App.includes('menubar-row'));
check('v1.33.0 — 설정에서 키를 누르면 그 키로 바뀐다', v133App.includes('function patchSnapRow') && v133App.includes('setSnapKey(action.id, event.code)'));
check('v1.33.0 — 임시 보관함 목록이 메뉴 막대에 보인다', read('js/shelf-store.js').includes("SHELF_SUMMARY_KEY = 'tip.shelf.summary.v1'")
  && read('js/shelf-store.js').includes("SHELF_CHANGED = 'tip://shelf-changed'")
  && read('js/notch.js').includes('publishShelfSummary'));
check('v1.33.0 — 카드 그리드 CSS', v133Css.includes('.snap-board-row') && v133Css.includes('.snap-mini-part') && v133Css.includes('.snap-set-key'));
check('v1.33.0 — README 버전·기능', read('README.md').includes('| v1.33.0 |') && read('README.md').includes('Rectangle')
  && read('README.md').includes('메뉴 막대'));
check('v1.33.0 — 전용 E2E 가 실제로 눌러 본다',
  v133E2e.includes('v1.33.0 — 배치 카드 23장이 모두 있고 빠진 것·중복이 없음')
  && v133E2e.includes('v1.33.0 — 카드 23장을 누르면 23가지 배치가 그대로 전달')
  && v133E2e.includes('v1.33.0 — 겹치는 키는 저장되지 않음')
  && v133E2e.includes('v1.33.0 — 8종을 모두 켜면 icons 8개')
  && v133E2e.includes('v1.33.0 — 390px 창 분할 화면 가로 넘침 0'));

/* ================================================================
   v1.33.1 — 전수 버그 헌팅 8건 일괄 수정
   ================================================================ */

const v1331Scanner = read('modules/doc-scanner/module.js');
const v1331Menubar = read('js/menubar.js');
const v1331Capture = read('mac/src-tauri/src/capture.rs');
const v1331Compress = read('modules/file-compress/module.js');
const v1331Backup = read('js/backup.js');
const v1331DateCalc = read('modules/date-calc/module.js');
const v1331Editor = read('modules/video-editor/module.js');
const v1331Sw = read('sw.js');
const v1331Css = read('css/app.css');
const v1331App = read('js/app.js');
const v1331E2e = read('tools/v1331-e2e.mjs');

check('v1.33.1 — 서류 스캔 PDF 가 A4(595.28×841.89pt)에 앉힌다',
  v1331Scanner.includes('const A4 = [595.28, 841.89]')
  && /const size = image\.height >= image\.width \? A4 : \[A4\[1\], A4\[0\]\]/.test(v1331Scanner)
  && /doc\.addPage\(size\)/.test(v1331Scanner)
  && !/doc\.addPage\(\[width, height\]\)/.test(v1331Scanner));
check('v1.33.1 — 서류 스캔 저장 안내에 A4 표시', v1331Scanner.includes('A4 ${built}페이지') || v1331Scanner.includes('A4 ${pages.filter(Boolean).length}페이지'));
check('v1.33.1 — 파일 압축이 형식을 가려 맞는 탭으로 보낸다',
  v1331Compress.includes('function isPdfFile') && v1331Compress.includes('function isZipFile')
  && /if \(pdfs\.length\) \{\s*if \(tab !== 'pdf'\) setTab\('pdf'\)/.test(v1331Compress)
  && /if \(images\.length\) \{\s*if \(tab !== 'image'\) setTab\('image'\)/.test(v1331Compress));
check('v1.33.1 — 지원하지 않는 형식은 이유를 알리고 담지 않는다',
  v1331Compress.includes('파일 압축은 이미지·PDF·ZIP만 다룹니다')
  && v1331Compress.includes('이미지가 아니라 넣지 않았습니다'));
check('v1.33.1 — 거짓 성공 토스트를 모듈 경고가 막는다',
  v1331App.includes('let deliverGuard = null') && v1331App.includes('if (guard.warned) return;')
  && v1331App.includes('if (deliverGuard) deliverGuard.warned = true;'));
const v1331BackupKeys = v1331Backup.slice(v1331Backup.indexOf('export const BACKUP_KEYS'), v1331Backup.indexOf('const MAX_CLIPBOARD_BYTES'));
check('v1.33.1 — 백업에 메뉴 막대 아이콘·창 분할 단축키 2종 포함',
  v1331BackupKeys.includes("'tip.menubarIcons.v1'") && v1331BackupKeys.includes("'tip.snapShortcuts.v1'"));
check('v1.33.1 — 메뉴 막대 녹음 ✓ 가 status 필드를 읽는다',
  !/\.phase\b/.test(v1331Menubar) && (v1331Menubar.match(/state\.status|\.status &&/g) || []).length >= 2
  && v1331Menubar.includes("const status = payload && payload.status"));
check('v1.33.1 — 서류 스캔 PDF 페이지 크기 설명이 코드에 남음',
  /A4 의 1\.8배/.test(v1331Scanner));
check('v1.33.1 — 영상 편집 하단 바가 스크롤 영역과 내보내기 슬롯으로 분리',
  v1331Editor.includes('ve-mobile-scroll') && v1331Editor.includes('mobileTools.prepend(mobileToolScroll)')
  && /if \(id === 'export'\) mobileTools\.append\(button\)/.test(v1331Editor));
const v1331ExportRule = (v1331Css.match(/\.ve-mobile-btn\[data-mobile-tool="export"\]\s*\{[^}]*\}/) || [''])[0];
check('v1.33.1 — 내보내기 규칙에서 sticky 제거', !/position:\s*sticky/.test(v1331ExportRule) && /flex:\s*none/.test(v1331ExportRule));
check('v1.33.1 — 도구 스크롤 영역 CSS', /\.ve-mobile-scroll\s*\{[^}]*overflow-x:\s*auto/.test(v1331Css)
  && /\.ve-mobile-tools\s*\{[^}]*overflow:\s*hidden/.test(v1331Css));
check('v1.33.1 — 날짜 계산기 D-day 부호별 라벨',
  v1331DateCalc.includes("const spanLabel = delta > 0 ? '남은 날' : (delta < 0 ? '지난 날' : 'D-day')")
  && v1331DateCalc.includes('[spanLabel, spanValue]') && !/\['지난 날', `\$\{Math\.abs\(delta\)/.test(v1331DateCalc));
check('v1.33.1 — 오프라인 주소 창 스크립트 프리캐시', v1331Sw.includes("'./js/address-frame.js'")
  && v1331Sw.includes(`const CACHE_VERSION = 'tip-v${VERSION}'`) && v1331Sw.includes('./js/address-frame.js'));
check('v1.33.1 — 죽은 tip://capture-ready 이벤트 제거', !v1331Capture.includes('emit("tip://capture-ready"')
  && /pub fn capture_for_shortcut\(_app: &AppHandle\)/.test(v1331Capture));
check('v1.33.1 — README 버전·기능', read('README.md').includes('| v1.33.1 |')
  && read('README.md').includes('A4') && read('README.md').includes('남은 날'));
check('v1.33.1 — 전용 E2E 가 실제로 재는지', exists('tools/v1331-e2e.mjs')
  && v1331E2e.includes('v1.33.1 — 서류 스캔: 가로 사진은 가로 A4(841.89×595.28)')
  && v1331E2e.includes('v1.33.1 — 파일로 시작하기 PDF: PDF 탭으로 전환')
  && v1331E2e.includes('v1.33.1 — 백업 파일 settings 에 두 키가 들어감')
  && v1331E2e.includes('v1.33.1 — status: recording 이벤트로 ✓ 표시')
  && v1331E2e.includes('v1.33.1 — 390px: 끝까지 스크롤해도 겹침 0')
  && v1331E2e.includes('v1.33.1 — 날짜 계산기: 미래는 남은 날 10일')
  && v1331E2e.includes('v1.33.1 — 오프라인에서 주소 창 스크립트 fetch 200'));

/* ------------------------ v1.33.2 — 웹 설정 탭 ------------------------ */
// v1.33.2 — 전역 단축키·검색은 Mac 앱에만 있다. 웹(PWA)에서는 '바로가기' 탭을 숨기고,
// 바로가기로 가려는 요청(탭 별명·모듈 설정)은 일반 탭으로 돌린다. Mac 앱은 그대로 둘 다 보인다.
const v1332App = read('js/app.js');
const v1332E2e = read('tools/settings-e2e.mjs');
const v1332TabRow = (v1332App.match(/\{ id: 'shortcuts', label: '바로가기'[^}]*\}/) || [''])[0];
check('v1.33.2 — 바로가기 탭이 Mac 전용(mac: true)', v1332TabRow.includes('mac: true'), v1332TabRow);
check('v1.33.2 — 웹에서는 Mac 전용 탭 요청을 일반 탭으로 돌린다',
  v1332App.includes('const known = SHEET_TABS.find((item) => item.id === value);')
  && v1332App.includes("if (known) return known.mac && !TAURI ? 'general' : value;"));
check('v1.33.2 — 탭 줄·다른 탭 안내가 같은 mac 조건으로 거른다',
  (v1332App.match(/!tab\.mac \|\| TAURI/g) || []).length >= 2);
check('v1.33.2 — 검색·모듈 하위 화면도 바로가기 없이는 접힌다',
  v1332App.includes("const nextModule = nextTab === 'shortcuts' ? moduleId : null;"));
check('v1.33.2 — 웹 E2E 가 탭 2개·안내 없음을 잰다',
  v1332E2e.includes('v1.33.2 — 웹 설정 탭 3개(일반·데이터·백업·API·오픈소스)')
  && v1332E2e.includes('v1.33.2 — 웹에 바로가기 탭 없음')
  && v1332E2e.includes('v1.33.2 — 웹 설정 검색에 바로가기 안내 없음'));
check('v1.33.2 — README 버전·기능', read('README.md').includes('| v1.33.2 |')
  && read('README.md').includes('바로가기'));

/* ================================================================
   v1.34.0 — 버그 9건 + 네트워크 · 도메인 + 시스템 모니터
   ================================================================ */

const v134Video = read('modules/video-editor/module.js');
const v134Scan = read('modules/doc-scanner/module.js');
const v134Qr = read('modules/qr-gen/module.js');
const v134Epub = read('modules/doc-reader/epub.js');
const v134Editor = read('modules/image-editor/module.js');
const v134MenubarJs = read('js/menubar.js');
const v134MenubarRs = read('mac/src-tauri/src/menubar.rs');
const v134Net = read('mac/src-tauri/src/net.rs');
const v134Sysmon = read('mac/src-tauri/src/sysmon.rs');
const v134BuildRs = read('mac/src-tauri/build.rs');
const v134Capability = read('mac/src-tauri/capabilities/default.json');
const v134Backup = read('js/backup.js');
const v134Network = read('modules/network-domain/module.js');
const v134Monitor = read('modules/system-monitor/module.js');
const v134E2e = exists('tools/v1340-e2e.mjs') ? read('tools/v1340-e2e.mjs') : '';

// ① 영상 편집 — 첫 가져오기가 4.0초로 고정되던 문제(메타데이터를 기다린다)
check('v1.34.0 — 영상 편집: 메타데이터 준비를 기다리는 약속(item.ready)', v134Video.includes('item.ready = new Promise')
  && v134Video.includes('await Promise.all(picked.map((item) => item.ready'));
check('v1.34.0 — 영상 편집: 메타데이터가 안 와도 4초 뒤 풀린다(멈춘 파일 방지)', /setTimeout\(finish, 4000\)/.test(v134Video));

// ②③⑥ 서류 스캔 — 드롭이 페이지를 지우지 않고, 썸네일이 그 페이지를 열고, 다중 선택이 전부 들어간다
check('v1.34.0 — 서류 스캔: 페이지 칸이 자기 사진·꼭짓점·필터를 들고 있음', v134Scan.includes('function commitActive')
  && v134Scan.includes('function loadActive') && v134Scan.includes('slot.quad = quad.map'));
check('v1.34.0 — 서류 스캔: 드롭은 한 장이어도 append', /openFiles\(images, 'append'\)/.test(v134Scan));
check('v1.34.0 — 서류 스캔: 다중 선택을 차례로 처리', /for \(const file of list\)/.test(v134Scan)
  && !/files\.forEach\(\(file, index\) => openFile/.test(v134Scan));
check('v1.34.0 — 서류 스캔: 썸네일 클릭이 그 페이지를 연다', /button\.addEventListener\('click', \(\) => \{[\s\S]{0,220}loadActive\(\)/.test(v134Scan));
check('v1.34.0 — 서류 스캔: 저장이 페이지 칸마다 자기 사진으로 만든다', v134Scan.includes('function renderPage(slot)')
  && /for \(const slot of pages\)/.test(v134Scan));
check('v1.34.0 — 서류 스캔: 예전 pageIndex 덮어쓰기가 없다', !/pages\[pageIndex\] =/.test(v134Scan));

// ④ QR — 한글 UTF-8
check('v1.34.0 — QR: UTF-8 바이트로 인코딩', v134Qr.includes("qrcode.stringToBytes = utf8Bytes")
  && v134Qr.includes('new TextEncoder().encode'));

// ⑤ 창 분할 「단축키 설정…」이 배치로 취급되지 않는다
check('v1.34.0 — 창 분할 settings 는 snap_blocking 을 타지 않는다', /module == "window-snap" && action != "settings"/.test(v134MenubarRs));

// ⑦ 이미지 편집 — 콜라주 사진 삭제 되돌리기
check('v1.34.0 — 이미지 편집: 되돌리기 칸에 사진 id 가 함께 저장된다', /snapshot\(\) \{[\s\S]{0,200}sourceIds: sources\.map/.test(v134Editor));
check('v1.34.0 — 이미지 편집: 지운 사진을 닫지 않고 보관소에 둔다', v134Editor.includes('sourcePool')
  && !/const \[removed\] = sources\.splice\(index, 1\);\s*\n\s*if \(removed && typeof removed\.image\?\.close/.test(v134Editor)
  && v134Editor.includes('function pruneSources'));
check('v1.34.0 — 이미지 편집: 되돌리면 그 칸 사진이 다시 꽂힌다', /saved\.sourceIds\.map\(\(id\) => sourcePool\.get\(id\)\)/.test(v134Editor));

// ⑧ 녹음 메뉴 ✓가 모드에 붙는다
check('v1.34.0 — 녹음 메뉴: 모드를 읽어 그 항목에 ✓', v134MenubarJs.includes('function voiceModeOf')
  && /current === 'inperson'/.test(v134MenubarJs) && v134MenubarJs.includes('voiceMenu(voiceMode)'));
check('v1.34.0 — 녹음 메뉴: voice-state 이벤트의 mode 도 따른다', /nextMode !== voiceMode/.test(v134MenubarJs));

// ⑨ EPUB 그림 404
check('v1.34.0 — EPUB: DOM 에 붙이기 전에 blob 으로 바꾼다', /const staging = document\.createElement\('template'\)/.test(v134Epub)
  && v134Epub.includes('staging.content.querySelectorAll') && /stage\.innerHTML = staging\.innerHTML/.test(v134Epub));

// ---- 네트워크 · 도메인 ----
check('v1.34.0 — 네트워크 모듈: 공인 IP·DNS·RDAP 세 갈래', v134Network.includes('api.ipify.org')
  && v134Network.includes('cloudflare-dns.com/dns-query') && v134Network.includes("invoke('net_info'"));
check('v1.34.0 — 네트워크 모듈: Mac 은 RDAP 를 Rust 로', v134Network.includes("invoke('rdap_lookup'"));
check('v1.34.0 — 네트워크 모듈: 웹에서는 어댑터 상세 대신 안내', v134Network.includes('Mac 앱에서 확인할 수 있습니다'));
check('v1.34.0 — Rust 네트워크: ifconfig·networksetup·scutil·netstat 파싱', v134Net.includes('"ifconfig"')
  && v134Net.includes('"-listallhardwareports"') && v134Net.includes('"--dns"') && v134Net.includes('"-rn"'));
check('v1.34.0 — Rust RDAP: 도메인 글자 제한(SSRF 방지)', v134Net.includes('fn valid_domain') && v134Net.includes('rdap.org/domain/'));
check('v1.34.0 — CSP: ipify·cloudflare-dns 허용', (JSON.parse(read('mac/src-tauri/tauri.conf.json')).app.security.csp || '').includes('https://cloudflare-dns.com')
  && (JSON.parse(read('mac/src-tauri/tauri.conf.json')).app.security.csp || '').includes('https://api.ipify.org'));

// ---- 시스템 모니터 ----
check('v1.34.0 — 시스템 모니터: Mac 전용(macOnly)', /macOnly: true/.test(v134Monitor) && v134Monitor.includes("category: 'mac'"));
check('v1.34.0 — 시스템 모니터: 관리자 권한 없이 읽는 명령만', ['"top"', '"-l", "2"'].every((token) => v134Sysmon.includes(token))
  && v134Sysmon.includes('"vm_stat"') && v134Sysmon.includes('"-g", "batt"') && v134Sysmon.includes('SPPowerDataType')
  && v134Sysmon.includes('"-ib"'));
check('v1.34.0 — 시스템 모니터: 1.2초 캐시(메뉴 막대·화면이 함께 써도 top 한 번)', /CACHE_TTL: Duration = Duration::from_millis\(1200\)/.test(v134Sysmon));
check('v1.34.0 — 시스템 모니터: 메뉴 막대 글자(C·R·S·B·↓↑)', v134Sysmon.includes('pub fn bar_text')
  && v134Sysmon.includes('"cpu"') && v134Sysmon.includes('"net"'));
check('v1.34.0 — 메뉴 막대에 system-monitor 8번째 아이콘', v134MenubarRs.includes('("system-monitor", "시스템 모니터"')
  && v134MenubarRs.includes('menubar/monitor.png'));
check('v1.34.0 — monitor_bar 커맨드·2초 갱신', v134MenubarRs.includes('pub fn monitor_bar') && v134MenubarRs.includes('refresh_monitor_title'));
check('v1.34.0 — 앱 커맨드 4개가 build.rs·capabilities·invoke_handler 에 있다',
  ['net_info', 'rdap_lookup', 'sysmon_snapshot', 'monitor_bar'].every((name) => v134BuildRs.includes(`"${name}"`))
  && ['allow-net-info', 'allow-rdap-lookup', 'allow-sysmon-snapshot', 'allow-monitor-bar'].every((name) => v134Capability.includes(`"${name}"`))
  && ['net::net_info,', 'net::rdap_lookup,', 'sysmon::sysmon_snapshot,', 'menubar::monitor_bar,'].every((name) => lib.includes(name)));
check('v1.34.0 — 메뉴 막대 표시 항목 5종 설정·저장', v134MenubarJs.includes('tip.monitorBar.v1')
  && v134MenubarJs.includes('MONITOR_ITEMS') && v134MenubarJs.includes("invoke('monitor_bar'"));
check('v1.34.0 — 설정 화면에서도 표시 항목을 켠다', v133App.includes('function monitorBarRows') && v133App.includes('monitorBarRows(rerenderSheet)'));
check('v1.34.0 — 백업 키에 새 설정 2종', v134Backup.includes("'tip.monitorBar.v1'") && v134Backup.includes("'tip.monitorBatteryNotify.v1'"));
check('v1.34.0 — 두 모듈이 오프라인 캐시에 들어감', read('sw.js').includes("'./modules/network-domain/module.js'")
  && read('sw.js').includes("'./modules/system-monitor/module.js'"));
check('v1.34.0 — 메뉴 막대 템플릿 아이콘 monitor.png 동봉', exists('mac/src-tauri/icons/menubar/monitor.png'));
check('v1.34.0 — README 버전·기능', read('README.md').includes('| v1.34.0 |')
  && read('README.md').includes('시스템 모니터') && read('README.md').includes('DNS'));

// ---- 전용 E2E 가 실제로 재는지 ----
check('v1.34.0 — 전용 E2E 가 버그 9건을 직접 잰다', [
  'v1.34.0 — 첫 가져오기 6초 영상은 6.0초 클립',
  'v1.34.0 — 3초 영상은 3.0초 클립',
  'v1.34.0 — 사진 1장 드롭이 기존 페이지를 지우지 않음',
  'v1.34.0 — 썸네일 클릭으로 그 페이지가 열리고 저장해도 유지',
  'v1.34.0 — 다중 선택 3장이 모두 페이지로',
  'v1.34.0 — QR 한글 UTF-8이 HU와 다른 QR',
  'v1.34.0 — 콜라주 사진 삭제 후 되돌리면 3장',
  'v1.34.0 — EPUB 그림이 상대경로 404 없이 blob',
  'v1.34.0 — 녹음 메뉴 ✓가 대면 회의 항목에',
].every((marker) => v134E2e.includes(marker)));
check('v1.34.0 — 전용 E2E 가 새 모듈 2종을 직접 잰다', [
  'v1.34.0 — 네트워크 · 도메인: 공인 IP 카드',
  'v1.34.0 — DNS 조회 A 레코드 표',
  'v1.34.0 — 도메인 정보 RDAP 등록기관',
  'v1.34.0 — 시스템 모니터: CPU·RAM·SSD 카드',
  'v1.34.0 — 시스템 모니터: 메뉴 막대 토글이 monitor_bar 로',
  'v1.34.0 — 390px 넘침 0',
].every((marker) => v134E2e.includes(marker)));

/* ------------------- v1.34.1 — 단축키를 쉽게 · 검색 단축키 버그 ------------------- */
// v1.34.1 — ① 검색·원형 런처 단축키 변경에서 Ctrl 이 CmdOrCtrl(⌘)로 저장되던 버그
// ② 키 이름([⌃ Ctrl] [⇧ Shift] [S]) ③ 모듈 단축키를 '키로 정하기'(event.code, 한글 입력 상태 OK)
// ④ 단축키 지도·추천 ⑤ 화면 모드 자동·시스템 명령 연동·권한 상태 배지.
const v1333App = read('js/app.js');
const v1333Fs = read('js/feature-settings.js');
const v1333Search = read('js/search.js');
const v1333Lib = read('mac/src-tauri/src/lib.rs');
const v1333E2e = read('tools/settings-e2e.mjs');
check('v1.34.1 — Ctrl 은 Control, Command 는 Command 로 적는다(CmdOrCtrl 없음)',
  v1333App.includes("if (event.ctrlKey) parts.push('Control');") && v1333App.includes("if (event.metaKey) parts.push('Command');")
  && !v1333App.includes("if (event.metaKey || event.ctrlKey) parts.push('CmdOrCtrl');"));
check('v1.34.1 — Shift+글자·맨 글자는 전역 단축키로 받지 않는다',
  v1333App.includes('const strong = event.metaKey || event.ctrlKey || event.altKey;') && v1333App.includes('function acceleratorProblem(event)'));
check('v1.34.1 — 검색·런처 단축키가 다른 단축키와 겹치면 막는다',
  v1333App.includes('shortcutOwner(accelerator, SEARCH_OWNER)') && v1333App.includes('shortcutOwner(accelerator, RADIAL_OWNER)')
  && v1333Fs.includes('export const SEARCH_OWNER') && v1333Fs.includes('normalizeAccelerator(getSearchShortcut())'));
check('v1.34.1 — 키 이름 Ctrl·Shift·Option·Command', v1333Fs.includes("Control: ['⌃', 'Ctrl']")
  && v1333Fs.includes("Shift: ['⇧', 'Shift']") && v1333Fs.includes("Alt: ['⌥', 'Option']") && !v1333Fs.includes("'control']"));
check('v1.34.1 — 검색 결과에 단축키 자판 표시', v1333Search.includes('function shortcutCapsHtml(accelerator)')
  && v1333Search.includes('shortcutCapsHtml(shortcutOf(item))'));
check('v1.34.1 — 모듈 단축키는 키로 정한다(입력칸 없음, event.code)', v1333App.includes('function startShortcutCapture(')
  && !v1333App.includes("class: 'shortcut-letter'") && v1333App.includes('const letter = letterForCode(code);'));
check('v1.34.1 — 단축키 지도·추천·겹침 표', v1333App.includes('function shortcutKeymapSection(render)')
  && v1333Fs.includes('export function suggestShortcutLetters(') && v1333Fs.includes("3: '화면 전체 스크린샷'"));
check('v1.34.1 — 화면 모드 자동', v1333App.includes("['auto', '자동', AUTO_THEME]") && v1333App.includes("setTheme(id === 'auto' ? null : id)"));
check('v1.34.1 — 시스템 명령이 검색 대상을 따른다·맞춤법', v1333App.includes('getSearchScope().system !== false')
  && v1333App.includes('sys-off-note') && v1333App.includes("input.checked ? '켰' : '껐'") && !v1333App.includes("next ? '켜' : '껐'"));
check('v1.34.1 — 권한 상태 privacy_status (팝업 없이 읽기)', /fn privacy_status\(\)/.test(v1333Lib)
  && /privacy_status,/.test(v1333Lib) && read('mac/src-tauri/build.rs').includes('"privacy_status"')
  && read('mac/src-tauri/capabilities/default.json').includes('"allow-privacy-status"')
  && v1333App.includes("invokeTauri('privacy_status')"));
{
  const notchRs = read('mac/src-tauri/src/notch.rs');
  const showFn = (name) => (v1333Lib.match(new RegExp(`fn ${name}\\([\\s\\S]*?\\n}\\n`)) || [''])[0];
  check('v1.34.1 — 전체화면 위에 뜨기: 패널 직전 에이전트 앱(Accessory)으로', notchRs.includes('pub fn set_dock_shown')
    && notchRs.includes('NSApplicationActivationPolicy::Accessory') && notchRs.includes('NSApplicationActivationPolicy::Regular')
    && ['show_search', 'show_clipboard', 'show_radial', 'open_tool'].every((name) => showFn(name).includes('notch::set_dock_shown(')));
  check('v1.34.1 — Dock 아이콘은 메인 창이 열려 있을 때만', showFn('show_main').includes('notch::set_dock_shown(app, true)')
    && v1333Lib.includes('notch::set_dock_shown(main_handle.app_handle(), false)')
    && v1333Lib.includes('WindowEvent::Focused(true) => {\n                        notch::set_dock_shown(main_handle.app_handle(), true)'));
}
check('v1.34.1 — 노치 반원: 녹음 칩은 미디어 칸과 한 자리(가운데 눌림 방지)',
  read('css/notch.css').includes('.dial-top > .dial-rec[hidden] { display: none !important; }')
  && read('css/notch.css').includes('.dial-top > .dial-media[hidden]:has(~ .dial-rec:not([hidden])) { display: none !important; }')
  && v1333E2e.includes('v1.34.1 — 반원 가운데 칸이 눌리지 않고 정가운데(평소·녹음 중)'));
check('v1.34.1 — 클립보드: 어디서 열든 단축키 패널(Rust open_tool · 메인 창 route)',
  /fn open_tool\([^)]*\)[^{]*\{\s*\/\/[^\n]*\n\s*\/\/[^\n]*\n\s*if id == "clipboard-history" \{\s*show_clipboard\(&app\);/.test(v1333Lib)
  && v1333App.includes("const CLIPBOARD_PANEL_MODULE = 'clipboard-history';")
  && v1333App.includes("invokeTauri('open_clipboard')"));
check('v1.34.1 — 클립보드 패널 미리보기(이미지·글)', read('clipboard.html').includes('id="clip-preview"')
  && read('js/clipboard-panel.js').includes('function paintPreview()') && read('js/clipboard-panel.js').includes("img.className = 'clip-preview-img'")
  && read('css/clipboard.css').includes('.clip-preview.is-image .clip-preview-frame')
  && v1333E2e.includes('v1.34.1 — 클립보드 이미지 미리보기(크게·크기 표시)')
  && v1333E2e.includes('v1.34.1 — Mac 앱: 클립보드 모듈은 단축키 패널로 연다'));
check('v1.34.1 — 스티커 색 설명에 auto 없음', !v1333Fs.includes('auto 는 환경설정의 기본 색을 따라갑니다'));
check('v1.34.1 — E2E 가 Ctrl·한글 입력·겹침을 잰다',
  v1333E2e.includes('v1.34.1 — 검색 단축키 Ctrl 은 Control 로 등록')
  && v1333E2e.includes('v1.34.1 — 한글 입력 상태에서도 S 로 등록')
  && v1333E2e.includes('v1.34.1 — 검색 단축키와 겹치면 모듈에 못 줌'));
check('v1.34.1 — README 버전·기능', read('README.md').includes('| v1.34.1 |') && read('README.md').includes('[⌃ Ctrl] [⇧ Shift] [S]'));

/* ------------------- v1.34.2 — 한글 이름 앱(NFD 파일 이름) 검색 ------------------- */
{
  const v1342Search = read('js/search.js');
  const v1342Chosung = read('js/chosung.js');
  check('v1.34.2 — 검색어·이름을 NFC 로 맞춘다', /function nfc\(text\)[\s\S]{0,160}normalize\('NFC'\)/.test(v1342Search)
    && v1342Search.includes('return nfc(text).toLowerCase()')
    && v1342Search.includes('name: nfc(app.name), displayName: nfc(app.displayName)'));
  check('v1.34.2 — 초성 검색(koreanRank)도 NFC', /export function koreanRank\([\s\S]{0,400}nfcText\(query\)[\s\S]{0,200}nfcText\(text\)/.test(v1342Chosung)
    && v1342Chosung.includes("text.normalize('NFC')"));
  check('v1.34.2 — E2E 가 NFD 이름 앱을 이름·초성으로 찾는다',
    v1333E2e.includes('v1.34.2 — 빠른 실행 검색: 한글 이름 앱(NFD 파일 이름)이 이름·초성으로 찾아진다'));
  check('v1.34.2 — README 버전·기능', read('README.md').includes('| v1.34.2 |') && read('README.md').includes('NFD'));
}


/* ================================================================
   v1.35.0 — 메뉴 막대 팝오버 7종 · PWA 영상편집 타임라인 · 홈 스크롤
   ================================================================ */
{
  const mbRs = read('mac/src-tauri/src/menubar.rs');
  const mbJs = read('js/menubar-popover.js');
  const mbHtml = read('menubar.html');
  const mbCss = read('css/menubar.css');
  const e2e = read('tools/v1350-e2e.mjs');
  check('v1.35.0 — 아이콘 클릭이 팝오버를 연다(화면 분할은 기존 메뉴)', mbRs.includes('show_menu_on_left_click(false)')
    && mbRs.includes('.on_tray_icon_event(') && mbRs.includes('builder.show_menu_on_left_click(true)'));
  check('v1.35.0 — 팝오버는 NSPanel(다른 앱 전체화면 위)', /pub fn pin_popover/.test(read('mac/src-tauri/src/notch.rs'))
    && /POPOVER_WINDOW_LEVEL/.test(read('mac/src-tauri/src/notch.rs')) && mbRs.includes('crate::notch::pin_popover'));
  check('v1.35.0 — 트레이 아이콘 프레임으로 바로 아래에 붙인다(tray rect() 대신 NSStatusItem)',
    mbRs.includes('ns_status_item()') && mbRs.includes('fn place_below_tray') && mbRs.includes('fn tray_frame'));
  check('v1.35.0 — 바깥 클릭·Esc 로 닫힌다', mbRs.includes('WindowEvent::Focused(false)')
    && mbJs.includes("event.key === 'Escape'") && mbJs.includes("invoke('hide_menubar_popover')"));
  check('v1.35.0 — [아이콘 숨기기]가 저장·Rust·설정 화면을 함께 맞춘다',
    mbRs.includes('fn menubar_hide_icon') && mbJs.includes("setMenubarIcon(current, false)")
    && mbJs.includes("invoke('menubar_hide_icon'") && read('js/menubar.js').includes("'tip://menubar-icon-hidden'")
    && read('js/app.js').includes("'tip://menubar-icon-hidden'"));
  check('v1.35.0 — 팝오버 7종 화면(캘린더 일·주·월/모니터/클립보드/스니펫/타이머/녹음/보관함)',
    ['mountCalendar', 'mountMonitor', 'mountClipboard', 'mountSnippets', 'mountTimer', 'mountRecorder', 'mountShelf']
      .every((name) => mbJs.includes(`async function ${name}(`)) && mbHtml.includes('id="mb-hide"')
    && mbHtml.includes('id="mb-view"') && mbCss.includes('.mb-cal-grid') && mbCss.includes('.mb-level-track'));
  check('v1.35.0 — 팝오버 파일이 캐시·수집 목록에 있다', read('sw.js').includes("'./menubar.html'")
    && read('sw.js').includes("'./js/menubar-popover.js'") && read('sw.js').includes("'./css/menubar.css'")
    && read('mac/scripts/collect-web.sh').includes('menubar.html'));
  check('v1.35.0 — 보관함 삭제·비우기는 노치 창이 맡는다', read('js/notch.js').includes("'tip://shelf-remove'")
    && read('js/notch.js').includes("'tip://shelf-clear'") && mbRs.includes('crate::allow_shelf_paths'));

  const ve = read('modules/video-editor/module.js');
  const veCss = read('css/app.css');
  check('v1.35.0 — 플레이헤드 44px 손잡이와 시간 툴팁', ve.includes("class: 've-ph-grip'") && ve.includes('function showPlayheadTip')
    && ve.includes('function preciseClock') && veCss.includes('.ve-ph-tip') && veCss.includes('width: 44px'));
  check('v1.35.0 — 두 손가락 핀치 0.5×~4.0×', ve.includes('function beginPinch') && ve.includes('function updatePinch')
    && /const ZOOM_MIN = ZOOM_BASE \* 0\.5;/.test(ve) && /const ZOOM_MAX = ZOOM_BASE \* 4;/.test(ve));
  check('v1.35.0 — 드래그 중 스크롤 가로채기 제거(touch-action: none)', veCss.includes('.ve-ph-grip') 
    && /touch-action: none;/.test(veCss) && veCss.includes('.ve-canvas { display: block; max-width: 100%; max-height: 100%; border-radius: 6px; background: #000; cursor: default; touch-action: none; }'));
  check('v1.35.0 — 고른 클립에만 트림 핸들(끝 44px)', veCss.includes('.ve-clip.is-on .ve-trim') && ve.includes('function trimSideAt'));
  check('v1.35.0 — 끝단 자동 스크롤', ve.includes('function autoScrollTimeline') && ve.includes('function edgeTick')
    && ve.includes('stopAutoScroll()'));
  check('v1.35.0 — 프리뷰 위 핀치 크기 조절', ve.includes('function canvasPinchTarget') && ve.includes('function applyCanvasPinch'));
  check('v1.35.0 — iOS Safari PWA 내보내기(MP4 먼저)', ve.includes("'video/mp4;codecs=avc1.42E01E,mp4a.40.2'")
    && ve.includes('RECORDER_TYPES') && ve.includes('Safari 14.5'));

  const app = read('js/app.js');
  check('v1.35.0 — 홈 스크롤 위치 기억', app.includes('let homeScrollY = 0;') && app.includes('function restoreHomeScroll')
    && app.includes('restoreHomeScroll();') && /homeScrollY = window\.scrollY \|\| 0;/.test(app));

  check('v1.35.0 — 신규 E2E 가 팝오버 7종·핀치·홈 스크롤을 잰다', e2e.includes('아이콘 숨기기')
    && e2e.includes('두 손가락 핀치') && e2e.includes('홈 스크롤 위치가 그대로') && e2e.includes('끝으로 끌면 타임라인이 따라 스크롤된다'));
  check('v1.35.0 — README 버전·기능', read('README.md').includes('| v1.35.0 |') && read('README.md').includes('팝오버'));
}

/* ================================================================
   v1.35.1 — 시스템 모니터 드릴다운 · 캘린더 주간 그룹 · 임시 보관함 저장소
   ================================================================ */
{
  const shelfRs = read('mac/src-tauri/src/shelf.rs');
  const shelfJs = read('js/shelf-store.js');
  const mbJs = read('js/menubar-popover.js');
  const notchJs = read('js/notch.js');
  const mbCss = read('css/menubar.css');
  const mbRs = read('mac/src-tauri/src/menubar.rs');
  const sysRs = read('mac/src-tauri/src/sysmon.rs');
  const libRs = read('mac/src-tauri/src/lib.rs');
  const e2e = read('tools/v1351-e2e.mjs');

  // 임시 보관함 — 저장소가 주인
  check('v1.35.1 — 임시 보관함 저장소(파일 복사·index.json·8개·50MB)', exists('mac/src-tauri/src/shelf.rs')
    && ['shelf_list', 'shelf_add_paths', 'shelf_pick', 'shelf_read', 'shelf_text', 'shelf_remove', 'shelf_clear', 'shelf_copy', 'shelf_open', 'shelf_reveal']
      .every((name) => shelfRs.includes(`fn ${name}(`) && shelfRs.includes('#[tauri::command]'))
    && /pub const MAX_ITEMS: usize = 8;/.test(shelfRs) && /pub const MAX_BYTES: u64 = 50 \* 1024 \* 1024;/.test(shelfRs)
    && shelfRs.includes('index.json') && shelfRs.includes('app_data_dir'));
  check('v1.35.1 — 담을 수 있는 경로는 드롭 허용 목록·파일 고르기 창뿐', shelfRs.includes('crate::take_shelf_path')
    && shelfRs.includes('NSOpenPanel') && libRs.includes('pub(crate) fn take_shelf_path'));
  check('v1.35.1 — 앱을 끄면 비워진다(켤 때 비운다)', shelfRs.includes('pub fn clear_all')
    && /shelf::clear_all\(&handle\)/.test(libRs));
  check('v1.35.1 — 보관함 커맨드가 모두 등록됐다',
    ['shelf::shelf_list', 'shelf::shelf_add_paths', 'shelf::shelf_pick', 'shelf::shelf_read', 'shelf::shelf_text',
      'shelf::shelf_remove', 'shelf::shelf_clear', 'shelf::shelf_copy', 'shelf::shelf_open', 'shelf::shelf_reveal']
      .every((name) => libRs.includes(name)));
  check('v1.35.1 — 보관함 다리(js/shelf-store.js)가 목록·담기·미리보기·복사·빼기를 감싼다',
    exists('js/shelf-store.js') && shelfJs.includes('export async function listShelf')
    && shelfJs.includes('export async function addShelfPaths') && shelfJs.includes('export async function pickShelfFiles')
    && shelfJs.includes('export async function copyShelf') && shelfJs.includes('export async function removeShelf')
    && shelfJs.includes('export function subscribeShelf') && shelfJs.includes('export function shelfAssetUrl')
    && read('sw.js').includes("'./js/shelf-store.js'"));
  check('v1.35.1 — 노치는 메모리 배열 대신 저장소 목록을 쓴다', notchJs.includes('listShelfItems')
    && notchJs.includes('addShelfPathsToStore') && notchJs.includes('let shelfItems = [];')
    && !notchJs.includes('id="shelf-file"') && notchJs.includes('subscribeShelf('));
  check('v1.35.1 — 팝오버 보관함: 미리보기·복사·[+ 파일]·모두 비우기', mbJs.includes('async function mountShelf(')
    && mbJs.includes('previewBox(') && mbJs.includes('copyShelf(item.id)') && mbJs.includes('pickShelfFiles()')
    && mbJs.includes('shelf_text') === false && mbJs.includes('readShelfText(') && mbJs.includes('clearShelf()')
    && mbCss.includes('.mb-shelf-row') && mbCss.includes('.mb-preview-text'));
  check('v1.35.1 — 팝오버에 끌어다 놓으면 팝오버 자신이 받는다(노치 창 없어도)', mbRs.includes('let _ = handle.emit("tip://shelf-drop", list);')
    && mbRs.includes('WindowEvent::DragDrop(tauri::DragDropEvent::Enter')
    && mbJs.includes("listen('tip://shelf-drop'"));

  // 시스템 모니터 드릴다운
  check('v1.35.1 — 카드별 상세(sysmon_details): CPU·RAM TOP 5 · 볼륨 · 인터페이스 · 배터리',
    sysRs.includes('pub async fn sysmon_details') && sysRs.includes('pub struct ProcRow')
    && sysRs.includes('pub struct VolumeRow') && sysRs.includes('pub struct NetDetail') && sysRs.includes('pub struct BatteryDetail')
    && sysRs.includes('fn cpu_procs') && sysRs.includes('fn ram_procs') && sysRs.includes('fn volumes')
    && sysRs.includes('fn net_detail') && sysRs.includes('fn battery_details') && sysRs.includes('pub struct RamParts'));
  check('v1.35.1 — 상세 커맨드 등록', libRs.includes('sysmon::sysmon_details'));
  check('v1.35.1 — 활성 상태 보기·저장공간·네트워크·배터리 설정 열기(구형 macOS 폴백)',
    libRs.includes('fn open_system_pane') && libRs.includes('com.apple.ActivityMonitor') && libRs.includes('com.apple.iCal')
    && libRs.includes('x-apple.systempreferences:com.apple.settings.Storage')
    && libRs.includes('x-apple.systempreferences:com.apple.preference.storage')
    && libRs.includes('com.apple.Network-Settings.extension')
    && libRs.includes('com.apple.Battery-Settings.extension') && libRs.includes('fn macos_major_version'));
  check('v1.35.1 — 팝오버 카드가 ▾/▴ 로 펼쳐지고 1.5초 갱신에도 유지된다', mbJs.includes('function toggleCard(')
    && mbJs.includes("arrow.textContent = '▴'") && mbJs.includes('const open = new Set();')
    && mbJs.includes("open.forEach((kind) => { paintBody(kind, false); })")
    && mbCss.includes('.mb-card-head') && mbCss.includes('.mb-procs'));
  check('v1.35.1 — 팝오버 크기(상세가 들어갈 만큼)', mbRs.includes('"system-monitor" => (360.0, 592.0)')
    && mbRs.includes('"calendar" => (384.0, 604.0)') && mbRs.includes('"shelf" => (360.0, 520.0)'));

  // 캘린더 주 보기
  check('v1.35.1 — 주 보기가 목록을 돌려준다(list() null 제거) + 요일별 그룹',
    mbJs.includes("if (state.mode === 'week') return weekGroups();") && mbJs.includes('function weekGroups()')
    && mbJs.includes('function eventRow(') && mbJs.includes('data-week-day') && mbJs.includes('mb-week-group'));
  check('v1.35.1 — 주 보기 날짜를 눌러도 일 보기로 넘어가지 않고 그 그룹으로 포커스',
    !/state\.selected = midnight\(date\);\s*\n\s*state\.mode = 'day';/.test(mbJs)
    && mbJs.includes('scrollIntoView({ block: \'nearest\' })') && mbJs.includes('is-focus'));
  check('v1.35.1 → v1.37.1 — 주 보기 스트립 일정 점(맨 아래 [캘린더 앱 열기] 는 뺐다)',
    mbJs.includes('mb-week-group') && mbCss.includes('.mb-week-group')
    && !mbJs.includes('mb-week-open') && !mbCss.includes('.mb-week-open')
    && !mbJs.includes("open_system_pane', { kind: 'calendar' }"));

  check('v1.35.1 — 신규 E2E 가 드릴다운·주간 그룹·보관함을 잰다', e2e.includes('TOP 5 프로세스')
    && e2e.includes('요일별 그룹') && e2e.includes('shelf_add_paths') && e2e.includes('펼친 카드가 그대로'));
  check('v1.35.1 — README 버전·기능', read('README.md').includes('| v1.35.1 |') && read('README.md').includes('드릴다운'));
}

/* --------------------- v1.35.2 — 파일 고르는 동안 팝오버 유지 --------------------- */
{
  const mbRs = read('mac/src-tauri/src/menubar.rs');
  const shelfRs = read('mac/src-tauri/src/shelf.rs');
  check('v1.35.2 — 파일 고르기 패널이 앞에 있는 동안 팝오버를 숨기지 않는다',
    mbRs.includes('static POPOVER_HOLD: AtomicBool') && mbRs.includes('pub fn hold_popover(on: bool)')
    && /WindowEvent::Focused\(false\) => \{\s*\n\s*\/\/[^\n]*\n\s*if POPOVER_HOLD\.load\(Ordering::Relaxed\) \{/.test(mbRs)
    && /hold_popover\(true\);\s*\n\s*let picked = pick_files/.test(shelfRs)
    && /crate::menubar::hold_popover\(false\);/.test(shelfRs));
  check('v1.35.2 — README 버전·기능', read('README.md').includes('| v1.35.2 |') && read('README.md').includes('파일 고르기'));
}

/* --------------------- v1.36.0 — 번역 · 설정 API · 오픈소스 --------------------- */
{
  const trModule = read('modules/translator/module.js');
  const trSwift = read('mac/src-tauri/native/tip-translate.swift');
  const nativeRs = read('mac/src-tauri/src/native.rs');
  const appJs = read('js/app.js');
  const css = read('css/app.css');
  const buildRs2 = read('mac/src-tauri/build.rs');
  const capabilities = read('mac/src-tauri/capabilities/default.json');
  const e2e = read('tools/v1360-e2e.mjs');

  check('v1.36.0 — 번역 모듈: Mac 전용 · 문서·글 · Mac 배지',
    /macOnly: true/.test(trModule) && trModule.includes("category: 'docs'") && /badge: 'Mac'/.test(trModule));
  check('v1.36.0 — 번역 모듈: 레지스트리 · 오프라인 캐시 · 검색 말뭉치 등록',
    read('modules/registry.js').includes("import translator from './translator/module.js'")
    && read('modules/registry.js').includes('  translator,')
    && read('sw.js').includes("./modules/translator/module.js")
    && read('js/module-keywords.js').includes("'translator':"));
  check('v1.36.0 — 번역 모듈: 자동 감지 · 주요 언어 · ⇄ · 글자 수 · 복사 · 듣기',
    trModule.includes("text: '자동 감지'") && trModule.includes("'zh-Hant'") && trModule.includes("'vi'")
    && trModule.includes('id="tr-swap"') && trModule.includes('id="tr-from-count"')
    && trModule.includes("invoke('copy_text'") && trModule.includes('speechSynthesis'));
  check('v1.36.0 — 번역 모듈: 최근 20건 기록(이 기기에만) · 지우기',
    /HISTORY_MAX = 20/.test(trModule) && trModule.includes('tip.translator.history.v1')
    && trModule.includes('#tr-history-clear') && trModule.includes('기록 지우기'));
  check('v1.36.0 — 번역 모듈: 자동 감지가 대상과 같으면 반대쪽으로(same-language)',
    /same-language:/.test(trModule) && trModule.includes('const opposite = detected ==='));

  check('v1.36.0 — Swift 도우미: canImport·available·compiler 가드(구형 SDK 빌드 안전)',
    trSwift.includes('#if canImport(Translation)') && trSwift.includes('@available(macOS 15.0, *)')
    && trSwift.includes('#if compiler(>=6.2)') && trSwift.includes('@available(macOS 26.0, *)'));
  check('v1.36.0 — Swift 도우미: 창 없는 세션(26) + 보이지 않는 창의 translationTask(15~25)',
    trSwift.includes('TranslationSession(installedSource:') && trSwift.includes('.translationTask(host.configuration)')
    && trSwift.includes('orderBack(nil)') && trSwift.includes('LanguageAvailability()'));
  check('v1.36.0 — Swift 도우미: 자동 감지(NaturalLanguage) · 언어 팩 안내',
    trSwift.includes('NLLanguageRecognizer') && trSwift.includes('번역 언어') && trSwift.includes('translate-failed:'));
  check('v1.36.0 — build.rs 가 번역 도우미를 macOS 15.0 으로 따로 컴파일',
    buildRs2.includes('build_swift("native/tip-translate.swift", "tip-translate", "macos15.0")')
    && buildRs2.includes('build_swift("native/tip-native.swift", "tip-native", "macos11.0")')
    && buildRs2.includes('fn build_swift('));
  check('v1.36.0 — Rust: 커맨드 3종 등록 · 도우미 추출 · 화면을 막지 않는 async',
    nativeRs.includes('const TRANSLATE_BYTES') && nativeRs.includes('pub fn translate_tool(')
    && nativeRs.includes('spawn_blocking') && lib.includes('native::translate_text')
    && lib.includes('native::translate_languages') && lib.includes('native::translate_status')
    && buildRs2.includes('"translate_status"') && capabilities.includes('allow-translate-text')
    && capabilities.includes('allow-translate-languages') && capabilities.includes('allow-translate-status'));

  check('v1.36.0 — 설정: API · 오픈소스 탭(웹·Mac 공통)',
    /id: 'api', label: 'API·오픈소스'/.test(appJs) && appJs.includes('else if (sheetTab === ' + "'api') parts = apiTab();")
    && appJs.includes("api: ['api', '오픈소스', '라이선스'"));
  check('v1.36.0 — 설정: 외부 API 8곳(사용처·용도·보내는 값)',
    ['open.er-api.com', 'frankfurter.app', '카카오', 'api.ipify.org', 'cloudflare-dns.com', 'rdap.org',
      'nominatim.openstreetmap.org', 'api.github.com', 'Apple Translation'].every((word) => appJs.includes(word))
    && appJs.includes('보냄: '));
  check('v1.36.0 — 설정: 오픈소스 라이브러리(사용처·용도·라이선스·전송 여부)',
    ['pdf.js', 'pdf-lib', 'SheetJS', 'hwp.js', 'Tesseract.js', 'marked', 'DOMPurify', 'JSZip', 'gifenc',
      'heic2any', 'qrcode-generator', 'Pretendard', 'Tauri 2', 'arboard', 'reqwest', 'image', 'sha2', 'objc2']
      .every((name) => appJs.includes(`name: '${name}'`) || appJs.includes(name))
    && appJs.includes("license: 'Apache-2.0'") && appJs.includes("license: 'MIT'") && appJs.includes("license: 'SIL OFL-1.1'"));
  check('v1.36.0 — CSS: 번역 두 칸(좁으면 위아래) · 설정 항목 줄',
    css.includes('.tr-panes') && css.includes('grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);')
    && css.includes('@media (max-width: 720px)') && css.includes('.sheet-oss-row') && css.includes('.tr-history-row'));

  check('v1.36.0 — 신규 E2E 가 번역·교체·기록·설정 탭·모바일을 잰다', e2e.includes('translate_text')
    && e2e.includes('same-language') && e2e.includes('20건') && e2e.includes('API · 오픈소스')
    && e2e.includes('웹(PWA)') && e2e.includes('v1360-translator-390'));
  check('v1.36.0 — README 버전·기능', read('README.md').includes('| v1.36.0 |') && read('README.md').includes('온디바이스 번역'));
}

/* ------------- v1.36.1 — 반원 그림자 · 원형 런처 · 붙여넣기 · M1 · SSD · 한글 ------------- */
{
  const notchCss = read('css/notch.css');
  const radialHtml = read('radial.html');
  const radialJs = read('js/radial.js');
  const clipRs = read('mac/src-tauri/src/clip.rs');
  const filesRs = read('mac/src-tauri/src/files.rs');
  // v1.36.1 — 워크플로 파일은 GitHub 앱 권한('Workflows')이 없어 저장소의 .github 를 직접 못 고쳤다.
  // 완성된 판을 mac/scripts/ 에 두고, 권한이 열리면 그대로 덮어쓴다.
  const workflow = read('mac/scripts/build-mac.arm64.yml');
  const sysmonRs = read('mac/src-tauri/src/sysmon.rs');
  const sysmonModule = read('modules/system-monitor/module.js');
  const hangul = read('modules/hangul-nfc/module.js');
  const clipPanel = read('js/clipboard-panel.js');
  const clipHtml = read('clipboard.html');
  const caps = read('mac/src-tauri/capabilities/default.json');
  const e2eNew = read('tools/v1361-e2e.mjs');

  check('v1.36.1 — 반원(간단히 보기)에서 판 그림자를 끈다',
    /\.notch\.is-simple \.notch-sheet[\s\S]{0,220}box-shadow: none;/.test(notchCss)
    && /data-theme='light'\] \.notch\.is-simple \.notch-sheet \{ box-shadow: none; \}/.test(notchCss));
  check('v1.36.1 — 끌기 테두리는 반원에서도 남는다', /\.notch\.is-simple\.is-drag \.notch-sheet \{ box-shadow: 0 0 0 3px var\(--accent\); \}/.test(notchCss));

  check('v1.36.1 — 원형 런처: 여백(gap)과 둥근 모서리',
    /GAP_DEG = [\d.]+/.test(radialJs) && /CORNER = \d+/.test(radialJs)
    && radialJs.includes('`Q ${round(ox2)}')
    && radialHtml.includes('.radial-sector path') && radialHtml.includes('fill: #2E5E4E'));
  check('v1.36.1 — 원형 런처: 칸마다 아이콘 + 짧은 이름', radialHtml.includes('.radial-item-icon')
    && radialHtml.includes('.radial-item-name') && radialJs.includes("item.className = `radial-item"));
  check('v1.36.1 — 원형 런처: 고른 칸 딥그린 + 흰 글자(라이트·다크)',
    /\.radial-sector\.is-hot path \{ fill: #2E5E4E/.test(radialHtml)
    && /\.radial-item\.is-hot \{ color: #FFFFFF; \}/.test(radialHtml)
    && radialHtml.includes("data-theme='light'"));
  check('v1.36.1 — 원형 런처: 허브에 아이콘·이름·Enter/Esc 안내', radialJs.includes("HUB_HINT = 'Enter 열기 · Esc 닫기'")
    && radialHtml.includes('.radial-center-icon') && radialHtml.includes('.radial-center-name')
    && radialHtml.includes('.radial-center-hint'));

  check('v1.36.1 — 클립보드: Enter 가 붙여넣기(clipboard_paste)를 부른다',
    clipPanel.includes("CORE.invoke('clipboard_paste'") && clipPanel.includes('pasteItem(filtered[active])')
    && clipHtml.includes('붙여넣기'));
  check('v1.36.1 — 클립보드: 복사 → 숨기기 → 앞 앱 복귀 → ⌘V',
    clipRs.includes('CGEventCreateKeyboardEvent') && clipRs.includes('FLAG_COMMAND: u64 = 1 << 20')
    && clipRs.includes('const KEY_V: u16 = 9') && clipRs.includes('pub fn remember_frontmost')
    && lib.includes('clip::send_paste_shortcut()') && lib.includes('clip::previous_frontmost()'));
  check('v1.36.1 — 클린보드: 손쉬운 사용 권한이 없으면 복사만 하고 안내',
    lib.includes('capture::accessibility_trusted()')
    && clipPanel.includes('복사됨 (손쉬운 사용 권한을 켜면 바로 붙여넣기 됩니다)')
    && clipPanel.includes("open_privacy_settings', { kind: 'accessibility' }")
    && caps.includes('allow-clipboard-paste'));

  check('v1.36.1 — 워크플로(준비판): 태그 빌드는 arm64 하나', /^on:/m.test(workflow)
    && workflow.includes('TARGET="aarch64-apple-darwin"') && workflow.includes('ARCH_LABEL=arm64'));
  check('v1.36.1 — 워크플로(준비판): workflow_dispatch 로 universal 선택',
    workflow.includes('workflow_dispatch:') && workflow.includes('universal-apple-darwin')
    && workflow.includes('type: choice'));
  check('v1.36.1 — 워크플로(준비판): npm 캐시', workflow.includes("cache: 'npm'")
    && workflow.includes('cache-dependency-path: mac/package-lock.json'));
  check('v1.36.1 — 워크플로(준비판): 산출물 이름에 아키텍처 · SHA256SUMS', workflow.includes('TIP_${VERSION}_${ARCH_LABEL}.dmg')
    && workflow.includes('TIP_${VERSION}_${ARCH_LABEL}.app.tar.gz') && workflow.includes('SHA256SUMS.txt'));

  check('v1.36.1 — 저장공간: NSURL 실제 용량(중요 용도 사용 가능)', sysmonRs.includes('NSURLVolumeAvailableCapacityForImportantUsageKey')
    && sysmonRs.includes('/System/Volumes/Data') && sysmonRs.includes('fn volume_capacity')
    && sysmonRs.includes('total.saturating_sub(free)'));
  check('v1.36.1 — 저장공간: df 는 대비책으로만', !/fn disk\(\) -> \(u64, u64\) \{\s*let Some\(text\) = run\("df"/.test(sysmonRs)
    && sysmonRs.includes('df_capacity'))
  check('v1.36.1 — 저장공간: 화면은 Finder 와 같은 10진 단위', sysmonModule.includes('function diskBytes')
    && sysmonModule.includes('Math.log(1000)') && sysmonModule.includes('Finder 와 같음'));

  check('v1.36.1 — 한글 모듈: NFC 정규화 · 파일 이름 진단 · 안깨짐 ZIP', hangul.includes("normalize('NFC')")
    && hangul.includes('function isBroken') && hangul.includes('JSZip')
    && hangul.includes("C.invoke('nfc_rename'") && hangul.includes("C.invoke('nfc_zip'")
    && hangul.includes("C.invoke('nfc_pick'") && hangul.includes('UTF-8'));
  check('v1.36.1 — 한글 모듈: Rust 가 실제 이름 변경·NFC ZIP·파일 고르기', filesRs.includes('pub fn nfc_rename')
    && filesRs.includes('fn nfc_zip(') && filesRs.includes('fn nfc_pick(')
    && filesRs.includes('precomposedStringWithCanonicalMapping')
    && filesRs.includes('unix_permissions(0o644)') && caps.includes('allow-nfc-rename') && caps.includes('allow-nfc-zip'));
  check('v1.36.1 — 한글 모듈: 등록·오프라인·검색', read('modules/registry.js').includes("import hangulNfc from './hangul-nfc/module.js'")
    && read('modules/registry.js').includes('  hangulNfc,') && read('sw.js').includes("./modules/hangul-nfc/module.js")
    && read('js/module-keywords.js').includes("'hangul-nfc':"));

  check('v1.36.1 — 신규 E2E 가 그림자·런처·붙여넣기·NFC ZIP 을 잰다',
    e2eNew.includes('반원(간단히 보기)에서 판 그림자 없음') && e2eNew.includes('딥그린(#2E5E4E)')
    && e2eNew.includes('clipboard_paste') && e2eNew.includes('UTF-8 플래그(bit 11)')
    && e2eNew.includes('v1361-radial-') && e2eNew.includes('ZIP 안 이름이 모두 NFC'));
  check('v1.36.1 — README 버전·기능', read('README.md').includes('| v1.36.1 |') && read('README.md').includes('한글 자소 복구'));
}

/* ---------- v1.36.2 — 패널 편집 단축키(⌘A·⌘C·⌘V·⌘X·⌘Z) 복구 · 영상 편집 보호 ---------- */
{
  const panelEdit = read('js/panel-edit.js');
  const panelsOf = ['js/sticky.js', 'js/search.js', 'js/notch.js', 'js/menubar-popover.js', 'js/clipboard-panel.js'];
  const appSrc = read('js/app.js');
  const videoModule = read('modules/video-editor/module.js');
  const libSrc = read('mac/src-tauri/src/lib.rs');
  const buildSrc = read('mac/src-tauri/build.rs');
  const capsJson = read('mac/src-tauri/capabilities/default.json');
  const e2e1362 = read('tools/v1362-e2e.mjs');
  const realWorkflow = read('.github/workflows/build-mac.yml');
  const readme = read('README.md');

  check('v1.36.2 — 패널 공통 핸들러(js/panel-edit.js)와 설치 함수',
    exists('js/panel-edit.js') && panelEdit.includes('export function installPanelEditKeys')
    && panelEdit.includes("document.addEventListener('keydown', onKeyDown, true)"));

  check('v1.36.2 — 다섯 패널이 같은 핸들러를 붙인다',
    panelsOf.every((path) => read(path).includes("from './panel-edit.js'") && read(path).includes('installPanelEditKeys()')),
    panelsOf.filter((path) => !read(path).includes('installPanelEditKeys()')).join(','));

  check('v1.36.2 — 메인 창·영상 편집에는 붙이지 않는다',
    !appSrc.includes('panel-edit') && !read('index.html').includes('panel-edit.js') && !videoModule.includes('panel-edit')
    && videoModule.includes("if (meta && event.key.toLowerCase() === 'c')") && videoModule.includes("if (meta && event.key.toLowerCase() === 'v')"));

  check('v1.36.2 — ⌘(macOS)·Ctrl(그 밖) 판별과 조합 가드',
    panelEdit.includes('event.metaKey || (!IS_MAC && event.ctrlKey)') && panelEdit.includes('event.altKey')
    && panelEdit.includes('event.isComposing'));

  check('v1.36.2 — 글자 입력칸(INPUT·TEXTAREA·contentEditable)일 때만 손댄다',
    panelEdit.includes('function isEditable') && panelEdit.includes('const TEXT_TYPES')
    && panelEdit.includes("el.tagName === 'TEXTAREA'") && panelEdit.includes('el.isContentEditable'));

  check('v1.36.2 — 다섯 키 모두 처리(전체 선택·복사·붙여넣기·잘라내기·되돌리기)',
    ["key === 'a'", "key === 'c'", "key === 'v'", "key === 'x'", "key === 'z'"].every((needle) => panelEdit.includes(needle))
    && panelEdit.includes('event.shiftKey'));

  check('v1.36.2 — ⌘A 는 입력칸 안만 고른다(select/문단 아님)',
    panelEdit.includes('function selectAllIn') && panelEdit.includes('range.selectNodeContents(el)') && panelEdit.includes('el.select();'));

  check('v1.36.2 — ⌘V 는 커서 자리에 넣고 input 이벤트를 직접 쏜다',
    panelEdit.includes('async function readClipboard') && panelEdit.includes("'insertFromPaste'")
    && panelEdit.includes('function fireInput') && panelEdit.includes("new InputEvent('input'")
    && panelEdit.includes('document.activeElement !== el'));

  check('v1.36.2 — ⌘Z 는 입력칸 기록으로 되돌리고 치기만 한 단계는 묶는다',
    panelEdit.includes('TYPING_TYPES') && panelEdit.includes('COALESCE_MS') && panelEdit.includes('MAX_STATES')
    && panelEdit.includes("fireInput(el, 'historyUndo', null)") && panelEdit.includes('function redo(el)'));

  check('v1.36.2 — 클립보드는 웹 → Rust → execCommand 순서',
    panelEdit.includes('navigator.clipboard.writeText') && panelEdit.includes("CORE.invoke('copy_text'")
    && panelEdit.includes("document.execCommand('copy')"));

  check('v1.36.2 — Mac ⌘V 는 Rust(read_clipboard_text)로 클립보드 글자를 읽는다',
    panelEdit.includes("CORE.invoke('read_clipboard_text')"));

  check('v1.36.2 — Rust: 한국어 앱 메뉴(편집)를 직접 세운다',
    libSrc.includes('fn mac_app_menu') && libSrc.includes('Submenu::with_items(\n        app,\n        "편집"')
    && ['undo', 'redo', 'cut', 'copy', 'paste', 'select_all'].every((name) => libSrc.includes(`PredefinedMenuItem::${name}(app`)));

  check('v1.36.2 — Rust: 메뉴를 앱에 붙이고 트레이 메뉴는 따로',
    libSrc.includes('app.set_menu(menu)') && libSrc.includes('TrayIconBuilder::with_id("tip")')
    && libSrc.includes('#[cfg(target_os = "macos")]'));

  check('v1.36.2 — Rust: 클립보드 글자 읽기 커맨드(글자만)',
    libSrc.includes('fn read_clipboard_text') && libSrc.includes('board.get_text().unwrap_or_default()'));

  check('v1.36.2 — 새 커맨드가 invoke_handler·build.rs·capabilities 에 함께 있다',
    libSrc.includes('            read_clipboard_text,') && buildSrc.includes('"read_clipboard_text"')
    && capsJson.includes('"allow-read-clipboard-text"'));

  check('v1.36.2 — 워크플로: 태그 빌드는 M1(aarch64) 단독',
    realWorkflow.includes('TARGET="aarch64-apple-darwin"') && realWorkflow.includes('ARCH_LABEL=arm64')
    && realWorkflow.includes('universal-apple-darwin'));

  check('v1.36.2 — 한글 입력 상태의 자모 키(ㅊ)도 자리(event.code)로 되짚는다',
    panelEdit.includes('const HANGUL_JAMO') && panelEdit.includes('function actionKey')
    && panelEdit.includes("code.startsWith('Key')") && e2e1362.includes('한글 입력 상태(ㅊ)'));

  check('v1.36.2 — 캐시 목록에 panel-edit.js', read('sw.js').includes("'./js/panel-edit.js'"));

  check('v1.36.2 — 신규 E2E 가 다섯 패널과 영상 편집 회귀를 잰다',
    e2e1362.includes('빠른 메모') && e2e1362.includes('빠른 실행 검색') && e2e1362.includes('노치 빠른 메모')
    && e2e1362.includes('팝오버 빠른 메모') && e2e1362.includes('클립보드 찾기')
    && e2e1362.includes('타임라인 ⌘C 가 클립을 복사한다') && e2e1362.includes('타임라인 ⌘V 가 클립을 붙여넣는다')
    && e2e1362.includes('메인 창에는 패널 핸들러가 붙지 않는다'));

  check('v1.36.2 — README 버전·기능', readme.includes('| v1.36.2 |') && readme.includes('⌘A'));
}


/* --------------------- v1.37.0 — 모듈 탭 통일 · 설정 정리 · 단축키 표기 --------------------- */
{
  const appCssV1370 = read('css/app.css');
  const appJsV1370 = read('js/app.js');
  const fsV1370 = read('js/feature-settings.js');
  const e2eV1370 = read('tools/v1370-e2e.mjs');
  const settingsE2eV1370 = read('tools/settings-e2e.mjs');

  check('v1.37.0 — 공용 탭 CSS(36px · radius 7px · 13px/600 · 선택 진한 초록)',
    /\.tip-tabs \{[\s\S]{0,320}overflow-x: auto/.test(appCssV1370)
    && /\.tip-tab \{[\s\S]{0,200}height: 36px/.test(appCssV1370)
    && /\.tip-tab \{[\s\S]{0,240}font-size: 13px/.test(appCssV1370)
    && /\.tip-tab\[aria-selected='true'\],\n\.tip-tab\[aria-checked='true'\] \{ background: var\(--accent\); color: var\(--accent-text\); \}/.test(appCssV1370));

  check('v1.37.0 — 여덟 모듈 탭이 공용 클래스를 쓴다',
    ['address-search', 'pdf-tools', 'video-editor', 'date-calc', 'dev-tools', 'text-tools', 'file-compress', 'md-editor', 'unit-converter']
      .every((name) => read(`modules/${name}/module.js`).includes('tip-tabs')));

  check('v1.37.0 — 모듈 탭 옛 모양 규칙은 걷어냈다(중복 스타일 없음)',
    !/\.pt-tabs \{/.test(appCssV1370) && !/\.v16-tab \{/.test(appCssV1370)
    && !/\.fc-tab \{/.test(appCssV1370) && !/\.mdx-tab \{/.test(appCssV1370)
    && !/\.uc-cat \{/.test(appCssV1370));

  check('v1.37.0 — PDF 2단 선택은 라디오(role/aria-checked/동그라미)',
    read('modules/pdf-tools/module.js').includes('pt-modes is-radio')
    && read('modules/pdf-tools/module.js').includes("setAttribute('aria-checked'")
    && /\.ic-seg\.is-radio::before/.test(appCssV1370));

  check('v1.37.0 — 텍스트 도구 제목줄도 760px',
    /\.screen-bar\.is-form \{ max-width: 760px; \}/.test(appCssV1370)
    && appJsV1370.includes("mod.width === 'form' ? ' is-form' : ''"));

  check('v1.37.0 — 녹음·타자·OCR 모드 선택이 aria-selected 로도 칠해진다',
    /\.ic-seg\[aria-checked='true'\],\n\.ic-seg\[aria-selected='true'\]/.test(appCssV1370)
    && read('modules/voice-recorder/module.js').includes("setAttribute('aria-checked', String(selected))"));

  check('v1.37.0 — 단축키 표기 함수 하나가 Mac 기호·웹 글자를 가른다',
    fsV1370.includes('export function shortcutLabel') && fsV1370.includes('export function isMacShortcut')
    && fsV1370.includes('return shortcutLabel(accelerator);')
    && appJsV1370.includes('shortcutLabel,') && !appJsV1370.includes('function prettyShortcut(accelerator) {\n  const mac'));

  check('v1.37.0 — 공통 조합 드롭다운도 기호만', appJsV1370.includes("el('option', { value: id, text: short })"));

  check('v1.37.0 — 바로가기 2분할 · 메뉴·노치 3분할',
    appJsV1370.includes('const SHEET_SUBTABS = {')
    && appJsV1370.includes("{ id: 'quick', label: '빠른 실행' }")
    && appJsV1370.includes("{ id: 'module', label: '모듈 단축키' }")
    && appJsV1370.includes("{ id: 'radial', label: '원형 런처' }")
    && appJsV1370.includes("{ id: 'menubar', label: '메뉴 막대' }")
    && appJsV1370.includes("sheetSubtabBar('shortcuts', render)") && appJsV1370.includes("sheetSubtabBar('menunotch', render)"));

  check('v1.37.0 — 시스템 명령은 토글 하나 + 체크 목록 한 장',
    appJsV1370.includes('function systemCommandCard(') && appJsV1370.includes("class: 'sys-card'")
    && appJsV1370.includes('sys-check-title')
    && !appJsV1370.includes("text: '기본은 꺼짐"));

  check('v1.37.0 — 원형 런처는 원 안 8칸 + 선택기(드롭다운 8개 아님)',
    appJsV1370.includes("class: 'radial-map'") && appJsV1370.includes("class: 'radial-picker'")
    && appJsV1370.includes('openPicker(slot, button)') && !appJsV1370.includes('radial-slot-select'));

  check('v1.37.0 — 최근 파일(최근 3개)을 드롭존 아래에',
    read('js/recent.js').includes('export function recordRecentFile')
    && read('js/recent.js').includes('export function recentFiles')
    && appJsV1370.includes('function mountRecentFiles(') && appJsV1370.includes("class: 'dz-recent'"));

  check('v1.37.0 — 좁은 화면 설정 탭 한 줄 · API·오픈소스 표기',
    /\.sheet-pane \.sheet-tabs \{ flex-wrap: nowrap; overflow-x: auto; overflow-y: hidden/.test(appCssV1370)
    && appJsV1370.includes("label: 'API·오픈소스'") && !appJsV1370.includes("label: 'API · 오픈소스'")
    && !appJsV1370.includes('~/Library/LaunchAgents'));

  check('v1.37.0 — 신규 E2E 가 탭·모드·단축키·하위 탭·최근 파일을 잰다',
    e2eV1370.includes('공용 .tip-tabs/.tip-tab') && e2eV1370.includes('모드 선택이 초록으로 칠해진다')
    && e2eV1370.includes('⌥ Space') && e2eV1370.includes('바로가기 하위 탭 2개')
    && e2eV1370.includes('메뉴·노치 하위 탭 3개') && e2eV1370.includes('최근 파일 콤팩트 표시')
    && e2eV1370.includes('390px 설정 탭은 한 줄'));

  check('v1.37.0 — settings-e2e 가 하위 탭·체크 목록·기호 표기를 따른다',
    settingsE2eV1370.includes('async function openSubtab') && settingsE2eV1370.includes('.sys-card input[type=checkbox]')
    && settingsE2eV1370.includes('⌃⇧H') && settingsE2eV1370.includes("API·오픈소스"));

  check('v1.37.0 — 클립보드 패널: 줄 클릭도 붙여넣기(Enter 와 같다)',
    read('js/clipboard-panel.js').includes("row.addEventListener('click', () => { active = index; pasteItem(item); })")
    && e2eV1370.includes('줄 클릭이 clipboard_paste')
    && settingsE2eV1370.includes('마우스로 줄을 눌러도 붙여넣기')
    && settingsE2eV1370.includes('핀 버튼은 붙여넣지 않고 고정만'));

  check('v1.37.0 — README 버전·요약', read('README.md').includes('| v1.37.0 |') && read('README.md').includes('모듈 탭 통일'));
}

/* ------------- v1.37.1 — 캘린더 다음 7일 · 주 버튼 제거 · 스크롤·높이 ------------- */
{
  const mbJsV1371 = read('js/menubar-popover.js');
  const mbCssV1371 = read('css/menubar.css');
  const notchJsV1371 = read('js/notch.js');
  const notchCssV1371 = read('css/notch.css');
  const e2eV1371 = read('tools/v1371-e2e.mjs');

  // 1. 주 보기의 [캘린더 앱 열기] 제거
  check('v1.37.1 — 팝오버 주 보기 [캘린더 앱 열기] 버튼·스타일 제거',
    !mbJsV1371.includes('mb-week-open') && !mbCssV1371.includes('mb-week-open')
    && !mbJsV1371.includes("open_system_pane', { kind: 'calendar' }"));

  // 2·3. 일·월 보기 — 조회 기간을 +8일까지 늘리고 빈 날이면 다음 7일 일정
  check('v1.37.1 — 팝오버 일·월 조회 기간 = max(격자 끝, 고른 날+8일)',
    /const upcomingEnd = addDays\(midnight\(selected\), 8\);/.test(mbJsV1371)
    && /gridEnd.getTime\(\) > upcomingEnd.getTime\(\) \? gridEnd : upcomingEnd/.test(mbJsV1371)
    && /return \[midnight\(selected\), upcomingEnd\];/.test(mbJsV1371));
  check('v1.37.1 — 팝오버 빈 날 → 다음 7일 예정 일정(날짜 헤더)',
    mbJsV1371.includes('function upcomingDays()') && mbJsV1371.includes('function upcomingBox()')
    && mbJsV1371.includes("text: '다음 7일 예정 일정'")
    && mbJsV1371.includes("text: '앞으로 7일간 예정된 일정이 없습니다'")
    && mbJsV1371.includes('for (let offset = 1; offset <= 7; offset += 1)'));
  check('v1.37.1 — 팝오버 CSS: 다음 7일 묶음 · 목록은 본문이 스크롤(118px 상자 제거)',
    mbCssV1371.includes('.mb-upcoming') && mbCssV1371.includes('.mb-upcoming-title')
    && !/max-height: 118px/.test(mbCssV1371)
    && /\.mb-view \{[\s\S]{0,220}overflow-y: auto/.test(mbCssV1371));

  // 노치 — 같은 규칙 + 높이·스크롤
  check('v1.37.1 — 노치 일·월 조회 기간 = max(격자 끝, 고른 날+8일)',
    notchJsV1371.includes('const upcomingEnd = addDays(midnight(selected), 8);')
    && notchJsV1371.includes('gridEnd.getTime() > upcomingEnd.getTime() ? gridEnd : upcomingEnd')
    && notchJsV1371.includes('return [midnight(selected), upcomingEnd];'));
  check('v1.37.1 — 노치 빈 날 → 다음 7일 예정 일정(일별·월별)',
    notchJsV1371.includes('function upcomingDays(') && notchJsV1371.includes('cal-upcoming-title')
    && notchJsV1371.includes("if (calView.mode !== 'week')")
    && notchJsV1371.includes('앞으로 7일간 예정된 일정이 없습니다'));
  check('v1.37.1 — 노치 높이: .cal-view 는 내용 필요 높이로 잰다(반원 눌림 해결)',
    notchJsV1371.includes('function calViewNeedHeight(')
    && /el.classList.contains\('cal-view'\)\) total \+= calViewNeedHeight\(el\)/.test(notchJsV1371)
    && notchJsV1371.includes('const CAL_MONTH_MIN_H = 560;')
    && /const floor = calView.open && calView.mode === 'month' \? CAL_MONTH_MIN_H : 0;/.test(notchJsV1371)
    && notchJsV1371.includes('fitPanel();'));
  check('v1.37.1 — 노치 CSS: .cal-view 세로 스크롤 · 일별·주별은 판 하나가 스크롤',
    /\.cal-view \{[\s\S]{0,260}overflow-y: auto;/.test(notchCssV1371)
    && /\.cal-view \{[\s\S]{0,300}overscroll-behavior: contain;/.test(notchCssV1371)
    && notchCssV1371.includes('.cal-view:not(.is-month) .cal-day-pane { flex: none; min-height: 0; }')
    && notchCssV1371.includes('.cal-upcoming-title'));

  check('v1.37.1 — 신규 E2E 가 다음 7일·버튼 제거·스크롤·높이를 잰다',
    e2eV1371.includes('캘린더 앱 열기') && e2eV1371.includes('다음 7일 예정 일정')
    && e2eV1371.includes('앞으로 7일간 예정된 일정이 없습니다')
    && e2eV1371.includes('반원에서 연 달력이 잘리지 않는다')
    && e2eV1371.includes('팝오버 본문이 세로 스크롤된다') && e2eV1371.includes('창이 커지고 판이 스크롤된다'));
  check('v1.37.1 — README 버전·요약', read('README.md').includes('| v1.37.1 |')
    && read('README.md').includes('다음 7일'));
}

/* ------------- v1.38.0 — 노치 인라인 모듈 · 원형 런처 분류 2단 가지치기 ------------- */
{
  const storeV1380 = read('js/store.js');
  const radialV1380 = read('js/radial.js');
  const radialHtmlV1380 = read('radial.html');
  const notchHtmlV1380 = read('notch.html');
  const notchJsV1380 = read('js/notch.js');
  const notchCssV1380 = read('css/notch.css');
  const appCssV1380 = read('css/app.css');
  const libV1380 = read('mac/src-tauri/src/lib.rs');
  const capsV1380 = JSON.parse(read('mac/src-tauri/capabilities/default.json'));
  const e2eV1380 = read('tools/v1380-e2e.mjs');

  // 1. 칸에 분류를 둘 수 있다 — 'cat:<id>', 예전 모듈 id 배열은 그대로 읽힌다
  check('v1.38.0 — store: 분류 칸 표기(cat:)와 해석 함수',
    storeV1380.includes("export const RADIAL_CATEGORY_PREFIX = 'cat:';")
    && storeV1380.includes('export function radialCategoryId(value)')
    && storeV1380.includes('export function radialCategorySlot(categoryId)')
    && storeV1380.includes('value.length < 40'));

  // 2. 원형 런처 — 분류 칸 · 2단 동심원 · Rust 에 펼침 알림 · 창 확장
  check('v1.38.0 — radial: 2단 동심원 상수와 부채꼴 경로',
    radialV1380.includes('const SUB_INNER = 190;') && radialV1380.includes('const SUB_OUTER = 300;')
    && radialV1380.includes('function arcPath(start, end, inner, outer, corner)')
    && radialV1380.includes('function subAngles(catIndex, index, count)'));
  check('v1.38.0 — radial: 분류 칸은 cat: 저장값을 읽고 hover·방향키로 펼친다',
    radialV1380.includes('RADIAL_CATEGORY_PREFIX')
    && radialV1380.includes('function categoryModules(cat)')
    && radialV1380.includes('group.addEventListener(\'pointerenter\'')
    && radialV1380.includes("if (activeCat >= 0 && forward && subModules.length) {"));
  check('v1.38.0 — radial: 2단이 열린 동안 바깥 반지름(SUB_OUTER + 14)까지 허용',
    radialV1380.includes('function outerLimit()')
    && /return activeCat >= 0 \? SUB_OUTER \+ 14 : OUTER \+ 14;/.test(radialV1380)
    && radialV1380.includes("invoke('radial_submenu', { open })"));
  check('v1.38.0 — radial: 하위 칸 실행은 hide 뒤 open_tool(팝업 유지 규칙)',
    /function runModule\(mod\) \{[\s\S]{0,160}hide\(\);[\s\S]{0,160}invoke\('open_tool', \{ id: mod\.id, title: mod\.name \}\)/.test(radialV1380));
  check('v1.38.0 — radial.html: 분류 틴트·›·하위 칸 스타일',
    radialHtmlV1380.includes('.radial-sector.is-cat path')
    && radialHtmlV1380.includes('.radial-sub-group path')
    && radialHtmlV1380.includes('.radial-item.is-cat .radial-item-name'));
  check('v1.38.0 — lib.rs: 원형 창 640 · 2단 반지름 314 · radial_submenu 커맨드',
    /const RADIAL_W: f64 = 640\.0;/.test(libV1380) && /const RADIAL_H: f64 = 640\.0;/.test(libV1380)
    && /const RADIAL_SUB_RADIUS: f64 = 314\.0;/.test(libV1380)
    && libV1380.includes('fn radial_submenu(open: bool)')
    && libV1380.includes('RADIAL_SUB_OPEN.load(Ordering::Relaxed)'));
  check('v1.38.0 — capabilities: allow-radial-submenu',
    capsV1380.permissions.includes('allow-radial-submenu'));

  // 3. 노치 인라인 모듈
  check('v1.38.0 — notch.html: 인라인 판(이름·팝업·닫기·iframe 자리)',
    notchHtmlV1380.includes('id="notch-module"') && notchHtmlV1380.includes('id="nm-name"')
    && notchHtmlV1380.includes('id="nm-pop"') && notchHtmlV1380.includes('id="nm-close"')
    && notchHtmlV1380.includes('id="nm-body"'));
  check('v1.38.0 — notch.js: 인라인 열기·닫기·접힘 잠금',
    notchJsV1380.includes('function openModuleInline(id)')
    && notchJsV1380.includes('function closeInlineModule()')
    && notchJsV1380.includes('function teardownInline()')
    && notchJsV1380.includes('const INLINE_H = 560;')
    && /function notchHeld\(\) \{\s*return heldOpen \|\| dragHeld \|\| !!mirrorStream \|\| !!inlineModule;/.test(notchJsV1380)
    && notchJsV1380.includes("frame.src = `./index.html?module=${encodeURIComponent(id)}&embed=notch`"));
  check('v1.38.0 — notch.js: ESC(부모·iframe postMessage)와 × 만 닫는다',
    notchJsV1380.includes("if (inlineModule) {\n      closeInlineModule();\n      return;\n    }")
    && notchJsV1380.includes("data.type !== 'tip:inline-close'")
    && /listen\('tip:\/\/notch-hover-leave', \(\) => \{\s*\/\/ v1\.38\.0[\s\S]{0,120}if \(inlineModule\) return;/.test(notchJsV1380));
  check('v1.38.0 — notch.js: 팝업으로 빼기는 open_tool 뒤 접기',
    /pop\.addEventListener\('click', async \(\) => \{[\s\S]{0,420}await invoke\('open_tool'[\s\S]{0,220}closeInlineModule\(\);/.test(notchJsV1380));
  check('v1.38.0 — notch.js: 닫은 뒤 다음 열기는 반원부터',
    notchJsV1380.includes('forceSimpleOnce') && notchJsV1380.includes("view = forceSimpleOnce ? 'simple' : getNotchSettings().startView;"));
  check('v1.38.0 — notch.css: 인라인 판·머리글·iframe',
    notchCssV1380.includes('.notch.is-inline .notch-module')
    && notchCssV1380.includes('.notch-module[hidden] { display: none !important; }')
    && notchCssV1380.includes('.notch-module-head')
    && notchCssV1380.includes('.nm-body iframe'));
  check('v1.38.0 — embed 부트: iframe 안에서 IPC·ESC 연결, 캐시 목록에 포함',
    exists('js/embed-boot.js') && read('js/embed-boot.js').includes("params.get('embed') !== 'notch'")
    && read('js/embed-boot.js').includes("window.parent.postMessage({ type: 'tip:inline-close' }, '*')")
    && read('index.html').includes('./js/embed-boot.js')
    && read('sw.js').includes("'./js/embed-boot.js'"));
  check('v1.38.0 — app.css: embed 화면은 상단 바·모듈 제목줄을 숨긴다',
    appCssV1380.includes("html[data-embed='notch'] .topbar { display: none; }")
    && appCssV1380.includes("html[data-embed='notch'] .screen-bar { display: none; }"));

  // 4. 새 기능 E2E
  check('v1.38.0 — 신규 E2E 가 인라인·분류·2단·팝업 전환을 잰다',
    e2eV1380.includes('embed=notch') && e2eV1380.includes('radial_submenu')
    && e2eV1380.includes('하위 칸을 누르면 open_tool') && e2eV1380.includes('팝업으로 빼기')
    && e2eV1380.includes('314 를 넘으면 닫힌다') && e2eV1380.includes('인라인을 닫은 뒤 다시 열면 반원부터'));
}

/* ---- v1.38.1 — 다른 앱 클릭 시 노치 인라인 모듈 종료(단순 커서 이탈·iframe 클릭과 구분) ---- */
{
  const libV1381 = read('mac/src-tauri/src/lib.rs');
  const notchRsV1381 = read('mac/src-tauri/src/notch.rs');
  const notchJsV1381 = read('js/notch.js');
  const capsV1381 = JSON.parse(read('mac/src-tauri/capabilities/default.json'));
  const e2eV1381 = read('tools/v1380-e2e.mjs');

  // 1. Rust — 인라인 감시 상태·커맨드·판정
  check('v1.38.1 — lib.rs: 인라인 감시 상태와 notch_inline_hold 커맨드',
    /static INLINE_HOLD: AtomicBool/.test(libV1381) && /static INLINE_KEY_SEEN: AtomicBool/.test(libV1381)
    && libV1381.includes('fn notch_inline_hold(hold: bool)')
    && /fn notch_inline_hold\(hold: bool\) \{[\s\S]{0,400}NOTCH_FRONTMOST\.lock\(\)/.test(libV1381)
    && /\n            notch_inline_hold,/.test(libV1381));
  check('v1.38.1 — lib.rs: 다른 앱 클릭 판정(앞 앱 pid 변화 · key 상실 · 우리 앱 제외)',
    libV1381.includes('fn inline_external_click(win: &WebviewWindow, inside: bool) -> bool')
    && /if now == ours \{\s*return false;/.test(libV1381)
    && /key == Some\(false\) && INLINE_KEY_SEEN\.load\(Ordering::Relaxed\) && !inside/.test(libV1381)
    && libV1381.includes('"tip://notch-external-click"'));
  check('v1.38.1 — lib.rs: 인라인 판정이 hold 보다 먼저(커서 이탈은 유지·바깥 클릭만 종료)',
    /if open && INLINE_HOLD\.load\(Ordering::Relaxed\) \{[\s\S]{0,900}tip:\/\/notch-external-click[\s\S]{0,900}if HOVER_HOLD\.load\(Ordering::Relaxed\)/.test(libV1381));
  check('v1.38.1 — notch.rs: 노치 창이 key window 인지 읽는 is_key(isKeyWindow)',
    notchRsV1381.includes('pub fn is_key(win: &tauri::WebviewWindow) -> Option<bool>')
    && notchRsV1381.includes('.isKeyWindow()')
    && /#\[cfg\(not\(target_os = "macos"\)\)\]\s*pub fn is_key\(_win: &tauri::WebviewWindow\) -> Option<bool> \{\s*None\s*\}/.test(notchRsV1381));
  check('v1.38.1 — capabilities: allow-notch-inline-hold',
    capsV1381.permissions.includes('allow-notch-inline-hold'));

  // 2. 화면 — 열 때 감시 시작, 내릴 때 해제, 바깥 클릭 이벤트로 종료
  check('v1.38.1 — notch.js: 인라인을 열고 내릴 때 Rust 감시를 켜고 끈다',
    /inlineModule = \{ id, name: mod\.name \};[\s\S]{0,500}invoke\('notch_inline_hold', \{ hold: true \}\)/.test(notchJsV1381)
    && /function teardownInline\(\) \{[\s\S]{0,300}invoke\('notch_inline_hold', \{ hold: false \}\)/.test(notchJsV1381));
  check('v1.38.1 — notch.js: 외부 클릭 이벤트로만 인라인을 내리고 접는다',
    /listen\('tip:\/\/notch-external-click', \(\) => \{\s*if \(!inlineModule\) return;\s*closeInlineModule\(\);/.test(notchJsV1381)
    && /listen\('tip:\/\/notch-hover-leave', \(\) => \{[\s\S]{0,200}if \(inlineModule\) return;/.test(notchJsV1381));

  // 3. 새 검증 E2E
  check('v1.38.1 — E2E 가 바깥 클릭 종료·커서 이탈 유지·iframe 클릭 유지를 잰다',
    e2eV1381.includes('tip://notch-external-click') && e2eV1381.includes('tip://notch-hover-leave')
    && e2eV1381.includes('F2 — 커서 이탈(hover-leave)만으로는 인라인이 유지된다')
    && e2eV1381.includes('F3 — iframe 내부 클릭(부모 blur)으로는 닫히지 않는다')
    && e2eV1381.includes('F4 — 다른 앱 클릭이면 iframe 이 내려간다')
    && e2eV1381.includes('F5 — 다른 앱 클릭으로 닫은 뒤 다시 열면 반원부터'));
  check('v1.38.1 — README 버전·요약', read('README.md').includes('| v1.38.1 |')
    && read('README.md').includes('다른 앱을 클릭'));
}

/* -------------------- v1.39.0 — 맥 청소기 (mac-cleaner) -------------------- */
{
  const mcModule = read('modules/mac-cleaner/module.js');
  const cleanerRs = read('mac/src-tauri/src/cleaner.rs');
  const libV1390 = read('mac/src-tauri/src/lib.rs');
  const buildV1390 = read('mac/src-tauri/build.rs');
  const capsV1390 = JSON.parse(capability);
  const swV1390 = read('sw.js');

  check('v1.39.0 — 맥 청소기가 Mac 전용 · Mac 화면 도구 분류',
    /id: 'mac-cleaner',[\s\S]{0,240}category: 'mac',/.test(mcModule) && /macOnly: true/.test(mcModule));
  check('v1.39.0 — 네 탭 순서(캐시·설치파일 → 앱 완전 삭제 → 용량 분석 → 빌드 찌꺼기)',
    /캐시·설치파일[\s\S]{0,260}앱 완전 삭제[\s\S]{0,260}용량 분석[\s\S]{0,260}빌드 찌꺼기/.test(mcModule));
  check('v1.39.0 — 지우기는 휴지통 API 만(영구 삭제·rm 없음)',
    cleanerRs.includes('trashItemAtURL_resultingItemURL_error')
    && !/remove_dir_all|remove_file|Command::new\("rm"\)|rm -rf/.test(cleanerRs));
  check('v1.39.0 — 시스템·보안 핵심 경로 차단',
    cleanerRs.includes('"/System"') && cleanerRs.includes('"/Library"') && cleanerRs.includes('"/usr"')
    && cleanerRs.includes('".ssh"') && cleanerRs.includes('".gnupg"') && cleanerRs.includes('blocked_reason'));
  check('v1.39.0 — 검사 목록에 없던 경로는 휴지통에서 거부',
    /fn cleaner_trash/.test(cleanerRs) && cleanerRs.includes('이번 검사 목록에 없던 경로입니다'));
  check('v1.39.0 — 실행 중인 브라우저·앱 캐시 자동 제외',
    cleanerRs.includes('BROWSERS') && cleanerRs.includes('실행 중인 앱의 캐시라 남겨 둡니다')
    && cleanerRs.includes('실행 중이라 남겨 둡니다'));
  check('v1.39.0 — 최근 7일 프로젝트 기본 보호',
    cleanerRs.includes('RECENT_DAYS') && cleanerRs.includes('일 안에 고친 프로젝트라 남겨 둡니다'));
  check('v1.39.0 — DerivedData · node_modules · target · .next · venv 스캔',
    cleanerRs.includes('DerivedData') && cleanerRs.includes('"node_modules"') && cleanerRs.includes('"target"')
    && cleanerRs.includes('".next"') && cleanerRs.includes('".venv"'));
  check('v1.39.0 — 설치파일은 14일 지난 .dmg/.pkg',
    cleanerRs.includes('INSTALLER_DAYS: i64 = 14') && cleanerRs.includes('"dmg"') && cleanerRs.includes('"pkg"'));
  check('v1.39.0 — 확인은 인라인 UI(window.confirm 금지)',
    mcModule.includes('mc-confirm') && !/window\.confirm|window\.alert|window\.prompt/.test(mcModule));
  check('v1.39.0 — 커맨드 등록 · 창별 권한',
    libV1390.includes('cleaner::cleaner_scan') && libV1390.includes('cleaner::cleaner_trash')
    && buildV1390.includes('"cleaner_scan"') && buildV1390.includes('"cleaner_trash"')
    && capsV1390.permissions.includes('allow-cleaner-scan') && capsV1390.permissions.includes('allow-cleaner-trash'));
  check('v1.39.0 — 오프라인 캐시에 모듈', swV1390.includes("'./modules/mac-cleaner/module.js'"));
  check('v1.39.0 — 전용 E2E 준비', exists('tools/v1390-e2e.mjs') && read('tools/v1390-e2e.mjs').includes('v1.39.0'));
  check('v1.39.0 — README 버전·요약',
    read('README.md').includes('| v1.39.0 |') && read('README.md').includes('맥 청소기'));
}

/* --------- v1.40.0 — Impeccable·anti-slop 1·2순위(조사·줄바꿈·스크롤 단서·글리프→SVG·웹 상태·시각 검수) --------- */
{
  const josaJs = exists('js/josa.js') ? read('js/josa.js') : '';
  const uiV1400 = read('js/ui.js');
  const appJsV1400 = read('js/app.js');
  const swV1400 = read('sw.js');
  const imageEditorV1400 = read('modules/image-editor/module.js');
  const macCleanerV1400 = read('modules/mac-cleaner/module.js');

  // 1. 조사 — 하나의 도우미로 고르고, 오프라인 부트에도 함께 받는다.
  check('v1.40.0 — 조사 도우미(js/josa.js) · app.js import · 오프라인 캐시',
    josaJs.includes('export function josa(') && josaJs.includes('export function withJosa(')
    && /import \{[^}]*\bjosa\b[^}]*\} from '\.\/josa\.js'/.test(appJsV1400)
    && swV1400.includes("'./js/josa.js'"));

  // 2. 주석 밖에 `을(를)` 류가 남아 있지 않은가 — 30곳을 걷어 낸 회귀 방지.
  const stripComments = (text) => text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:'"\\])\/\/[^\n]*/g, '$1');
  const josaLeft = [];
  for (const dir of ['js', 'modules']) {
    for (const file of filesUnder(dir)) {
      const body = stripComments(read(file));
      if (/(을\(를\)|이\(가\)|은\(는\)|를\(을\)|가\(이\)|는\(은\))/.test(body)) josaLeft.push(file);
    }
  }
  check('v1.40.0 — 화면 문구에 기계식 조사(을(를)·이(가)·은(는)) 없음', josaLeft.length === 0, josaLeft.slice(0, 4).join(' / '));

  // 3. 한글은 띄어쓰기에서 끊는다(keep-all), 낱말이 줄보다 길 때만 글자 단위로.
  check('v1.40.0 — 한글 줄바꿈(keep-all · break-word)',
    /body \{\s*word-break: keep-all;\s*overflow-wrap: break-word;\s*\}/.test(appCss)
    && !/body \{[^}]*overflow-wrap: anywhere/.test(appCss));

  // 4. 가로로 넘치는 줄은 끝이 흐려지는 단서를 단다(js/ui.js hscrollHint).
  check('v1.40.0 — 가로 스크롤 단서(hscrollHint · data-hscroll 마스크)',
    /export function hscrollHint\(node, \{ activeSelector = '' \} = \{\}\)/.test(uiV1400)
    && /\[data-hscroll\]\.is-more-end \{/.test(appCss) && /\[data-hscroll\]\.is-more-start \{/.test(appCss)
    && /hscrollHint\(bar, \{ activeSelector: '\.home-filter\[aria-pressed="true"\]' \}\)/.test(appJsV1400));

  // 5. 글리프 문자 대신 인라인 SVG 한 벌(16px · stroke 1.8)과 상태 아이콘 함수.
  check('v1.40.0 — 글리프 문자를 SVG 아이콘으로(되돌리기·다시실행·바꾸기·반전)',
    ['undo:', 'redo:', 'swap:', 'flipH:', 'flipV:'].every((key) => uiV1400.includes(key))
    && ['modules/image-editor/module.js', 'modules/qr-gen/module.js', 'modules/doc-scanner/module.js', 'modules/color-tools/module.js']
      .every((file) => !/[↶↷↺↻⇄⇅]/.test(stripComments(read(file)))));
  check('v1.40.0 — 알림 아이콘은 statusIcon 한 곳',
    /export function statusIcon\(kind\)/.test(uiV1400)
    && ['doc-reader', 'img-converter', 'pdf-tools'].every((id) => read(`modules/${id}/module.js`).includes('statusIcon(')));

  // 6. 맥 전용 모듈의 웹 화면은 고장난 컨트롤 대신 안내 카드 한 장.
  check('v1.40.0 — 맥 청소기 웹 화면은 안내 카드',
    macCleanerV1400.includes('mc-web-card') && macCleanerV1400.includes('맥 청소기는 Mac 앱에서 쓸 수 있습니다')
    && macCleanerV1400.includes('웹(PWA)에서는 읽을 수 없어'));

  // 7. 데스크톱에서 상단 바·본문 열이 같은 1080px 축에 선다.
  check('v1.40.0 — 데스크톱 1080 열 정렬',
    /\.home-shell \{\s*width: 100%;\s*max-width: 1080px;\s*margin: 0 auto;\s*\}/.test(appCss)
    && /@media \(min-width: 1112px\) \{\s*\.topbar \{\s*padding-left: calc\(\(100vw - 1080px\) \/ 2\)/.test(appCss));

  // 8. placeholder — 다크 카드 위에서도 4.5:1.
  check('v1.40.0 — placeholder 색(다크 포함)',
    /input::placeholder,\s*textarea::placeholder \{\s*color: var\(--muted-2\);\s*opacity: 1;\s*\}/.test(appCss));

  // 9. 대비가 모자랐던 두 곳(고른 맵 설명 · 통과 배지)의 글자색.
  check('v1.40.0 — 고른 맵 설명·통과 배지 대비',
    /\.gm-map\.is-on \.gm-map-text span \{ color: var\(--accent-ink\); \}/.test(appCss)
    && /\.ct-badge\.pass \{[^}]*color-mix\(in srgb, var\(--good\) 78%, var\(--text\)\)/.test(appCss));

  // 10. 시각 검수 스크립트 — 콘솔 오류·가로 오버플로·조사·대비를 모두 센다.
  const auditV1400 = exists('tools/visual-audit.mjs') ? read('tools/visual-audit.mjs') : '';
  check('v1.40.0 — Playwright 시각 검수 스크립트',
    auditV1400.includes('visual-audit') && auditV1400.includes('scrollWidth - docEl.clientWidth')
    && auditV1400.includes('placeholders') && auditV1400.includes('을\\(를\\)') && auditV1400.includes('pageerror'));

  // 11. README
  check('v1.40.0 — README 버전·요약',
    read('README.md').includes('| v1.40.0 |') && read('README.md').includes('시각 검수'));
}


/* ------------------------------ v1.41.0 물방울 UI(엣지 독 · 노치 물방울) ------------------------------ */

{
  // 1. 새 파일 — 엣지 독 판·도형 계산과 도형 단위 검사.
  check('v1.41.0 — 엣지 독 파일 4종', ['edge-dock.html', 'css/edge-dock.css', 'js/edge-dock.js', 'js/bubble-geom.js']
    .every((path) => exists(path)));
  check('v1.41.0 — 물방울 도형 검사 스크립트', exists('tools/v1410-e2e.mjs')
    && read('tools/v1410-e2e.mjs').includes('좌우 패스가 정확한 거울'));

  // 2. 도형 — 오른쪽 기준 한 번 그리고 왼쪽은 x·sweep 을 뒤집는다.
  const geom = read('js/bubble-geom.js');
  check('v1.41.0 — 필렛 도형 두 가지(독·노치)와 미러링', geom.includes('export function dockBubblePath')
    && geom.includes('export function islandBubblePath') && geom.includes('mirror ? 1 - value : value')
    && geom.includes('mirror ? width - value : value'));

  // 3. 엣지 독 — 창·자동 숨김·크기 통보.
  const dockRs = read('mac/src-tauri/src/edge_dock.rs');
  check('v1.41.0 — 엣지 독 NSPanel·자동 숨김 감시·베젤 배치', dockRs.includes('notch::pin_edge')
    && dockRs.includes('EDGE_WATCH_TICK') && dockRs.includes('EDGE_AWAY_DELAY') && dockRs.includes('notch::place_edge'));
  check('v1.41.0 — 베젤 배치가 좌우 대칭', read('mac/src-tauri/src/notch.rs').includes('pub fn place_edge')
    && read('mac/src-tauri/src/notch.rs').includes('frame_x + frame_w - width'));
  const dockJs = read('js/edge-dock.js');
  check('v1.41.0 — 엣지 독이 잰 크기를 창에 알린다', dockJs.includes("invoke('edge_dock_resize'")
    && dockJs.includes('dockBubblePath(') && dockJs.includes('edge_dock_peek'));
  check('v1.41.0 — 배터리는 잔량이 적을 때만 경고색', dockJs.includes("id === 'battery' ? toneOf(100 - clamped) : toneOf(clamped)"));

  // 4. 노치 물방울 — 아이콘 줄 · 판 밖 카드 · ESC 순서.
  const notchHtml = read('notch.html');
  const notchJs = read('js/notch.js');
  const notchCss = read('css/notch.css');
  check('v1.41.0 — 노치 아이콘 줄·물방울 판', notchHtml.includes('id="island-rail"')
    && notchHtml.includes('id="island-bubble"') && notchHtml.includes('id="ib-path"'));
  check('v1.41.0 — 카드는 판 밖에 매달린다', notchCss.includes('.island-bubble {') && notchCss.includes('.ib-shape path')
    && notchJs.includes('islandBubblePath({'));
  check('v1.41.0 — 판 높이 = 아이콘 줄, 창 높이 = 판+카드', notchJs.includes('function islandSheetHeight')
    && notchJs.includes('const windowHeight = Math.min(600, height + islandBubbleHeight());'));
  check('v1.41.0 — ESC 는 카드부터 닫는다', notchJs.includes('if (islandKind) {\n      closeIslandBubble();'));
  check('v1.41.0 — 인라인 모듈·다른 앱 접힘 회귀 없음', notchJs.includes('notch_inline_hold')
    && notchHtml.includes('id="notch-module"'));

  // 5. 설정 — 값·스위치·위치.
  const store = read('js/store.js');
  check('v1.41.0 — 엣지 독 저장값(사용·위치·자동 숨김·링)', store.includes("const EDGE_DOCK_KEY = 'tip.edgeDock.v1'")
    && store.includes('export function setEdgeDockSide') && store.includes('export function setEdgeDockAutoHide')
    && store.includes('export function setEdgeDockRing') && store.includes('edgeDockCache = null;'));
  const appSource = read('js/app.js');
  check('v1.41.0 — 환경설정 항목과 Rust 통보', appSource.includes('function edgeDockSection')
    && appSource.includes('function syncEdgeDock') && appSource.includes("invokeTauri('edge_dock_apply'")
    && appSource.includes('edgeDockSection(render)'));

  // 6. 오프라인·Mac 번들에 함께 들어간다.
  check('v1.41.0 — sw.js 미리 받기 목록', read('sw.js').includes("'./edge-dock.html'")
    && read('sw.js').includes("'./js/bubble-geom.js'") && read('sw.js').includes("'./css/edge-dock.css'"));
  check('v1.41.0 — Mac 번들 복사 목록', read('mac/scripts/collect-web.sh').includes('edge-dock.html'));

  // 7. README
  check('v1.41.0 — README 버전표·기능 표', read('README.md').includes('| v1.41.0 |')
    && read('README.md').includes('**엣지 독** (v1.41.0)'));
}

/* ------------------------------ v1.42.0 음성 인식 엔진 선택 (tinyasr 기본 · whisper.cpp 다국어) ------------------------------ */
{
  const v142Video = read('mac/src-tauri/src/video.rs');
  const v142Voice = read('mac/src-tauri/src/voice.rs');
  const v142Cargo = read('mac/src-tauri/Cargo.toml');
  const v142Stt = read('js/stt.js');
  const v142VoiceModule = read('modules/voice-recorder/module.js');
  const v142Ve = read('modules/video-editor/module.js');

  // 1. tinyasr — 소스를 저장소에 넣고 path 의존(모델 1.4GB 가 있는 원본 저장소를 통째로 받지 않는다).
  check('v1.42.0 — tinyasr 소스 벤더링(원본 커밋 표시)', exists('mac/src-tauri/tinyasr/Cargo.toml')
    && exists('mac/src-tauri/tinyasr/src/lib.rs') && exists('mac/src-tauri/tinyasr/LICENSE')
    && read('mac/src-tauri/tinyasr/VENDORED.md').includes('c2e03f26442ab2e4b9e14c3919a85eede2f86d84')
    && read('mac/src-tauri/tinyasr/VENDORED.md').includes('Apache License 2.0'));
  check('v1.42.0 — Cargo.toml 이 tinyasr(경로)·flate2 를 쓰고 Rust 1.85', v142Cargo.includes('tinyasr = { path = "tinyasr" }')
    && v142Cargo.includes('flate2 = { version = "1", default-features = false, features = ["rust_backend"] }')
    && /rust-version = "1\.85"/.test(v142Cargo));
  check('v1.42.0 — tinyasr 모델 자산 주소·크기·SHA-256 고정', v142Video.includes('https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/ko.tzf.gz')
    && v142Video.includes('90628502ceb88b0d06f7d47a0d01f2a2c5be7ff5df940050c8a58837396a24f0')
    && /TINYASR_MODEL_GZ_BYTES: u64 = 37_771_646/.test(v142Video) && /TINYASR_MODEL_BYTES: u64 = 42_241_406/.test(v142Video)
    && v142Video.includes('https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/silero_vad.onnx.gz')
    && v142Video.includes('4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13')
    && /TINYASR_VAD_GZ_BYTES: u64 = 1_936_861/.test(v142Video) && /TINYASR_VAD_BYTES: u64 = 2_204_103/.test(v142Video));
  check('v1.42.0 — tinyasr 크기·해시가 다르면 저장하지 않는다', /tinyasr 모델 크기가 다릅니다/.test(v142Video)
    && /tinyasr 모델의 해시가 다릅니다/.test(v142Video) && /silero_vad 해시가 다릅니다/.test(v142Video)
    && /fn unpack_gzip/.test(v142Video) && /GzDecoder::new/.test(v142Video));
  check('v1.42.0 — tinyasr 를 라이브러리로 직접 부른다(외부 실행 파일 없음)', /tinyasr::Models::load_file\(model, vad\)/.test(v142Video)
    && /tinyasr::Transcription::new\(&models, language, tinyasr::DEFAULT_BEAM\)/.test(v142Video)
    && /set_threads\(threads\)/.test(v142Video) && !/tinyasr-cli/.test(v142Video));
  check('v1.42.0 — 16kHz 모노 WAV 를 읽어 단어 시각으로 구간을 만든다', /fn read_wav_pcm16/.test(v142Video)
    && /channels != 1 \|\| bits != 16 \|\| rate != 16000/.test(v142Video)
    && /fn push_tinyasr_piece/.test(v142Video) && /word\.join/.test(v142Video) && /first\.start/.test(v142Video));

  // 2. 두 엔진 — whisper.cpp 경로는 그대로 남고, 고른 엔진만 내려받는다.
  check('v1.42.0 — 엔진 id 정규화(빈 값은 tinyasr)', /pub\(crate\) fn stt_engine_id/.test(v142Video)
    && /pub\(crate\) const STT_DEFAULT_ENGINE: &str = "tinyasr"/.test(v142Video)
    && /"whisper" \| "whisper\.cpp"/.test(v142Video));
  check('v1.42.0 — 상태가 두 엔진을 따로 알려 준다', /pub struct SttStatus/.test(v142Video)
    && /pub tinyasr: SttEngineStatus/.test(v142Video) && /pub whisper: SttEngineStatus/.test(v142Video)
    && /fn tinyasr_status/.test(v142Video) && /fn whisper_status/.test(v142Video));
  check('v1.42.0 — 받기는 고른 엔진 것만(engine 인자)', /pub async fn video_whisper_download\(app: AppHandle, engine: Option<String>\)/.test(v142Video)
    && /if id == "whisper" \{\s*download_whisper\(&app\)\.await\?;\s*\} else \{\s*download_tinyasr\(&app\)\.await\?;/.test(v142Video)
    && /async fn download_whisper/.test(v142Video) && /async fn download_tinyasr/.test(v142Video));
  check('v1.42.0 — whisper 경로 보존(ggml 모델·whisper-cli 옵션)', /command\s*\.arg\("-m"\)/.test(v142Video)
    && /\.arg\("-oj"\)/.test(v142Video) && /\.arg\("--print-progress"\)/.test(v142Video)
    && /fn transcribe_with_whisper/.test(v142Video) && /MODEL_NAME: &str = "ggml-base\.bin"/.test(v142Video));
  check('v1.42.0 — 자막 요청이 엔진을 싣는다(기본 tinyasr, 한국어만)', /pub engine: String,/.test(v142Video)
    && /fn transcribe_with_tinyasr/.test(v142Video)
    && /tinyasr 는 한국어 모델만 받아 적습니다/.test(v142Video)
    && /\{ "stage": "transcribe", "percent": 4\.0 \+ percent \* 0\.96 \}/.test(v142Video));

  // 3. 회의록(voice.rs) — 고른 엔진으로 받아 적고 화자 분리(sherpa-onnx)는 그대로.
  check('v1.42.0 — 회의록 엔진 상태에 engine·stt·tinyasr·whisper', /pub engine: String,/.test(v142Voice)
    && /pub stt: bool,/.test(v142Voice) && /pub tinyasr: bool,/.test(v142Voice) && /pub whisper: bool,/.test(v142Voice)
    && /fn engine_status\(app: &AppHandle, engine: &str\)/.test(v142Voice));
  check('v1.42.0 — 녹음 뒤 자동 작업도 고른 엔진(voice_set_engine)', /pub fn voice_set_engine\(engine: String\) -> String/.test(v142Voice)
    && /static STT_ENGINE: Mutex<String>/.test(v142Voice) && /let engine = preferred_engine\(\);/.test(v142Voice));
  check('v1.42.0 — 받아 적기는 두 엔진 공용 stt_cues', /fn stt_cues\(app: &AppHandle, engine: &str/.test(v142Voice)
    && /crate::video::tinyasr_cues\(/.test(v142Voice) && /let mic_cues = stt_cues\(app, engine, &mic_wav, "ko", 8\.0, 70\.0\)\?;/.test(v142Voice)
    && /stt_cues\(app, engine, &partner_wav, "ko", 74\.0, 98\.0\)/.test(v142Voice)
    && /"whisper\.cpp" \} else \{ "tinyasr"/.test(v142Voice));
  check('v1.42.0 — 화자 분리(sherpa-onnx)는 그대로', /const SHERPA_ENGINE/.test(v142Voice)
    && /fn install_sherpa/.test(v142Voice) && /fn diarize/.test(v142Voice)
    && /crate::video::whisper_paths\(app\)/.test(v142Voice));
  check('v1.42.0 — voice_set_engine 커맨드 등록(build.rs·lib.rs·capabilities)', appBuildRs.includes('"voice_set_engine"')
    && lib.includes('voice::voice_set_engine') && capJson.permissions.includes('allow-voice-set-engine'));

  // 4. 화면 — 두 화면이 같은 고른 값(localStorage)을 쓰고, 엔진마다 준비 상태·크기를 보여 준다.
  check('v1.42.0 — js/stt.js 공용 선택 값', exists('js/stt.js') && v142Stt.includes("STT_ENGINE_KEY = 'tip.sttEngine.v1'")
    && v142Stt.includes("id: 'tinyasr'") && v142Stt.includes("id: 'whisper'")
    && v142Stt.includes('export function getSttEngine') && v142Stt.includes('export function setSttEngine')
    && v142Stt.includes('export function syncSttEngine') && v142Stt.includes("invoke('voice_set_engine'")
    && v142Stt.includes('export function onSttEngineChange'));
  check('v1.42.0 — 녹음 화면 [음성 인식] 선택', v142VoiceModule.includes('id="vr-stt-engine"')
    && v142VoiceModule.includes('setSttEngine(engineSelectEl.value)') && v142VoiceModule.includes('voiceEngineDownload(sttEngine)')
    && v142VoiceModule.includes('voiceTranscribe(name, speakerCount, sttEngine)') && v142VoiceModule.includes('syncSttEngine(sttEngine)'));
  check('v1.42.0 — 영상 편집 자동 자막 창 [엔진] 선택', v142Ve.includes("field('엔진', engine)")
    && v142Ve.includes("invoke('video_whisper_download', { engine: current })")
    && v142Ve.includes('engine: current,') && v142Ve.includes('language.disabled = koreanOnly')
    && v142Ve.includes('function loadStt()') && v142Ve.includes("invoke('video_whisper_status')"));
  check('v1.42.0 — js/stt.js 오프라인 프리캐시', read('sw.js').includes("'./js/stt.js'")
    && read('sw.js').includes("'tip-v1.42.0'"));
  check('v1.42.0 — README 버전표·기능 안내', read('README.md').includes('| v1.42.0 |')
    && read('README.md').includes('tinyasr'));
}

/* ------------------------------ 결과 ------------------------------ */

const width = String(passes.length + fails.length).length;
console.log(`TIP v${VERSION} 사전 점검 — 통과 ${passes.length} / 실패 ${fails.length}`);
if (fails.length) {
  fails.forEach((line, index) => console.log(`  ${String(index + 1).padStart(width)}. ✗ ${line}`));
  process.exit(1);
}
console.log('  ✓ 전부 통과');
