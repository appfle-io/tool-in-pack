// TIP · 시스템 모니터 지표 (v1.34.0, Mac 앱 전용)
//
// CPU · 메모리 · 저장 공간 · 열 제한 · 배터리 · 네트워크 속도를 **관리자 권한 없이** 읽히는
// macOS 명령만으로 잰다. 읽히지 않는 값(예: SMC 센서 온도, GPU 사용률)은 추정하지 않고 비워 둔다.
//
//   top -l 2 -n 1 -s 1        CPU 사용률(두 번째 표본이 최근 1초의 실제 값 — 첫 표본은 부팅 이후 평균)
//   sysctl hw.memsize hw.ncpu vm.loadavg, vm_stat   메모리·코어·부하
//   NSURL 볼륨 용량           저장 공간 — Finder·시스템 설정과 같은 값(제거 가능 공간 포함)
//                            (v1.36.1 — 예전 `df -k /` 는 purgeable 을 빼서 16GB 로 보였다. 대비책으로만 남긴다)
//   pmset -g therm            열 때문에 줄어든 CPU 속도 제한(%)
//   pmset -g batt             배터리 잔량·상태·남은 시간
//   system_profiler SPPowerDataType    사이클 수·최대 성능(느려서 5분 캐시)
//   netstat -ib               인터페이스별 누적 바이트 → 두 표본의 차이로 초당 속도
//
// 값은 1.2초 캐시한다 — 메뉴 막대 1초 시계와 모듈 화면(2초)이 동시에 불러도 top 은 한 번만 돈다.

use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

#[derive(Clone, Default, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Metrics {
    pub cpu_percent: f64,
    pub cpu_count: usize,
    pub load_text: String,
    pub ram_used: u64,
    pub ram_total: u64,
    pub ram_percent: f64,
    pub disk_used: u64,
    pub disk_total: u64,
    pub disk_percent: f64,
    pub thermal: String,
    pub thermal_limit: i64,
    pub battery_percent: Option<i64>,
    pub battery_state: String,
    pub battery_remaining: String,
    pub battery_cycles: Option<i64>,
    pub battery_health: Option<i64>,
    pub battery_charging: bool,
    pub net_down: f64,
    pub net_up: f64,
    pub net_received: u64,
    pub net_sent: u64,
    pub uptime: u64,
}

static CACHE: Mutex<Option<(Instant, Metrics)>> = Mutex::new(None);
static NET_SAMPLE: Mutex<Option<(Instant, u64, u64)>> = Mutex::new(None);
static BATTERY_DETAIL: Mutex<Option<(Instant, Option<i64>, Option<i64>)>> = Mutex::new(None);

const CACHE_TTL: Duration = Duration::from_millis(1200);
const BATTERY_DETAIL_TTL: Duration = Duration::from_secs(300);

fn run(program: &str, args: &[&str]) -> Option<String> {
    let output = std::process::Command::new(program).args(args).output().ok()?;
    if !output.status.success() {
        return None;
    }
    Some(String::from_utf8_lossy(&output.stdout).to_string())
}

fn sysctl_number(key: &str) -> Option<u64> {
    run("sysctl", &["-n", key])?.trim().parse::<u64>().ok()
}

/* --------------------------------- CPU --------------------------------- */

fn cpu_count() -> usize {
    sysctl_number("hw.ncpu")
        .map(|value| value as usize)
        .filter(|value| *value > 0)
        .or_else(|| std::thread::available_parallelism().ok().map(|value| value.get()))
        .unwrap_or(1)
}

/// `top` 의 "CPU usage: 12.34% user, 5.67% sys, 81.99% idle" 에서 바쁜 비율만.
fn cpu_from_top(text: &str) -> Option<f64> {
    let line = text
        .lines()
        .filter(|line| line.trim_start().starts_with("CPU usage:"))
        .last()?;
    let mut user = 0.0;
    let mut system = 0.0;
    let mut nice = 0.0;
    for part in line.split(',') {
        let mut value: Option<f64> = None;
        let mut label = "";
        for token in part.split_whitespace() {
            if let Some(raw) = token.strip_suffix('%') {
                if let Ok(parsed) = raw.parse::<f64>() {
                    value = Some(parsed);
                }
            } else if !token.ends_with(':') {
                label = token;
            }
        }
        match (label, value) {
            ("user", Some(v)) => user = v,
            ("sys", Some(v)) => system = v,
            ("nice", Some(v)) => nice = v,
            _ => {}
        }
    }
    Some((user + system + nice).clamp(0.0, 100.0))
}

