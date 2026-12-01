// TIP · 상단 메뉴 막대 모듈별 아이콘 (v1.33.0)
//
// 설정에서 켠 모듈만 메뉴 막대에 작은 아이콘으로 붙는다(기본은 전부 꺼짐).
// 아이콘을 누르면 새 창을 띄우지 않고 **바로 아래 macOS 기본 드롭다운 메뉴**가 열린다
// (`show_menu_on_left_click(true)`). 메뉴 항목을 누르면 그 자리에서 실행된다.
//
//  · 무엇을 보여 줄지는 화면(js/menubar.js)이 정해 `menubar_sync` 로 밀어 준다 —
//    메뉴 항목 이름·단축키 힌트·켜짐 표시가 모두 그 값이다. Rust 는 그리기만 한다.
//  · 화면 분할 항목만 Rust 가 직접 실행한다(앞 창을 옮기는 일은 화면 상태와 무관하게 빠르게).
//  · 타이머 남은 시간과 녹음 중 표시(REC)는 Rust 가 1초마다 스스로 계산해 아이콘 옆 글자로 쓴다
//    (화면이 숨어 있어도 시간이 흐르는 대로 줄어든다).
//  · 아이콘은 macOS 템플릿 이미지라 라이트·다크 메뉴 막대에 맞춰 자동으로 색이 바뀐다.
//
// 지켜야 할 선(v1.33.0): 아이콘을 켜고 끄거나 눌러도 앱을 끝내지 않는다. 트레이는
// `remove_tray_by_id` 로만 없애고, 메뉴 항목 처리에서 `app.exit` 을 부르지 않는다.

use std::collections::{HashMap, HashSet};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use tauri::{
    image::Image,
    menu::{MenuBuilder, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent,
};

/// v1.35.0 — 메뉴 막대 아이콘 아래에 뜨는 전용 팝오버 창의 이름.
const POPOVER: &str = "menubar-popover";
/// 아이콘과 팝오버 사이 간격(논리 pt).
const POPOVER_GAP: f64 = 6.0;

/// 메뉴 막대에 붙일 수 있는 모듈 8종 — (모듈 id, 이름, 설명).
pub const MODULES: &[(&str, &str, &str)] = &[
    ("window-snap", "화면 분할", "창 분할 레이아웃"),
    // v1.34.0 — 시스템 모니터(고른 지표를 아이콘 옆에 표시)
    ("system-monitor", "시스템 모니터", "CPU·RAM·SSD·배터리·네트워크"),
    ("calendar", "캘린더", "오늘·예정 일정"),
    ("clipboard-history", "클립보드", "최근 복사한 항목"),
    ("snippets", "스니펫", "자주 쓰는 문구"),
    ("timer", "타이머", "타이머 · 뽀모도로"),
    ("voice-recorder", "녹음", "음성 녹음"),
    ("shelf", "임시 보관함", "빠른 메모 · 파일"),
];

/// 메뉴에 넣을 한 줄 — 화면이 만들어 보낸다.
#[derive(Clone, serde::Deserialize)]
pub struct Entry {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub label: String,
    /// 메뉴에 넣지 않고 빈 줄로 띄운다.
    #[serde(default)]
    pub separator: bool,
    /// 기본은 누를 수 있다(false 일 때만 흐리게).
    #[serde(default)]
    pub disabled: bool,
    /// 앞에 체크 표시를 붙인다(타이머 돌고 있음·녹음 중 같은 상태).
    #[serde(default)]
    pub checked: bool,
    /// 오른쪽에 보일 단축키 힌트("⌃⌥←").
    #[serde(default)]
    pub hint: String,
}

#[derive(Clone, serde::Deserialize)]
pub struct MenuSpec {
    pub module: String,
    #[serde(default)]
    pub entries: Vec<Entry>,
}

/// 아이콘과 메뉴를 한 번에 밀어 주는 묶음.
/// (이름을 `TrayState` 로 둔 이유: `State` 는 Tauri 커맨드 인자에서 관리 상태로 오해될 수 있다.)
#[derive(Clone, Default, serde::Deserialize)]
pub struct TrayState {
    #[serde(default)]
    pub icons: Vec<String>,
    #[serde(default)]
    pub menus: Vec<MenuSpec>,
    /// 창 분할 아이콘의 이름표(툴팁).
    #[serde(default)]
    pub snap_tooltip: Option<String>,
}

/// 타이머 표시 상태 — 화면(js/timer-store.js)이 바뀔 때만 민다.
#[derive(Clone, Default, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TimerState {
    #[serde(default)]
    pub status: String,
    /// 돌고 있을 때 끝나는 시각(에포크 ms).
    #[serde(default)]
    pub ends_at: f64,
    /// 멈춰 있을 때 남은 시간(초).
    #[serde(default)]
    pub remaining: f64,
}

