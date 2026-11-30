// TIP · Apple 번역 도우미 (v1.36.0)
//
// 왜 이 파일이 tip-native.swift 와 따로 있나
//   `import Translation` 은 macOS 15 부터 있는 시스템 프레임워크다. 한 바이너리에 같이 넣으면
//   translation 을 쓰지 않는 macOS 11~14 에서 dyld 가 "Library not loaded" 로 **도우미 전체**를
//   못 띄운다(그러면 OCR·시스템 오디오까지 같이 죽는다). 그래서 번역은 자기 바이너리로 나눠
//   빌드하고(minos 15.0), 그 바이너리를 못 띄우면 번역만 안내 문구로 끝난다.
//
// 빌드
//   build.rs 가 `xcrun swiftc -O -target <arch>-apple-macos15.0` 으로 컴파일해 Rust 바이너리에
//   넣고(include_bytes), 앱은 처음 쓸 때 app_data_dir/bin/tip-translate 로 꺼내 실행한다.
//
// 실행 (Rust 가 부른다)
//   tip-translate translate --from ko --to en --file /tmp/tip-tr-....txt
//       → 표준출력 {"text":"…","source":"ko","target":"en","engine":"apple"}
//   tip-translate translate-status --from en --to ko
//       → 표준출력 {"status":"installed|supported|unsupported|unavailable","from":"en","to":"ko","os":"…","reason":"…"}
//   tip-translate translate-languages
//       → 표준출력 {"os":"…","supported":[{"code":"ko","name":"한국어","installed":true}],"ready":true,"reason":""}
//   실패는 표준에러에 `translate-failed: …` 한 줄 + 종료코드 4.
//
// 번역 세션을 얻는 두 길
//   1) macOS 26 이상 — TranslationSession(installedSource:target:) 로 창 없이 바로 만든다.
//   2) macOS 15~25 — TranslationSession 은 SwiftUI 의 .translationTask 로만 얻을 수 있다.
//      그래서 화면에 보이지 않는 1×1 창(alpha 0, orderBack)에 SwiftUI 뷰를 붙이고,
//      메인 런 루프를 돌리며 세션이 붙기를 기다린다. 실패하면 안내 문구로 끝난다(멈추지 않는다).
//   Apple 번역은 모두 기기 안에서 처리된다 — 원문·번역문을 어디로도 보내지 않는다.

import AppKit
import Combine
import Foundation
import NaturalLanguage
import SwiftUI

#if canImport(Translation)
import Translation
#endif

/// 실패를 한 줄로 남기고 끝난다. Rust 가 앞의 `translate-failed:` 를 떼고 화면에 보여 준다.
func fail(_ message: String, _ code: Int32 = 4) -> Never {
    FileHandle.standardError.write(("translate-failed: " + message + "\n").data(using: .utf8)!)
    exit(code)
}

enum TranslateError: Error {
    case message(String)

    var text: String {
        switch self {
        case .message(let value): return value
        }
    }
}

/* ------------------------------ 인자 읽기 ------------------------------ */

let argv = CommandLine.arguments
guard argv.count >= 2 else {
    fail("usage: tip-translate <translate|translate-status|translate-languages> [options]", 2)
}
let command = argv[1]

func option(_ name: String) -> String? {
    if let index = argv.firstIndex(of: "--" + name), index + 1 < argv.count {
        return argv[index + 1]
    }
    return nil
}

func requiredOption(_ name: String) -> String {
    guard let value = option(name), !value.isEmpty else {
        fail("--" + name + " 값이 필요합니다", 2)
    }
    return value
}

let OS_TEXT = ProcessInfo.processInfo.operatingSystemVersionString

/* ------------------------------ 언어 이름 ------------------------------ */

/// 화면이 고르는 언어 — Apple 번역이 다루는 것만 둔다(코드, 한국어 이름).
let LANGUAGE_NAMES: [(String, String)] = [
    ("ko", "한국어"),
    ("en", "영어"),
    ("ja", "일본어"),
    ("zh-Hans", "중국어(간체)"),
    ("zh-Hant", "중국어(번체)"),
    ("es", "스페인어"),
    ("fr", "프랑스어"),
    ("de", "독일어"),
    ("it", "이탈리아어"),
    ("pt", "포르투갈어"),
    ("ru", "러시아어"),
    ("vi", "베트남어"),
    ("th", "태국어"),
    ("id", "인도네시아어"),
    ("ar", "아랍어"),
    ("hi", "힌디어"),
    ("nl", "네덜란드어"),
    ("pl", "폴란드어"),
    ("tr", "터키어"),
    ("uk", "우크라이나어"),
]

