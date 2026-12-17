// Chrome'un başlattığı köprü programı (native messaging), macOS. Pencere açmaz, kasaya erişmez; mesaj taşır.
// Uygulamanın kendi ikili dosyası Node kipinde çalıştırılmaz: paketlenmiş uygulamada o kapı kapalıdır (fuses),
// açık olsaydı herhangi bir program uygulamanın imzasıyla kod çalıştırıp anahtar zincirindeki sırra ulaşabilirdi.
// - Chrome yönü: 4 bayt (little-endian) uzunluk + UTF-8 JSON; çıktıya başka hiçbir şey yazılmaz.
// - Uygulama yönü: yerel soket, 4 bayt (big-endian) uzunluk + JSON (desktop/src/framing.ts); her istek ayrı bağlantıdır.
// Argümanlar: <soket yolu> <eklenti kökeni (Chrome ekler)>
import Foundation
import Security

/// Köprüyü başlatabilen tarayıcılar: üreticinin Apple takımı ve tarayıcının imza kimlikleri (kararlı, beta, canary).
/// Chromium'un imzası yoktur, paketli sürümde desteklenmez. Köprünün başlatma kısıtındaki listeyle aynıdır
/// (desktop/derleme/baslatma-kisitlari.mjs; testle denetlenir).
let browsers: [(team: String, identifiers: [String])] = [
    ("EQHXZ8M8AV", ["com.google.Chrome", "com.google.Chrome.beta", "com.google.Chrome.dev", "com.google.Chrome.canary"]),
    ("UBF8T346G9", ["com.microsoft.edgemac", "com.microsoft.edgemac.Beta", "com.microsoft.edgemac.Dev", "com.microsoft.edgemac.Canary"]),
    ("KL8N8XSYF4", ["com.brave.Browser", "com.brave.Browser.beta", "com.brave.Browser.nightly"]),
    ("A2P9LX4JPN", ["com.operasoftware.Opera", "com.operasoftware.OperaGX"]),
]

/// Tarayıcıların imza gereksinimleri (kod imzası gereksinim dili). Geliştirme derlemesinde (build.mjs --gelistirme) uçtan
/// uca testin Chrome for Testing'i ve Chromium da: ikisinin imzası geçicidir (adhoc), yalnız kimliğe bakılır.
func browserRequirements() -> [String] {
    var texts = browsers.map { browser in
        let identifiers = browser.identifiers.map { "identifier \"\($0)\"" }.joined(separator: " or ")
        return "anchor apple generic and certificate leaf[subject.OU] = \"\(browser.team)\" and (\(identifiers))"
    }
    #if GELISTIRME
    texts.append("identifier \"Google Chrome for Testing\" or identifier \"org.chromium.Chromium\"")
    #endif
    return texts
}

/// Köprüyü başlatan süreç imzalı bir tarayıcı mı (inceleme bulgusu H23). Uygulama soketine bağlananın bu imzalı köprü
/// olduğunu ayrıca denetler (desktop/src/codeSignatures.ts); köprü de kendisini başka bir programın başlatıp Chrome'muş gibi
/// konuşmasına izin vermez. Chrome köprüyü başlatıcı betikle (/bin/sh, exec) açar: üst süreç tarayıcının kendisidir.
/// macOS 14 ve sonrasında bunu çekirdek de denetler (imzadaki başlatma kısıtı, inceleme bulgusu H20): tarayıcı başlatmadıysa
/// köprü hiç açılmaz. Açılışta bir kez yapılan bu denetim exec yarışına açıktır; macOS 13 için ve ikinci kat olarak kalır.
func startedByBrowser() -> Bool {
    var parent: SecCode?
    let attributes = [kSecGuestAttributePid: NSNumber(value: getppid())] as CFDictionary
    guard SecCodeCopyGuestWithAttributes(nil, attributes, [], &parent) == errSecSuccess, let parent else { return false }
    return browserRequirements().contains { text in
        var requirement: SecRequirement?
        guard SecRequirementCreateWithString(text as CFString, [], &requirement) == errSecSuccess, let requirement else { return false }
        return SecCodeCheckValidity(parent, [], requirement) == errSecSuccess
    }
}

