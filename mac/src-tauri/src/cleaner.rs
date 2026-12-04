// TIP · 맥 청소기 (v1.39.0, Mac 앱 전용)
//
// 네 가지 청소를 한 화면에서 한다. **지우는 일은 언제나 macOS 휴지통으로 옮기는 것**뿐이고,
// 강제 삭제(영구 삭제) 명령은 이 파일 어디에도 없다.
//
//   1. 캐시·설치파일  ~/Library/Caches · ~/Library/Logs 의 항목, ~/Downloads 의 14일 지난 .dmg/.pkg
//                     실행 중인 앱의 캐시는 지우면 그 앱이 곤란해지므로 **자동 제외**(protected).
//   2. 앱 완전 삭제   /Applications/*.app 의 번들 ID(NSBundle)로 ~/Library 곳곳의 잔여물을 찾아
//                     앱과 함께 한 번에 보낸다.
//   3. 용량 분석      홈 폴더(또는 연 폴더)의 바로 아래 항목을 재귀 크기로 재어 큰 순서로 준다.
//   4. 빌드 찌꺼기    ~/Library/Developer/Xcode/DerivedData 와 홈 아래 프로젝트의 node_modules ·
//                     target · .next · venv 등. 최근 7일 안에 고친 프로젝트는 **기본 보호**.
//
// 안전장치
//   · 시스템·보안 핵심 경로(/System · /Library · /usr · /bin · /sbin · /private · ~/.ssh · ~/.gnupg 등)는
//     스캔 목록에도 넣지 않고, 휴지통 커맨드에서도 다시 막는다(blocked_reason).
//   · 휴지통 커맨드는 **이번 실행에서 실제로 목록에 나온 항목**(SCANNED)만 옮긴다. 화면이 보낸 임의의
//     경로는 거부한다 — 잘못된 경로·심볼릭 링크·홈 폴더 자체를 지키는 두 번째 잠금이다.
//   · 크기 재기는 경로별로 10분 캐시한다(탭을 오가도 같은 폴더를 다시 걷지 않는다).

use std::collections::HashSet;
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::sync::{LazyLock, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

/// 시스템·보안 핵심 경로 — 스캔도, 휴지통 이동도 하지 않는다.
const BLOCKED_PREFIXES: &[&str] = &[
    "/System",
    "/Library",
    "/usr",
    "/bin",
    "/sbin",
    "/private",
    "/etc",
    "/var",
    "/opt",
    "/dev",
    "/cores",
    "/Volumes",
];

/// 홈 폴더 안에서도 건드리지 않는 보안 폴더(홈 기준 상대 경로).
const BLOCKED_IN_HOME: &[&str] = &[
    ".ssh",
    ".gnupg",
    ".aws",
    "Library/Keychains",
];

/// 실행 중이면 캐시를 건드리지 않는 브라우저.
/// (캐시 폴더 이름 앞부분·번들 ID·화면 이름) — Chrome 계열은 `~/Library/Caches/Google` 처럼
/// 번들 ID 가 아닌 폴더에 캐시를 두므로 폴더 이름으로도 찾는다.
const BROWSERS: &[(&str, &str, &str)] = &[
    ("com.apple.Safari", "com.apple.Safari", "Safari"),
    ("Google", "com.google.Chrome", "Chrome"),
    ("Microsoft Edge", "com.microsoft.edgemac", "Edge"),
    ("BraveSoftware", "com.brave.Browser", "Brave"),
    ("Firefox", "org.mozilla.firefox", "Firefox"),
    ("com.naver.Whale", "com.naver.Whale", "Whale"),
    ("com.operasoftware.Opera", "com.operasoftware.Opera", "Opera"),
    ("Arc", "company.thebrowser.Browser", "Arc"),
];

/// 빌드 찌꺼기로 보는 폴더 이름. 프로젝트 안에서만 찾는다.
const BUILD_NAMES: &[&str] = &[
    "node_modules",
    "target",
    ".next",
    ".nuxt",
    ".venv",
    "venv",
    "__pycache__",
    ".turbo",
    ".parcel-cache",
];

/// 이 이름의 폴더는 홈 아래를 훑을 때 들어가지 않는다(느리고 관계없음).
const SKIP_WALK: &[&str] = &[
    "Library",
    "Applications",
    "Music",
    "Movies",
    "Pictures",
    "Public",
    ".Trash",
    ".git",
];

const SIZE_TTL: Duration = Duration::from_secs(600);
const SCANNED_MAX: usize = 20000;
const LIST_LIMIT: usize = 400;
/// 빌드 찌꺼기를 찾을 때 홈에서 들어가는 최대 깊이(홈 = 0).
const BUILD_DEPTH: usize = 3;
/// 설치파일을 '오래된 것'으로 보는 기준일.
const INSTALLER_DAYS: i64 = 14;
/// 최근에 고친 프로젝트를 보호하는 기준일.
const RECENT_DAYS: i64 = 7;

static SIZE_CACHE: LazyLock<Mutex<std::collections::HashMap<PathBuf, (Instant, u64, u64)>>> =
    LazyLock::new(|| Mutex::new(std::collections::HashMap::new()));
/// 이번 실행에서 화면에 실제로 보여 준(휴지통으로 보낼 수 있는) 경로.
static SCANNED: LazyLock<Mutex<HashSet<PathBuf>>> = LazyLock::new(|| Mutex::new(HashSet::new()));

/* -------------------------------- 자료형 -------------------------------- */

#[derive(Clone, Default, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanerItem {
    pub path: String,
    pub name: String,
    pub bytes: u64,
    pub files: u64,
    pub kind: String,
    pub group: String,
    pub detail: String,
    pub protected: bool,
    pub protect_reason: String,
    pub trashable: bool,
    pub modified: i64,
    pub children: Vec<CleanerItem>,
}

