// TIP 파일 일괄 이름 변경 (PowerRename 형) — v1.14.0
//
// 웹(PWA)은 JSZip 으로 이름만 바꿔 ZIP 으로 내려 주고, Mac 앱은 디스크의 이름을 실제로 바꾼다.
// 이 파일은 Mac 쪽만 맡는다 — Finder 에서 끌어다 놓은 파일(허용 목록)만, 같은 폴더 안에서,
// 겹치지 않는 이름으로만 바꾼다. 하나라도 미리 검사에서 걸리면 아무것도 바꾸지 않는다.

use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// 파일 이름 하나를 완성형(NFC)으로 — 자소가 풀린(ㅎㅏㄴㄱㅡㄹ) 이름을 합친다. (v1.36.1)
/// macOS 의 NSString 정규화를 그대로 쓴다(유니코드 표를 따로 들이지 않는다).
#[cfg(target_os = "macos")]
fn nfc_name(name: &str) -> String {
    use objc2_foundation::NSString;

    NSString::from_str(name)
        .precomposedStringWithCanonicalMapping()
        .to_string()
}

#[cfg(not(target_os = "macos"))]
fn nfc_name(name: &str) -> String {
    name.to_string()
}

#[derive(Clone, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RenamePair {
    pub from: String,
    pub to: String,
}

/// 창에 끌어다 놓은 경로 — rename_files 는 여기 있는 파일만 건드린다.
static DROP_ALLOWED: Mutex<Option<HashSet<PathBuf>>> = Mutex::new(None);
const DROP_ALLOWED_MAX: usize = 512;

pub fn allow_paths(paths: &[PathBuf]) {
    let Ok(mut slot) = DROP_ALLOWED.lock() else { return };
    let set = slot.get_or_insert_with(HashSet::new);
    if set.len() + paths.len() > DROP_ALLOWED_MAX {
        set.clear();
    }
    for path in paths {
        set.insert(path.clone());
    }
}

fn is_allowed(path: &Path) -> bool {
    DROP_ALLOWED
        .lock()
        .ok()
        .and_then(|slot| slot.as_ref().map(|set| set.contains(path)))
        .unwrap_or(false)
}

/// 새 파일 이름 하나를 검사한다 — 경로 구분자·상위 이동·빈 이름 금지.
fn check_name(name: &str) -> Result<&str, String> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err("새 이름이 비어 있습니다".into());
    }
    if trimmed.contains('/') || trimmed.contains('\\') || trimmed == ".." || trimmed.contains("..") {
        return Err(format!("쓸 수 없는 이름입니다: {trimmed}"));
    }
    if trimmed.starts_with('.') && trimmed.len() > 1 && trimmed != ".." {
        // 숨김 파일 이름은 막지 않되, '.' 하나짜리는 이미 위에서 걸렀다.
    }
    Ok(trimmed)
}

fn plan_targets(plan: &[RenamePair]) -> Result<Vec<(PathBuf, PathBuf)>, String> {
    if plan.is_empty() {
        return Err("바꿀 파일이 없습니다".into());
    }
    let mut targets: Vec<(PathBuf, PathBuf)> = Vec::with_capacity(plan.len());
    let mut sources: HashSet<PathBuf> = HashSet::new();

    for pair in plan {
        let from = PathBuf::from(pair.from.trim());
        if !from.is_absolute() || !from.exists() {
            return Err(format!("파일을 찾지 못했습니다: {}", pair.from));
        }
        if !is_allowed(&from) {
            return Err(format!("TIP 창에 끌어다 놓은 파일만 바꿀 수 있습니다: {}", pair.from));
        }
        if !sources.insert(from.clone()) {
            return Err("같은 파일이 두 번 들어 있습니다".into());
        }
        let parent = from
            .parent()
            .ok_or_else(|| "폴더 경로를 읽지 못했습니다".to_string())?
            .to_path_buf();
        let name = check_name(&pair.to)?;
        let to = parent.join(name);
        if to == from {
            continue;
        }
        // 다른 계획이 이미 같은 이름을 쓰는지.
        if targets.iter().any(|(_, existing)| existing == &to) {
            return Err(format!("새 이름이 겹칩니다: {name}"));
        }
        // 디스크에 이미 있는 이름인지 — 원래 자기 이름은 (이번에 함께 바뀌므로) 예외로 둔다.
        if to.exists() && !sources.contains(&to) && !plan.iter().any(|other| other.from.trim() == to.to_string_lossy()) {
            return Err(format!("같은 이름의 파일이 이미 있습니다: {name}"));
        }
        targets.push((from, to));
    }

    if targets.is_empty() {
        return Err("바뀌는 이름이 없습니다".into());
    }
    Ok(targets)
}

