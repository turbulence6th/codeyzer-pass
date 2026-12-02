import Foundation

/// Mac uygulamasının yerel soketine tek istek: bağlan, gönder, cevabı oku, kapat. Çerçeve masaüstününkiyle aynıdır
/// (desktop/src/framing.ts): 4 bayt büyük endian uzunluk + UTF-8 JSON. Mac otomatik doldurma uzantısı kullanır.
public enum DesktopSocket {
    public enum Failure: Error, Equatable {
        /// Uygulama çalışmıyor ya da soket yok.
        case unreachable
        /// Bağlantı cevap gelmeden koptu ya da süre doldu.
        case noReply
        /// Gönderilemeyen ya da okunamayan mesaj.
        case malformed
    }

    /// Masaüstünün mesaj sınırı (desktop/src/framing.ts › MAX_FRAME_BYTES).
    public static let maxReplyBytes = 17 * 1024 * 1024

    /// Kilit açma Mac'te kullanıcıyı (Touch ID ya da parola) bekler; süre ona göre uzundur.
    public static func ask(_ message: [String: Any], path: String, timeout: Int = 180) throws -> [String: Any] {
        guard JSONSerialization.isValidJSONObject(message), let body = try? JSONSerialization.data(withJSONObject: message) else {
            throw Failure.malformed
        }
        let fd = socket(AF_UNIX, SOCK_STREAM, 0)
        guard fd >= 0 else { throw Failure.unreachable }
        defer { close(fd) }
        // Karşı taraf kapanırsa yazma hata döner; sinyal uzantıyı sonlandırmasın
        var on: Int32 = 1
        setsockopt(fd, SOL_SOCKET, SO_NOSIGPIPE, &on, socklen_t(MemoryLayout<Int32>.size))
        var limit = timeval(tv_sec: __darwin_time_t(timeout), tv_usec: 0)
        setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &limit, socklen_t(MemoryLayout<timeval>.size))
        setsockopt(fd, SOL_SOCKET, SO_SNDTIMEO, &limit, socklen_t(MemoryLayout<timeval>.size))

        var address = sockaddr_un()
        let bytes = Array(path.utf8)
        guard bytes.count < MemoryLayout.size(ofValue: address.sun_path) else { throw Failure.unreachable }
        address.sun_family = sa_family_t(AF_UNIX)
        address.sun_len = UInt8(MemoryLayout<sockaddr_un>.size)
        withUnsafeMutableBytes(of: &address.sun_path) { $0.copyBytes(from: bytes) }
        let connected = withUnsafePointer(to: &address) {
            $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { connect(fd, $0, socklen_t(MemoryLayout<sockaddr_un>.size)) }
        }
        guard connected == 0 else { throw Failure.unreachable }

        let length = UInt32(body.count)
        let header = [UInt8(length >> 24 & 0xFF), UInt8(length >> 16 & 0xFF), UInt8(length >> 8 & 0xFF), UInt8(length & 0xFF)]
        guard writeAll(fd, header + [UInt8](body)), let replyHeader = readExactly(fd, 4) else { throw Failure.noReply }
        let replyLength = replyHeader.reduce(0) { $0 << 8 | Int($1) }
        guard replyLength <= maxReplyBytes, let reply = readExactly(fd, replyLength) else { throw Failure.noReply }
        guard let object = (try? JSONSerialization.jsonObject(with: Data(reply))) as? [String: Any] else { throw Failure.malformed }
        return object
    }

    private static func writeAll(_ fd: Int32, _ bytes: [UInt8]) -> Bool {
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

    private static func readExactly(_ fd: Int32, _ count: Int) -> [UInt8]? {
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
}
