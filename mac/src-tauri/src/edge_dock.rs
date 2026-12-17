// TIP · 엣지 독 창 (v1.41.0, macOS 앱 전용)
//
// 화면 오른쪽(또는 왼쪽) 베젤에 붙는 물방울 독. 화면(js/edge-dock.js)이 링과 카드를 그리고,
// 이 파일은 **창 하나**를 만들고 자리·크기·보이기를 맡는다.
//
//   · 자리   화면 베젤에 밀착하고 세로 가운데(notch::place_edge). 주 화면 기준이다.
//   · 크기   닫힘 = 기둥 폭(72) × 기둥 높이, 열림 = 기둥 + 카드. 화면이 잰 값을 그대로 쓴다
//            (edge_dock_resize) — 글자가 길어져 카드가 커져도 창이 모자라 잘리지 않는다.
//   · 보이기  '자동 숨김'(기본)이면 평소 창을 숨기고, 커서가 베젤에 닿으면 보인다.
//            140ms 마다 커서를 살피는 스레드가 그 일을 한다(손쉬운 사용 권한 불필요).
//            커서가 기둥에서 멀어지면 다시 숨긴다 — 카드가 열려 있는 동안은 숨기지 않는다.
//
// NSPanel 로 만들어(notch::pin_edge) 다른 앱을 전체화면으로 써도 그 Space 위에 뜨고,
// 클릭해도 그 앱의 포커스를 빼앗지 않는다. 레벨 26 — 메뉴 막대(24) 위, 노치(27) 아래.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use tauri::{AppHandle, Emitter, Manager, WebviewWindow, WebviewWindowBuilder, WebviewUrl};

use crate::notch;

/// 창 라벨 — capabilities/default.json 의 windows 목록과 같아야 한다.
const EDGE_LABEL: &str = "edge-dock";

/// 기둥 폭·높이 기본값(논리 pt) — 화면이 첫 layout 에서 잰 값으로 곧바로 바뀐다.
const EDGE_CLOSED_W: f64 = 72.0;
const EDGE_CLOSED_H: f64 = 360.0;
/// 카드가 열렸을 때의 기본 크기(기둥 72 + 카드 292).
const EDGE_OPEN_W: f64 = 364.0;
const EDGE_OPEN_H: f64 = 360.0;
/// 받아들이는 크기 한계 — 잘못된 값(NaN·0)으로 창이 사라지지 않게.
const EDGE_MIN_W: f64 = 48.0;
const EDGE_MAX_W: f64 = 1200.0;
const EDGE_MIN_H: f64 = 120.0;
const EDGE_MAX_H: f64 = 1400.0;
/// 커서가 베젤에 '닿았다'고 보는 거리(논리 pt).
const EDGE_HOT_ZONE: f64 = 3.0;
/// 기둥 세로 범위 밖으로 이만큼 벗어나면 '떠났다'로 본다.
const EDGE_VERTICAL_SLACK: f64 = 10.0;
/// 커서가 떠난 뒤 창을 숨기기까지 기다리는 시간 — 지나가듯 스치고 나가는 경우를 위해.
const EDGE_AWAY_DELAY: Duration = Duration::from_millis(900);
/// 커서 감시 주기.
const EDGE_WATCH_TICK: Duration = Duration::from_millis(140);

static ENABLED: AtomicBool = AtomicBool::new(true);
static AUTO_HIDE: AtomicBool = AtomicBool::new(true);
/// 화면에 붙는 쪽 — true 면 왼쪽, false 면 오른쪽(기본).
static SIDE_LEFT: AtomicBool = AtomicBool::new(false);
/// 카드가 열려 있는지 — 열려 있는 동안에는 자동 숨김이 창을 숨기지 않는다.
static OPEN: AtomicBool = AtomicBool::new(false);
/// 커서 감시 스레드를 이미 띄웠는지.
static WATCHING: AtomicBool = AtomicBool::new(false);
/// 지금 크기 — (닫힘 폭, 닫힘 높이, 열림 폭, 열림 높이).
static SIZE: Mutex<(f64, f64, f64, f64)> = Mutex::new((
    EDGE_CLOSED_W,
    EDGE_CLOSED_H,
    EDGE_OPEN_W,
    EDGE_OPEN_H,
));