#[tauri::command]
pub fn rename_files(plan: Vec<RenamePair>) -> Result<usize, String> {
    let targets = plan_targets(&plan)?;
    let mut done = 0usize;
    for (from, to) in &targets {
        if let Err(error) = fs::rename(from, to) {
            return Err(format!(
                "{} → {} 로 바꾸지 못했습니다: {error} (이미 {}개를 바꿨습니다)",
                from.file_name().map(|value| value.to_string_lossy().to_string()).unwrap_or_default(),
                to.file_name().map(|value| value.to_string_lossy().to_string()).unwrap_or_default(),
                done
            ));
        }
        done += 1;
    }
    Ok(done)
}

/* ------------------- 한글 자소 복구(NFC) · 이름 일괄 복구 (v1.36.1) ------------------- */

#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NfcRename {
    pub from: String,
    pub to: String,
    pub ok: bool,
}

#[derive(Clone, Default, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NfcRenameResult {
    /// 살펴본 이름 수(드롭한 폴더의 속 내용까지).
    pub checked: usize,
    /// 자소가 풀려 있던 이름 수 — 바꾸기 전에 센다.
    pub broken: usize,
    /// 실제로 바꾼 수.
    pub renamed: usize,
    pub items: Vec<NfcRename>,
    pub failed: Vec<String>,
}

/// 자소가 풀린 이름만 모은다 — 폴더면 속 내용까지, 자식부터(깊은 곳 먼저) 모은다.
/// 부모를 먼저 바꾸면 자식 경로가 어긋나므로 반드시 이 순서로 바꾼다.
fn collect_nfc_targets(path: &Path, out: &mut Vec<PathBuf>) {
    if let Ok(meta) = fs::symlink_metadata(path) {
        if meta.is_dir() {
            if let Ok(entries) = fs::read_dir(path) {
                for entry in entries.flatten() {
                    collect_nfc_targets(&entry.path(), out);
                }
            }
        }
    }
    out.push(path.to_path_buf());
}

/// 드롭한 파일·폴더의 이름을 완성형(NFC)으로 바꾼다.
///
///   · TIP 창에 끌어다 놓은 경로(허용 목록)와 그 속 내용만 건드린다.
///   · 이미 완성형인 이름은 그대로 둔다.
///   · macOS APFS 는 이름을 다시 NFD 로 저장하므로, 이 작업은 맥 안에서는 눈에 띄는 변화가
///     거의 없고, **공유용 ZIP 을 만들 때** 진짜 효과가 난다(화면이 그렇게 안내한다).
#[tauri::command]
pub fn nfc_rename(paths: Vec<String>) -> Result<NfcRenameResult, String> {
    if paths.is_empty() {
        return Err("바꿀 파일이나 폴더가 없습니다".into());
    }
    let mut result = NfcRenameResult::default();
    let mut seen: HashSet<PathBuf> = HashSet::new();

    for raw in &paths {
        let root = PathBuf::from(raw.trim());
        if !root.is_absolute() || !root.exists() {
            result.failed.push(format!("찾지 못했습니다: {raw}"));
            continue;
        }
        if !is_allowed(&root) {
            result.failed.push(format!("TIP 창에 끌어다 놓은 것만 바꿀 수 있습니다: {raw}"));
            continue;
        }

        let mut targets: Vec<PathBuf> = Vec::new();
        collect_nfc_targets(&root, &mut targets);

        for target in targets {
            if !seen.insert(target.clone()) {
                continue;
            }
            let Some(name) = target.file_name().map(|value| value.to_string_lossy().to_string()) else {
                continue;
            };
            result.checked += 1;
            let fixed = nfc_name(&name);
            if fixed == name {
                continue;
            }
            result.broken += 1;
            if target.with_file_name(&fixed).exists() {
                result.failed.push(format!("같은 이름이 이미 있습니다: {fixed}"));
                continue;
            }
            match fs::rename(&target, target.with_file_name(&fixed)) {
                Ok(()) => {
                    result.renamed += 1;
                    result.items.push(NfcRename { from: name, to: fixed, ok: true });
                }
                Err(error) => {
                    result.failed.push(format!("{name} → {fixed}: {error}"));
                }
            }
        }
    }

    Ok(result)
}

/* ------------------------- 공유용 안깨짐(NFC) ZIP (v1.36.1) ------------------------- */