/// top 이 막혔을 때의 대체 — 프로세스별 %cpu 합을 코어 수로 나눈다(대략치).
fn cpu_from_ps(cores: usize) -> f64 {
    let Some(text) = run("ps", &["-A", "-o", "%cpu="]) else {
        return 0.0;
    };
    let sum: f64 = text
        .lines()
        .filter_map(|line| line.trim().parse::<f64>().ok())
        .sum();
    (sum / cores.max(1) as f64).clamp(0.0, 100.0)
}

fn cpu_percent(cores: usize) -> f64 {
    // -l 2 : 두 번째 표본이 최근 1초의 실제 사용률. -s 1 : 표본 간격.
    if let Some(text) = run("top", &["-l", "2", "-n", "1", "-s", "1", "-o", "cpu"]) {
        if let Some(value) = cpu_from_top(&text) {
            return value;
        }
    }
    cpu_from_ps(cores)
}

fn load_text() -> String {
    let Some(text) = run("sysctl", &["-n", "vm.loadavg"]) else {
        return String::new();
    };
    let cleaned = text
        .trim()
        .trim_start_matches('{')
        .trim_end_matches('}')
        .split_whitespace()
        .take(3)
        .collect::<Vec<_>>()
        .join(" ");
    if cleaned.is_empty() {
        String::new()
    } else {
        format!("부하 {cleaned}")
    }
}

/* -------------------------------- memory -------------------------------- */

/// 메모리 내역 — 활성·와이어·압축·여유. 팝오버의 RAM 드릴다운이 그대로 쓴다(v1.35.1).
#[derive(Clone, Default, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RamParts {
    pub active: u64,
    pub wired: u64,
    pub compressed: u64,
    pub free: u64,
    pub used: u64,
    pub total: u64,
}

fn memory() -> (u64, u64) {
    let parts = memory_parts();
    (parts.used, parts.total)
}

fn memory_parts() -> RamParts {
    let total = sysctl_number("hw.memsize").unwrap_or(0);
    let Some(text) = run("vm_stat", &[]) else {
        return RamParts { total, ..RamParts::default() };
    };
    let mut page_size: u64 = 4096;
    let mut active = 0u64;
    let mut wired = 0u64;
    let mut compressed = 0u64;
    let mut free = 0u64;
    for line in text.lines() {
        let line = line.trim();
        if line.starts_with("Mach Virtual Memory Statistics") {
            if let Some(index) = line.find("page size of ") {
                let digits: String = line[index + "page size of ".len()..]
                    .chars()
                    .take_while(|c| c.is_ascii_digit())
                    .collect();
                if let Ok(value) = digits.parse::<u64>() {
                    page_size = value;
                }
            }
            continue;
        }
        let Some((key, value)) = line.split_once(':') else { continue };
        let count = value
            .trim()
            .trim_end_matches('.')
            .replace(',', "")
            .parse::<u64>()
            .unwrap_or(0);
        match key.trim() {
            "Pages active" => active = count,
            "Pages wired down" => wired = count,
            "Pages occupied by compressor" => compressed = count,
            "Pages free" => free = count,
            _ => {}
        }
    }
    let used = (active + wired + compressed).saturating_mul(page_size);
    RamParts {
        active: active.saturating_mul(page_size),
        wired: wired.saturating_mul(page_size),
        compressed: compressed.saturating_mul(page_size),
        free: free.saturating_mul(page_size),
        used: if total == 0 { used } else { used.min(total) },
        total,
    }
}

/* --------------------------------- disk --------------------------------- */