static STATE: Mutex<Option<TrayState>> = Mutex::new(None);
static TIMER: Mutex<Option<TimerState>> = Mutex::new(None);
/// 지금 팝오버가 보여 주고 있는 모듈 — 같은 아이콘을 다시 누르면 닫는다.
static POPOVER_MODULE: Mutex<Option<String>> = Mutex::new(None);
/// 바깥 클릭으로 닫힌 팝오버 — (모듈, 시각). 그 클릭이 같은 아이콘 위에서 끝나도 다시 열지 않게.
static POPOVER_HIDDEN: Mutex<Option<(String, f64)>> = Mutex::new(None);
/// 시스템 모니터가 아이콘 옆에 표시할 지표(cpu·ram·disk·battery·net) — 화면이 정한다(v1.34.0).
static MONITOR: Mutex<Option<Vec<String>>> = Mutex::new(None);
/// 팝오버가 스스로 연 창(파일 고르기 패널)이 앞에 있는 동안은 바깥 클릭으로 숨기지 않는다(v1.35.2).
/// macOS 의 NSOpenPanel 이 키 창이 되면 팝오버는 Focused(false) 를 받아 곧바로 숨었다 — 그러면
/// 파일을 고르고 돌아와도 팝오버가 사라져 결과를 볼 수 없었다.
static POPOVER_HOLD: AtomicBool = AtomicBool::new(false);
/// 지금 당장 다시 그려야 할 때 1초 시계를 기다리지 않게 하는 깃발.
static MONITOR_DIRTY: AtomicBool = AtomicBool::new(false);
/// 아이콘 옆에 지금 적혀 있는 글자 — 같은 값을 다시 쓰지 않으려고 둔다.
static TITLES: Mutex<Option<HashMap<String, String>>> = Mutex::new(None);
/// 메뉴 이벤트 처리기를 한 번만 붙였는지.
static LISTENING: AtomicBool = AtomicBool::new(false);
/// 1초 시계 스레드를 띄웠는지.
static TICKING: AtomicBool = AtomicBool::new(false);

fn tray_id(module: &str) -> String {
    format!("mb-{module}")
}

fn module_name(module: &str) -> &'static str {
    MODULES
        .iter()
        .find(|(id, _, _)| *id == module)
        .map(|(_, name, _)| *name)
        .unwrap_or("TIP")
}

fn module_tooltip(module: &str) -> &'static str {
    MODULES
        .iter()
        .find(|(id, _, _)| *id == module)
        .map(|(_, _, hint)| *hint)
        .unwrap_or("TIP")
}

fn icon_bytes(module: &str) -> Option<&'static [u8]> {
    Some(match module {
        "window-snap" => include_bytes!("../icons/menubar/snap.png"),
        "system-monitor" => include_bytes!("../icons/menubar/monitor.png"),
        "calendar" => include_bytes!("../icons/menubar/calendar.png"),
        "clipboard-history" => include_bytes!("../icons/menubar/clipboard.png"),
        "snippets" => include_bytes!("../icons/menubar/snippets.png"),
        "timer" => include_bytes!("../icons/menubar/timer.png"),
        "voice-recorder" => include_bytes!("../icons/menubar/voice.png"),
        "shelf" => include_bytes!("../icons/menubar/shelf.png"),
        _ => return None,
    })
}

fn titles() -> std::sync::MutexGuard<'static, Option<HashMap<String, String>>> {
    TITLES.lock().unwrap_or_else(|poison| poison.into_inner())
}

/// 아이콘 옆 글자(타이머 남은 시간·REC)를 바꾼다 — 같은 값이면 아무것도 하지 않는다.
fn set_title(app: &AppHandle, module: &str, text: &str) {
    {
        let mut guard = titles();
        let map = guard.get_or_insert_with(HashMap::new);
        if map.get(module).map(String::as_str) == Some(text) {
            return;
        }
        map.insert(module.to_string(), text.to_string());
    }
    apply_title(app, module, text);
}

fn apply_title(app: &AppHandle, module: &str, text: &str) {
    if let Some(tray) = app.tray_by_id(&tray_id(module)) {
        let value = if text.is_empty() { None } else { Some(text) };
        let _ = tray.set_title(value);
    }
}

fn cached_title(module: &str) -> String {
    titles()
        .as_ref()
        .and_then(|map| map.get(module).cloned())
        .unwrap_or_default()
}

