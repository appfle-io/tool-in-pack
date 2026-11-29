// TIP · 시스템 모니터 지표 (v1.34.0, Mac 앱 전용)
//
// CPU · 메모리 · 저장 공간 · 열 제한 · 배터리 · 네트워크 속도를 **관리자 권한 없이** 읽히는
// macOS 명령만으로 잰다. 읽히지 않는 값(예: SMC 센서 온도, GPU 사용률)은 추정하지 않고 비워 둔다.
//
//   top -l 2 -n 1 -s 1        CPU 사용률(두 번째 표본이 최근 1초의 실제 값 — 첫 표본은 부팅 이후 평균)
//   sysctl hw.memsize hw.ncpu vm.loadavg, vm_stat   메모리·코어·부하
//   df -k /                   저장 공간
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

fn memory() -> (u64, u64) {
    let total = sysctl_number("hw.memsize").unwrap_or(0);
    let Some(text) = run("vm_stat", &[]) else {
        return (0, total);
    };
    let mut page_size: u64 = 4096;
    let mut active = 0u64;
    let mut wired = 0u64;
    let mut compressed = 0u64;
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
            _ => {}
        }
    }
    let used = (active + wired + compressed).saturating_mul(page_size);
    if total == 0 {
        return (0, used);
    }
    (used.min(total), total)
}

/* --------------------------------- disk --------------------------------- */

fn disk() -> (u64, u64) {
    let Some(text) = run("df", &["-k", "/"]) else {
        return (0, 0);
    };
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
        return (used.min(total), total);
    }
    (0, 0)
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