/// Chrome'la konuşulan kanallar (standart giriş ve çıkış) köprüyü başlatan tarayıcının boruları mı (CHROME_EKLENTISI.md 6.8).
/// Başlatıcı betik kullanıcının dosyasıdır: onu değiştiren program köprüyü yine tarayıcının çocuğu olarak açıp girişini ve
/// çıkışını kendi borusuna ya da dosyasına yönlendirebilir (`exec köprü … < boru`); imza ve üst süreç denetimleri geçer. Chrome
/// köprüyü iki adsız boruyla başlatır ve öbür uçlarını kendisi tutar: iki kanal da adsız boru olmalı (adlı FIFO, dosya ve soket
/// değil) ve öbür uçları üst sürecin açık tanıtıcıları arasında olmalı. Uçların kimliği çekirdeğin verdiği karmadır.
func heldByBrowser() -> Bool {
    let parent = getppid()
    let pipeInfoSize = Int32(MemoryLayout<pipe_fdinfo>.stride)
    func pipeInfo(_ pid: pid_t, _ fd: Int32) -> pipe_info? {
        var info = pipe_fdinfo()
        guard proc_pidfdinfo(pid, fd, PROC_PIDFDPIPEINFO, &info, pipeInfoSize) == pipeInfoSize else { return nil }
        return info.pipeinfo
    }
    let fdSize = MemoryLayout<proc_fdinfo>.stride
    let needed = proc_pidinfo(parent, PROC_PIDLISTFDS, 0, nil, 0)
    guard needed > 0 else { return false }
    // Liste okunurken tarayıcı yeni tanıtıcı açabilir: payla ayrılır
    var fds = [proc_fdinfo](repeating: proc_fdinfo(), count: Int(needed) / fdSize + 64)
    let filled = fds.withUnsafeMutableBytes { proc_pidinfo(parent, PROC_PIDLISTFDS, 0, $0.baseAddress, Int32($0.count)) }
    guard filled > 0 else { return false }
    var browserEnds = Set<UInt64>()
    for fd in fds.prefix(Int(filled) / fdSize) where fd.proc_fdtype == UInt32(PROX_FDTYPE_PIPE) {
        if let info = pipeInfo(parent, fd.proc_fd) { browserEnds.insert(info.pipe_handle) }
    }
    for channel in [STDIN_FILENO, STDOUT_FILENO] {
        guard let info = pipeInfo(getpid(), channel), info.pipe_peerhandle != 0, browserEnds.contains(info.pipe_peerhandle) else { return false }
    }
    // Denetim sürerken üst süreç değiştiyse (tarayıcı kapandı) güvenilmez
    return getppid() == parent
}

if !startedByBrowser() || !heldByBrowser() {
    FileHandle.standardError.write(Data("Codeyzer Pass Bridge yalnız bir tarayıcı tarafından başlatılabilir.\n".utf8))
    exit(78)
}

/// Eklentiden gelen istekler küçüktür; bundan büyüğü bozuk veya kötü niyetli sayılır.
let maxRequestBytes = 64 * 1024
/// Uygulamanın cevap sınırı (desktop/src/framing.ts › MAX_FRAME_BYTES).
let maxReplyBytes = 17 * 1024 * 1024
/// Eşleştirme onayı ve Touch ID kullanıcıyı bekler.
let requestTimeoutSeconds = 180

let arguments = CommandLine.arguments
guard arguments.count >= 3 else { exit(2) }
let socketPath = arguments[1]
let origin = arguments[2]
let outputLock = NSLock()

// Chrome çıktıyı kapatınca yazma hatası döner; sinyal programı yarıda kesmesin
signal(SIGPIPE, SIG_IGN)

@Sendable func writeAll(_ fd: Int32, _ bytes: [UInt8]) -> Bool {
    var offset = 0
    while offset < bytes.count {
        let written = bytes[offset...].withUnsafeBytes { write(fd, $0.baseAddress, $0.count) }
        if written < 0 {
            if errno == EINTR { continue }
            return false
        }
        offset += written
    }
    return true
}

@Sendable func readExactly(_ fd: Int32, _ count: Int) -> [UInt8]? {
    var bytes = [UInt8](repeating: 0, count: count)
    var offset = 0
    while offset < count {
        let received = bytes[offset...].withUnsafeMutableBytes { read(fd, $0.baseAddress, $0.count) }
        if received < 0 {
            if errno == EINTR { continue }
            return nil
        }
        if received == 0 { return nil }
        offset += received
    }
    return bytes
}