/* ------------------------------ 메뉴 만들기 ------------------------------ */

fn menu_item(
    app: &AppHandle,
    module: &str,
    entry: &Entry,
) -> Result<MenuItem<tauri::Wry>, tauri::Error> {
    // 단축키 힌트는 탭 뒤에 둔다 — macOS 메뉴가 오른쪽 열로 붙여 준다.
    let label = if entry.hint.is_empty() {
        entry.label.clone()
    } else {
        format!("{}\t{}", entry.label, entry.hint)
    };
    let label = if entry.checked {
        format!("✓ {label}")
    } else {
        label
    };
    let id = format!("mb:{module}:{}", entry.id);
    MenuItem::with_id(app, id, label.as_str(), !entry.disabled, None::<&str>)
}

fn build_menu(
    app: &AppHandle,
    module: &str,
    entries: &[Entry],
) -> Result<tauri::menu::Menu<tauri::Wry>, tauri::Error> {
    let mut builder = MenuBuilder::new(app);
    if entries.is_empty() {
        let empty = MenuItem::with_id(
            app,
            format!("mb:{module}:__empty"),
            "표시할 항목이 없습니다",
            false,
            None::<&str>,
        )?;
        builder = builder.item(&empty);
    } else {
        for entry in entries {
            if entry.separator {
                builder = builder.separator();
                continue;
            }
            let item = menu_item(app, module, entry)?;
            builder = builder.item(&item);
        }
    }
    builder.build()
}

/// 설정을 바꾸지 않았는데도 메뉴를 다시 그려야 할 때(녹음 상태 등) 쓴다 — 저장된 상태 그대로.
fn rebuild(app: &AppHandle) {
    let state = STATE.lock().unwrap_or_else(|poison| poison.into_inner()).clone();
    if let Some(state) = state {
        for spec in &state.menus {
            if let Some(tray) = app.tray_by_id(&tray_id(&spec.module)) {
                if let Ok(menu) = build_menu(app, &spec.module, &spec.entries) {
                    let _ = tray.set_menu(Some(menu));
                }
            }
        }
    }
}

fn create_tray(app: &AppHandle, module: &str) -> Result<(), String> {
    let Some(bytes) = icon_bytes(module) else {
        return Err(format!("{module} 아이콘이 없습니다"));
    };
    let icon = Image::from_bytes(bytes).map_err(|error| error.to_string())?;
    let entries: Vec<Entry> = STATE
        .lock()
        .unwrap_or_else(|poison| poison.into_inner())
        .as_ref()
        .and_then(|state| state.menus.iter().find(|spec| spec.module == module).cloned())
        .map(|spec| spec.entries)
        .unwrap_or_default();
    let tooltip = if module == "window-snap" {
        STATE
            .lock()
            .unwrap_or_else(|poison| poison.into_inner())
            .as_ref()
            .and_then(|state| state.snap_tooltip.clone())
            .unwrap_or_else(|| "TIP · 창 분할".to_string())
    } else {
        format!("TIP · {}", module_name(module))
    };

    let menu = build_menu(app, module, &entries).map_err(|error| error.to_string())?;
    let mut builder = TrayIconBuilder::with_id(tray_id(module))
        .icon(icon)
        .icon_as_template(true)
        .menu(&menu)
        .tooltip(tooltip);
    if module == "window-snap" {
        // 화면 분할은 지금처럼 기본 드롭다운 메뉴를 그대로 쓴다.
        builder = builder.show_menu_on_left_click(true);
    } else {
        // v1.35.0 — 나머지 7종은 왼쪽 클릭에 아이콘 바로 아래 전용 팝오버(NSPanel)를 띄운다.
        //  메뉴는 오른쪽 클릭에 그대로 남긴다(익숙한 길도 잃지 않게).
        let handle = app.clone();
        let module_id = module.to_string();
        builder = builder.show_menu_on_left_click(false).on_tray_icon_event(
            move |_tray, event| {
                if let TrayIconEvent::Click {
                    button: MouseButton::Left,
                    button_state: MouseButtonState::Up,
                    ..
                } = event
                {
                    // 트레이 이벤트는 메인 스레드다 — 창 만들기·보이기는 다른 스레드에 맡긴다.
                    let app = handle.clone();
                    let module = module_id.clone();
                    std::thread::spawn(move || toggle_popover(&app, &module));
                }
            },
        );
    }
    builder
        .build(app)
        .map_err(|error| error.to_string())?;

    // 이미 계산해 둔 글자(타이머·REC)가 있으면 새 아이콘에도 바로 적는다.
    let title = cached_title(module);
    if !title.is_empty() {
        apply_title(app, module, &title);
    }
    Ok(())
}

