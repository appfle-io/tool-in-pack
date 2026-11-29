// TIP · 네트워크 어댑터 정보 (v1.34.0, Mac 앱 전용)
//
// 윈도우의 `ipconfig /all` 자리에 해당하는 값 — 어댑터별 IPv4·서브넷·IPv6·MAC, 기본 게이트웨이, DNS.
// 모두 **관리자 권한 없이** 읽히는 macOS 명령(ifconfig · networksetup · scutil · netstat)의 출력을 해석한다.
// 읽지 못한 항목은 비워 둔다 — 추정해서 채우지 않는다.
//
//  · ifconfig -a              어댑터 이름·MAC·inet/inet6·status
//  · networksetup -listallhardwareports  en0 → 'Wi-Fi' 처럼 사람이 읽는 이름
//  · netstat -rn -f inet      기본 게이트웨이
//  · scutil --dns             리졸버 DNS 주소
//  · scutil --get LocalHostName / hostname   기기 이름

use std::collections::HashMap;
use std::process::Command;

#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Adapter {
    pub name: String,
    /// 'Wi-Fi'·'이더넷' 처럼 화면에 쓸 이름 — 못 찾으면 어댑터 이름 그대로.
    pub label: String,
    pub mac: String,
    /// ifconfig 의 status: active | inactive | unknown
    pub status: String,
    pub ipv4: Vec<String>,
    pub netmasks: Vec<String>,
    pub ipv6: Vec<String>,
}

#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NetInfo {
    pub hostname: String,
    pub adapters: Vec<Adapter>,
    pub gateway: Vec<String>,
    pub dns: Vec<String>,
}

fn run(program: &str, args: &[&str]) -> Option<String> {
    let output = Command::new(program).args(args).output().ok()?;
    if !output.status.success() {
        return None;
    }
    Some(String::from_utf8_lossy(&output.stdout).to_string())
}

/// 0xffffff00 → 255.255.255.0
fn mask_to_dotted(value: &str) -> String {
    let text = value.trim();
    if let Some(hex) = text.strip_prefix("0x") {
        if let Ok(bits) = u32::from_str_radix(hex, 16) {
            return format!(
                "{}.{}.{}.{}",
                (bits >> 24) & 0xff,
                (bits >> 16) & 0xff,
                (bits >> 8) & 0xff,
                bits & 0xff
            );
        }
    }
    text.to_string()
}

/// 루프백·가상 터널은 목록에서 뺀다(ipconfig /all 의 실제 어댑터 자리만).
fn keep_adapter(name: &str) -> bool {
    const SKIP: &[&str] = &[
        "lo", "utun", "awdl", "llw", "stf", "gif", "anpi", "ap1", "bridge", "vmenet", "p2p",
    ];
    !SKIP.iter().any(|prefix| name.starts_with(prefix))
}

/// Hardware Port: Wi-Fi / Device: en0 → { en0: Wi-Fi }
fn hardware_ports() -> HashMap<String, String> {
    let mut map = HashMap::new();
    let Some(text) = run("networksetup", &["-listallhardwareports"]) else {
        return map;
    };
    let mut label = String::new();
    for line in text.lines() {
        let line = line.trim();
        if let Some(rest) = line.strip_prefix("Hardware Port:") {
            label = translate_port(rest.trim());
        } else if let Some(rest) = line.strip_prefix("Device:") {
            let device = rest.trim();
            if !device.is_empty() && !label.is_empty() {
                map.insert(device.to_string(), label.clone());
            }
        }
    }
    map
}

fn translate_port(value: &str) -> String {
    let lower = value.to_lowercase();
    if lower == "wi-fi" || lower == "airport" {
        return "Wi-Fi".into();
    }
    if lower == "ethernet" {
        return "이더넷".into();
    }
    if lower.contains("thunderbolt bridge") {
        return "썬더볼트 브리지".into();
    }
    if lower.contains("thunderbolt") {
        return "썬더볼트 이더넷".into();
    }
    if lower.contains("iphone") {
        return "iPhone USB".into();
    }
    if lower.contains("usb") && lower.contains("lan") {
        return "USB LAN".into();
    }
    value.to_string()
}