#[derive(Default, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CleanerScan {
    pub area: String,
    pub root: String,
    pub items: Vec<CleanerItem>,
    pub bytes: u64,
    pub selectable_bytes: u64,
    pub protected_bytes: u64,
    pub item_count: usize,
    pub running: Vec<String>,
    pub warnings: Vec<String>,
    pub elapsed_ms: u64,
    pub truncated: bool,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrashFail {
    pub path: String,
    pub reason: String,
}

#[derive(Default, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrashOutcome {
    pub moved: Vec<String>,
    pub failed: Vec<TrashFail>,
    pub blocked: Vec<TrashFail>,
}

/* -------------------------------- 도우미 -------------------------------- */

fn home_dir() -> PathBuf {
    std::env::var_os("HOME")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("/Users"))
}

fn now_secs() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|value| value.as_secs() as i64)
        .unwrap_or(0)
}

fn modified_secs(meta: &fs::Metadata) -> i64 {
    meta.modified()
        .ok()
        .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
        .map(|value| value.as_secs() as i64)
        .unwrap_or(0)
}

fn within_days(secs: i64, days: i64) -> bool {
    if secs <= 0 {
        return false;
    }
    let gap = now_secs() - secs;
    gap >= 0 && gap <= days * 86_400
}

fn display_name(path: &Path) -> String {
    path.file_name()
        .map(|name| name.to_string_lossy().to_string())
        .unwrap_or_else(|| path.to_string_lossy().to_string())
}

/// 폴더·파일의 전체 크기와 파일 수. 심볼릭 링크는 따라가지 않는다(밖으로 새지 않게).
fn measure_raw(path: &Path, depth: usize) -> (u64, u64) {
    if depth > 64 {
        return (0, 0);
    }
    let Ok(meta) = fs::symlink_metadata(path) else {
        return (0, 0);
    };
    if meta.file_type().is_symlink() {
        return (0, 0);
    }
    if meta.is_file() {
        return (meta.len(), 1);
    }
    if !meta.is_dir() {
        return (0, 0);
    }
    let mut bytes = 0u64;
    let mut files = 0u64;
    let Ok(read) = fs::read_dir(path) else {
        return (bytes, files);
    };
    for entry in read.flatten() {
        let (child_bytes, child_files) = measure_raw(&entry.path(), depth + 1);
        bytes += child_bytes;
        files += child_files;
    }
    (bytes, files)
}

/// 크기 재기 — 10분 캐시. 디스크 분석에서 폴더를 드나들어도 같은 폴더를 다시 걷지 않는다.
fn measure(path: &Path) -> (u64, u64) {
    let key = path.to_path_buf();
    if let Ok(cache) = SIZE_CACHE.lock() {
        if let Some((at, bytes, files)) = cache.get(&key) {
            if at.elapsed() < SIZE_TTL {
                return (*bytes, *files);
            }
        }
    }
    let value = measure_raw(path, 0);
    if let Ok(mut cache) = SIZE_CACHE.lock() {
        if cache.len() > 20000 {
            cache.clear();
        }
        cache.insert(key, (Instant::now(), value.0, value.1));
    }
    value
}

