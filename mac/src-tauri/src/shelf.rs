// TIP · 임시 보관함 저장소 (v1.35.1, Mac 앱 전용)
//
// v1.35.0 까지는 담은 파일이 **노치 창의 메모리**에만 있어서, 노치 창이 없거나 꺼져 있으면
// 메뉴 막대 팝오버의 임시 보관함에서 빼기·모두 비우기·끌어다 놓기가 아무 일도 하지 않았다.
// v1.35.1 부터는 이 파일이 보관함의 주인이다.
//
//   · 담은 파일은 앱 데이터 폴더(shelf/)로 **복사**해 두고 index.json 에 목록을 남긴다.
//     노치 창·메뉴 막대 팝오버·반원 퀵바가 같은 목록을 본다(어느 창에서 바꿔도 모두 따라온다).
//   · 파일을 복사해 두므로 미리보기(asset 주소)·복사(파스티보드 파일 URL)·Finder 에서 보기가
//     노치 창이 살아 있는지와 무관하게 된다.
//   · 앱을 끄면 비워진다(임시 보관함) — 앱이 켜질 때 shelf/ 를 비운다.
//   · 담을 수 있는 경로는 **사용자가 방금 끌어다 놓았거나 직접 고른 파일**뿐이다.
//     드롭 경로는 lib.rs/menubar.rs 가 allow_shelf_paths 로 남긴 1회성 허용 목록을 지나야 하고,
//     파일 고르기 창(NSOpenPanel)이 돌려준 경로만 예외다.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use tauri::{AppHandle, Emitter, Manager};

/// 한 번에 담을 수 있는 개수 — 노치 보관함과 같은 값.
pub const MAX_ITEMS: usize = 8;
/// 파일 하나의 최대 크기 — read_shelf_file 과 같은 50MB.
pub const MAX_BYTES: u64 = 50 * 1024 * 1024;
/// 글자 미리보기로 읽는 최대 바이트.
const TEXT_PREVIEW_MAX: usize = 64 * 1024;

/// 목록 한 줄 — 화면(노치·팝오버·메뉴 막대)이 그대로 쓴다.
#[derive(Clone, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShelfItem {
    pub id: String,
    pub name: String,
    /// MIME 종류(비어 있을 수 있다).
    #[serde(default)]
    pub kind: String,
    pub size: u64,
    /// 담은 시각(에포크 ms).
    #[serde(default)]
    pub added: u64,
    /// 보관 폴더 안의 파일 이름 — index.json 에 적는다.
    #[serde(default)]
    pub stored: String,
    /// 복사해 둔 파일의 전체 경로 — index.json 에는 적지 않고 읽을 때 채운다.
    #[serde(default, skip_serializing)]
    pub path: String,
}

#[derive(Clone, Default, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AddResult {
    pub items: Vec<ShelfItem>,
    pub added: usize,
    /// 담지 못한 파일이 있으면 그 이유(첫 번째).
    pub problem: String,
}

/// 폴더를 두 창이 동시에 건드리지 않게 — 목록·파일을 한 번에 한 쪽만 바꾼다.
static LOCK: Mutex<()> = Mutex::new(());
static SEQ: AtomicU64 = AtomicU64::new(0);

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|value| value.as_millis() as u64)
        .unwrap_or(0)
}

fn shelf_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let base = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("보관함 폴더를 찾지 못했습니다: {error}"))?;
    let dir = base.join("shelf");
    fs::create_dir_all(&dir).map_err(|error| format!("보관함 폴더를 만들지 못했습니다: {error}"))?;
    Ok(dir)
}

fn with_dir<T>(app: &AppHandle, work: impl FnOnce(&Path) -> Result<T, String>) -> Result<T, String> {
    let _guard = LOCK.lock().map_err(|_| "보관함이 잠겨 있습니다".to_string())?;
    let dir = shelf_dir(app)?;
    work(&dir)
}

fn read_index(dir: &Path) -> Vec<ShelfItem> {
    let mut items: Vec<ShelfItem> = fs::read_to_string(dir.join("index.json"))
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default();
    // 파일이 사라진 항목은 목록에서도 지운다.
    items.retain(|item| !item.stored.is_empty() && dir.join(&item.stored).is_file());
    items.truncate(MAX_ITEMS);
    for item in &mut items {
        item.path = dir.join(&item.stored).to_string_lossy().to_string();
    }
    items
}