/// 화면이 밀어 준 상태를 그대로 반영한다 — 켠 아이콘만 남기고, 메뉴를 다시 그린다.
pub fn apply_state(app: &AppHandle, state: TrayState) -> Vec<String> {
    let mut failures = Vec::new();
    let wanted: HashSet<String> = state.icons.iter().cloned().collect();
    {
        let mut guard = STATE.lock().unwrap_or_else(|poison| poison.into_inner());
        *guard = Some(state.clone());
    }

    for (module, _, _) in MODULES {
        let want = wanted.contains(*module);
        let has = app.tray_by_id(&tray_id(module)).is_some();
        if want && !has {
            if let Err(error) = create_tray(app, module) {
                failures.push(format!("{module}: {error}"));
            }
        } else if !want && has {
            // 아이콘만 없앤다 — 앱은 그대로 살아 있다.
            let _ = app.remove_tray_by_id(&tray_id(module));
        }
    }

    // 메뉴는 켜 둔 아이콘에만 — 순서·체크 표시·힌트를 새로 반영한다.
    for spec in &state.menus {
        if !wanted.contains(&spec.module) {
            continue;
        }
        if let Some(tray) = app.tray_by_id(&tray_id(&spec.module)) {
            match build_menu(app, &spec.module, &spec.entries) {
                Ok(menu) => {
                    let _ = tray.set_menu(Some(menu));
                }
                Err(error) => failures.push(format!("{}: {error}", spec.module)),
            }
        }
    }
    failures
}

/* --------------------- 메뉴 막대 팝오버 (v1.35.0) --------------------- */
//
//  아이콘을 누르면 그 아이콘 바로 아래에 전용 NSPanel 팝오버가 뜬다. 다른 앱 전체화면 위에서도
//  보이고, 바깥을 누르면 저절로 닫힌다. 팝오버는 **닫지 않고 숨기기만** 한다(클립보드 패널과 같은 규칙).
//
//  위치는 트레이 아이콘의 AppKit 프레임으로 잡는다 — tray-icon 크레이트의 `rect()` 는 Retina 화면에서
//  픽셀과 포인트를 섞어 y 가 두 배로 어긋나므로 쓰지 않는다(ns_status_item 의 window frame 이 정확하다).
//  메인 스레드에서 블로킹 getter 를 부르면 이벤트 루프가 멈추므로, 트레이 클릭(메인 스레드)에서는
//  스레드를 하나 띄워 그 안에서 프레임을 읽고, 창을 배치·표시하는 일만 메인 스레드로 넘긴다.

/// 모듈별 팝오버 크기(논리 pt). 내용이 잘리지 않을 만큼만.
fn popover_size(module: &str) -> (f64, f64) {
    match module {
        // v1.35.1 — 주 보기의 요일별 일정 그룹이 들어갈 만큼. v1.37.1 — 본문이 세로로 스크롤된다.
        "calendar" => (384.0, 604.0),
        // v1.35.1 — 카드를 펼친 상세(TOP 5·볼륨·인터페이스)가 스크롤로 다 보이게.
        "system-monitor" => (360.0, 592.0),
        "clipboard-history" => (364.0, 456.0),
        "snippets" => (340.0, 424.0),
        "timer" => (300.0, 272.0),
        "voice-recorder" => (340.0, 304.0),
        "shelf" => (360.0, 520.0),
        _ => (340.0, 420.0),
    }
}

