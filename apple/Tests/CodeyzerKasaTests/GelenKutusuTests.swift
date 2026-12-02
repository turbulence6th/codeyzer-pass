@testable import CodeyzerKasa
import Foundation
import XCTest

/// Gelen kutusu dosyası: iPhone'da uygulama (JS, src/app/postOffice.ts), otomatik doldurma uzantısı (aynı ağ, iCloud ve
/// Drive'dan aynı anda), iCloud bildirimi ve arka plan yenilemesi aynı dosyaya yazar (inceleme bulgusu O3).
final class GelenKutusuTests: XCTestCase {
    private var directory: URL!

    override func setUpWithError() throws {
        directory = FileManager.default.temporaryDirectory.appendingPathComponent("gelen-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    }

    override func tearDownWithError() throws {
        try? FileManager.default.removeItem(at: directory)
    }

    private func letter(_ epk: String) -> [String: Any] {
        ["v": 1, "epk": epk, "sid": "s", "ct": "c"]
    }

    func testMektupUygulamanınBiçimindeEklenmeli_aynısıİkinciKezEklenmemeli() throws {
        let inbox = InboxFile(directory: directory)
        let first = inbox.append([letter("a"), letter("a"), letter("b")], from: "mac", at: Date(timeIntervalSince1970: 1_700_000_000))
        XCTAssertEqual(first.added, 2)
        XCTAssertEqual(first.stored, ["a", "b"])
        // Kutuda zaten olan da "duruyor" sayılır: buluttan silinebilir
        let second = inbox.append([letter("b"), letter("c")], from: "mac")
        XCTAssertEqual(second.added, 1)
        XCTAssertEqual(second.stored, ["b", "c"])
        XCTAssertEqual(inbox.ids(), ["a", "b", "c"])
        XCTAssertEqual(inbox.letters().count, 3)

        // { v: 1, letters: [{ envelope, from, receivedAt }] } (src/app/postOffice.ts)
        let raw = try XCTUnwrap(try inbox.file.read())
        let object = try XCTUnwrap(try JSONSerialization.jsonObject(with: Data(raw.utf8)) as? [String: Any])
        XCTAssertEqual(object["v"] as? Int, 1)
        let letters = try XCTUnwrap(object["letters"] as? [[String: Any]])
        XCTAssertEqual(letters[0]["from"] as? String, "mac")
        XCTAssertEqual(letters[0]["receivedAt"] as? Int, 1_700_000_000_000)
        XCTAssertEqual((letters[0]["envelope"] as? [String: Any])?["epk"] as? String, "a")
    }

    func testUygulamanınYazdığıKutuOkunmalı() throws {
        // JS'in JSON.stringify'ı: anahtar sırası farklı, "/" kaçışsız
        let js = #"{"v":1,"letters":[{"envelope":{"v":1,"epk":"e/1","sid":"s","ct":"c"},"from":"mac","receivedAt":1700000000000}]}"#
        try Data(js.utf8).write(to: directory.appendingPathComponent(InboxFile.key))
        let inbox = InboxFile(directory: directory)
        XCTAssertEqual(inbox.ids(), ["e/1"])
        XCTAssertEqual(inbox.append([letter("e/1"), letter("yeni")], from: "mac").added, 1)
        XCTAssertEqual(inbox.ids(), ["e/1", "yeni"])
    }

    func testOkunamayanKutuBoşSayılmalı_yeniMektupYazılmalı() throws {
        try Data("bozuk".utf8).write(to: directory.appendingPathComponent(InboxFile.key))
        let inbox = InboxFile(directory: directory)
        XCTAssertEqual(inbox.ids(), [])
        XCTAssertEqual(inbox.append([letter("a")], from: "mac").stored, ["a"])
    }

    /// Sahte zarflarla doldurulan kutu gerçek mektupları düşürmemeli (inceleme bulgusu H7): sığmayan bulutta kalır.
    func testKutuDoluykenYenisiAlınmamalı_eskisiDüşmemeli() {
        let inbox = InboxFile(directory: directory)
        XCTAssertEqual(inbox.append([letter("gercek")], from: "mac").added, 1)
        let result = inbox.append((0..<600).map { letter("m\($0)") }, from: "sahte")
        XCTAssertEqual(result.added, 499)
        let ids = inbox.ids()
        XCTAssertEqual(ids.count, 500)
        XCTAssertEqual(ids.first, "gercek")
        // Sığmayan kutuda durmuyor: buluttan silinmez
        XCTAssertTrue(result.stored.contains("m498"))
        XCTAssertFalse(result.stored.contains("m499"))
        // Dolu kutuya yenisi girmez; zaten olan durur sayılır
        let again = inbox.append([letter("yeni"), letter("gercek")], from: "mac")
        XCTAssertEqual(again.added, 0)
        XCTAssertEqual(again.stored, ["gercek"])
    }

    func testToplamBoyutSınırıAşılmamalı() {
        let inbox = InboxFile(directory: directory)
        let big = { (epk: String) -> [String: Any] in ["v": 1, "epk": epk, "sid": "s", "ct": String(repeating: "x", count: 6 * 1024 * 1024)] }
        let result = inbox.append([big("a"), big("b"), big("c"), letter("d")], from: "mac")
        // Sırayla: c 16 MB'ı aşar, sırayı korumak için d de bulutta kalır
        XCTAssertEqual(result.added, 2)
        XCTAssertEqual(result.stored, ["a", "b"])
        XCTAssertEqual(inbox.ids(), ["a", "b"])
    }

    func testAynıAndaYazanlarBirbirininMektubunuEzmemeli() {
        // Uzantı aynı ağdan, iCloud'dan ve Drive'dan aynı anda yazar; uygulamanın bildirim ve arka plan işi başka
        // süreçtedir. Her yazma dosyayı ayrı açar: kilit açık dosya başınadır, süreçler arasında da geçerlidir.
        let directory = self.directory!
        let workers = 8
        let perWorker = 25
        DispatchQueue.concurrentPerform(iterations: workers) { worker in
            for index in 0..<perWorker {
                let epk = "w\(worker)-\(index)"
                let result = InboxFile(directory: directory).append([["v": 1, "epk": epk, "sid": "s", "ct": "c"]], from: "mac")
                XCTAssertEqual(result.stored, [epk])
            }
        }
        XCTAssertEqual(Set(InboxFile(directory: directory).ids()).count, workers * perWorker)
    }

    func testKarşılaştırarakYazma_okunduğundanBeriDeğişenDosyayaYazılmamalı() throws {
        let file = LockedFile(url: directory.appendingPathComponent(InboxFile.key))
        XCTAssertTrue(try file.replace(with: "bir", expected: nil))
        XCTAssertFalse(try file.replace(with: "iki", expected: nil))
        XCTAssertFalse(try file.replace(with: "iki", expected: "başka"))
        XCTAssertEqual(try file.read(), "bir")
        XCTAssertTrue(try file.replace(with: "iki", expected: "bir"))
        XCTAssertEqual(try file.read(), "iki")
        // nil: silinir
        XCTAssertTrue(try file.replace(with: nil, expected: "iki"))
        XCTAssertNil(try file.read())
        XCTAssertTrue(try file.replace(with: nil, expected: nil))
    }

    func testKarşılaştırarakYazmaEklemeyleAynıKilidiBeklemeli() {
        // JS kutuyu okur, uzantı arada ekler: JS'in okuduğuyla yazması reddedilir, eklenen kalır
        let inbox = InboxFile(directory: directory)
        _ = inbox.append([letter("a")], from: "mac")
        let readByJs = try? inbox.file.read()
        _ = inbox.append([letter("b")], from: "mac")
        XCTAssertEqual(try inbox.file.replace(with: nil, expected: readByJs ?? nil), false)
        XCTAssertEqual(inbox.ids(), ["a", "b"])
    }
}