fn parse_adapters() -> Vec<Adapter> {
    let Some(text) = run("ifconfig", &["-a"]) else {
        return Vec::new();
    };
    let ports = hardware_ports();
    let mut out: Vec<Adapter> = Vec::new();
    let mut current: Option<Adapter> = None;

    for line in text.lines() {
        if !line.is_empty() && !line.starts_with(char::is_whitespace) {
            if let Some(done) = current.take() {
                out.push(done);
            }
            let name = line.split(':').next().unwrap_or("").trim().to_string();
            current = Some(Adapter {
                label: ports.get(&name).cloned().unwrap_or_else(|| name.clone()),
                name,
                mac: String::new(),
                status: "unknown".into(),
                ipv4: Vec::new(),
                netmasks: Vec::new(),
                ipv6: Vec::new(),
            });
            continue;
        }
        let Some(adapter) = current.as_mut() else { continue };
        let trimmed = line.trim();
        if let Some(rest) = trimmed.strip_prefix("ether ") {
            adapter.mac = rest.trim().to_string();
        } else if let Some(rest) = trimmed.strip_prefix("inet ") {
            let parts: Vec<&str> = rest.split_whitespace().collect();
            if let Some(ip) = parts.first() {
                adapter.ipv4.push((*ip).to_string());
            }
            if let Some(pos) = parts.iter().position(|part| *part == "netmask") {
                if let Some(mask) = parts.get(pos + 1) {
                    adapter.netmasks.push(mask_to_dotted(mask));
                }
            }
        } else if let Some(rest) = trimmed.strip_prefix("inet6 ") {
            let parts: Vec<&str> = rest.split_whitespace().collect();
            if let Some(ip) = parts.first() {
                // 링크 로컬(fe80::)은 어댑터마다 늘 있어 목록만 길어진다 — 뺀다.
                if !ip.to_lowercase().starts_with("fe80") {
                    adapter.ipv6.push((*ip).to_string());
                }
            }
        } else if let Some(rest) = trimmed.strip_prefix("status:") {
            adapter.status = rest.trim().to_string();
        }
    }
    if let Some(done) = current.take() {
        out.push(done);
    }

    out.into_iter()
        .filter(|adapter| keep_adapter(&adapter.name))
        .filter(|adapter| {
            // 주소도 MAC 도 없는 어댑터(꺼 둔 포트)는 보여 줄 것이 없다.
            !adapter.ipv4.is_empty() || !adapter.ipv6.is_empty() || !adapter.mac.is_empty()
        })
        .collect()
}

fn default_gateways() -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    let Some(text) = run("netstat", &["-rn", "-f", "inet"]) else {
        return out;
    };
    for line in text.lines() {
        let fields: Vec<&str> = line.split_whitespace().collect();
        if fields.first() != Some(&"default") {
            continue;
        }
        if let Some(gateway) = fields.get(1) {
            if gateway.parse::<std::net::Ipv4Addr>().is_ok() && !out.iter().any(|item| item == gateway) {
                out.push((*gateway).to_string());
            }
        }
    }
    out
}

fn resolvers() -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    let Some(text) = run("scutil", &["--dns"]) else {
        return out;
    };
    for line in text.lines() {
        let line = line.trim();
        if let Some(rest) = line.strip_prefix("nameserver[") {
            if let Some((_, value)) = rest.split_once(':') {
                let address = value.trim();
                if !address.is_empty() && !out.iter().any(|item| item == address) {
                    out.push(address.to_string());
                }
            }
        }
    }
    out
}

fn hostname() -> String {
    if let Some(value) = run("scutil", &["--get", "LocalHostName"]) {
        let name = value.trim();
        if !name.is_empty() {
            return name.to_string();
        }
    }
    run("hostname", &[]).map(|value| value.trim().to_string()).unwrap_or_default()
}

fn collect() -> NetInfo {
    NetInfo {
        hostname: hostname(),
        adapters: parse_adapters(),
        gateway: default_gateways(),
        dns: resolvers(),
    }
}

/// 지금 어댑터·게이트웨이·DNS — 네트워크 모듈의 '로컬 네트워크 어댑터' 카드가 부른다.
#[tauri::command]
pub async fn net_info() -> Result<NetInfo, String> {
    tauri::async_runtime::spawn_blocking(collect)
        .await
        .map_err(|error| error.to_string())
}

/* ------------------------------- RDAP 조회 ------------------------------- */

/// RDAP 응답 — 상태 코드·마지막 주소·본문(JSON 문자열).
#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RdapResponse {
    pub status: u16,
    pub url: String,
    pub body: String,
}

/// 도메인 이름으로만 쓸 수 있는 글자 — 경로를 흘려 SSRF 를 만들지 않게 막는다.
fn valid_domain(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 253
        && value.chars().any(|c| c.is_ascii_alphabetic())
        && value
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '.')
        && !value.starts_with('.') && !value.starts_with('-')
        && !value.ends_with('.') && !value.ends_with('-')
        && !value.contains("..")
}

/// 도메인 등록 정보(RDAP) — Mac 앱은 웹뷰 CSP 를 피하려고 Rust 가 대신 읽는다.
/// rdap.org 가 그 도메인의 등록기관 RDAP 서버로 넘겨 주므로, TLD 마다 다른 주소를 몰라도 된다.
#[tauri::command]
pub async fn rdap_lookup(domain: String) -> Result<RdapResponse, String> {
    let name = domain.trim().to_lowercase();
    if !valid_domain(&name) {
        return Err("도메인 형식이 아닙니다 — example.com 처럼 입력해 주세요".into());
    }
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .user_agent("TIP/1.34 (macOS)")
        .build()
        .map_err(|error| error.to_string())?;
    let response = client
        .get(format!("https://rdap.org/domain/{name}"))
        .header("Accept", "application/rdap+json, application/json")
        .send()
        .await
        .map_err(|error| format!("RDAP 서버에 닿지 못했습니다: {error}"))?;
    let status = response.status().as_u16();
    let url = response.url().to_string();
    let body = response
        .text()
        .await
        .map_err(|error| format!("RDAP 응답을 읽지 못했습니다: {error}"))?;
    Ok(RdapResponse { status, url, body })
}