#[derive(Clone, Default, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NfcZipResult {
    pub path: String,
    pub files: usize,
    pub bytes: u64,
    /// ZIP 안에서 완성형으로 바꾼 이름 수.
    pub fixed_names: usize,
    pub skipped: Vec<String>,
}

/// 드롭한 폴더의 속 파일을 모은다 — ZIP 안에 넣을 상대 경로와 실제 경로 한 쌍.
fn collect_zip_files(root: &Path, base: &Path, out: &mut Vec<(PathBuf, PathBuf)>) {
    let Ok(meta) = fs::symlink_metadata(root) else { return };
    if meta.file_type().is_symlink() {
        return;
    }
    if meta.is_dir() {
        if let Ok(entries) = fs::read_dir(root) {
            for entry in entries.flatten() {
                collect_zip_files(&entry.path(), base, out);
            }
        }
    } else if meta.is_file() {
        if let Ok(relative) = root.strip_prefix(base) {
            out.push((relative.to_path_buf(), root.to_path_buf()));
        }
    }
}

/// ZIP 안의 경로를 마디마다 완성형(NFC)으로 만든다. 경로 구분자는 '/' 로 통일한다.
fn nfc_archive_path(relative: &Path) -> String {
    relative
        .components()
        .filter_map(|part| match part {
            std::path::Component::Normal(value) => Some(nfc_name(&value.to_string_lossy())),
            _ => None,
        })
        .collect::<Vec<String>>()
        .join("/")
}

/// 공유용 '안깨짐 ZIP' 을 만든다 — 안의 모든 이름을 NFC 로 바꾸고 UTF-8 플래그(bit 11)를 세운다.
/// zip 크레이트가 이름이 ASCII 가 아니면 그 플래그를 자동으로 세운다.
/// 저장 위치는 ~/Downloads — 화면이 만든 이름(예: TIP_NFC_20261130.zip)을 받아 겹치면 -2 를 붙인다.
#[tauri::command]
pub async fn nfc_zip(
    app: tauri::AppHandle,
    paths: Vec<String>,
    name: Option<String>,
) -> Result<NfcZipResult, String> {
    tauri::async_runtime::spawn_blocking(move || write_nfc_zip(&app, &paths, name.as_deref()))
        .await
        .map_err(|error| format!("ZIP 을 만들지 못했습니다: {error}"))?
}

fn write_nfc_zip(
    app: &tauri::AppHandle,
    paths: &[String],
    name: Option<&str>,
) -> Result<NfcZipResult, String> {
    use tauri::Manager as _;
    use zip::write::SimpleFileOptions;

    if paths.is_empty() {
        return Err("ZIP 에 담을 파일이 없습니다".into());
    }

    let mut sources: Vec<(PathBuf, PathBuf)> = Vec::new();
    for raw in paths {
        let root = PathBuf::from(raw.trim());
        if !root.is_absolute() || !root.exists() {
            return Err(format!("찾지 못했습니다: {raw}"));
        }
        if !is_allowed(&root) {
            return Err(format!("TIP 창에 끌어다 놓은 것만 담을 수 있습니다: {raw}"));
        }
        let Some(parent) = root.parent() else {
            return Err("폴더 경로를 읽지 못했습니다".into());
        };
        collect_zip_files(&root, parent, &mut sources);
    }
    if sources.is_empty() {
        return Err("담을 파일이 없습니다(폴더가 비어 있거나 읽을 수 없습니다)".into());
    }

    // 저장 폴더 — Downloads 가 없으면 홈.
    let download = app
        .path()
        .download_dir()
        .or_else(|_| app.path().home_dir())
        .map_err(|error| format!("저장 폴더를 찾지 못했습니다: {error}"))?;
    let _ = fs::create_dir_all(&download);

    let requested = name.unwrap_or("TIP_NFC.zip").trim();
    let safe: String = requested
        .chars()
        .map(|c| if c == '/' || c == '\\' || c == ':' { '-' } else { c })
        .collect();
    let safe = if safe.to_lowercase().ends_with(".zip") { safe } else { format!("{safe}.zip") };
    let stem = safe.trim_end_matches(".zip");
    let mut target = download.join(&safe);
    let mut index = 2;
    while target.exists() {
        target = download.join(format!("{stem}-{index}.zip"));
        index += 1;
    }
    if !target.starts_with(&download) {
        return Err("저장 경로가 올바르지 않습니다".into());
    }

    let result = (|| -> Result<NfcZipResult, String> {
        let file = fs::File::create(&target).map_err(|error| format!("파일을 만들지 못했습니다: {error}"))?;
        let mut writer = zip::ZipWriter::new(file);
        let options = SimpleFileOptions::default()
            .compression_method(zip::CompressionMethod::Deflated)
            .unix_permissions(0o644);

        let mut stacked: HashSet<String> = HashSet::new();
        let mut fixed_names = 0usize;
        let mut written = 0usize;

        for (relative, source) in &sources {
            let mut archive = nfc_archive_path(relative);
            if archive.is_empty() {
                continue;
            }
            if archive != relative.to_string_lossy() {
                fixed_names += 1;
            }
            // 같은 이름이 두 번 들어오면 -2, -3 … 을 붙인다.
            if stacked.contains(&archive) {
                let (head, ext) = match archive.rfind('.') {
                    Some(at) if at > archive.rfind('/').unwrap_or(0) => archive.split_at(at),
                    _ => (archive.as_str(), ""),
                };
                let mut counter = 2;
                let mut candidate = format!("{head}-{counter}{ext}");
                while stacked.contains(&candidate) {
                    counter += 1;
                    candidate = format!("{head}-{counter}{ext}");
                }
                archive = candidate;
            }
            stacked.insert(archive.clone());

            let mut input = fs::File::open(source)
                .map_err(|error| format!("{} 를 읽지 못했습니다: {error}", source.to_string_lossy()))?;
            writer
                .start_file(&archive, options)
                .map_err(|error| format!("ZIP 에 {archive} 를 넣지 못했습니다: {error}"))?;
            std::io::copy(&mut input, &mut writer).map_err(|error| format!("{archive}: {error}"))?;
            written += 1;
        }

        writer.finish().map_err(|error| format!("ZIP 을 마무리하지 못했습니다: {error}"))?;
        let bytes = fs::metadata(&target).map(|meta| meta.len()).unwrap_or(0);

        Ok(NfcZipResult {
            path: target.to_string_lossy().to_string(),
            files: written,
            bytes,
            fixed_names,
            skipped: Vec::new(),
        })
    })();

    if result.is_err() {
        let _ = fs::remove_file(&target);
    }
    result
}

