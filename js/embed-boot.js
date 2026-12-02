/* TIP · 노치 인라인 모듈 부트 (v1.38.0)
 *
 * 노치 창(notch.html)이 index.html?module=<id>&embed=notch 를 iframe 으로 담았을 때,
 * 모듈 그래프가 읽히기 **전에** 이 스크립트가 먼저 돈다(평범한 <script>, 모듈 아님).
 *
 *  1. <html data-embed="notch"> — css/app.css 가 상단 바(.topbar)·모듈 제목줄(.screen-bar)을
 *     숨기고 여백을 줄인다. 노치 머리글에 이미 모듈 이름과 닫기가 있다.
 *  2. Tauri 가 iframe 에 IPC 를 넣어 주지 않는 경우에도 모듈이 동작하도록 부모 창의
 *     __TAURI__ / __TAURI_INTERNALS__ 를 물려받는다(같은 출처라 읽을 수 있다).
 *  3. ESC — 모듈이 먼저 처리하지 않았으면(대화상자 닫기 등) 노치에 닫으라고 알린다.
 *     iframe 안의 키 입력은 부모 문서로 올라오지 않아 postMessage 로 잇는다.
 */

(function () {
  try {
    var params = new URLSearchParams(location.search);
    if (params.get('embed') !== 'notch') return;
    document.documentElement.setAttribute('data-embed', 'notch');

    if (window.parent && window.parent !== window) {
      if (!window.__TAURI__ && window.parent.__TAURI__) {
        window.__TAURI__ = window.parent.__TAURI__;
      }
      if (!window.__TAURI_INTERNALS__ && window.parent.__TAURI_INTERNALS__) {
        window.__TAURI_INTERNALS__ = window.parent.__TAURI_INTERNALS__;
      }
    }

    window.addEventListener('keydown', function (event) {
      if (event.key !== 'Escape') return;
      // 모듈의 대화상자·전체화면 편집이 ESC 를 먼저 가져갔으면(defaultPrevented) 닫지 않는다.
      setTimeout(function () {
        if (event.defaultPrevented) return;
        try {
          window.parent.postMessage({ type: 'tip:inline-close' }, '*');
        } catch (e) { /* 부모가 없으면 그만 */ }
      }, 0);
    });
  } catch (e) {
    /* 주소를 읽지 못하면 평소 앱 화면 그대로 */
  }
})();