fn write_index(dir: &Path, items: &[ShelfItem]) -> Result<(), String> {
    let text = serde_json::to_string_pretty(items)
        .map_err(|error| format!("보관함 목록을 만들지 못했습니다: {error}"))?;
    fs::write(dir.join("index.json"), text)
        .map_err(|error| format!("보관함 목록을 저장하지 못했습니다: {error}"))
}

/// 파일 이름에서 경로 구분자·제어 문자를 걷어 낸다(보관 폴더 밖으로 나가지 않게).
fn clean_name(raw: &str) -> String {
    let base = raw
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or(raw)
        .trim()
        .trim_matches('.');
    let cleaned: String = base
        .chars()
        .map(|ch| if ch.is_control() || ch == ':' { '_' } else { ch })
        .collect();
    let cleaned = cleaned.trim();
    if cleaned.is_empty() {
        "file".to_string()
    } else {
        cleaned.chars().take(120).collect()
    }
}

fn extension_of(name: &str) -> String {
    name.rsplit_once('.')
        .map(|(_, ext)| ext.to_ascii_lowercase())
        .unwrap_or_default()
}

/// 확장자 → MIME. 담을 때 종류를 정해 두면 미리보기·보내기가 파일을 읽지 않고도 결정된다.
pub fn mime_of(name: &str) -> String {
    let ext = extension_of(name);
    let kind = match ext.as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "heic" => "image/heic",
        "heif" => "image/heif",
        "bmp" => "image/bmp",
        "svg" => "image/svg+xml",
        "avif" => "image/avif",
        "tif" | "tiff" => "image/tiff",
        "pdf" => "application/pdf",
        "zip" => "application/zip",
        "txt" => "text/plain",
        "md" => "text/markdown",
        "json" => "application/json",
        "csv" => "text/csv",
        "html" | "htm" => "text/html",
        "mp4" => "video/mp4",
        "mov" => "video/quicktime",
        "webm" => "video/webm",
        "mp3" => "audio/mpeg",
        "wav" => "audio/wav",
        "m4a" => "audio/mp4",
        _ => "",
    };
    kind.to_string()
}

/// 실제로 파일을 복사해 넣고 목록에 더한다. 부르는 쪽이 LOCK 을 잡은 상태여야 한다.
fn store_bytes(dir: &Path, name: &str, kind: &str, bytes: &[u8]) -> Result<ShelfItem, String> {
    if bytes.is_empty() {
        return Err("빈 파일입니다".to_string());
    }
    if bytes.len() as u64 > MAX_BYTES {
        return Err(format!(
            "50MB가 넘는 파일은 담을 수 없습니다({:.1}MB)",
            bytes.len() as f64 / 1_048_576.0
        ));
    }
    let mut items = read_index(dir);
    if items.len() >= MAX_ITEMS {
        return Err(format!("임시 보관함은 {MAX_ITEMS}개까지 담을 수 있습니다"));
    }
    let id = format!("{}-{}", now_ms(), SEQ.fetch_add(1, Ordering::Relaxed));
    let safe = clean_name(name);
    let stored = format!("{id}-{safe}");
    let target = dir.join(&stored);
    fs::write(&target, bytes).map_err(|error| format!("파일을 보관하지 못했습니다: {error}"))?;
    let item = ShelfItem {
        id,
        name: safe,
        kind: if kind.is_empty() { mime_of(name) } else { kind.to_string() },
        size: bytes.len() as u64,
        added: now_ms(),
        stored,
        path: target.to_string_lossy().to_string(),
    };
    items.push(item.clone());
    if let Err(error) = write_index(dir, &items) {
        // 목록을 못 적으면 복사본도 남기지 않는다 — 보이지 않는 파일이 쌓이지 않게.
        let _ = fs::remove_file(&target);
        return Err(error);
    }
    Ok(item)
}

fn emit_changed(app: &AppHandle) {
    let _ = app.emit("tip://shelf-changed", ());
}

/* -------------------------------- 커맨드 -------------------------------- */

/// 지금 보관함 목록 — 노치·팝오버·메뉴 막대가 처음 열릴 때 부른다.
#[tauri::command]
pub fn shelf_list(app: AppHandle) -> Vec<ShelfItem> {
    with_dir(&app, |dir| Ok(read_index(dir))).unwrap_or_default()
}