fn popover_window(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    if let Some(win) = app.get_webview_window(POPOVER) {
        return Ok(win);
    }
    let win = WebviewWindowBuilder::new(app, POPOVER, WebviewUrl::App("menubar.html".into()))
        .title("TIP")
        .inner_size(340.0, 420.0)
        .resizable(false)
        .maximizable(false)
        .minimizable(false)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .visible(false)
        .focused(false)
        .build()?;

    let handle = win.clone();
    win.on_window_event(move |event| match event {
        WindowEvent::CloseRequested { api, .. } => {
            api.prevent_close();
            let _ = handle.hide();
        }
        // 바깥을 누르면 즉시 숨긴다. 어느 아이콘의 팝오버였는지 남겨, 그 클릭이 아이콘 위에서
        // 끝나도 다시 열리지 않게 한다(다른 아이콘을 누른 것이면 그 팝오버로 바꿔 끼운다).
        WindowEvent::Focused(false) => {
            // 우리가 연 패널(파일 고르기)이 앞에 있는 동안은 그대로 둔다.
            if POPOVER_HOLD.load(Ordering::Relaxed) {
                return;
            }
            let module = POPOVER_MODULE
                .lock()
                .unwrap_or_else(|poison| poison.into_inner())
                .clone();
            mark_popover_hidden(module.as_deref());
            let _ = handle.hide();
        }
        // v1.35.1 — Finder 에서 팝오버로 파일을 끌어다 놓으면 임시 보관함에 담는다.
        // v1.35.0 은 노치 창에 넘겼는데, 노치를 꺼 두었거나 아직 만들기 전이면 그냥 사라졌다.
        // 이제 드롭을 받은 팝오버 자신이 알림을 받아 저장소(shelf.rs)에 담는다.
        WindowEvent::DragDrop(tauri::DragDropEvent::Enter { .. }) => {
            let _ = handle.emit("tip://shelf-drag", true);
        }
        WindowEvent::DragDrop(tauri::DragDropEvent::Drop { paths, .. }) => {
            crate::allow_shelf_paths(&paths);
            let list: Vec<String> = paths
                .iter()
                .map(|path| path.to_string_lossy().to_string())
                .collect();
            let _ = handle.emit("tip://shelf-drop", list);
        }
        WindowEvent::DragDrop(tauri::DragDropEvent::Leave) => {
            let _ = handle.emit("tip://shelf-drag", false);
        }
        _ => {}
    });

    Ok(win)
}

fn mark_popover_hidden(module: Option<&str>) {
    if let Ok(mut slot) = POPOVER_HIDDEN.lock() {
        *slot = module.map(|id| (id.to_string(), now_ms()));
    }
    if let Ok(mut slot) = POPOVER_MODULE.lock() {
        *slot = None;
    }
}

/// 방금(400ms 안에) **같은 아이콘**을 누른 클릭 때문에 닫혔는가 — 그 클릭의 끝이 아이콘 위였어도
/// 다시 열지 않는다. 다른 아이콘이면 바로 그 팝오버로 바꿔 끼운다.
fn just_closed_this(module: &str) -> bool {
    let slot = POPOVER_HIDDEN
        .lock()
        .unwrap_or_else(|poison| poison.into_inner())
        .clone();
    match slot {
        Some((id, at)) => id == module && now_ms() - at < 400.0,
        None => false,
    }
}

/// 트레이 아이콘의 AppKit 프레임(포인트, 왼쪽 아래 원점) — 아이콘 바로 아래에 붙이는 기준.
#[cfg(target_os = "macos")]
fn tray_frame(app: &AppHandle, module: &str) -> Option<(f64, f64, f64, f64)> {
    let tray = app.tray_by_id(&tray_id(module))?;
    tray.with_inner_tray_icon(|inner| {
        let mtm = objc2::MainThreadMarker::new()?;
        let item = inner.ns_status_item()?;
        let button = item.button(mtm)?;
        let window = button.window()?;
        let frame = window.frame();
        Some((
            frame.origin.x,
            frame.origin.y,
            frame.size.width,
            frame.size.height,
        ))
    })
    .ok()
    .flatten()
}

#[cfg(not(target_os = "macos"))]
fn tray_frame(_app: &AppHandle, _module: &str) -> Option<(f64, f64, f64, f64)> {
    None
}

/// 트레이 프레임 아래 가운데에 팝오버를 놓는다(화면 밖으로 나가지 않게 가둔다).
#[cfg(target_os = "macos")]
fn place_below_tray(win: &WebviewWindow, tray: (f64, f64, f64, f64), width: f64, height: f64) -> bool {
    use objc2_app_kit::{NSScreen, NSWindow};
    use objc2_foundation::{NSPoint, NSRect, NSSize};

    let Some(mtm) = objc2::MainThreadMarker::new() else {
        return false;
    };
    let Ok(ptr) = win.ns_window() else {
        return false;
    };
    let (tx, ty, tw, _th) = tray;
    let margin = 8.0;
    let mut x = tx + tw / 2.0 - width / 2.0;
    let mut bottom = ty - POPOVER_GAP - height;

    // 아이콘이 있는 화면을 찾아 그 안으로 가둔다(보조 화면·독·메뉴 막대 높이를 존중).
    let mut area: Option<(f64, f64, f64, f64)> = None;
    let screens = NSScreen::screens(mtm);
    for screen in screens.iter() {
        let full = screen.frame();
        if tx >= full.origin.x
            && tx <= full.origin.x + full.size.width
            && ty >= full.origin.y
            && ty <= full.origin.y + full.size.height
        {
            let visible = screen.visibleFrame();
            area = Some((
                visible.origin.x,
                visible.origin.y,
                visible.size.width,
                visible.size.height,
            ));
            break;
        }
    }
    let (sx, sy, sw, _sh) = area.unwrap_or_else(|| {
        NSScreen::mainScreen(mtm)
            .map(|screen| {
                let visible = screen.visibleFrame();
                (
                    visible.origin.x,
                    visible.origin.y,
                    visible.size.width,
                    visible.size.height,
                )
            })
            .unwrap_or((0.0, 0.0, 1440.0, 900.0))
    });
    x = x.max(sx + margin).min(sx + sw - width - margin);
    bottom = bottom.max(sy + margin);

    // SAFETY: 메인 스레드에서 이 창의 NSWindow 프레임만 바꾼다.
    unsafe {
        let window = &*(ptr as *const NSWindow);
        window.setFrame_display(NSRect::new(NSPoint::new(x, bottom), NSSize::new(width, height)), true);
    }
    true
}