/// 폴더 안(깊이 depth)에서 가장 최근에 고친 시각 — 프로젝트를 '최근에 손댄 것'으로 볼지 정한다.
fn newest_within(path: &Path, depth: usize) -> i64 {
    let mut newest = fs::symlink_metadata(path)
        .map(|meta| modified_secs(&meta))
        .unwrap_or(0);
    if depth == 0 {
        return newest;
    }
    let Ok(read) = fs::read_dir(path) else { return newest };
    for entry in read.flatten() {
        let child = entry.path();
        let name = display_name(&child);
        if BUILD_NAMES.contains(&name.as_str()) {
            continue;
        }
        let Ok(meta) = fs::symlink_metadata(&child) else { continue };
        newest = newest.max(modified_secs(&meta));
        if meta.is_dir() && !meta.file_type().is_symlink() {
            newest = newest.max(newest_within(&child, depth - 1));
        }
    }
    newest
}

fn remember(path: &Path) {
    if let Ok(mut set) = SCANNED.lock() {
        if set.len() > SCANNED_MAX {
            set.clear();
        }
        set.insert(path.to_path_buf());
    }
}

fn remember_tree(item: &CleanerItem) {
    if item.trashable && !item.protected {
        remember(Path::new(&item.path));
    }
    for child in &item.children {
        remember_tree(child);
    }
}

fn item_total(item: &CleanerItem) -> u64 {
    item.bytes + item.children.iter().map(|child| child.bytes).sum::<u64>()
}

fn selectable_total(item: &CleanerItem) -> u64 {
    let mut sum = 0;
    if item.trashable && !item.protected {
        sum += item.bytes;
    }
    sum + item
        .children
        .iter()
        .filter(|child| child.trashable && !child.protected)
        .map(|child| child.bytes)
        .sum::<u64>()
}

fn protected_total(item: &CleanerItem) -> u64 {
    let mut sum = 0;
    if item.protected {
        sum += item.bytes;
    }
    sum + item
        .children
        .iter()
        .filter(|child| child.protected)
        .map(|child| child.bytes)
        .sum::<u64>()
}

fn sort_items(items: &mut [CleanerItem]) {
    items.sort_by(|a, b| {
        b.protected
            .cmp(&a.protected)
            .then_with(|| item_total(b).cmp(&item_total(a)))
    });
    for item in items.iter_mut() {
        sort_items(&mut item.children);
    }
}

/* ----------------------------- 실행 중인 앱 ----------------------------- */

#[cfg(target_os = "macos")]
fn running_bundle_ids() -> HashSet<String> {
    use objc2_app_kit::NSWorkspace;

    let mut out = HashSet::new();
    let workspace = NSWorkspace::sharedWorkspace();
    for app in workspace.runningApplications().iter() {
        if let Some(id) = app.bundleIdentifier() {
            out.insert(id.to_string());
        }
    }
    out
}

#[cfg(not(target_os = "macos"))]
fn running_bundle_ids() -> HashSet<String> {
    HashSet::new()
}

fn running_names(running: &HashSet<String>) -> Vec<String> {
    let mut names: Vec<String> = BROWSERS
        .iter()
        .filter(|(_, id, _)| running.iter().any(|active| active.eq_ignore_ascii_case(id)))
        .map(|(_, _, name)| (*name).to_string())
        .collect();
    names.sort();
    names.dedup();
    names
}

fn is_running_bundle(bundle: &str, running: &HashSet<String>) -> bool {
    if bundle.is_empty() {
        return false;
    }
    running
        .iter()
        .any(|id| id.eq_ignore_ascii_case(bundle) || id.starts_with(&format!("{bundle}.")))
}

/// 캐시 폴더 이름이 실행 중인 앱의 번들 ID 와 닿는지.
fn is_running_folder(name: &str, running: &HashSet<String>) -> bool {
    let lower = name.to_ascii_lowercase();
    running.iter().any(|id| {
        let id = id.to_ascii_lowercase();
        id == lower || id.starts_with(&format!("{lower}.")) || lower.starts_with(&format!("{id}."))
    })
}

/// 캐시 폴더가 어느 브라우저의 것인지 — (번들 ID, 화면 이름).
fn browser_of_cache(cache_name: &str) -> Option<(&'static str, &'static str)> {
    let lower = cache_name.to_ascii_lowercase();
    BROWSERS
        .iter()
        .find(|(folder, _, _)| {
            let folder = folder.to_ascii_lowercase();
            folder == lower || lower.starts_with(&format!("{folder}.")) || lower.starts_with(&format!("{folder} "))
        })
        .map(|(_, id, name)| (*id, *name))
}