/// Finder 에서 끌어다 놓은 경로를 담는다.
/// 드롭 직후 lib.rs/menubar.rs 가 남긴 1회성 허용 목록을 지난 경로만 읽는다.
#[tauri::command]
pub async fn shelf_add_paths(app: AppHandle, paths: Vec<String>) -> Result<AddResult, String> {
    let handle = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let result = with_dir(&handle, |dir| {
            let mut added = 0usize;
            let mut problem = String::new();
            for raw in &paths {
                let path = PathBuf::from(raw.trim());
                if !path.is_absolute() || !crate::take_shelf_path(&path) {
                    problem = problem_or(problem, "끌어다 놓은 파일만 담을 수 있습니다".to_string());
                    continue;
                }
                let meta = match fs::metadata(&path) {
                    Ok(meta) => meta,
                    Err(_) => {
                        problem = problem_or(problem, "파일을 찾지 못했습니다".to_string());
                        continue;
                    }
                };
                if !meta.is_file() {
                    problem = problem_or(problem, "일반 파일이 아닙니다".to_string());
                    continue;
                }
                if meta.len() > MAX_BYTES {
                    problem = problem_or(
                        problem,
                        format!(
                            "50MB가 넘는 파일은 담을 수 없습니다({:.1}MB)",
                            meta.len() as f64 / 1_048_576.0
                        ),
                    );
                    continue;
                }
                let name = path
                    .file_name()
                    .map(|value| value.to_string_lossy().to_string())
                    .unwrap_or_else(|| "file".to_string());
                match fs::read(&path)
                    .map_err(|error| format!("파일을 읽지 못했습니다: {error}"))
                    .and_then(|bytes| store_bytes(dir, &name, &mime_of(&name), &bytes))
                {
                    Ok(_) => added += 1,
                    Err(error) => problem = problem_or(problem, error),
                }
            }
            let items = read_index(dir);
            Ok(AddResult { items, added, problem })
        });
        let _ = emit_changed(&handle);
        result
    })
    .await
    .map_err(|error| format!("보관함에 담기를 마치지 못했습니다: {error}"))?
}

/// 웹 파일 선택 창으로 고른 파일을 담는다(`<input type=file>` 대신 macOS 기본 창).
/// 고른 경로는 사용자가 직접 고른 것이라 허용 목록을 거치지 않는다 — 패널이 돌려준 그 경로만 읽는다.
#[tauri::command]
pub async fn shelf_pick(app: AppHandle) -> Result<AddResult, String> {
    let handle = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        // 파일 고르기 패널이 키 창이 되는 동안 팝오버가 바깥 클릭으로 숨지 않게 붙잡아 둔다.
        crate::menubar::hold_popover(true);
        let picked = pick_files(&handle);
        crate::menubar::hold_popover(false);
        let paths = match picked {
            Ok(paths) => paths,
            Err(error) => {
                let items = with_dir(&handle, |dir| Ok(read_index(dir))).unwrap_or_default();
                return AddResult { items, added: 0, problem: error };
            }
        };
        if paths.is_empty() {
            // 취소 — 지금 목록을 그대로 돌려준다.
            let items = with_dir(&handle, |dir| Ok(read_index(dir))).unwrap_or_default();
            return AddResult { items, added: 0, problem: String::new() };
        }
        let result = with_dir(&handle, |dir| {
            let mut added = 0usize;
            let mut problem = String::new();
            for path in &paths {
                let source = PathBuf::from(path);
                let name = source
                    .file_name()
                    .map(|value| value.to_string_lossy().to_string())
                    .unwrap_or_else(|| "file".to_string());
                let outcome = fs::metadata(&source)
                    .map_err(|error| format!("파일을 찾지 못했습니다: {error}"))
                    .and_then(|meta| {
                        if !meta.is_file() {
                            return Err("일반 파일이 아닙니다".to_string());
                        }
                        fs::read(&source).map_err(|error| format!("파일을 읽지 못했습니다: {error}"))
                    })
                    .and_then(|bytes| store_bytes(dir, &name, &mime_of(&name), &bytes));
                match outcome {
                    Ok(_) => added += 1,
                    Err(error) => problem = problem_or(problem, error),
                }
            }
            let items = read_index(dir);
            Ok(AddResult { items, added, problem })
        });
        let _ = emit_changed(&handle);
        result.unwrap_or_else(|error| AddResult { items: Vec::new(), added: 0, problem: error })
    })
    .await
    .map_err(|error| format!("파일 고르기를 마치지 못했습니다: {error}"))
}