func languageName(_ code: String) -> String {
    for (key, name) in LANGUAGE_NAMES where key == code {
        return name
    }
    return code
}

/// 감지·조회한 언어 이름을 화면 코드로 맞춘다 — 중국어만 간체/번체 갈래를 살린다.
func normalizeLanguage(_ raw: String?) -> String? {
    guard let raw = raw else { return nil }
    let text = raw.replacingOccurrences(of: "_", with: "-").trimmingCharacters(in: .whitespaces)
    if text.isEmpty { return nil }
    let lower = text.lowercased()
    if lower.hasPrefix("zh") {
        if lower.contains("hant") || lower.contains("tw") || lower.contains("hk") || lower.contains("mo") {
            return "zh-Hant"
        }
        return "zh-Hans"
    }
    if let dash = text.firstIndex(of: "-") {
        return String(text[text.startIndex..<dash])
    }
    return text
}

/// 자동 감지 — NaturalLanguage 의 확률 모델. 기기 안에서만 돈다.
func detectLanguage(_ text: String) -> String? {
    let recognizer = NLLanguageRecognizer()
    recognizer.processString(text)
    guard let dominant = recognizer.dominantLanguage else { return nil }
    return normalizeLanguage(dominant.rawValue)
}

func writeJSON(_ object: [String: Any]) -> Never {
    let data = (try? JSONSerialization.data(withJSONObject: object, options: [])) ?? Data("{}".utf8)
    FileHandle.standardOutput.write(data)
    FileHandle.standardOutput.write(Data("\n".utf8))
    exit(0)
}

/// 값 하나를 잠금으로 감싸 두는 상자 — 비동기 작업 결과를 메인 런 루프에서 꺼낼 때 쓴다.
final class Box<T>: @unchecked Sendable {
    private let lock = NSLock()
    private var stored: T?

    func set(_ value: T) {
        lock.lock()
        stored = value
        lock.unlock()
    }

    func get() -> T? {
        lock.lock()
        defer { lock.unlock() }
        return stored
    }
}

/// 메인 액터의 비동기 작업을 메인 스레드에서 돌리며 기다린다.
///   · 메인 스레드를 세마포어로 막으면 메인 큐 작업이 영영 돌지 않는다 → 런 루프를 조금씩 돌린다.
///   · limit 을 넘으면 멈추고 오류로 끝난다(도우미가 매달려 앱을 기다리게 두지 않는다).
func runOnMain<T>(_ limit: TimeInterval, _ work: @escaping @MainActor () async throws -> T) throws -> T {
    let box = Box<Result<T, Error>>()
    let semaphore = DispatchSemaphore(value: 0)
    Task { @MainActor in
        do {
            box.set(.success(try await work()))
        } catch {
            box.set(.failure(error))
        }
        semaphore.signal()
    }

    let deadline = Date().addingTimeInterval(limit)
    while semaphore.wait(timeout: DispatchTime.now()) == .timedOut {
        if Date() >= deadline {
            throw TranslateError.message("번역이 너무 오래 걸려 멈췄습니다")
        }
        RunLoop.main.run(mode: .default, before: Date(timeIntervalSinceNow: 0.02))
    }

    guard let settled = box.get() else {
        throw TranslateError.message("번역 결과를 받지 못했습니다")
    }
    return try settled.get()
}

#if canImport(Translation)

/// 오류 문구를 화면이 읽을 수 있는 한국어로 바꾼다.
func explain(_ error: Error) -> String {
    if let translate = error as? TranslateError {
        return translate.text
    }
    let text = String(describing: error)
    let lower = text.lowercased()
    if lower.contains("notinstalled") || lower.contains("not installed") || lower.contains("download") {
        return "이 언어 쌍의 번역 언어 팩이 아직 없습니다. 시스템 설정 > 일반 > 언어 및 지역 > 번역 언어 에서 내려받아 주세요."
    }
    if lower.contains("unabletotranslate") || lower.contains("unable to translate") {
        return "번역하지 못했습니다. 시스템 설정 > 일반 > 언어 및 지역 > 번역 언어 에서 언어 팩을 확인해 주세요."
    }
    if lower.contains("unidentified") || lower.contains("identify") {
        return "원문 언어를 알아내지 못했습니다. 원문 언어를 직접 골라 주세요."
    }
    return "번역하지 못했습니다: " + text
}