/* ------------------------------- 스캔: 캐시 ------------------------------- */

fn folder_item(path: &Path, group: &str, kind: &str) -> CleanerItem {
    let (bytes, files) = measure(path);
    let modified = fs::symlink_metadata(path).map(|meta| modified_secs(&meta)).unwrap_or(0);
    CleanerItem {
        path: path.to_string_lossy().to_string(),
        name: display_name(path),
        bytes,
        files,
        kind: kind.to_string(),
        group: group.to_string(),
        detail: String::new(),
        protected: false,
        protect_reason: String::new(),
        trashable: true,
        modified,
        children: Vec::new(),
    }
}

fn scan_caches(home: &Path, running: &HashSet<String>, warnings: &mut Vec<String>) -> Vec<CleanerItem> {
    let mut items = Vec::new();

    for (folder, group, kind) in [
        ("Library/Caches", "앱 캐시", "cache"),
        ("Library/Logs", "로그", "log"),
    ] {
        let root = home.join(folder);
        let Ok(read) = fs::read_dir(&root) else {
            warnings.push(format!("{} 를 읽지 못했습니다", folder));
            continue;
        };
        for entry in read.flatten() {
            let path = entry.path();
            let Ok(meta) = fs::symlink_metadata(&path) else { continue };
            if meta.file_type().is_symlink() {
                continue;
            }
            // 숨김 파일(.DS_Store 등)은 목록에 올리지 않는다.
            if display_name(&path).starts_with('.') {
                continue;
            }
            let mut item = folder_item(&path, group, kind);
            if let Some((browser_id, browser)) = browser_of_cache(&item.name) {
                item.group = "브라우저 캐시".to_string();
                if running.iter().any(|active| active.eq_ignore_ascii_case(browser_id)) {
                    item.protected = true;
                    item.protect_reason = format!("{browser} 실행 중이라 남겨 둡니다");
                }
            } else if is_running_folder(&item.name, running) {
                item.protected = true;
                item.protect_reason = "실행 중인 앱의 캐시라 남겨 둡니다".to_string();
            }
            if item.bytes == 0 && item.files == 0 {
                continue;
            }
            items.push(item);
        }
    }

    // ~/Downloads 의 오래된 설치파일(.dmg · .pkg)
    let downloads = home.join("Downloads");
    match fs::read_dir(&downloads) {
        Ok(read) => {
            for entry in read.flatten() {
                let path = entry.path();
                let Ok(meta) = fs::symlink_metadata(&path) else { continue };
                if !meta.is_file() {
                    continue;
                }
                let extension = path
                    .extension()
                    .map(|value| value.to_string_lossy().to_ascii_lowercase())
                    .unwrap_or_default();
                if extension != "dmg" && extension != "pkg" {
                    continue;
                }
                let modified = modified_secs(&meta);
                if !within_days(modified, 3650) || within_days(modified, INSTALLER_DAYS) {
                    continue; // 아직 14일이 안 된 설치파일은 그대로 둔다
                }
                let mut item = CleanerItem {
                    path: path.to_string_lossy().to_string(),
                    name: display_name(&path),
                    bytes: meta.len(),
                    files: 1,
                    kind: "installer".to_string(),
                    group: "설치파일".to_string(),
                    detail: "14일 넘게 쓰지 않은 설치파일".to_string(),
                    modified,
                    trashable: true,
                    ..CleanerItem::default()
                };
                item.detail = format!(
                    "{}일 전에 받은 설치파일",
                    ((now_secs() - modified) / 86_400).max(INSTALLER_DAYS)
                );
                items.push(item);
            }
        }
        Err(_) => warnings.push("Downloads 폴더를 읽지 못했습니다(폴더 접근 권한)".to_string()),
    }

    items
}

/* ---------------------------- 스캔: 앱 완전 삭제 ---------------------------- */

#[cfg(target_os = "macos")]
fn bundle_id(app: &Path) -> String {
    use objc2_foundation::{NSBundle, NSString};

    NSBundle::bundleWithPath(&NSString::from_str(&app.to_string_lossy()))
        .and_then(|bundle| bundle.bundleIdentifier())
        .map(|id| id.to_string())
        .unwrap_or_default()
}