#[cfg(not(target_os = "macos"))]
fn place_below_tray(_win: &WebviewWindow, _tray: (f64, f64, f64, f64), _width: f64, _height: f64) -> bool {
    false
}

fn hide_popover(app: &AppHandle) {
    POPOVER_HOLD.store(false, Ordering::Relaxed);
    if let Some(win) = app.get_webview_window(POPOVER) {
        let _ = win.hide();
    }
    // Esc·닫기 버튼·아이콘 숨기기로 닫힌 것은 '바깥 클릭'이 아니다 — 다음 클릭은 그대로 연다.
    mark_popover_hidden(None);
}

/// 아이콘을 누를 때 — 같은 아이콘을 다시 누르면 닫고, 다른 아이콘이면 그 팝오버로 바꿔 끼운다.
/// **다른 스레드에서만** 부른다(main 스레드에서 is_visible 같은 getter 는 이벤트 루프를 멈춘다).
fn toggle_popover(app: &AppHandle, module: &str) {
    if let Some(win) = app.get_webview_window(POPOVER) {
        let visible = win.is_visible().unwrap_or(false);
        if visible {
            let current = POPOVER_MODULE
                .lock()
                .unwrap_or_else(|poison| poison.into_inner())
                .clone();
            if current.as_deref() == Some(module) {
                let _ = win.hide();
                mark_popover_hidden(None);
                return;
            }
        }
    }
    // 바깥 클릭으로 방금 닫혔으면 그 클릭의 끝(같은 아이콘 위)으로 다시 열지 않는다.
    if just_closed_this(module) {
        return;
    }
    show_popover(app, module);
}

fn show_popover(app: &AppHandle, module: &str) {
    let Some(tray) = tray_frame(app, module) else {
        eprintln!("[TIP] {module} 트레이 위치를 읽지 못했습니다");
        return;
    };
    let win = match popover_window(app) {
        Ok(win) => win,
        Err(error) => {
            eprintln!("[TIP] 메뉴 막대 팝오버를 만들지 못했습니다: {error}");
            return;
        }
    };
    let (width, height) = popover_size(module);
    let handle = app.clone();
    let module_id = module.to_string();
    // 창 배치·표시는 메인 스레드에서(NSWindow·NSPanel API). 여기로 넘기고 이 스레드는 끝난다.
    let _ = app.run_on_main_thread(move || {
        place_below_tray(&win, tray, width, height);
        if !crate::notch::pin_popover(&win) {
            eprintln!("[TIP] 팝오버 패널 설정을 건너뜁니다");
        }
        let _ = win.show();
        let _ = crate::notch::order_front_popover(&win);
        let _ = crate::notch::make_key(&win);
        crate::notch::set_dock_shown(&handle, false);
        if let Ok(mut slot) = POPOVER_MODULE.lock() {
            *slot = Some(module_id.clone());
        }
        let _ = win.emit("tip://popover-show", serde_json::json!({ "module": module_id }));
    });
}

/* ------------------------------ 누르면 하는 일 ------------------------------ */

