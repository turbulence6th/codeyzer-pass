import CodeyzerKopru
import Foundation
import XCTest

/// Masaüstünün çerçevesiyle (4 bayt büyük endian + JSON) konuşan, tek isteğe cevap veren deneme sunucusu.
private final class FrameServer {
    let path = "/tmp/ck-\(UUID().uuidString.prefix(8)).sock"
    private let fd: Int32
    private(set) var received: [String: Any]?

    init(reply: [UInt8]?) throws {
        fd = socket(AF_UNIX, SOCK_STREAM, 0)
        var address = sockaddr_un()
        address.sun_family = sa_family_t(AF_UNIX)
        withUnsafeMutableBytes(of: &address.sun_path) { $0.copyBytes(from: Array(path.utf8)) }
        let bound = withUnsafePointer(to: &address) {
            $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { bind(fd, $0, socklen_t(MemoryLayout<sockaddr_un>.size)) }
        }
        guard bound == 0, listen(fd, 1) == 0 else { throw NSError(domain: "deneme", code: Int(errno)) }
        let server = fd
        Thread.detachNewThread { [self] in
            let client = accept(server, nil, nil)
            guard client >= 0 else { return }
            defer { close(client) }
            var header = [UInt8](repeating: 0, count: 4)
            guard read(client, &header, 4) == 4 else { return }
            let length = header.reduce(0) { $0 << 8 | Int($1) }
            var body = [UInt8](repeating: 0, count: length)
            var offset = 0
            while offset < length {
                let count = body[offset...].withUnsafeMutableBytes { read(client, $0.baseAddress, $0.count) }
                if count <= 0 { return }
                offset += count
            }
            self.received = (try? JSONSerialization.jsonObject(with: Data(body))) as? [String: Any]
            if let reply { _ = reply.withUnsafeBytes { write(client, $0.baseAddress, $0.count) } }
        }
    }

    static func frame(_ object: [String: Any]) -> [UInt8] {
        let body = [UInt8](try! JSONSerialization.data(withJSONObject: object))
        let length = UInt32(body.count)
        return [UInt8(length >> 24 & 0xFF), UInt8(length >> 16 & 0xFF), UInt8(length >> 8 & 0xFF), UInt8(length & 0xFF)] + body
    }

    deinit {
        close(fd)
        unlink(path)
    }
}

final class DesktopSocketTests: XCTestCase {
    func testAskSendsFrameAndReadsReply() throws {
        let server = try FrameServer(reply: FrameServer.frame(["result": ["unlocked": true, "deviceName": "MacBook Air"]]))
        let reply = try DesktopSocket.ask(["request": ["type": "durum"]], path: server.path, timeout: 5)

        XCTAssertEqual((reply["result"] as? [String: Any])?["deviceName"] as? String, "MacBook Air")
        XCTAssertEqual((server.received?["request"] as? [String: Any])?["type"] as? String, "durum")
    }

    func testMissingSocketIsUnreachable() {
        XCTAssertThrowsError(try DesktopSocket.ask(["request": ["type": "durum"]], path: "/tmp/ck-yok-\(UUID().uuidString.prefix(8)).sock")) { error in
            XCTAssertEqual(error as? DesktopSocket.Failure, .unreachable)
        }
    }

    func testClosedWithoutReplyIsNoReply() throws {
        let server = try FrameServer(reply: nil)
        XCTAssertThrowsError(try DesktopSocket.ask(["request": ["type": "durum"]], path: server.path, timeout: 5)) { error in
            XCTAssertEqual(error as? DesktopSocket.Failure, .noReply)
        }
    }

    func testOversizedReplyIsRejected() throws {
        let length = UInt32(DesktopSocket.maxReplyBytes + 1)
        let server = try FrameServer(reply: [UInt8(length >> 24 & 0xFF), UInt8(length >> 16 & 0xFF), UInt8(length >> 8 & 0xFF), UInt8(length & 0xFF)])
        XCTAssertThrowsError(try DesktopSocket.ask(["request": ["type": "durum"]], path: server.path, timeout: 5)) { error in
            XCTAssertEqual(error as? DesktopSocket.Failure, .noReply)
        }
    }
}