/// APFS 의 실제 여유 — Finder·시스템 설정 > 저장공간과 같은 숫자. (v1.36.1)
///
/// `df -k /` 는 '제거 가능(purgeable)' 공간(로컬 스냅숏·캐시·iCloud 사본)을 빼고 세기 때문에
/// 100GB 넘게 남은 맥을 16GB 남음으로 보여 줬다. macOS 는 NSURL 의 용량 값, 그중
/// `NSURLVolumeAvailableCapacityForImportantUsageKey` 를 Finder 에 보여 주는 '사용 가능'으로 쓴다.
/// 데이터 볼륨(/System/Volumes/Data)에서 읽어야 컨테이너 전체 기준의 숫자가 나온다.
#[cfg(target_os = "macos")]
fn volume_capacity(path: &str) -> Option<(u64, u64)> {
    use objc2_foundation::{
        NSNumber, NSString, NSURL, NSURLVolumeAvailableCapacityForImportantUsageKey,
        NSURLVolumeTotalCapacityKey,
    };

    // 메뉴 막대 시계처럼 백그라운드 스레드에서도 불리므로 오토릴리스 풀 안에서 읽는다.
    objc2::rc::autoreleasepool(|_| {
        let url = NSURL::fileURLWithPath(&NSString::from_str(path));
        let mut total_obj = None;
        let mut free_obj = None;
        unsafe {
            url.getResourceValue_forKey_error(&mut total_obj, NSURLVolumeTotalCapacityKey)
                .ok()?;
            url.getResourceValue_forKey_error(&mut free_obj, NSURLVolumeAvailableCapacityForImportantUsageKey)
                .ok()?;
        }
        let total = total_obj?.downcast::<NSNumber>().ok()?.as_u64();
        let free = free_obj?.downcast::<NSNumber>().ok()?.as_u64();
        if total == 0 {
            return None;
        }
        Some((total.saturating_sub(free).min(total), total))
    })
}

#[cfg(not(target_os = "macos"))]
fn volume_capacity(_path: &str) -> Option<(u64, u64)> {
    None
}

/// `df -k` 한 줄 — APFS 용량 값을 못 읽을 때의 대비책.
fn df_capacity(mount: &str) -> Option<(u64, u64, u64)> {
    let text = run("df", &["-k", mount])?;
    for line in text.lines() {
        if !line.starts_with("/dev/") {
            continue;
        }
        let fields: Vec<&str> = line.split_whitespace().collect();
        if fields.len() < 3 {
            continue;
        }
        let total = fields[1].parse::<u64>().unwrap_or(0).saturating_mul(1024);
        let used = fields[2].parse::<u64>().unwrap_or(0).saturating_mul(1024);
        let free = fields.get(3).and_then(|value| value.parse::<u64>().ok()).unwrap_or(0).saturating_mul(1024);
        return Some((used.min(total), total, free));
    }
    None
}

fn disk() -> (u64, u64) {
    if let Some(capacity) = volume_capacity("/System/Volumes/Data")
        .or_else(|| volume_capacity("/"))
    {
        return capacity;
    }
    df_capacity("/").map(|(used, total, _)| (used, total)).unwrap_or((0, 0))
}

/* -------------------------------- thermal -------------------------------- */

fn thermal() -> (String, i64) {
    let Some(text) = run("pmset", &["-g", "therm"]) else {
        return (String::new(), 100);
    };
    let mut limit: i64 = 100;
    for line in text.lines() {
        let Some((key, value)) = line.split_once('=') else { continue };
        if key.trim() == "CPU_Speed_Limit" {
            if let Ok(parsed) = value.trim().parse::<i64>() {
                limit = parsed;
            }
        }
    }
    if limit >= 100 {
        ("정상".to_string(), 100)
    } else {
        (format!("제한 {limit}%"), limit)
    }
}

/* -------------------------------- battery -------------------------------- */