fn clamp(value: f64, lo: f64, hi: f64) -> f64 {
    if !value.is_finite() {
        return lo;
    }
    value.clamp(lo, hi)
}

fn sizes() -> (f64, f64, f64, f64) {
    SIZE.lock().map(|slot| *slot).unwrap_or((
        EDGE_CLOSED_W,
        EDGE_CLOSED_H,
        EDGE_OPEN_W,
        EDGE_OPEN_H,
    ))
}

/// 지금 보여야 하는 크기 — 카드가 열려 있으면 열림 크기.
fn current_size() -> (f64, f64) {
    let (closed_w, closed_h, open_w, open_h) = sizes();
    if OPEN.load(Ordering::Relaxed) {
        (open_w, open_h)
    } else {
        (closed_w, closed_h)
    }
}

/// 창이 없으면 만든다.
fn edge_dock_window(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    if let Some(win) = app.get_webview_window(EDGE_LABEL) {
        return Ok(win);
    }
    let (width, height) = current_size();
    let mut builder = WebviewWindowBuilder::new(app, EDGE_LABEL, WebviewUrl::App("edge-dock.html".into()))
        .title("TIP 엣지 독")
        .inner_size(width, height)
        .resizable(false)
        .maximizable(false)
        .minimizable(false)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .visible_on_all_workspaces(true)
        .skip_taskbar(true)
        .visible(false)
        .focused(false);
    // 클릭 한 번에 바로 반응한다(다른 앱이 앞에 있어도 첫 클릭이 먹는다).
    #[cfg(target_os = "macos")]
    {
        builder = builder.accept_first_mouse(true);
    }
    let win = builder.build()?;
    if !notch::pin_edge(&win) {
        eprintln!("[TIP] 엣지 독 창을 패널로 바꾸지 못했습니다 — 일반 창 배치로 물러섭니다");
    }
    Ok(win)
}

/// 창을 지금 크기로 제자리에 놓는다(화면 베젤 + 세로 가운데).
fn place(win: &WebviewWindow) -> bool {
    let (width, height) = current_size();
    let left = SIDE_LEFT.load(Ordering::Relaxed);
    if notch::place_edge(win, left, width, height) {
        return true;
    }
    // AppKit 을 못 쓰는 환경(문서 빌드 등) — 크기만이라도 맞춘다.
    let _ = win.set_size(tauri::Size::Logical(tauri::LogicalSize::new(width, height)));
    false
}

/// 창을 앞으로 올려 보인다 — 앱을 활성화하지 않는다(전체화면 앱 위에서도 보인다).
fn show(app: &AppHandle, win: &WebviewWindow) {
    place(win);
    if !notch::order_front_edge(win) {
        let _ = win.show();
        let _ = notch::order_front_edge(win);
    }
    let _ = app.emit_to(EDGE_LABEL, "tip://edge-dock-peek", true);
}

fn hide(win: &WebviewWindow) {
    let _ = win.hide();
}

/* ------------------------------ 커서 감시 ------------------------------ */

/// 자동 숨김 — 커서가 베젤에 닿으면 창을 보이고, 떠나면 숨긴다.
///
/// 한 번만 띄우고 계속 돈다(켜고 끄는 값은 매번 읽는다). 커서 위치는 NSEvent 로 읽으므로
/// 손쉬운 사용 권한이 필요 없고, 다른 앱을 쓰는 중에도 값이 온다.
fn start_watch(app: AppHandle) {
    if WATCHING.swap(true, Ordering::SeqCst) {
        return;
    }
    std::thread::spawn(move || {
        let mut away_since: Option<Instant> = None;
        loop {
            std::thread::sleep(EDGE_WATCH_TICK);
            if !ENABLED.load(Ordering::Relaxed) {
                away_since = None;
                continue;
            }
            let Some(win) = app.get_webview_window(EDGE_LABEL) else {
                continue;
            };
            if !AUTO_HIDE.load(Ordering::Relaxed) {
                // 늘 보이기 — 숨겨져 있으면 올린다.
                if !win.is_visible().unwrap_or(true) {
                    show(&app, &win);
                }
                away_since = None;
                continue;
            }

            let near = cursor_near_edge();
            let visible = win.is_visible().unwrap_or(true);
            let open = OPEN.load(Ordering::Relaxed);

            if near && !visible && !open {
                show(&app, &win);
                away_since = None;
                continue;
            }
            if visible && !near && !open {
                let since = *away_since.get_or_insert_with(Instant::now);
                if since.elapsed() >= EDGE_AWAY_DELAY {
                    hide(&win);
                    let _ = app.emit_to(EDGE_LABEL, "tip://edge-dock-peek", false);
                    away_since = None;
                }
            } else {
                away_since = None;
            }
        }
    });
}

