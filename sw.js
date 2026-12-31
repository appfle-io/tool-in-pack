/* TIP app shell — precache the app shell and bump CACHE_VERSION on each deploy. */

const CACHE_VERSION = 'tip-v1.42.0';
const APP_SHELL = [
  './',
  './index.html',
  './notch.html',
  './recorder.html',
  './search.html',
  './clipboard.html',
  // v1.35.0 — 메뉴 막대 아이콘 아래 팝오버(7종이 한 창을 나눠 쓴다)
  './menubar.html',
  './sticky.html',
  // v1.30.0 — 마우스 커서 자리 원형 퀵 런처(별도 창)
  './radial.html',
  // v1.41.0 — 화면 베젤 물방울 독(엣지 독)
  './edge-dock.html',
  './address-frame.html',
  './postcode.html',
  './postcode-done.html',
  './manifest.json',
  './css/app.css',
  './css/notch.css',
  './css/search.css',
  './css/clipboard.css',
  './css/menubar.css',
  // v1.41.0 — 엣지 독 판
  './css/edge-dock.css',
  './css/sticky.css',
  './vendor/fonts/PretendardVariable.woff2',
  // v1.32.0 — 이미지 편집 글꼴 7종(오프라인에서도 같은 모양)
  './vendor/fonts/TipMyeongjo.woff2',
  './vendor/fonts/TipBlack.woff2',
  './vendor/fonts/TipRound.woff2',
  './vendor/fonts/TipBrush.woff2',
  './vendor/fonts/TipPixel.woff2',
  './vendor/fonts/TipMono.woff2',
  './vendor/fonts/TipGowun.woff2',
  './js/app.js',
  // v1.40.0 — 한국어 조사(을/를·이/가·은/는) 고르기. app.js 가 import 하므로 오프라인 부트에도 함께 받아 둔다.
  './js/josa.js',
  // v1.38.0 — 노치 인라인 모듈 iframe 부트(모듈 그래프보다 먼저 도는 평범한 스크립트)
  './js/embed-boot.js',
  // v1.28.0 — 홈 상단 검색·분류 필터·접힌 분류의 상태 저장과 모듈 찾기 말뭉치
  './js/home-view.js',
  './js/module-keywords.js',
  './js/ui.js',
  './js/store.js',
  './js/quickbar.js',
  './js/dial.js',
  // v1.30.0 — 원형 퀵 런처 화면
  './js/radial.js',
  // v1.41.0 — 엣지 독 화면과 물방울 도형 계산(노치 물방울도 같이 쓴다)
  './js/edge-dock.js',
  './js/bubble-geom.js',
  './js/notch.js',
  './js/search.js',
  './js/clipboard-panel.js',
  // v1.35.0 — 메뉴 막대 팝오버 화면
  './js/menubar-popover.js',
  // v1.35.1 — 임시 보관함 저장소 다리(노치·팝오버·반원이 같이 쓴다)
  './js/shelf-store.js',
  './js/sticky.js',
  // v1.36.2 — 패널 입력칸 공통 단축키(⌘A·⌘C·⌘V·⌘X·⌘Z)
  './js/panel-edit.js',
  './js/calc.js',
  './js/chosung.js',
  './js/snippets.js',
  './js/game-kit.js',
  './js/feature-settings.js',
  // v1.33.0 — 창 분할 배치 표와 메뉴 막대 아이콘 다리
  './js/snap-actions.js',
  './js/menubar.js',
  './js/timer-store.js',
  './js/recent.js',
  './js/continue.js',
  './js/typing.js',
  './js/mosaic.js',
  './js/backup.js',
  './js/voice.js',
  // v1.42.0 — 음성 인식 엔진 고르기(tinyasr 기본 · whisper.cpp 다국어). 녹음·영상 편집이 같이 쓴다.
  './js/stt.js',
  './js/recorder.js',
  './js/postcode.js',
  './js/postcode-done.js',
  // v1.33.1 — 주소 검색 창(address-frame.html)이 쓰는 다리. 빠져 있어 오프라인에서 주소 창이 비었다.
  './js/address-frame.js',
  './modules/registry.js',
  './modules/voice-recorder/module.js',
  './modules/clipboard-history/module.js',
  './modules/address-search/module.js',
  './modules/parcel-tracker/module.js',
  './modules/doc-reader/module.js',
  './modules/doc-reader/renderers.js',
  './modules/doc-reader/pdf-viewer.js',
  './modules/doc-reader/hwp.js',
  './modules/doc-reader/hwpx.js',
  // v1.26.0 — 문서 리더 확장: 스프레드시트·Word·ODT·RTF·EPUB·PPTX·텍스트
  './modules/doc-reader/sanitize.js',
  './modules/doc-reader/ooxml.js',
  './modules/doc-reader/findbar.js',
  './modules/doc-reader/textdoc.js',
  './modules/doc-reader/spreadsheet.js',
  './modules/doc-reader/docx.js',
  './modules/doc-reader/odt.js',
  './modules/doc-reader/rtf.js',
  './modules/doc-reader/epub.js',
  './modules/doc-reader/pptx.js',
  './modules/doc-reader/legacy-doc.js',
  './modules/img-converter/module.js',
  './modules/img-converter/encoders.js',
  './modules/pdf-tools/module.js',
  // v1.31.0 — 서류 스캔 · 문서 펴기
  './modules/doc-scanner/module.js',
  './modules/photo-privacy/module.js',
  './modules/photo-privacy/exif.js',
  './modules/qr-gen/module.js',
  './modules/dev-tools/module.js',
  // v1.31.0 — 글자 수 세기 + 비교·줄 정리 통합
  './modules/text-tools/module.js',
  './modules/regex-tester/module.js',
  './modules/color-tools/module.js',
  './modules/icon-gen/module.js',
  './modules/ocr-reader/module.js',
  './modules/file-compress/module.js',
  // v1.36.1 — 한글 자소 복구 · 안깨짐 ZIP
  './modules/hangul-nfc/module.js',
  './modules/video-editor/module.js',
  './modules/video-editor/model.js',
  './modules/image-editor/module.js',
  // v1.31.0 — 이미지 편집 색감·블러 픽셀 보정(iOS 사파리 포함)
  './modules/image-editor/pixels.js',
  './modules/md-editor/module.js',
  './modules/unit-converter/module.js',
  './modules/currency-calc/module.js',
  './modules/address-search/romanize.js',
  './modules/sticky-notes/module.js',
  './modules/screen-picker/module.js',
  './modules/window-snap/module.js',
  './modules/bulk-rename/module.js',
  './modules/snippets/module.js',
  './modules/timer/module.js',
  './modules/date-calc/module.js',
  './modules/typing-converter/module.js',
  './modules/screenshot-annotate/module.js',
  './modules/draw-lots/module.js',
  './modules/ladder-game/module.js',
  './modules/race-game/module.js',
  // v1.27.0 — 택시 미터기(요금 계산·시계외 감지·전광판)
  './modules/taxi-meter/module.js',
  './modules/taxi-meter/fare.js',
  './modules/taxi-meter/geofence.js',
  './modules/taxi-meter/panel.js',
  // v1.34.0 — 네트워크 · 도메인(공인 IP·DNS·RDAP) · 시스템 모니터(Mac 전용)
  './modules/network-domain/module.js',
  './modules/system-monitor/module.js',
  // v1.36.0 — 번역(Mac 전용 · Apple 온디바이스)
  './modules/translator/module.js',
  // v1.39.0 — 맥 청소기(Mac 전용)
  './modules/mac-cleaner/module.js',
  './vendor/heic2any.min.js',
  './vendor/pdfjs/pdf.min.js',
  './vendor/pdfjs/pdf.worker.min.js',
  './vendor/jszip/jszip.min.js',
  './vendor/xlsx/xlsx.mjs',
  './vendor/hwpjs/hwp.esm.js',
  './vendor/pdf-lib/pdf-lib.min.js',
  './vendor/qrcode/qrcode.mjs',
  './vendor/marked/marked.esm.js',
  './vendor/dompurify/purify.min.js',
  './vendor/gifenc/gifenc.esm.js',
  './vendor/tesseract/tesseract.min.js',
  './vendor/tesseract/worker.min.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon-180.png',
  './icons/favicon.png',
  './icons/favicon-32.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) => Promise.allSettled(APP_SHELL.map((url) => cache.add(new Request(url, { cache: 'reload' })))))
      .then(() => self.skipWaiting())
  );
});