fn battery() -> (Option<i64>, String, String, bool) {
    let Some(text) = run("pmset", &["-g", "batt"]) else {
        return (None, String::new(), String::new(), false);
    };
    let line = text
        .lines()
        .find(|line| line.contains('%'))
        .unwrap_or("");
    let Some(percent_index) = line.find('%') else {
        return (None, String::new(), String::new(), false);
    };
    let digits: String = line[..percent_index]
        .chars()
        .rev()
        .take_while(|c| c.is_ascii_digit())
        .collect::<Vec<char>>()
        .into_iter()
        .rev()
        .collect();
    let percent = digits.parse::<i64>().ok();
    let rest = &line[percent_index + 1..];
    let parts: Vec<&str> = rest.split(';').map(|part| part.trim()).collect();
    let raw_state = parts.get(1).copied().unwrap_or("").to_string();
    let remaining_part = parts.get(2).copied().unwrap_or("");
    let remaining = remaining_part
        .split(" remaining")
        .next()
        .unwrap_or("")
        .trim()
        .to_string();

    let lower = raw_state.to_lowercase();
    let state = if lower.contains("discharging") {
        "배터리 사용"
    } else if lower.contains("finishing charge") {
        "충전 마무리"
    } else if lower.contains("charging") {
        "충전 중"
    } else if lower.contains("charged") {
        "충전 완료"
    } else if lower.contains("ac attached") {
        "전원 연결"
    } else if lower.contains("not charging") {
        "충전 안 함"
    } else if lower.contains("no estimate") {
        "계산 중"
    } else {
        ""
    };
    let charging = lower.contains("charging") && !lower.contains("discharging") || lower.contains("ac attached");
    let remaining_text = if state == "충전 완료" || remaining == "0:00" {
        String::new()
    } else {
        remaining
    };
    (percent, state.to_string(), remaining_text, charging)
}

/// `system_profiler SPPowerDataType` 에서 사이클 수·최대 성능 — 5분 캐시(느린 명령).
fn battery_detail() -> (Option<i64>, Option<i64>) {
    {
        let guard = BATTERY_DETAIL.lock().unwrap_or_else(|poison| poison.into_inner());
        if let Some((at, cycles, health)) = guard.as_ref() {
            if at.elapsed() < BATTERY_DETAIL_TTL {
                return (*cycles, *health);
            }
        }
    }
    let mut cycles: Option<i64> = None;
    let mut health: Option<i64> = None;
    if let Some(text) = run("system_profiler", &["SPPowerDataType"]) {
        for line in text.lines() {
            let line = line.trim();
            if let Some(value) = line.strip_prefix("Cycle Count:") {
                cycles = value.trim().parse::<i64>().ok();
            } else if let Some(value) = line.strip_prefix("Maximum Capacity:") {
                let digits: String = value
                    .chars()
                    .filter(|c| c.is_ascii_digit())
                    .collect();
                health = digits.parse::<i64>().ok();
            }
        }
    }
    let mut guard = BATTERY_DETAIL.lock().unwrap_or_else(|poison| poison.into_inner());
    *guard = Some((Instant::now(), cycles, health));
    (cycles, health)
}

/* ------------------------------- network -------------------------------- */

/// 인터페이스별 누적 바이트 합 — 루프백 제외. `netstat -ib` 의 <Link#N> 줄만 센다.
fn net_counters() -> (u64, u64) {
    let Some(text) = run("netstat", &["-ib"]) else {
        return (0, 0);
    };
    let mut seen: Vec<String> = Vec::new();
    let mut received = 0u64;
    let mut sent = 0u64;
    for line in text.lines() {
        let fields: Vec<&str> = line.split_whitespace().collect();
        if fields.len() < 10 {
            continue;
        }
        let name = fields[0];
        if name == "lo0" || name.starts_with("gif") || name.starts_with("stf") {
            continue;
        }
        if !fields[2].starts_with("<Link#") {
            continue;
        }
        if seen.iter().any(|item| item == name) {
            continue;
        }
        seen.push(name.to_string());
        received += fields[6].parse::<u64>().unwrap_or(0);
        sent += fields[9].parse::<u64>().unwrap_or(0);
    }
    (received, sent)
}

fn net_speed() -> (f64, f64, u64, u64) {
    let (received, sent) = net_counters();
    let now = Instant::now();
    let mut guard = NET_SAMPLE.lock().unwrap_or_else(|poison| poison.into_inner());
    let (down, up) = match guard.as_ref() {
        Some((at, prev_rx, prev_tx)) => {
            let seconds = at.elapsed().as_secs_f64().max(0.05);
            (
                received.saturating_sub(*prev_rx) as f64 / seconds,
                sent.saturating_sub(*prev_tx) as f64 / seconds,
            )
        }
        None => (0.0, 0.0),
    };
    *guard = Some((now, received, sent));
    (down, up, received, sent)
}