/// 한 항목의 바이트 — 글자 미리보기·다른 모듈로 보내기에 쓴다.
#[tauri::command]
pub async fn shelf_read(app: AppHandle, id: String, max_bytes: Option<u64>) -> Result<tauri::ipc::Response, String> {
    let handle = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let limit = max_bytes.unwrap_or(MAX_BYTES).min(MAX_BYTES) as usize;
        with_dir(&handle, |dir| {
            let items = read_index(dir);
            let item = items
                .into_iter()
                .find(|entry| entry.id == id)
                .ok_or_else(|| "보관함에서 항목을 찾지 못했습니다".to_string())?;
            let bytes = fs::read(dir.join(&item.stored))
                .map_err(|error| format!("파일을 읽지 못했습니다: {error}"))?;
            let cut = bytes.len().min(limit);
            Ok(tauri::ipc::Response::new(bytes[..cut].to_vec()))
        })
    })
    .await
    .map_err(|error| format!("파일 읽기를 마치지 못했습니다: {error}"))?
}

/// 글자 파일 미리보기 — UTF-8 로 읽어 앞부분만 돌려준다.
#[tauri::command]
pub async fn shelf_text(app: AppHandle, id: String) -> Result<String, String> {
    let handle = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        with_dir(&handle, |dir| {
            let items = read_index(dir);
            let item = items
                .into_iter()
                .find(|entry| entry.id == id)
                .ok_or_else(|| "보관함에서 항목을 찾지 못했습니다".to_string())?;
            let mut bytes = fs::read(dir.join(&item.stored))
                .map_err(|error| format!("파일을 읽지 못했습니다: {error}"))?;
            if bytes.len() > TEXT_PREVIEW_MAX {
                bytes.truncate(TEXT_PREVIEW_MAX);
            }
            Ok(String::from_utf8_lossy(&bytes).to_string())
        })
    })
    .await
    .map_err(|error| format!("미리보기를 마치지 못했습니다: {error}"))?
}

/// 한 항목을 뺀다.
#[tauri::command]
pub fn shelf_remove(app: AppHandle, id: String) -> Result<Vec<ShelfItem>, String> {
    let items = with_dir(&app, |dir| {
        let mut items = read_index(dir);
        if let Some(index) = items.iter().position(|item| item.id == id) {
            let item = items.remove(index);
            let _ = fs::remove_file(dir.join(&item.stored));
            write_index(dir, &items)?;
        }
        Ok(items)
    })?;
    emit_changed(&app);
    Ok(items)
}

/// 모두 비운다(보관 폴더의 복사본까지 지운다).
#[tauri::command]
pub fn shelf_clear(app: AppHandle) -> Result<(), String> {
    clear_all(&app)?;
    emit_changed(&app);
    Ok(())
}

/// 앱이 켜질 때·'모두 비우기'에 보관함을 통째로 비운다.
pub fn clear_all(app: &AppHandle) -> Result<(), String> {
    with_dir(app, |dir| {
        let items = read_index(dir);
        for item in &items {
            let _ = fs::remove_file(dir.join(&item.stored));
        }
        write_index(dir, &[])?;
        Ok(())
    })
}

/// 파일을 클립보드에 '파일'로 넣는다 — Finder·메일에 그대로 붙여넣을 수 있게.
#[tauri::command]
pub async fn shelf_copy(app: AppHandle, id: String) -> Result<(), String> {
    let handle = app.clone();
    let path = tauri::async_runtime::spawn_blocking(move || {
        with_dir(&handle, |dir| {
            let items = read_index(dir);
            let item = items
                .into_iter()
                .find(|entry| entry.id == id)
                .ok_or_else(|| "보관함에서 항목을 찾지 못했습니다".to_string())?;
            Ok(dir.join(&item.stored).to_string_lossy().to_string())
        })
    })
    .await
    .map_err(|error| format!("복사를 마치지 못했습니다: {error}"))??;

    let (tx, rx) = std::sync::mpsc::channel();
    app.run_on_main_thread(move || {
        let _ = tx.send(copy_file_to_pasteboard(Path::new(&path)));
    })
    .map_err(|error| format!("클립보드를 열지 못했습니다: {error}"))?;
    rx.recv_timeout(std::time::Duration::from_secs(5))
        .map_err(|_| "클립보드가 응답하지 않습니다".to_string())?
}

/// 복사해 둔 파일을 기본 앱으로 연다.
#[tauri::command]
pub fn shelf_open(app: AppHandle, id: String) -> Result<(), String> {
    let path = item_file(&app, &id)?;
    std::process::Command::new("open")
        .arg(&path)
        .spawn()
        .map(|_| ())
        .map_err(|error| format!("파일을 열지 못했습니다: {error}"))
}