/// macOS 15~25 — SwiftUI .translationTask 로만 세션을 얻을 수 있어, 보이지 않는 창에 뷰를 붙인다.
@available(macOS 15.0, *)
final class HeadlessTranslationHost: ObservableObject {
    @Published var configuration: TranslationSession.Configuration
    private var session: TranslationSession?
    private var window: NSWindow?

    init(source: Locale.Language, target: Locale.Language) {
        self.configuration = TranslationSession.Configuration(source: source, target: target)
    }

    func present() {
        let app = NSApplication.shared
        app.setActivationPolicy(.accessory)

        let host = NSHostingController(rootView: HeadlessTranslationView(host: self))
        let panel = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 2, height: 2),
            styleMask: [.borderless],
            backing: .buffered,
            defer: false
        )
        panel.contentViewController = host
        panel.alphaValue = 0
        panel.isOpaque = false
        panel.hasShadow = false
        panel.ignoresMouseEvents = true
        panel.orderBack(nil)
        self.window = panel
    }

    func accept(_ session: TranslationSession) {
        self.session = session
    }

    /// 세션이 붙을 때까지 메인 런 루프를 돌린다.
    func waitForSession(_ limit: TimeInterval) throws -> TranslationSession {
        let deadline = Date().addingTimeInterval(limit)
        while session == nil {
            if Date() >= deadline {
                throw TranslateError.message("Apple 번역 세션을 열지 못했습니다. macOS 26 이상에서 다시 시도해 주세요.")
            }
            RunLoop.main.run(mode: .default, before: Date(timeIntervalSinceNow: 0.02))
        }
        guard let ready = session else {
            throw TranslateError.message("Apple 번역 세션을 열지 못했습니다.")
        }
        return ready
    }
}

@available(macOS 15.0, *)
struct HeadlessTranslationView: View {
    @ObservedObject var host: HeadlessTranslationHost

    var body: some View {
        Color.clear
            .frame(width: 2, height: 2)
            .translationTask(host.configuration) { session in
                host.accept(session)
            }
    }
}

@available(macOS 15.0, *)
@MainActor
func translateWithSession(_ session: TranslationSession, text: String) async throws -> String {
    do {
        let response = try await session.translate(text)
        return response.targetText
    } catch {
        throw TranslateError.message(explain(error))
    }
}

#if compiler(>=6.2)
/// macOS 26 이상 — 창 없이 세션을 직접 만든다.
@available(macOS 26.0, *)
@MainActor
func translateDirect(text: String, source: Locale.Language, target: Locale.Language) async throws -> String {
    let session: TranslationSession
    do {
        session = try TranslationSession(installedSource: source, target: target)
    } catch {
        throw TranslateError.message(explain(error))
    }
    return try await translateWithSession(session, text: text)
}
#endif

@available(macOS 15.0, *)
@MainActor
func translateHeadless(text: String, source: Locale.Language, target: Locale.Language) async throws -> String {
    let host = HeadlessTranslationHost(source: source, target: target)
    host.present()
    let session = try host.waitForSession(12)
    return try await translateWithSession(session, text: text)
}

/// 원문 언어를 정하고(자동이면 감지) 번역한다. 돌려주는 것은 (원문 언어 코드, 번역문).
@available(macOS 15.0, *)
@MainActor
func translateApple(text: String, source requested: String, target targetCode: String) async throws -> (String, String) {
    var sourceCode = requested.trimmingCharacters(in: .whitespaces)
    if sourceCode == "auto" || sourceCode.isEmpty {
        guard let detected = detectLanguage(text) else {
            throw TranslateError.message("원문 언어를 알아내지 못했습니다. 원문 언어를 직접 골라 주세요.")
        }
        sourceCode = detected
    }
    if sourceCode == targetCode {
        throw TranslateError.message("same-language:" + sourceCode)
    }

    let source = Locale.Language(identifier: sourceCode)
    let target = Locale.Language(identifier: targetCode)
    let availability = LanguageAvailability()
    let status = await availability.status(from: source, to: target)
    if case .unsupported = status {
        throw TranslateError.message(languageName(sourceCode) + " → " + languageName(targetCode) + " 번역은 이 Mac 이 지원하지 않습니다.")
    }

    if #available(macOS 26.0, *) {
        #if compiler(>=6.2)
        let translated = try await translateDirect(text: text, source: source, target: target)
        return (sourceCode, translated)
        #else
        let translated = try await translateHeadless(text: text, source: source, target: target)
        return (sourceCode, translated)
        #endif
    }
    let translated = try await translateHeadless(text: text, source: source, target: target)
    return (sourceCode, translated)
}