#[cfg(not(target_os = "macos"))]
fn bundle_id(_app: &Path) -> String {
    String::new()
}

/// 번들 ID 로 찾을 수 있는 잔여물 자리. (경로, 화면 이름)
fn leftover_candidates(home: &Path, bundle: &str, app_name: &str) -> Vec<(PathBuf, String)> {
    let library = home.join("Library");
    let names = [
        ("Application Support", bundle.to_string()),
        ("Application Support", app_name.to_string()),
        ("Caches", bundle.to_string()),
        ("Logs", bundle.to_string()),
        ("Saved Application State", format!("{bundle}.savedState")),
        ("HTTPStorages", bundle.to_string()),
        ("HTTPStorages", format!("{bundle}.binarycookies")),
        ("WebKit", bundle.to_string()),
        ("Cookies", format!("{bundle}.binarycookies")),
        ("Containers", bundle.to_string()),
        ("Application Scripts", bundle.to_string()),
        ("Preferences", format!("{bundle}.plist")),
    ];
    let mut out: Vec<(PathBuf, String)> = names
        .iter()
        .map(|(folder, name)| (library.join(folder).join(name), folder.to_string()))
        .collect();
    out.push((home.join("Library/LaunchAgents").join(format!("{bundle}.plist")), "LaunchAgents".to_string()));

    // Group Containers 는 이름에 번들 ID 가 들어간 것만.
    if let Ok(read) = fs::read_dir(library.join("Group Containers")) {
        for entry in read.flatten() {
            let name = display_name(&entry.path());
            if name.to_ascii_lowercase().contains(&bundle.to_ascii_lowercase()) {
                out.push((entry.path(), "Group Containers".to_string()));
            }
        }
    }
    out
}

fn scan_apps(home: &Path, running: &HashSet<String>, warnings: &mut Vec<String>) -> Vec<CleanerItem> {
    let mut items = Vec::new();
    let mut folders = vec![PathBuf::from("/Applications")];
    let user_apps = home.join("Applications");
    if user_apps.is_dir() {
        folders.push(user_apps);
    }

    for folder in folders {
        let Ok(read) = fs::read_dir(&folder) else {
            warnings.push(format!("{} 를 읽지 못했습니다", folder.display()));
            continue;
        };
        for entry in read.flatten() {
            let path = entry.path();
            if path.extension().map(|value| value != "app").unwrap_or(true) {
                continue;
            }
            let (bytes, files) = measure(&path);
            let name = path
                .file_stem()
                .map(|value| value.to_string_lossy().to_string())
                .unwrap_or_else(|| display_name(&path));
            let bundle = bundle_id(&path);
            let mut item = CleanerItem {
                path: path.to_string_lossy().to_string(),
                name,
                bytes,
                files,
                kind: "app".to_string(),
                group: if folder == Path::new("/Applications") { "응용 프로그램" } else { "사용자 응용 프로그램" }.to_string(),
                detail: bundle.clone(),
                protected: false,
                protect_reason: String::new(),
                trashable: true,
                modified: fs::symlink_metadata(&path).map(|meta| modified_secs(&meta)).unwrap_or(0),
                children: Vec::new(),
            };

            if !bundle.is_empty() {
                for (leftover, label) in leftover_candidates(home, &bundle, &item.name) {
                    if fs::symlink_metadata(&leftover).is_err() {
                        continue;
                    }
                    let mut child = folder_item(&leftover, label.as_str(), "leftover");
                    child.detail = label;
                    if child.bytes == 0 && child.files == 0 {
                        continue;
                    }
                    if is_running_bundle(&bundle, running) {
                        child.protected = true;
                        child.protect_reason = "앱이 실행 중이라 남겨 둡니다".to_string();
                    }
                    item.children.push(child);
                }
            }

            if is_running_bundle(&bundle, running) {
                item.protected = true;
                item.protect_reason = "지금 실행 중이라 지울 수 없습니다".to_string();
            }

            let leftover_bytes: u64 = item.children.iter().map(|child| child.bytes).sum();
            let leftover_count = item.children.len();
            if leftover_count > 0 {
                item.detail = if bundle.is_empty() {
                    format!("잔여물 {leftover_count}곳")
                } else {
                    format!("{bundle} · 잔여물 {leftover_count}곳 {}", format_bytes(leftover_bytes))
                };
            } else if !bundle.is_empty() {
                item.detail = format!("{bundle} · 남은 잔여물 없음");
            }

            items.push(item);
        }
    }
    items
}