fn uptime() -> u64 {
    let Some(text) = run("sysctl", &["-n", "kern.boottime"]) else {
        return 0;
    };
    // { sec = 1763000000, usec = 123456 } ...
    let Some(index) = text.find("sec = ") else {
        return 0;
    };
    let digits: String = text[index + "sec = ".len()..]
        .chars()
        .take_while(|c| c.is_ascii_digit())
        .collect();
    let Ok(boot) = digits.parse::<u64>() else {
        return 0;
    };
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|value| value.as_secs())
        .unwrap_or(0);
    now.saturating_sub(boot)
}

/* -------------------------------- public -------------------------------- */

fn compute() -> Metrics {
    let cores = cpu_count();
    let cpu = cpu_percent(cores);
    let (ram_used, ram_total) = memory();
    let (disk_used, disk_total) = disk();
    let (thermal_text, thermal_limit) = thermal();
    let (battery_percent, battery_state, battery_remaining, battery_charging) = battery();
    let (net_down, net_up, net_received, net_sent) = net_speed();

    let ram_percent = if ram_total > 0 {
        (ram_used as f64 / ram_total as f64 * 100.0).clamp(0.0, 100.0)
    } else {
        0.0
    };
    let disk_percent = if disk_total > 0 {
        (disk_used as f64 / disk_total as f64 * 100.0).clamp(0.0, 100.0)
    } else {
        0.0
    };

    Metrics {
        cpu_percent: cpu,
        cpu_count: cores,
        load_text: load_text(),
        ram_used,
        ram_total,
        ram_percent,
        disk_used,
        disk_total,
        disk_percent,
        thermal: thermal_text,
        thermal_limit,
        battery_percent,
        battery_state,
        battery_remaining,
        battery_cycles: None,
        battery_health: None,
        battery_charging,
        net_down,
        net_up,
        net_received,
        net_sent,
        uptime: uptime(),
    }
}

/// 빠른 지표 — 1.2초 캐시. 메뉴 막대 1초 시계가 쓴다(배터리 사이클·성능은 넣지 않는다).
pub fn quick() -> Metrics {
    {
        let guard = CACHE.lock().unwrap_or_else(|poison| poison.into_inner());
        if let Some((at, metrics)) = guard.as_ref() {
            if at.elapsed() < CACHE_TTL {
                return metrics.clone();
            }
        }
    }
    let metrics = compute();
    let mut guard = CACHE.lock().unwrap_or_else(|poison| poison.into_inner());
    *guard = Some((Instant::now(), metrics.clone()));
    metrics
}

/// 화면용 — 빠른 지표 + 배터리 사이클·최대 성능(5분 캐시).
#[tauri::command]
pub async fn sysmon_snapshot() -> Metrics {
    let mut metrics = tauri::async_runtime::spawn_blocking(quick)
        .await
        .unwrap_or_default();
    if metrics.battery_percent.is_some() {
        let (cycles, health) = tauri::async_runtime::spawn_blocking(battery_detail)
            .await
            .unwrap_or((None, None));
        metrics.battery_cycles = cycles;
        metrics.battery_health = health;
    }
    metrics
}

/* --------------------------- 팝오버 드릴다운 (v1.35.1) --------------------------- */
//
//  팝오버에서 CPU·RAM·SSD·네트워크·배터리 카드를 누르면 펼쳐지는 상세. 카드마다 필요한 것만 잰다
//  (top 은 1초를 쓰므로 펼친 카드의 것만, 그것도 3초에 한 번).
//
//   CPU      top -l 2 -n 16 -o cpu -stats pid,cpu,command   → 점유율 TOP 5
//   RAM      top -l 1 -n 16 -o mem -stats pid,mem,command   → 메모리 TOP 5 + 활성/와이어/압축/여유
//   SSD      NSURL 볼륨 용량 (+ diskutil info / 로 볼륨 이름)   → 볼륨별 사용/여유
//   네트워크  route -n get default · ipconfig getifaddr · netstat -ib → 활성 인터페이스·사설 IP·누적
//   배터리   pmset -g batt · system_profiler · pmset -g therm → 잔량·남은 시간·사이클·최대 성능·열 제한

#[derive(Clone, Default, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcRow {
    pub name: String,
    /// CPU 는 %, 메모리는 바이트.
    pub value: f64,
    /// 화면에 그대로 쓰는 글자("9.2%" · "1.2 GB").
    pub text: String,
}