/// Uygulamaya tek istek: bağlan, gönder, cevabı oku, kapat.
@Sendable func ask(_ message: [String: Any]) -> [String: Any]? {
    guard let body = try? JSONSerialization.data(withJSONObject: message) else { return nil }
    let fd = socket(AF_UNIX, SOCK_STREAM, 0)
    guard fd >= 0 else { return nil }
    defer { close(fd) }
    var timeout = timeval(tv_sec: requestTimeoutSeconds, tv_usec: 0)
    setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &timeout, socklen_t(MemoryLayout<timeval>.size))
    setsockopt(fd, SOL_SOCKET, SO_SNDTIMEO, &timeout, socklen_t(MemoryLayout<timeval>.size))

    var address = sockaddr_un()
    let path = Array(socketPath.utf8)
    guard path.count < MemoryLayout.size(ofValue: address.sun_path) else { return nil }
    address.sun_family = sa_family_t(AF_UNIX)
    address.sun_len = UInt8(MemoryLayout<sockaddr_un>.size)
    withUnsafeMutableBytes(of: &address.sun_path) { $0.copyBytes(from: path) }
    let connected = withUnsafePointer(to: &address) {
        $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { connect(fd, $0, socklen_t(MemoryLayout<sockaddr_un>.size)) }
    }
    guard connected == 0 else { return nil }

    let length = UInt32(body.count)
    let header = [UInt8(length >> 24 & 0xFF), UInt8(length >> 16 & 0xFF), UInt8(length >> 8 & 0xFF), UInt8(length & 0xFF)]
    guard writeAll(fd, header + [UInt8](body)), let replyHeader = readExactly(fd, 4) else { return nil }
    let replyLength = replyHeader.reduce(0) { $0 << 8 | Int($1) }
    guard replyLength <= maxReplyBytes, let reply = readExactly(fd, replyLength) else { return nil }
    return (try? JSONSerialization.jsonObject(with: Data(reply))) as? [String: Any]
}

/// Chrome'a tek mesaj: uzunluk (little-endian) + JSON.
@Sendable func send(_ message: [String: Any]) {
    guard let body = try? JSONSerialization.data(withJSONObject: message) else { return }
    let length = UInt32(body.count)
    let header = [UInt8(length & 0xFF), UInt8(length >> 8 & 0xFF), UInt8(length >> 16 & 0xFF), UInt8(length >> 24 & 0xFF)]
    outputLock.lock()
    defer { outputLock.unlock() }
    _ = writeAll(STDOUT_FILENO, header + [UInt8](body))
}

/// Eklentinin mesajı (istemci kimliği ve istek) olduğu gibi taşınır; köken Chrome'un verdiği değerdir.
@Sendable func forward(_ body: [UInt8]) {
    guard var message = (try? JSONSerialization.jsonObject(with: Data(body))) as? [String: Any] else { return }
    let id = message.removeValue(forKey: "id")
    message["origin"] = origin
    var reply = ask(message) ?? ["error": "Masaüstü uygulaması çalışmıyor."]
    if let id { reply["id"] = id }
    send(reply)
}

let requests = DispatchQueue(label: "com.codeyzer.pass.kopru", attributes: .concurrent)
var buffer: [UInt8] = []
var chunk = [UInt8](repeating: 0, count: 64 * 1024)
while true {
    let received = chunk.withUnsafeMutableBytes { read(STDIN_FILENO, $0.baseAddress, $0.count) }
    if received < 0, errno == EINTR { continue }
    // Chrome bağlantıyı kapattı (açılır pencere kapandı): program biter
    if received <= 0 { exit(0) }
    buffer.append(contentsOf: chunk[0..<received])
    while buffer.count >= 4 {
        let length = Int(buffer[0]) | Int(buffer[1]) << 8 | Int(buffer[2]) << 16 | Int(buffer[3]) << 24
        if length > maxRequestBytes { exit(1) }
        guard buffer.count >= 4 + length else { break }
        let body = Array(buffer[4..<(4 + length)])
        buffer.removeFirst(4 + length)
        requests.async { forward(body) }
    }
}