fn format_bytes(bytes: u64) -> String {
    const UNITS: [&str; 5] = ["B", "KB", "MB", "GB", "TB"];
    if bytes == 0 {
        return "0 B".to_string();
    }
    let mut value = bytes as f64;
    let mut index = 0;
    while value >= 1000.0 && index < UNITS.len() - 1 {
        value /= 1000.0;
        index += 1;
    }
    if index == 0 {
        format!("{bytes} B")
    } else {
        format!("{value:.1} {}", UNITS[index])
    }
}

/* ----------------------------- 스캔: 용량 분석 ----------------------------- */

fn scan_disk(root: &Path, home: &Path, warnings: &mut Vec<String>) -> Vec<CleanerItem> {
    let mut items = Vec::new();
    let Ok(read) = fs::read_dir(root) else {
        warnings.push("이 폴더를 읽지 못했습니다(권한)".to_string());
        return items;
    };
    for entry in read.flatten() {
        let path = entry.path();
        let Ok(meta) = fs::symlink_metadata(&path) else { continue };
        if meta.file_type().is_symlink() {
            continue;
        }
        // 보안 폴더(~/.ssh 등)는 목록에도 올리지 않는다.
        if blocked_reason(&path, home).is_some() {
            continue;
        }
        let (bytes, files) = measure(&path);
        if bytes == 0 && files == 0 {
            continue;
        }
        items.push(CleanerItem {
            path: path.to_string_lossy().to_string(),
            name: display_name(&path),
            bytes,
            files,
            kind: if meta.is_dir() { "folder" } else { "file" }.to_string(),
            group: if meta.is_dir() { "폴더" } else { "파일" }.to_string(),
            detail: String::new(),
            protected: false,
            protect_reason: String::new(),
            // 용량 분석은 보기만 한다 — 여기서는 지우지 않는다.
            trashable: false,
            modified: modified_secs(&meta),
            children: Vec::new(),
        });
    }
    items
}

/* --------------------------- 스캔: 빌드 찌꺼기 --------------------------- */

fn build_item(junk: &Path, group: &str, recent: bool) -> CleanerItem {
    let (bytes, files) = measure(junk);
    let modified = fs::symlink_metadata(junk).map(|meta| modified_secs(&meta)).unwrap_or(0);
    CleanerItem {
        path: junk.to_string_lossy().to_string(),
        name: display_name(junk),
        bytes,
        files,
        kind: "build".to_string(),
        group: group.to_string(),
        detail: junk
            .parent()
            .map(|parent| display_name(parent))
            .unwrap_or_default(),
        protected: recent,
        protect_reason: if recent { format!("최근 {RECENT_DAYS}일 안에 고친 프로젝트라 남겨 둡니다") } else { String::new() },
        trashable: true,
        modified,
        children: Vec::new(),
    }
}

fn walk_projects(dir: &Path, depth: usize, out: &mut Vec<CleanerItem>) {
    if depth > BUILD_DEPTH {
        return;
    }
    let Ok(read) = fs::read_dir(dir) else { return };
    for entry in read.flatten() {
        let path = entry.path();
        let Ok(meta) = fs::symlink_metadata(&path) else { continue };
        if !meta.is_dir() || meta.file_type().is_symlink() {
            continue;
        }
        let name = display_name(&path);
        if name.starts_with('.') && !BUILD_NAMES.contains(&name.as_str()) {
            continue;
        }
        if SKIP_WALK.contains(&name.as_str()) {
            continue;
        }
        if BUILD_NAMES.contains(&name.as_str()) {
            let project = path.parent().unwrap_or(dir);
            let newest = newest_within(project, 2);
            out.push(build_item(&path, "프로젝트 빌드 폴더", within_days(newest, RECENT_DAYS)));
            continue;
        }
        walk_projects(&path, depth + 1, out);
    }
}

fn scan_build(home: &Path, running: &HashSet<String>, _warnings: &mut Vec<String>) -> Vec<CleanerItem> {
    let mut items = Vec::new();

    let derived = home.join("Library/Developer/Xcode/DerivedData");
    let xcode_running = running.iter().any(|id| id.eq_ignore_ascii_case("com.apple.dt.Xcode"));
    if let Ok(read) = fs::read_dir(&derived) {
        for entry in read.flatten() {
            let path = entry.path();
            let Ok(meta) = fs::symlink_metadata(&path) else { continue };
            if !meta.is_dir() {
                continue;
            }
            let mut item = folder_item(&path, "Xcode DerivedData", "build");
            item.detail = "Xcode 빌드 캐시".to_string();
            if xcode_running {
                item.protected = true;
                item.protect_reason = "Xcode 가 실행 중이라 남겨 둡니다".to_string();
            }
            items.push(item);
        }
    }

    walk_projects(home, 0, &mut items);
    items
}