/* OCR 언어 데이터 캐시는 버전과 무관하게 남긴다(다시 받지 않게). */
const KEPT_CACHES = /^tip-ocr-lang-/;

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key !== CACHE_VERSION && !KEPT_CACHES.test(key)).map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

// 환경설정 → 앱 업데이트 확인: 대기 중인 새 워커를 바로 활성화한다(v1.10.0).
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Navigation: network first (fresh shell on deploy), fall back to cache offline.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_VERSION).then((cache) => cache.put('./index.html', copy)).catch(() => {});
          return response;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  // OCR 언어 데이터(.traineddata.gz)는 용량이 커서 프리캐시에 넣지 않는다.
  // ocr-reader 모듈이 최초 OCR 실행 때 CacheStorage('tip-ocr-lang-v1')에 직접 넣고,
  // 아래 caches.match()가 그 캐시까지 함께 찾으므로 이후 워커의 fetch도 오프라인에서 해결된다.
  const isOcrLang = /\/vendor\/tesseract\/lang\/[^/]+\.traineddata\.gz$/.test(url.pathname);

  // Everything else: cache first, then network (and cache the result).
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request)
        .then((response) => {
          if (response.ok && !isOcrLang) {
            const copy = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return response;
        })
        .catch(() => cached);
    })
  );
});