/// 파일·폴더 고르기 패널 — 드롭 대신 눌러서 고를 때 쓴다(v1.36.1).
/// 고른 경로는 드롭과 같은 허용 목록에 담으므로 nfc_rename·nfc_zip 이 그대로 받는다.
#[tauri::command]
pub async fn nfc_pick(app: tauri::AppHandle) -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(move || pick_paths(&app))
        .await
        .map_err(|error| format!("파일 고르기를 마치지 못했습니다: {error}"))?
}

#[cfg(target_os = "macos")]
fn pick_paths(app: &tauri::AppHandle) -> Result<Vec<String>, String> {
    use objc2::MainThreadMarker;
    use objc2_app_kit::{NSApplication, NSModalResponseOK, NSOpenPanel};
    use objc2_foundation::NSString;

    let (tx, rx) = std::sync::mpsc::channel();
    let app_handle = app.clone();
    app_handle
        .run_on_main_thread(move || {
            let Some(mtm) = MainThreadMarker::new() else {
                let _ = tx.send(Vec::new());
                return;
            };
            let application = NSApplication::sharedApplication(mtm);
            #[allow(deprecated)]
            application.activateIgnoringOtherApps(true);

            let panel = NSOpenPanel::openPanel(mtm);
            panel.setTitle(Some(&NSString::from_str("이름을 복구할 파일·폴더 고르기")));
            panel.setMessage(Some(&NSString::from_str("폴더를 고르면 속의 파일 이름까지 살펴봅니다.")));
            panel.setCanChooseFiles(true);
            panel.setCanChooseDirectories(true);
            panel.setAllowsMultipleSelection(true);
            panel.setResolvesAliases(true);
            if panel.runModal() != NSModalResponseOK {
                let _ = tx.send(Vec::new());
                return;
            }
            let mut paths = Vec::new();
            for url in panel.URLs().iter() {
                if let Some(path) = url.path() {
                    paths.push(path.to_string());
                }
            }
            let _ = tx.send(paths);
        })
        .map_err(|error| format!("파일 고르기 창을 열지 못했습니다: {error}"))?;

    let paths = rx
        .recv_timeout(std::time::Duration::from_secs(300))
        .map_err(|_| "파일 고르기 창이 응답하지 않습니다".to_string())?;
    let as_paths: Vec<PathBuf> = paths.iter().map(PathBuf::from).collect();
    allow_paths(&as_paths);
    Ok(paths)
}

#[cfg(not(target_os = "macos"))]
fn pick_paths(_app: &tauri::AppHandle) -> Result<Vec<String>, String> {
    Err("파일 고르기는 Mac 앱에서만 됩니다".to_string())
}