#[derive(Clone, Default, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VolumeRow {
    pub name: String,
    pub mount: String,
    pub used: u64,
    pub free: u64,
    pub total: u64,
    pub percent: f64,
}

#[derive(Clone, Default, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NetDetail {
    pub interface: String,
    /// "Wi-Fi"·"이더넷" 같은 사람이 읽는 이름.
    pub label: String,
    pub ip: String,
    pub received: u64,
    pub sent: u64,
    pub down: f64,
    pub up: f64,
}

#[derive(Clone, Default, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BatteryDetail {
    pub installed: bool,
    pub percent: Option<i64>,
    pub state: String,
    pub remaining: String,
    pub cycles: Option<i64>,
    pub health: Option<i64>,
    pub thermal: String,
    pub thermal_limit: i64,
    pub charging: bool,
}

#[derive(Clone, Default, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Details {
    pub kind: String,
    pub procs: Vec<ProcRow>,
    pub ram: Option<RamParts>,
    pub volumes: Vec<VolumeRow>,
    pub net: Option<NetDetail>,
    pub battery: Option<BatteryDetail>,
}

/// 화면용 짧은 용량 — "1.2 GB".
fn human_bytes(value: f64) -> String {
    let value = value.max(0.0);
    if value >= 1_073_741_824.0 {
        format!("{:.1} GB", value / 1_073_741_824.0)
    } else if value >= 1_048_576.0 {
        format!("{:.0} MB", value / 1_048_576.0)
    } else if value >= 1024.0 {
        format!("{:.0} KB", value / 1024.0)
    } else {
        format!("{:.0} B", value)
    }
}

fn base_name(command: &str) -> String {
    let trimmed = command.trim();
    let last = trimmed.rsplit('/').next().unwrap_or(trimmed);
    if last.is_empty() {
        trimmed.to_string()
    } else {
        last.to_string()
    }
}

/// top 의 값 — CPU 는 "9.2", 메모리는 "123M"·"1.2G"·"512K+."
fn parse_top_value(raw: &str) -> f64 {
    let cleaned = raw.trim().trim_end_matches(['+', '-', '.']);
    let (number, scale) = match cleaned.chars().last() {
        Some('K') | Some('k') => (&cleaned[..cleaned.len() - 1], 1024.0),
        Some('M') | Some('m') => (&cleaned[..cleaned.len() - 1], 1_048_576.0),
        Some('G') | Some('g') => (&cleaned[..cleaned.len() - 1], 1_073_741_824.0),
        _ => (cleaned, 1.0),
    };
    number
        .trim()
        .parse::<f64>()
        .map(|value| value * scale)
        .unwrap_or(0.0)
}

/// top 의 마지막 표본(PID 헤더 아래)만 읽어 (이름, 값) 을 값 큰 순서로 돌려준다.
/// -l 2 로 두 번 찍으면 마지막 표본이 최근 1초의 실제 값이다.
fn parse_top(text: &str, want: usize) -> Vec<(String, f64)> {
    let mut rows: Vec<(String, f64)> = Vec::new();
    let mut in_table = false;
    for line in text.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with("PID") {
            rows.clear();
            in_table = true;
            continue;
        }
        if !in_table {
            continue;
        }
        if trimmed.is_empty() {
            if !rows.is_empty() {
                in_table = false;
            }
            continue;
        }
        let mut words = trimmed.split_whitespace();
        let Some(pid) = words.next() else { continue };
        if !pid.chars().all(|ch| ch.is_ascii_digit()) {
            in_table = false;
            continue;
        }
        let Some(raw) = words.next() else { continue };
        let command = words.collect::<Vec<_>>().join(" ");
        rows.push((base_name(&command), parse_top_value(raw)));
    }
    rows.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));
    rows.truncate(want);
    rows
}