/// 커서가 기둥의 베젤 쪽에 닿았는지 — 세로로는 기둥 높이 안이어야 한다.
fn cursor_near_edge() -> bool {
    let Some((cx, cy)) = notch::cursor_position() else {
        return false;
    };
    let Some((fx, fy, fw, fh)) = notch::main_screen_frame() else {
        return false;
    };
    let left = SIDE_LEFT.load(Ordering::Relaxed);
    let (_, closed_h, _, _) = sizes();
    let center_y = fy + fh / 2.0;
    let half = closed_h / 2.0 + EDGE_VERTICAL_SLACK;
    if cy < center_y - half || cy > center_y + half {
        return false;
    }
    let edge_x = if left { fx } else { fx + fw };
    (cx - edge_x).abs() <= EDGE_HOT_ZONE
}

/* ------------------------------ 커맨드 ------------------------------ */

/// 환경설정 값이 바뀔 때마다 부른다(앱을 켤 때도 한 번).
/// 꺼 두면 창을 숨기고, 켜 두면 만들고 — 자동 숨김이면 커서가 올 때만 보인다.
pub fn apply(app: &AppHandle, enabled: bool, side: &str, auto_hide: bool) {
    ENABLED.store(enabled, Ordering::Relaxed);
    AUTO_HIDE.store(auto_hide, Ordering::Relaxed);
    SIDE_LEFT.store(side == "left", Ordering::Relaxed);
    if !enabled {
        if let Some(win) = app.get_webview_window(EDGE_LABEL) {
            hide(&win);
        }
        return;
    }
    let win = match edge_dock_window(app) {
        Ok(win) => win,
        Err(error) => {
            eprintln!("[TIP] 엣지 독 창을 만들지 못했습니다: {error}");
            return;
        }
    };
    place(&win);
    if auto_hide {
        hide(&win);
    } else {
        show(app, &win);
    }
    start_watch(app.clone());
}

/// 화면이 잰 크기를 받아 창을 맞춘다 — 카드가 열리거나 닫힐 때마다 온다.
pub fn resize(app: &AppHandle, open: bool, width: f64, height: f64) {
    let width = clamp(width, EDGE_MIN_W, EDGE_MAX_W);
    let height = clamp(height, EDGE_MIN_H, EDGE_MAX_H);
    let changed = {
        let Ok(mut slot) = SIZE.lock() else { return };
        let before = *slot;
        if open {
            slot.2 = width;
            slot.3 = height;
        } else {
            slot.0 = width;
            slot.1 = height;
        }
        *slot != before
    };
    let was_open = OPEN.swap(open, Ordering::Relaxed);
    if !changed && was_open == open {
        return;
    }
    if !ENABLED.load(Ordering::Relaxed) {
        return;
    }
    let Some(win) = app.get_webview_window(EDGE_LABEL) else { return };
    place(&win);
    if AUTO_HIDE.load(Ordering::Relaxed) {
        // 카드가 열리면 자동 숨김 중이어도 보여야 한다(카드를 보려면 창이 있어야 한다).
        if open && !win.is_visible().unwrap_or(false) {
            show(app, &win);
        }
    }
}

/// 커서가 기둥을 떠났다는 화면 신호 — 자동 숨김이면 바로 숨긴다.
pub fn peek(app: &AppHandle, inside: bool) {
    if inside {
        return;
    }
    if !ENABLED.load(Ordering::Relaxed) || !AUTO_HIDE.load(Ordering::Relaxed) {
        return;
    }
    if OPEN.load(Ordering::Relaxed) {
        return;
    }
    if let Some(win) = app.get_webview_window(EDGE_LABEL) {
        hide(&win);
    }
}