@available(macOS 15.0, *)
@MainActor
func languagesPayload() async -> [String: Any] {
    let availability = LanguageAvailability()
    let supportedLanguages = await availability.supportedLanguages
    var known: Set<String> = []
    for language in supportedLanguages {
        if let code = normalizeLanguage(language.minimalIdentifier) {
            known.insert(code)
        }
    }

    var list: [[String: Any]] = []
    for (code, name) in LANGUAGE_NAMES {
        if !known.isEmpty && !known.contains(code) {
            continue
        }
        let status = await availability.status(from: Locale.Language(identifier: code), to: nil)
        var installed = false
        if case .installed = status {
            installed = true
        }
        list.append(["code": code, "name": name, "installed": installed])
    }

    return [
        "os": OS_TEXT,
        "supported": list,
        "ready": true,
        "reason": "",
    ]
}

@available(macOS 15.0, *)
@MainActor
func statusPayload(from: String, to: String) async -> [String: Any] {
    let availability = LanguageAvailability()
    let status = await availability.status(from: Locale.Language(identifier: from), to: Locale.Language(identifier: to))
    var label = "unknown"
    var reason = ""
    if case .installed = status {
        label = "installed"
    } else if case .supported = status {
        label = "supported"
        reason = "번역 언어 팩을 내려받아야 합니다. 시스템 설정 > 일반 > 언어 및 지역 > 번역 언어 에서 내려받아 주세요."
    } else if case .unsupported = status {
        label = "unsupported"
        reason = languageName(from) + " → " + languageName(to) + " 번역은 이 Mac 이 지원하지 않습니다."
    }
    return [
        "status": label,
        "from": from,
        "to": to,
        "os": OS_TEXT,
        "reason": reason,
    ]
}

#endif

/* ------------------------------ 명령 ------------------------------ */

func runTranslate() -> Never {
    let file = requiredOption("file")
    guard let data = FileManager.default.contents(atPath: file), let raw = String(data: data, encoding: .utf8) else {
        fail("번역할 글 파일을 읽지 못했습니다")
    }
    let text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
    if text.isEmpty {
        fail("번역할 글이 비어 있습니다")
    }
    let source = option("from") ?? "auto"
    let target = requiredOption("to")

    #if canImport(Translation)
    guard #available(macOS 15.0, *) else {
        fail("Apple 번역은 macOS 15 이상에서만 쓸 수 있습니다(이 Mac: " + OS_TEXT + ").")
    }
    do {
        let result = try runOnMain(45) {
            try await translateApple(text: text, source: source, target: target)
        }
        writeJSON([
            "text": result.1,
            "source": result.0,
            "target": target,
            "engine": "apple",
        ])
    } catch {
        fail(explain(error))
    }
    #else
    fail("이 빌드에는 Apple Translation 프레임워크가 없습니다(macOS 15 SDK 이상에서 빌드해야 합니다).")
    #endif
}

func runStatus() -> Never {
    let from = requiredOption("from")
    let to = requiredOption("to")

    #if canImport(Translation)
    guard #available(macOS 15.0, *) else {
        writeJSON([
            "status": "unavailable",
            "from": from,
            "to": to,
            "os": OS_TEXT,
            "reason": "Apple 번역은 macOS 15 이상에서 쓸 수 있습니다(이 Mac: " + OS_TEXT + ").",
        ])
    }
    do {
        let payload = try runOnMain(15) {
            await statusPayload(from: from, to: to)
        }
        writeJSON(payload)
    } catch {
        fail(explain(error))
    }
    #else
    writeJSON([
        "status": "unavailable",
        "from": from,
        "to": to,
        "os": OS_TEXT,
        "reason": "이 빌드에는 Apple Translation 프레임워크가 없습니다.",
    ])
    #endif
}

func runLanguages() -> Never {
    #if canImport(Translation)
    guard #available(macOS 15.0, *) else {
        writeJSON([
            "os": OS_TEXT,
            "supported": [],
            "ready": false,
            "reason": "Apple 번역은 macOS 15 이상에서 쓸 수 있습니다(이 Mac: " + OS_TEXT + ").",
        ])
    }
    do {
        let payload = try runOnMain(20) {
            await languagesPayload()
        }
        writeJSON(payload)
    } catch {
        fail(explain(error))
    }
    #else
    writeJSON([
        "os": OS_TEXT,
        "supported": [],
        "ready": false,
        "reason": "이 빌드에는 Apple Translation 프레임워크가 없습니다.",
    ])
    #endif
}

switch command {
case "translate":
    runTranslate()
case "translate-status":
    runStatus()
case "translate-languages":
    runLanguages()
default:
    fail("모르는 명령입니다: " + command, 2)
}
