@testable import CodeyzerAg
import dnssd
import Network
import XCTest

final class PeerNetworkTests: XCTestCase {
    func testÇerçeveBüyükEndianUzunlukVeJsonOlmalı_sınırıAşanReddedilmeli() throws {
        let frame = try XCTUnwrap(PeerNetwork.frame(#"{"a":1}"#))

        XCTAssertEqual(Array(frame.prefix(4)), [0, 0, 0, 7])
        XCTAssertEqual(String(data: frame.dropFirst(4), encoding: .utf8), #"{"a":1}"#)
        XCTAssertNil(PeerNetwork.frame(String(repeating: "x", count: PeerNetwork.maxFrameBytes + 1)))
    }

    /// Gelen bağlantı yuvaları (inceleme bulgusu G8): tek bir adres bütün yuvaları tutamamalı.
    func testGelenBağlantıYuvaları_adresBaşınaVeToplamSınır() {
        var slots = IncomingSlots(max: 5, maxPerAddress: 2)
        XCTAssertEqual([slots.take("a"), slots.take("a"), slots.take("a")], [true, true, false])
        XCTAssertEqual([slots.take("b"), slots.take("b"), slots.take("c"), slots.take("d")], [true, true, true, false])
        slots.release("a")
        XCTAssertTrue(slots.take("a"))
        slots.release("yok")
        XCTAssertFalse(slots.take("d"))
    }

    /// Taramada bulunan servisler (inceleme bulgusu G8): sınır doluyken yeni servis alınmaz ve bildirilmez, bilinen servis
    /// güncellenir; kaybolan unutulur ve yeri boşalır.
    func testBulunanServisler_sınırDolunca_yenisiAlınmamalı_bilinenGüncellenmeli() {
        var services = FoundServices<String>(max: 3)
        XCTAssertEqual(["bonjour:a", "bonjour:b", "bonjour:c"].map { services.found($0, endpoint: "uç-\($0)", browseId: "tarama") }, [true, true, true])
        XCTAssertFalse(services.found("bonjour:d", endpoint: "uç-d", browseId: "tarama"), "sınır dolu: yeni servis bildirilmez")
        XCTAssertNil(services.endpoint(for: "bonjour:d"))
        XCTAssertTrue(services.found("bonjour:a", endpoint: "yeni-uç", browseId: "tarama"), "bilinen servis sınır doluyken de güncellenir")
        XCTAssertEqual(services.endpoint(for: "bonjour:a"), "yeni-uç")
        XCTAssertTrue(services.lost("bonjour:b", browseId: "tarama"))
        XCTAssertNil(services.endpoint(for: "bonjour:b"))
        XCTAssertTrue(services.found("bonjour:d", endpoint: "uç-d", browseId: "tarama"), "kaybolanın yeri boşaldı")
        XCTAssertEqual(services.count, 3)
        // Bilinmeyen servisin kaybı bildirilmez
        XCTAssertFalse(services.lost("bonjour:yok", browseId: "tarama"))
    }

    /// Eşin örnek adı her keşif döneminde değişir, eskisi geri çekilir: kaybolan unutulduğu için adlar birikmez (önceden hiç
    /// silinmiyordu; sınırla birlikte uzun açık kalan Mac yeni adları, yani gerçek eşleri de almazdı).
    func testBulunanServisler_dönemDönemDeğişenAdlarBirikmemeli() {
        var services = FoundServices<String>(max: PeerNetwork.maxServices)
        for epoch in 0 ..< 5_000 {
            XCTAssertTrue(services.found("bonjour:ad-\(epoch)", endpoint: "uç", browseId: "tarama"), "\(epoch). dönem")
            if epoch > 0 { XCTAssertTrue(services.lost("bonjour:ad-\(epoch - 1)", browseId: "tarama")) }
        }
        XCTAssertEqual(services.count, 1)
        XCTAssertEqual(PeerNetwork.maxServices, 256)
    }

    /// Bir servisi iki tarama görebilir (eşitleme ve eşleştirme): kaybı her taramaya ayrı bildirilir, onu gören tarama
    /// kalmayınca unutulur. Duran ya da yeniden kurulan tarama yalnız kendi gördüklerini bırakır.
    func testBulunanServisler_birdenÇokTarama() {
        var services = FoundServices<String>(max: 8)
        _ = services.found("bonjour:ortak", endpoint: "uç", browseId: "eşitleme")
        _ = services.found("bonjour:ortak", endpoint: "uç", browseId: "eşleştirme")
        _ = services.found("bonjour:yalnız", endpoint: "uç", browseId: "eşleştirme")
        XCTAssertFalse(services.lost("bonjour:yalnız", browseId: "eşitleme"), "bu tarama onu bilmiyordu")
        XCTAssertTrue(services.lost("bonjour:ortak", browseId: "eşitleme"))
        XCTAssertNotNil(services.endpoint(for: "bonjour:ortak"), "diğer tarama hâlâ görüyor")
        XCTAssertFalse(services.lost("bonjour:ortak", browseId: "eşitleme"), "ikinci kez bildirilmez")
        _ = services.found("bonjour:ortak", endpoint: "uç", browseId: "eşitleme")
        services.forget(browseId: "eşleştirme")
        XCTAssertNotNil(services.endpoint(for: "bonjour:ortak"))
        XCTAssertNil(services.endpoint(for: "bonjour:yalnız"))
        XCTAssertEqual(services.count, 1)
        services.removeAll()
        XCTAssertEqual(services.count, 0)
    }

    /// Gelen bağlantı (inceleme bulgusu G8): tek bir adres en çok dört yuva tutar, beşinci bağlantı hemen kapanır; isteğini
    /// ilk çerçeve süresinde göndermeyen bağlantı kapanır ve yuvası boşalır; büyük çerçeve olduğu gibi taşınır (gövde
    /// parçaları tek tampona eklenir, her parçada kopyalanmaz).
    func testİlkÇerçeveSüresiAdresBaşınaYuvaVeBüyükÇerçeve() throws {
        let tag = String(UUID().uuidString.prefix(8)).lowercased()
        let server = PeerNetwork()
        let client = PeerNetwork()
        defer {
            server.stop {}
            client.stop {}
        }
        server.firstFrameWait = 1
        server.onRequest = { id, body in server.reply(id: id, body: #"{"boy":"# + String(body.utf8.count) + "}") }
        let ready = expectation(description: "dinleme hazır")
        server.serve(PeerNetwork.Advertisement(instanceName: "test-\(tag)", txt: ["v": "1", "t0": tag])) { error in
            XCTAssertNil(error)
            ready.fulfill()
        }
        wait(for: [ready], timeout: 10)
        let port = try XCTUnwrap(server.listenerPort.flatMap(NWEndpoint.Port.init(rawValue:)))

        /// Karşı taraf kapatınca dolar; kapanana kadar geçen süre ölçülür.
        func idle(_ label: String) -> (connection: NWConnection, closed: XCTestExpectation, elapsed: () -> TimeInterval) {
            let connection = NWConnection(host: "127.0.0.1", port: port, using: .tcp)
            let closed = expectation(description: label)
            let lock = NSLock()
            var elapsed: TimeInterval = 0
            let started = Date()
            func receive() {
                connection.receive(minimumIncompleteLength: 1, maximumLength: 1024) { _, _, isComplete, error in
                    if isComplete || error != nil {
                        lock.withLock { elapsed = Date().timeIntervalSince(started) }
                        closed.fulfill()
                    } else {
                        receive()
                    }
                }
            }
            connection.start(queue: .global())
            receive()
            return (connection, closed, { lock.withLock { elapsed } })
        }

        let four = (0..<4).map { idle("boşta \($0)") }
        Thread.sleep(forTimeInterval: 0.3)
        let fifth = idle("beşinci")
        wait(for: [fifth.closed], timeout: 5)
        XCTAssertLessThan(fifth.elapsed(), 0.8, "beşinci bağlantı hemen kapanmalı")
        wait(for: four.map(\.closed), timeout: 5)
        for each in four {
            XCTAssertGreaterThanOrEqual(each.elapsed(), 0.8, "isteğini göndermeyen bağlantı ilk çerçeve süresi dolunca kapanmalı")
            each.connection.cancel()
        }
        fifth.connection.cancel()

        // Yuvalar boşaldı: 8 MB'lık istek olduğu gibi gider
        let big = #"{"x":""# + String(repeating: "a", count: 8 * 1024 * 1024) + #""}"#
        let replied = expectation(description: "büyük çerçevenin cevabı")
        let started = Date()
        client.exchange(address: "127.0.0.1:\(port.rawValue)", body: big) { result in
            XCTAssertEqual(try? result.get(), #"{"boy":"# + String(big.utf8.count) + "}")
            replied.fulfill()
        }
        wait(for: [replied], timeout: 30)
        XCTAssertLessThan(Date().timeIntervalSince(started), 10)
    }

    /// Gerçek Bonjour üzerinden: biri ilan verir, diğeri bulup zarf alışverişi yapar. İlan verenin kendi taraması
    /// kendi ilanını bildirmemeli (keşif etiketleri iki yönde aynıdır, kendini eş sanardı).
    func testİlanTaramaVeAlışveriş_kendiİlanıBildirilmemeli() throws {
        let tag = String(UUID().uuidString.prefix(8)).lowercased()
        let server = PeerNetwork()
        let client = PeerNetwork()
        let lock = NSLock()
        var address: String?
        var selfReported = false
        defer {
            server.stop {}
            client.stop {}
        }

        server.onRequest = { id, body in
            server.reply(id: id, body: #"{"envelope":{"yanit":"# + body + #"},"failed":false}"#)
        }
        server.onFound = { _, _, txt in
            if txt["t0"] == tag { lock.withLock { selfReported = true } }
        }
        let ready = expectation(description: "dinleme hazır")
        server.serve(PeerNetwork.Advertisement(instanceName: "test-\(tag)", txt: ["v": "1", "t0": tag])) { error in
            XCTAssertNil(error)
            ready.fulfill()
        }
        wait(for: [ready], timeout: 10)
        server.browse(id: "kendi")

        let found = expectation(description: "ilan bulundu")
        client.onFound = { _, candidate, txt in
            guard txt["t0"] == tag else { return }
            let first = lock.withLock { () -> Bool in
                defer { address = address ?? candidate }
                return address == nil
            }
            if first { found.fulfill() }
        }
        client.browse(id: "tarama")
        wait(for: [found], timeout: 20)

        let replied = expectation(description: "cevap geldi")
        let target = try XCTUnwrap(lock.withLock { address })
        client.exchange(address: target, body: #"{"merhaba":1}"#) { result in
            XCTAssertEqual(try? result.get(), #"{"envelope":{"yanit":{"merhaba":1}},"failed":false}"#)
            replied.fulfill()
        }
        wait(for: [replied], timeout: 20)
        XCTAssertFalse(lock.withLock { selfReported })
    }

    /// İlanı geri çekilen cihaz (iPhone uygulaması arka plana geçti) taramada "kayboldu" diye bildirilmeli; onun adına
    /// bağlanma denemesi ad çözülmeyi 3 dakika beklememeli, kısa sürede düşmeli (mektup iCloud'dan gider).
    func testİlanGeriÇekilinceKaybolduBildirilmeli_veOnaBağlanmaKısaSüredeDüşmeli() throws {
        let tag = String(UUID().uuidString.prefix(8)).lowercased()
        let server = PeerNetwork()
        let client = PeerNetwork()
        let lock = NSLock()
        var address: String?
        defer {
            server.stop {}
            client.stop {}
        }

        server.onRequest = { id, _ in server.reply(id: id, body: "{}") }
        let ready = expectation(description: "dinleme hazır")
        server.serve(PeerNetwork.Advertisement(instanceName: "test-\(tag)", txt: ["v": "1", "t0": tag])) { error in
            XCTAssertNil(error)
            ready.fulfill()
        }
        wait(for: [ready], timeout: 10)

        let found = expectation(description: "ilan bulundu")
        let lost = expectation(description: "ilan kayboldu")
        client.onFound = { _, candidate, txt in
            guard txt["t0"] == tag else { return }
            let first = lock.withLock { () -> Bool in
                defer { address = address ?? candidate }
                return address == nil
            }
            if first { found.fulfill() }
        }
        client.onLost = { _, candidate in
            if lock.withLock({ candidate == address }) { lost.fulfill() }
        }
        client.browse(id: "tarama")
        wait(for: [found], timeout: 20)
        let target = try XCTUnwrap(lock.withLock { address })
        XCTAssertTrue(client.knows(target))

        server.stop {}
        wait(for: [lost], timeout: 20)
        // Kaybolan servis unutulur (inceleme bulgusu G8): adlar birikmez
        XCTAssertFalse(client.knows(target))

        let failed = expectation(description: "bağlanılamadı")
        let started = Date()
        client.exchange(address: target, body: "{}") { result in
            if case .failure = result { failed.fulfill() }
        }
        wait(for: [failed], timeout: PeerNetwork.connectTimeout + 10)
        XCTAssertLessThan(Date().timeIntervalSince(started), PeerNetwork.connectTimeout + 10)
    }

    /// Uykudan uyanınca (inceleme bulgusu S3) dinleyici ilanıyla yeniden kurulur, tarama ağdaki eşleri yeniden bildirir;
    /// yeni adresle alışveriş çalışır.
    func testUyanınca_dinleyiciVeTaramaYenidenKurulmalı_eşlerYenidenBildirilmeli() throws {
        let tag = String(UUID().uuidString.prefix(8)).lowercased()
        let server = PeerNetwork()
        let client = PeerNetwork()
        let lock = NSLock()
        var addresses: [String] = []
        defer {
            server.stop {}
            client.stop {}
        }

        server.onRequest = { id, _ in server.reply(id: id, body: "{}") }
        let ready = expectation(description: "dinleme hazır")
        server.serve(PeerNetwork.Advertisement(instanceName: "uyan-\(tag)", txt: ["v": "1", "t0": tag])) { error in
            XCTAssertNil(error)
            ready.fulfill()
        }
        wait(for: [ready], timeout: 10)

        let found = expectation(description: "ilan bulundu")
        let refound = expectation(description: "uyanınca yeniden bulundu")
        client.onFound = { _, candidate, txt in
            guard txt["t0"] == tag else { return }
            let count = lock.withLock { () -> Int in
                addresses.append(candidate)
                return addresses.count
            }
            if count == 1 { found.fulfill() }
            if count == 2 { refound.fulfill() }
        }
        client.browse(id: "tarama")
        wait(for: [found], timeout: 20)

        server.refresh()
        client.refresh()
        wait(for: [refound], timeout: 20)

        let replied = expectation(description: "cevap geldi")
        let target = try XCTUnwrap(lock.withLock { addresses.last })
        client.exchange(address: target, body: "{}") { result in
            if case .success = result { replied.fulfill() }
        }
        wait(for: [replied], timeout: 20)
        XCTAssertNotNil(server.listenerPort)
    }

    func testGeçersizAdresHataVermeli() {
        let network = PeerNetwork()
        let failed = expectation(description: "hata")
        network.exchange(address: "adres-değil", body: "{}") { result in
            if case .failure = result { failed.fulfill() }
        }
        wait(for: [failed], timeout: 5)
    }

    /// Ayarlar › İzinler: tarama izinliyse (bu süreç terminalin iznini kullanır) yerel ağ izni var diye bildirilmeli.
    func testTaramaİzinliyseYerelAğİzniBildirilmeli() {
        let network = PeerNetwork()
        defer { network.stop {} }
        let granted = expectation(description: "izin var")
        network.onAccess = { access in
            if access == .granted { granted.fulfill() }
        }
        network.browse(id: "izin")
        wait(for: [granted], timeout: 10)
        let known = expectation(description: "durum soruldu")
        network.currentAccess { access in
            XCTAssertEqual(access, .granted)
            known.fulfill()
        }
        wait(for: [known], timeout: 5)
    }

    /// İlan verilince bağlantı izni de yoklanır (ağ geçidine paket göndermeyen UDP yolu): izinliyken izni bozmamalı.
    func testBağlantıYoklamasıİzinliyseİzinVarKalmalı() {
        let network = PeerNetwork()
        defer { network.stop {} }
        let granted = expectation(description: "izin var")
        var reports: [PeerNetwork.Access] = []
        let lock = NSLock()
        network.onAccess = { access in
            lock.withLock { reports.append(access) }
            if access == .granted { granted.fulfill() }
        }
        let tag = String(UUID().uuidString.prefix(8)).lowercased()
        network.serve(PeerNetwork.Advertisement(instanceName: "yokla-\(tag)", txt: ["v": "1"])) { XCTAssertNil($0) }
        network.browse(id: "yokla")
        wait(for: [granted], timeout: 10)
        // Yoklama bitsin (en çok bağlantı süresi)
        let settled = expectation(description: "yoklama bitti")
        DispatchQueue.global().asyncAfter(deadline: .now() + 2) { settled.fulfill() }
        wait(for: [settled], timeout: 5)
        let known = expectation(description: "durum soruldu")
        network.currentAccess { access in
            XCTAssertEqual(access, .granted)
            known.fulfill()
        }
        wait(for: [known], timeout: 5)
        XCTAssertEqual(lock.withLock { reports }, [.granted])
    }

    /// Bağlantı yoklaması alt ağda ağ geçidi (izinden muaf) ve bu cihaz olmayan bir adrese yapılır.
    func testYoklamaAdresiAğGeçidiVeCihazDışındanSeçilmeli() {
        let ip = { (a: UInt32, b: UInt32, c: UInt32, d: UInt32) in a << 24 | b << 16 | c << 8 | d }
        let mask24 = ip(255, 255, 255, 0)
        XCTAssertEqual(PeerNetwork.probeCandidate(address: ip(192, 168, 1, 23), netmask: mask24, gateway: ip(192, 168, 1, 1)), ip(192, 168, 1, 2))
        XCTAssertEqual(PeerNetwork.probeCandidate(address: ip(192, 168, 1, 2), netmask: mask24, gateway: ip(192, 168, 1, 1)), ip(192, 168, 1, 3))
        XCTAssertEqual(PeerNetwork.probeCandidate(address: ip(10, 0, 0, 7), netmask: mask24, gateway: nil), ip(10, 0, 0, 1))
        // /30: iki cihaz adresi var, ikisi de dolu; yayın adresi seçilmez
        XCTAssertNil(PeerNetwork.probeCandidate(address: ip(10, 0, 0, 2), netmask: ip(255, 255, 255, 252), gateway: ip(10, 0, 0, 1)))
        XCTAssertNil(PeerNetwork.probeCandidate(address: ip(10, 0, 0, 2), netmask: ip(255, 255, 255, 255), gateway: nil))
    }

    /// İzin yokken tarayıcı Network.framework'ün DNS hatasıyla (PolicyDenied) beklemeye geçer; diğer hatalar izin sayılmaz.
    func testPolicyDeniedİzinYokSayılmalı() {
        XCTAssertTrue(PeerNetwork.isPolicyDenied(.dns(DNSServiceErrorType(kDNSServiceErr_PolicyDenied))))
        XCTAssertFalse(PeerNetwork.isPolicyDenied(.dns(DNSServiceErrorType(kDNSServiceErr_NoSuchName))))
        XCTAssertFalse(PeerNetwork.isPolicyDenied(.posix(.ENETDOWN)))
    }
}