fn handle_menu(app: &AppHandle, id: &str) {
    let Some(rest) = id.strip_prefix("mb:") else { return };
    let Some((module, action)) = rest.split_once(':') else { return };
    if action == "__empty" {
        return;
    }

    // 창 분할은 Rust 가 바로 실행한다 — 화면이 잠들어 있어도 단축키와 같은 속도로.
    // v1.34.0 — 단, 「단축키 설정…」은 배치가 아니라 설정 화면을 여는 신호다. 예전에는 이것까지
    //  snap_blocking 으로 보내 "알 수 없는 배치입니다"만 떴고, 화면의 settings 처리는 닿지 못했다.
    if module == "window-snap" && action != "settings" {
        let preset = action.to_string();
        let handle = app.clone();
        std::thread::spawn(move || {
            if let Err(error) = crate::capture::snap_blocking(&handle, &preset) {
                let text = error.trim_start_matches("[permission]").trim().to_string();
                crate::emit_toast(&handle, &text);
            }
        });
        return;
    }

    // 나머지는 화면이 한다(클립보드 복사·모듈 열기 등) — 어느 창이든 듣는다.
    let _ = app.emit(
        "tip://menubar",
        serde_json::json!({ "module": module, "action": action }),
    );
}

/* ------------------------------ 남은 시간·REC ------------------------------ */

fn now_ms() -> f64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|value| value.as_millis() as f64)
        .unwrap_or(0.0)
}

/// `14:20` 꼴 — 한 시간이 넘으면 `1:04:20`.
pub fn clock_text(seconds: f64) -> String {
    let total = seconds.max(0.0).floor() as i64;
    let hours = total / 3600;
    let minutes = (total % 3600) / 60;
    let secs = total % 60;
    if hours > 0 {
        format!("{hours}:{minutes:02}:{secs:02}")
    } else {
        format!("{minutes}:{secs:02}")
    }
}

fn timer_title(state: &TimerState) -> String {
    match state.status.as_str() {
        "running" => {
            let left = (state.ends_at - now_ms()) / 1000.0;
            if left <= 0.0 {
                "0:00".to_string()
            } else {
                clock_text(left)
            }
        }
        "paused" => {
            if state.remaining <= 0.0 {
                String::new()
            } else {
                clock_text(state.remaining)
            }
        }
        _ => String::new(),
    }
}

fn refresh_titles(app: &AppHandle) {
    // 타이머 — 돌고 있으면 남은 시간을 1초마다 줄여 쓴다.
    let timer = TIMER
        .lock()
        .unwrap_or_else(|poison| poison.into_inner())
        .clone()
        .unwrap_or_default();
    let text = timer_title(&timer);
    set_title(app, "timer", &text);

    // 녹음 — 녹음 중이면 REC.
    let recording = crate::voice::menubar_recording();
    set_title(app, "voice-recorder", if recording { "REC" } else { "" });

    // 시스템 모니터는 여기서 재지 않는다 — top 이 1초를 쓰므로 전용 스레드가 따로 맡는다.
}

/// 시스템 모니터 지표를 재서 아이콘 옆 글자를 쓴다.
/// top·vm_stat 이 1초 남짓 걸리므로 **부른 스레드에서만** 잰다 — 커맨드(메인) 스레드에서는
/// 늘 새 스레드로 넘긴다(set_title 은 Mutex 라 여러 스레드가 불러도 안전하다).
fn refresh_monitor_title(app: &AppHandle) {
    // 아이콘이 꺼져 있으면 잴 이유가 없다.
    if app.tray_by_id(&tray_id("system-monitor")).is_none() {
        set_title(app, "system-monitor", "");
        return;
    }
    let items = MONITOR
        .lock()
        .unwrap_or_else(|poison| poison.into_inner())
        .clone()
        .unwrap_or_default();
    if items.is_empty() {
        set_title(app, "system-monitor", "");
        return;
    }
    set_title(app, "system-monitor", &crate::sysmon::bar_text(&items));
}

/// 커맨드 스레드를 붙잡지 않게 새 스레드에서 한 번 갱신한다.
fn refresh_monitor_soon(app: &AppHandle) {
    let handle = app.clone();
    MONITOR_DIRTY.store(false, Ordering::Relaxed);
    std::thread::spawn(move || refresh_monitor_title(&handle));
}

fn start_ticker(app: AppHandle) {
    if TICKING.swap(true, Ordering::Relaxed) {
        return;
    }
    // 타이머 남은 시간·REC — 1초 시계(top 을 재지 않아 곧바로 돈다).
    let clock_handle = app.clone();
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_millis(1000));
        let timer = TIMER
            .lock()
            .unwrap_or_else(|poison| poison.into_inner())
            .clone()
            .unwrap_or_default();
        set_title(&clock_handle, "timer", &timer_title(&timer));
        let recording = crate::voice::menubar_recording();
        set_title(&clock_handle, "voice-recorder", if recording { "REC" } else { "" });
    });

    // 시스템 모니터 — top 이 1초를 쓰므로 별도 스레드에서 2초마다. 값이 바뀌면(DIRTY) 바로 한 번 더.
    let monitor_handle = app.clone();
    std::thread::spawn(move || loop {
        if MONITOR_DIRTY.swap(false, Ordering::Relaxed) {
            refresh_monitor_title(&monitor_handle);
            continue;
        }
        std::thread::sleep(Duration::from_millis(2000));
        refresh_monitor_title(&monitor_handle);
    });
}