/* ------------------------------ 스캔 진입점 ------------------------------ */

fn safe_disk_root(raw: Option<&str>, home: &Path) -> Result<PathBuf, String> {
    let Some(text) = raw else { return Ok(home.to_path_buf()) };
    let path = PathBuf::from(text);
    if !path.is_absolute() {
        return Err("절대 경로가 아닙니다".to_string());
    }
    if path.components().any(|part| matches!(part, Component::ParentDir)) {
        return Err(".. 가 들어간 경로는 열지 않습니다".to_string());
    }
    if !path.starts_with(home) {
        return Err("홈 폴더 안에서만 용량을 볼 수 있습니다".to_string());
    }
    if !path.is_dir() {
        return Err("폴더가 아닙니다".to_string());
    }
    Ok(path)
}

fn scan_area(area: &str, path: Option<&str>) -> Result<CleanerScan, String> {
    let home = home_dir();
    let running = running_bundle_ids();
    let started = Instant::now();
    let mut warnings: Vec<String> = Vec::new();

    let (root, mut items) = match area {
        "caches" => (home.clone(), scan_caches(&home, &running, &mut warnings)),
        "apps" => (PathBuf::from("/Applications"), scan_apps(&home, &running, &mut warnings)),
        "disk" => {
            let root = safe_disk_root(path, &home)?;
            let items = scan_disk(&root, &home, &mut warnings);
            (root, items)
        }
        "build" => (home.clone(), scan_build(&home, &running, &mut warnings)),
        other => return Err(format!("모르는 청소 영역입니다: {other}")),
    };

    let item_count = items.len();
    let total: u64 = items.iter().map(item_total).sum();
    let selectable: u64 = items.iter().map(selectable_total).sum();
    let protected: u64 = items.iter().map(protected_total).sum();

    sort_items(&mut items);
    let truncated = items.len() > LIST_LIMIT;
    if truncated {
        items.truncate(LIST_LIMIT);
    }
    for item in &items {
        remember_tree(item);
    }

    Ok(CleanerScan {
        area: area.to_string(),
        root: root.to_string_lossy().to_string(),
        items,
        bytes: total,
        selectable_bytes: selectable,
        protected_bytes: protected,
        item_count,
        running: running_names(&running),
        warnings,
        elapsed_ms: started.elapsed().as_millis() as u64,
        truncated,
    })
}

/* --------------------------------- 휴지통 --------------------------------- */

#[cfg(target_os = "macos")]
fn trash_path(path: &Path) -> Result<(), String> {
    use objc2::rc::Retained;
    use objc2_foundation::{NSFileManager, NSString, NSURL};

    let text = path
        .to_str()
        .ok_or_else(|| "경로를 읽지 못했습니다".to_string())?;
    let url = NSURL::fileURLWithPath(&NSString::from_str(text));
    let manager = NSFileManager::defaultManager();
    let mut resulting: Option<Retained<NSURL>> = None;
    manager
        .trashItemAtURL_resultingItemURL_error(&url, Some(&mut resulting))
        .map_err(|error| error.localizedDescription().to_string())
}

#[cfg(not(target_os = "macos"))]
fn trash_path(_path: &Path) -> Result<(), String> {
    Err("휴지통으로 옮기는 일은 macOS 앱에서만 됩니다".to_string())
}