/// Finder 에서 그 파일을 보여 준다.
#[tauri::command]
pub fn shelf_reveal(app: AppHandle, id: String) -> Result<(), String> {
    let path = item_file(&app, &id)?;
    std::process::Command::new("open")
        .arg("-R")
        .arg(&path)
        .spawn()
        .map(|_| ())
        .map_err(|error| format!("Finder 를 열지 못했습니다: {error}"))
}

fn item_file(app: &AppHandle, id: &str) -> Result<PathBuf, String> {
    with_dir(app, |dir| {
        let items = read_index(dir);
        let item = items
            .into_iter()
            .find(|entry| entry.id == id)
            .ok_or_else(|| "보관함에서 항목을 찾지 못했습니다".to_string())?;
        Ok(dir.join(&item.stored))
    })
}

fn problem_or(current: String, next: String) -> String {
    if current.is_empty() {
        next
    } else {
        current
    }
}

/// 여러 파일 고르기 창(NSOpenPanel) — 고른 경로 목록(취소면 빈 목록).
#[cfg(target_os = "macos")]
fn pick_files(app: &AppHandle) -> Result<Vec<String>, String> {
    let (tx, rx) = std::sync::mpsc::channel();
    app.run_on_main_thread(move || {
        let _ = tx.send(open_panel());
    })
    .map_err(|error| format!("파일 고르기 창을 열지 못했습니다: {error}"))?;
    rx.recv_timeout(std::time::Duration::from_secs(300))
        .map_err(|_| "파일 고르기 창이 응답하지 않습니다".to_string())
}

#[cfg(not(target_os = "macos"))]
fn pick_files(_app: &AppHandle) -> Result<Vec<String>, String> {
    Err("파일 고르기는 Mac 앱에서만 됩니다".to_string())
}

#[cfg(target_os = "macos")]
fn open_panel() -> Vec<String> {
    use objc2::MainThreadMarker;
    use objc2_app_kit::{NSApplication, NSModalResponseOK, NSOpenPanel};
    use objc2_foundation::NSString;

    let Some(mtm) = MainThreadMarker::new() else {
        return Vec::new();
    };
    let app = NSApplication::sharedApplication(mtm);
    // 메뉴 막대 앱이라 다른 앱 뒤에 있으면 창이 가려진다 — 잠깐 앞으로 가져온다.
    #[allow(deprecated)]
    app.activateIgnoringOtherApps(true);

    let panel = NSOpenPanel::openPanel(mtm);
    panel.setTitle(Some(&NSString::from_str("임시 보관함에 담을 파일 고르기")));
    panel.setMessage(Some(&NSString::from_str("TIP 을 끄면 보관함은 비워집니다.")));
    panel.setCanChooseFiles(true);
    panel.setCanChooseDirectories(false);
    panel.setAllowsMultipleSelection(true);
    panel.setResolvesAliases(true);
    if panel.runModal() != NSModalResponseOK {
        return Vec::new();
    }
    let urls = panel.URLs();
    let mut paths = Vec::new();
    for url in urls.iter() {
        if let Some(path) = url.path() {
            paths.push(path.to_string());
        }
    }
    paths
}

/// 파스티보드에 파일 하나를 올린다(메인 스레드에서만 부른다).
#[cfg(target_os = "macos")]
fn copy_file_to_pasteboard(path: &Path) -> Result<(), String> {
    use objc2::rc::Retained;
    use objc2::runtime::ProtocolObject;
    use objc2_app_kit::{NSPasteboard, NSPasteboardWriting};
    use objc2_foundation::{NSArray, NSString, NSURL};

    if !path.is_file() {
        return Err("보관한 파일을 찾지 못했습니다".to_string());
    }
    let url = NSURL::fileURLWithPath(&NSString::from_str(&path.to_string_lossy()));
    let object: Retained<ProtocolObject<dyn NSPasteboardWriting>> = ProtocolObject::from_retained(url);
    let objects = NSArray::from_retained_slice(&[object]);
    let board = NSPasteboard::generalPasteboard();
    board.clearContents();
    if board.writeObjects(&objects) {
        Ok(())
    } else {
        Err("클립보드에 파일을 넣지 못했습니다".to_string())
    }
}

#[cfg(not(target_os = "macos"))]
fn copy_file_to_pasteboard(_path: &Path) -> Result<(), String> {
    Err("파일 복사는 Mac 앱에서만 됩니다".to_string())
}