/// 앱이 켜질 때 한 번 — 메뉴 항목 처리기와 1초 시계를 붙인다.
pub fn init(app: &AppHandle) {
    if !LISTENING.swap(true, Ordering::Relaxed) {
        // 트레이 메뉴 이벤트는 앱 전체로 오므로 처리기는 하나만 붙인다(여러 개면 같은 일을 여러 번 한다).
        app.on_menu_event(|app, event| {
            handle_menu(app, event.id().as_ref());
        });
    }
    start_ticker(app.clone());
}

/* -------------------------------- 커맨드 -------------------------------- */

/// 설정의 아이콘 7종 On/Off 와 각 메뉴 내용을 통째로 반영한다(재시작 없음).
#[tauri::command]
pub fn menubar_sync(app: AppHandle, state: TrayState) -> Vec<String> {
    init(&app);
    apply_state(&app, state)
}

/// 타이머 상태 — 아이콘 옆 남은 시간은 Rust 가 스스로 줄여 쓴다.
#[tauri::command]
pub fn menubar_timer(app: AppHandle, status: String, ends_at: f64, remaining: f64) {
    {
        let mut guard = TIMER.lock().unwrap_or_else(|poison| poison.into_inner());
        *guard = Some(TimerState { status, ends_at, remaining });
    }
    refresh_titles(&app);
}

/// 녹음이 시작·종료될 때 화면이 한 번 불러 준다 — 다음 1초를 기다리지 않고 바로 REC 를 켜고 끈다.
#[tauri::command]
pub fn menubar_refresh(app: AppHandle) {
    refresh_titles(&app);
    rebuild(&app);
}

/// 지금 켜 둔 아이콘 목록 — 설정 화면이 처음 열릴 때 확인용.
#[tauri::command]
pub fn menubar_icons(app: AppHandle) -> Vec<String> {
    MODULES
        .iter()
        .filter(|(module, _, _)| app.tray_by_id(&tray_id(module)).is_some())
        .map(|(module, _, _)| (*module).to_string())
        .collect()
}

/// 팝오버를 닫는다 — 화면이 Esc·항목 실행·아이콘 숨기기 뒤에 부른다(v1.35.0).
#[tauri::command]
pub fn hide_menubar_popover(app: AppHandle) {
    hide_popover(&app);
}

/// 팝오버가 스스로 연 창(파일 고르기 패널)이 떠 있는 동안 팝오버를 붙잡아 둔다(v1.35.2).
/// 부르는 쪽(임시 보관함의 파일 고르기)이 열기 전에 true, 닫은 뒤에 false 로 되돌린다.
pub fn hold_popover(on: bool) {
    POPOVER_HOLD.store(on, Ordering::Relaxed);
}

/// 팝오버의 [아이콘 숨기기] — 그 아이콘을 메뉴 막대에서 즉시 뺀다(v1.35.0).
/// 저장(localStorage)은 팝오버 화면이 이미 했다. 여기서는 즉시 반영만 하고, 메인 창이
/// 설정 화면을 다시 그리도록 알린다.
#[tauri::command]
pub fn menubar_hide_icon(app: AppHandle, module: String) {
    let _ = app.remove_tray_by_id(&tray_id(&module));
    {
        let mut guard = STATE.lock().unwrap_or_else(|poison| poison.into_inner());
        if let Some(state) = guard.as_mut() {
            state.icons.retain(|id| id != &module);
        }
    }
    hide_popover(&app);
    let _ = app.emit(
        "tip://menubar-icon-hidden",
        serde_json::json!({ "module": module }),
    );
}

/// 시스템 모니터가 아이콘 옆에 표시할 지표 — 화면이 켜고 끌 때마다 부른다(v1.34.0).
/// 값을 받는 즉시 한 번 다시 그려 2초 시계를 기다리지 않게 한다.
#[tauri::command]
pub fn monitor_bar(app: AppHandle, items: Vec<String>) {
    {
        let mut guard = MONITOR
            .lock()
            .unwrap_or_else(|poison| poison.into_inner());
        *guard = Some(items);
    }
    // 받자마자 새 스레드에서 한 번 그린다 — 2초 시계를 기다리지 않고, 메인 스레드는 붙잡지 않는다.
    refresh_monitor_soon(&app);
}