/// 지워도 되는 경로인지 다시 확인한다. 목록을 만들 때 걸러 냈더라도 여기서 한 번 더 본다.
fn blocked_reason(path: &Path, home: &Path) -> Option<String> {
    if !path.is_absolute() {
        return Some("절대 경로가 아닙니다".to_string());
    }
    if path.components().any(|part| matches!(part, Component::ParentDir)) {
        return Some(".. 가 들어간 경로는 지우지 않습니다".to_string());
    }
    if path == Path::new("/") || path == home {
        return Some("이 경로 자체는 지우지 않습니다".to_string());
    }
    if path == Path::new("/Applications") {
        return Some("응용 프로그램 폴더 자체는 지우지 않습니다".to_string());
    }
    for prefix in BLOCKED_PREFIXES {
        if path.starts_with(prefix) {
            return Some(format!("시스템 경로는 지우지 않습니다 ({prefix})"));
        }
    }
    for relative in BLOCKED_IN_HOME {
        let sensitive = home.join(relative);
        if path == sensitive || path.starts_with(&sensitive) {
            return Some(format!("보안 폴더는 지우지 않습니다 ({relative})"));
        }
    }
    if let Ok(meta) = fs::symlink_metadata(path) {
        if meta.file_type().is_symlink() {
            return Some("바로가기(심볼릭 링크)는 지우지 않습니다".to_string());
        }
    }
    let inside_home = path.starts_with(home);
    let inside_apps = path.starts_with("/Applications") || path.starts_with(home.join("Applications"));
    if !inside_home && !inside_apps {
        return Some("홈 폴더와 응용 프로그램 폴더 안만 지울 수 있습니다".to_string());
    }
    None
}

#[tauri::command]
pub fn cleaner_trash(paths: Vec<String>) -> Result<TrashOutcome, String> {
    if paths.is_empty() {
        return Err("휴지통으로 보낼 항목을 고르지 않았습니다".to_string());
    }
    if paths.len() > 2000 {
        return Err("한 번에 2000개까지만 보낼 수 있습니다".to_string());
    }
    let home = home_dir();
    let mut outcome = TrashOutcome::default();

    for raw in paths {
        let path = PathBuf::from(&raw);
        if let Some(reason) = blocked_reason(&path, &home) {
            outcome.blocked.push(TrashFail { path: raw, reason });
            continue;
        }
        let scanned = SCANNED
            .lock()
            .map(|set| set.contains(&path))
            .unwrap_or(false);
        if !scanned {
            outcome.blocked.push(TrashFail {
                path: raw,
                reason: "이번 검사 목록에 없던 경로입니다".to_string(),
            });
            continue;
        }
        if fs::symlink_metadata(&path).is_err() {
            outcome.failed.push(TrashFail {
                path: raw,
                reason: "이미 없습니다".to_string(),
            });
            continue;
        }
        match trash_path(&path) {
            Ok(()) => {
                if let Ok(mut set) = SCANNED.lock() {
                    set.remove(&path);
                }
                outcome.moved.push(raw);
            }
            Err(error) => outcome.failed.push(TrashFail { path: raw, reason: error }),
        }
    }

    Ok(outcome)
}

#[tauri::command]
pub async fn cleaner_scan(area: String, path: Option<String>) -> Result<CleanerScan, String> {
    tauri::async_runtime::spawn_blocking(move || scan_area(&area, path.as_deref()))
        .await
        .map_err(|error| format!("검사 작업이 끝나지 않았습니다: {error}"))?
}

/* ---------------------------------- 시험 ---------------------------------- */

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blocked_system_paths() {
        let home = Path::new("/Users/tester");
        assert!(blocked_reason(Path::new("/System/Library"), home).is_some());
        assert!(blocked_reason(Path::new("/usr/bin"), home).is_some());
        assert!(blocked_reason(Path::new("/Library/Caches"), home).is_some());
        assert!(blocked_reason(Path::new("/Users/tester/.ssh"), home).is_some());
        assert!(blocked_reason(Path::new("/Users/tester/.gnupg/x"), home).is_some());
        assert!(blocked_reason(Path::new("/Users/tester"), home).is_some());
        assert!(blocked_reason(Path::new("/Users/tester/Library"), home).is_none());
        assert!(blocked_reason(Path::new("/Users/tester/Library/Caches/foo"), home).is_none());
        assert!(blocked_reason(Path::new("/Applications/Foo.app"), home).is_none());
        assert!(blocked_reason(Path::new("/Applications"), home).is_some());
        assert!(blocked_reason(Path::new("../etc"), home).is_some());
    }

    #[test]
    fn running_folder_matches_bundle_prefix() {
        let mut running = HashSet::new();
        running.insert("com.google.Chrome".to_string());
        assert!(is_running_folder("com.google.Chrome", &running));
        assert!(is_running_folder("com.google.Chrome.helper", &running));
        assert!(!is_running_folder("com.apple.Safari", &running));
    }

    #[test]
    fn sizes_use_decimal_units() {
        assert_eq!(format_bytes(999), "999 B");
        assert_eq!(format_bytes(1500), "1.5 KB");
        assert_eq!(format_bytes(2_500_000_000), "2.5 GB");
    }
}