fn cpu_procs() -> Vec<ProcRow> {
    let mut rows = run(
        "top",
        &["-l", "2", "-n", "16", "-o", "cpu", "-stats", "pid,cpu,command", "-s", "1"],
    )
    .map(|text| parse_top(&text, 5))
    .unwrap_or_default();
    if rows.is_empty() {
        // top 이 막혔을 때의 대체 — ps 의 누적 %CPU 로 대신한다(대략치).
        if let Some(text) = run("ps", &["-A", "-o", "pcpu=,comm="]) {
            rows = text
                .lines()
                .filter_map(|line| {
                    let line = line.trim();
                    let (value, command) = line.split_once(char::is_whitespace)?;
                    Some((base_name(command), value.trim().parse::<f64>().ok()?))
                })
                .collect();
            rows.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));
            rows.truncate(5);
        }
    }
    rows.into_iter()
        .map(|(name, value)| ProcRow { name, value, text: format!("{value:.1}%") })
        .collect()
}

fn ram_procs() -> Vec<ProcRow> {
    run("top", &["-l", "1", "-n", "16", "-o", "mem", "-stats", "pid,mem,command"])
        .map(|text| parse_top(&text, 5))
        .unwrap_or_default()
        .into_iter()
        .map(|(name, value)| ProcRow { name, value, text: human_bytes(value) })
        .collect()
}

/// "/" 의 볼륨 이름 — "Macintosh HD" 처럼 사용자가 붙인 이름.
fn volume_name(mount: &str) -> String {
    if mount != "/" {
        return mount.rsplit('/').next().unwrap_or(mount).to_string();
    }
    if let Some(text) = run("diskutil", &["info", "/"]) {
        for line in text.lines() {
            if let Some(value) = line.trim().strip_prefix("Volume Name:") {
                let name = value.trim();
                if !name.is_empty() {
                    return name.to_string();
                }
            }
        }
    }
    "Macintosh HD".to_string()
}

/// 마운트 지점 하나의 (사용, 전체, 여유).
///   ① 볼륨의 실제 용량(NSURL — 제거 가능 공간 포함, Finder 와 같다)
///   ② 안 되면 df. "/" 는 데이터 볼륨 기준으로 읽는다(컨테이너 전체 용량).
fn capacity_for(mount: &str) -> Option<(u64, u64, u64)> {
    let probe = if mount == "/" { "/System/Volumes/Data" } else { mount };
    let fallback = if mount == "/" { "/System/Volumes/Data" } else { mount };
    if let Some((used, total)) = volume_capacity(probe) {
        return Some((used, total, total.saturating_sub(used)));
    }
    df_capacity(fallback)
}

fn volumes() -> Vec<VolumeRow> {
    let Some(text) = run("df", &["-k"]) else {
        return Vec::new();
    };
    let mut out: Vec<VolumeRow> = Vec::new();
    for line in text.lines() {
        if !line.starts_with("/dev/") {
            continue;
        }
        let fields: Vec<&str> = line.split_whitespace().collect();
        if fields.len() < 9 {
            continue;
        }
        let mount = fields[8..].join(" ");
        // 시스템이 만든 내부 볼륨(/System/Volumes/*)과 스냅숏은 보여 주지 않는다.
        if mount.starts_with("/System/Volumes/") {
            continue;
        }
        if let Some(name) = mount.strip_prefix("/Volumes/") {
            if name.starts_with("com.apple.") {
                continue;
            }
        }
        let Some((used, total, free)) = capacity_for(&mount) else { continue };
        if total == 0 {
            continue;
        }
        let percent = (used as f64 / total as f64 * 100.0).clamp(0.0, 100.0);
        out.push(VolumeRow {
            name: volume_name(&mount),
            mount,
            used: used.min(total),
            free,
            total,
            percent,
        });
    }
    out
}

fn default_gateway_interface() -> Option<String> {
    let text = run("route", &["-n", "get", "default"])?;
    for line in text.lines() {
        if let Some(value) = line.trim().strip_prefix("interface:") {
            let name = value.trim();
            if !name.is_empty() {
                return Some(name.to_string());
            }
        }
    }
    None
}

fn interface_label(interface: &str) -> String {
    let Some(text) = run("networksetup", &["-listallhardwareports"]) else {
        return String::new();
    };
    let mut current = String::new();
    for line in text.lines() {
        let trimmed = line.trim();
        if let Some(value) = trimmed.strip_prefix("Hardware Port:") {
            current = value.trim().to_string();
        } else if let Some(value) = trimmed.strip_prefix("Device:") {
            if value.trim() == interface && !current.is_empty() {
                return current;
            }
        }
    }
    String::new()
}

fn interface_ip(interface: &str) -> String {
    run("ipconfig", &["getifaddr", interface])
        .map(|text| text.trim().to_string())
        .unwrap_or_default()
}

/// 인터페이스 하나의 누적 바이트 — netstat -ib 의 <Link#N> 줄.
fn interface_counters(interface: &str) -> (u64, u64) {
    let Some(text) = run("netstat", &["-ib"]) else {
        return (0, 0);
    };
    for line in text.lines() {
        let fields: Vec<&str> = line.split_whitespace().collect();
        if fields.len() < 10 || fields[0] != interface || !fields[2].starts_with("<Link#") {
            continue;
        }
        let received = fields[6].parse::<u64>().unwrap_or(0);
        let sent = fields[9].parse::<u64>().unwrap_or(0);
        return (received, sent);
    }
    (0, 0)
}

fn net_detail() -> NetDetail {
    let interface = default_gateway_interface().unwrap_or_else(|| "en0".to_string());
    let (received, sent) = interface_counters(&interface);
    let (down, up, _, _) = net_speed();
    NetDetail {
        label: interface_label(&interface),
        ip: interface_ip(&interface),
        received,
        sent,
        down,
        up,
        interface,
    }
}

fn battery_details() -> BatteryDetail {
    let (percent, state, remaining, charging) = battery();
    let (cycles, health) = battery_detail();
    let (thermal_text, thermal_limit) = thermal();
    let installed = run("pmset", &["-g", "batt"])
        .map(|text| text.contains(';'))
        .unwrap_or(false);
    BatteryDetail {
        installed: installed && percent.is_some(),
        percent,
        state,
        remaining,
        cycles,
        health,
        thermal: thermal_text,
        thermal_limit,
        charging,
    }
}

fn compute_details(kind: &str) -> Details {
    let mut out = Details { kind: kind.to_string(), ..Details::default() };
    match kind {
        "cpu" => {
            out.procs = cpu_procs();
        }
        "ram" => {
            out.procs = ram_procs();
            out.ram = Some(memory_parts());
        }
        "disk" => {
            out.volumes = volumes();
        }
        "net" => {
            out.net = Some(net_detail());
        }
        "battery" => {
            out.battery = Some(battery_details());
        }
        _ => {}
    }
    out
}

/// 카드 하나의 상세 — 펼친 카드만 잰다.
#[tauri::command]
pub async fn sysmon_details(kind: String) -> Details {
    let fallback = kind.clone();
    tauri::async_runtime::spawn_blocking(move || compute_details(&kind))
        .await
        .unwrap_or_else(|_| Details { kind: fallback, ..Details::default() })
}

/* ------------------------------ menu bar text ------------------------------ */

fn short_bytes(value: f64) -> String {
    let value = value.max(0.0);
    if value >= 1024.0 * 1024.0 {
        format!("{:.1}M", value / (1024.0 * 1024.0))
    } else if value >= 1024.0 {
        format!("{:.0}K", value / 1024.0)
    } else {
        format!("{:.0}B", value)
    }
}

/// 메뉴 막대 아이콘 옆 글자 — 켠 항목만. 예: `C 14%  R 62%  ↓1.2M ↑96K`
pub fn bar_text(items: &[String]) -> String {
    if items.is_empty() {
        return String::new();
    }
    let metrics = quick();
    let mut parts: Vec<String> = Vec::new();
    for item in items {
        match item.as_str() {
            "cpu" => parts.push(format!("C {:.0}%", metrics.cpu_percent)),
            "ram" => parts.push(format!("R {:.0}%", metrics.ram_percent)),
            "disk" => parts.push(format!("S {:.0}%", metrics.disk_percent)),
            "battery" => {
                if let Some(percent) = metrics.battery_percent {
                    let bolt = if metrics.battery_charging { "⚡" } else { "" };
                    parts.push(format!("B {percent}%{bolt}"));
                }
            }
            "net" => parts.push(format!(
                "↓{} ↑{}",
                short_bytes(metrics.net_down),
                short_bytes(metrics.net_up)
            )),
            _ => {}
        }
    }
    parts.join("  ")
}
