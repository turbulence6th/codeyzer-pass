@testable import CodeyzerKasa
import Foundation
import XCTest

/// Google Drive kutusundaki mektupların gelen kutusuna alınması (inceleme bulgusu O5): dörder dörder aynı anda indirilir, her
/// grup gelen kutusuna eklenir ve kutuda duranlar Drive'da "alındı" diye işaretlenir (POSTA_VE_BULUT.md 3.12 › Alındı işareti).
/// Drive bellekte, gelen kutusu geçici klasörde.
final class DriveKutusuTests: XCTestCase {
    private var directory: URL!
    private var inbox: InboxFile!

    override func setUpWithError() throws {
        directory = FileManager.default.temporaryDirectory.appendingPathComponent("drive-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        inbox = InboxFile(directory: directory)
    }

    override func tearDownWithError() throws {
        try? FileManager.default.removeItem(at: directory)
    }

    /// Bellekteki Drive kutusu: aynı anda süren indirme sayısını ve her indirme başlarken gelen kutusundakileri ölçer.
    private final class Bellek: DriveLetterFiles, @unchecked Sendable {
        private let lock = NSLock()
        private var files: [DriveLetterFile] = []
        private var contents: [String: Data] = [:]
        private var running = 0
        private(set) var mostAtOnce = 0
        private(set) var deleted: [String] = []
        private(set) var downloaded: [String] = []
        /// İndirmesi ağ hatası veren dosyalar.
        var broken: Set<String> = []
        /// İndirme başlarken gelen kutusunda kaç mektup vardı.
        private(set) var inboxAtStart: [String: Int] = [:]
        var observe: () -> Int = { 0 }
        var listFails = false
        /// Silinemeyen dosyalar.
        var undeletable: Set<String> = []
        /// İşaretlenen dosyalar (sırasız).
        private(set) var held: [String] = []
        /// İşaretlenemeyen dosyalar ve hataları (kalıcı ret: DriveRejected, ağ: URLError).
        var unholdable: [String: Error] = [:]

        var remaining: [String] { lock.withLock { files.map(\.fileId) } }

        func add(_ file: DriveLetterFile, _ data: Data) {
            lock.withLock {
                files.append(file)
                contents[file.fileId] = data
            }
        }

        func list() async throws -> [DriveLetterFile] {
            if listFails { throw URLError(.notConnectedToInternet) }
            return lock.withLock { files }
        }

        func download(_ fileId: String) async throws -> Data {
            let inInbox = observe()
            lock.withLock {
                running += 1
                mostAtOnce = max(mostAtOnce, running)
                inboxAtStart[fileId] = inInbox
                downloaded.append(fileId)
            }
            try await Task.sleep(nanoseconds: 20_000_000)
            return try lock.withLock {
                running -= 1
                if broken.contains(fileId) { throw URLError(.networkConnectionLost) }
                return contents[fileId] ?? Data()
            }
        }

        func delete(_ fileId: String) async throws {
            try lock.withLock {
                if undeletable.contains(fileId) { throw URLError(.timedOut) }
                deleted.append(fileId)
                files.removeAll { $0.fileId == fileId }
            }
        }

        func hold(_ fileId: String) async throws {
            try lock.withLock {
                if let error = unholdable[fileId] { throw error }
                held.append(fileId)
                files = files.map { $0.fileId == fileId ? DriveLetterFile(fileId: $0.fileId, letterId: $0.letterId, from: $0.from, size: $0.size, held: true) : $0 }
            }
        }

        /// İşaretsiz bekleyen dosyalar.
        var waiting: [String] { lock.withLock { files.filter { !$0.held }.map(\.fileId) } }
    }

    private func drive(_ letters: [(epk: String, from: String)], ciphertext: String = "c") -> Bellek {
        let drive = Bellek()
        for letter in letters {
            let envelope: [String: Any] = ["v": 1, "epk": letter.epk, "sid": "s", "ct": ciphertext]
            let data = try! JSONSerialization.data(withJSONObject: envelope)
            drive.add(DriveLetterFile(fileId: "dosya-\(letter.epk)", letterId: letter.epk, from: letter.from, size: data.count), data)
        }
        drive.observe = { [inbox] in inbox!.ids().count }
        return drive
    }

    private func append(_ envelopes: [[String: Any]], _ from: String) -> (added: Int, stored: Set<String>) {
        inbox.append(envelopes, from: from)
    }

    func testMektuplarDörderDörderİndirilipGeldikçeKutuyaEklenmeliDrivedaİşaretlenmeli() async throws {
        let letters = (0..<9).map { (epk: "m\($0)", from: $0 < 5 ? "mac" : "android") }
        let drive = drive(letters)
        let outcome = try await DriveInboxPull.run(drive, append: append)
        XCTAssertEqual(outcome.added, 9)
        XCTAssertTrue(outcome.complete)
        XCTAssertEqual(Set(inbox.ids()), Set(letters.map(\.epk)))
        // Silinmez, işaretlenir: gönderen gelen kutusunda beklediğini görür; kasa açılınca uygulama siler
        XCTAssertEqual(drive.deleted, [])
        XCTAssertEqual(Set(drive.held), Set(letters.map { "dosya-\($0.epk)" }))
        XCTAssertEqual(drive.waiting, [])
        // Aynı anda dört indirme; her grup bir sonraki başlamadan kutuda (uzantı kapanırsa indirilenler boşa gitmez)
        XCTAssertEqual(drive.mostAtOnce, DriveInboxPull.parallel)
        XCTAssertEqual(DriveInboxPull.parallel, 4)
        XCTAssertEqual(drive.inboxAtStart["dosya-m0"], 0)
        XCTAssertEqual(drive.inboxAtStart["dosya-m4"], 4)
        XCTAssertEqual(drive.inboxAtStart["dosya-m8"], 8)
        // Gönderen mektubun kendi özelliğinden
        let raw = try XCTUnwrap(try inbox.file.read())
        let entries = try XCTUnwrap((try JSONSerialization.jsonObject(with: Data(raw.utf8)) as? [String: Any])?["letters"] as? [[String: Any]])
        let senders = Dictionary(uniqueKeysWithValues: entries.map { (($0["envelope"] as? [String: Any])?["epk"] as? String ?? "", $0["from"] as? String) })
        XCTAssertEqual(senders["m0"], "mac")
        XCTAssertEqual(senders["m8"], "android")
    }

    func testİndirmesiBozulanMektupDrivedaKalmalıDiğerleriKutudaOlmalı() async throws {
        let drive = drive((0..<6).map { (epk: "m\($0)", from: "mac") })
        drive.broken = ["dosya-m4"]
        let outcome = try await DriveInboxPull.run(drive, append: append)
        XCTAssertEqual(outcome.added, 5)
        // Eksik kaldı: bir sonraki bakışta yeniden denenir
        XCTAssertFalse(outcome.complete)
        XCTAssertEqual(Set(inbox.ids()), ["m0", "m1", "m2", "m3", "m5"])
        XCTAssertEqual(drive.waiting, ["dosya-m4"])
    }

    func testOkunamayanDosyaSilinmeliKutuyaGirmemeli() async throws {
        let drive = drive([(epk: "m0", from: "mac")])
        drive.add(DriveLetterFile(fileId: "bozuk", letterId: "m1", from: "mac"), Data("{bozuk".utf8))
        // Geçici anahtarı olmayan zarf kutuya hiç giremez (kimliği yok)
        drive.add(DriveLetterFile(fileId: "epksiz", letterId: "m2", from: "mac"), Data(#"{"v":1,"ct":"c"}"#.utf8))
        let outcome = try await DriveInboxPull.run(drive, append: append)
        XCTAssertEqual(outcome.added, 1)
        XCTAssertTrue(outcome.complete)
        XCTAssertEqual(inbox.ids(), ["m0"])
        // Her bakışta yeniden indirilmesin
        XCTAssertEqual(Set(drive.deleted), ["bozuk", "epksiz"])
        XCTAssertEqual(drive.held, ["dosya-m0"])
    }

    func testKutudaDurmayanMektupDrivedaİşaretlenmemeli() async throws {
        let drive = drive([(epk: "m0", from: "mac"), (epk: "m1", from: "mac")])
        // Gelen kutusu yazılamadı ya da mektup sınırdan düştü: gönderen ulaşmadığını buluttan öğrenir
        let outcome = try await DriveInboxPull.run(drive) { envelopes, _ in (envelopes.count, ["m1"]) }
        XCTAssertEqual(outcome.added, 2)
        XCTAssertEqual(drive.held, ["dosya-m1"])
        XCTAssertEqual(drive.waiting, ["dosya-m0"])
    }

    func testYalnızKalıcıOlarakİşaretlenemeyenMektupSilinmeli_geçiciHatadaKutudaKalmalı() async throws {
        let drive = drive([(epk: "m0", from: "mac"), (epk: "m1", from: "mac"), (epk: "m2", from: "mac"), (epk: "m3", from: "mac")])
        drive.unholdable = ["dosya-m0": DriveRejected(status: 400), "dosya-m1": URLError(.networkConnectionLost), "dosya-m3": DriveRejected(status: 400)]
        drive.undeletable = ["dosya-m3"]
        let outcome = try await DriveInboxPull.run(drive, append: append)
        XCTAssertEqual(outcome.added, 4)
        // m0 kalıcı olarak reddedildi: önceki sürümdeki gibi silindi. m1 ağ hatası: silinmez, işaretsiz kalır; m3 silinemedi. İkisi
        // de bir sonraki bakışta yeniden denenir (27 Aralık 2026 incelemesi, bulgu D)
        XCTAssertFalse(outcome.complete)
        XCTAssertEqual(drive.deleted, ["dosya-m0"])
        XCTAssertEqual(drive.held, ["dosya-m2"])
        XCTAssertEqual(drive.waiting, ["dosya-m1", "dosya-m3"])
    }

    func testİşaretliMektupGelenKutusundaysaİndirilmemeli_değilseYenidenAlınmalı() async throws {
        let drive = drive([(epk: "m0", from: "mac"), (epk: "m1", from: "mac")])
        _ = try await DriveInboxPull.run(drive, inbox: Set(inbox.ids()), append: append)
        XCTAssertEqual(drive.downloaded.count, 2)
        // Sonraki bakış: ikisi de gelen kutusunda
        _ = try await DriveInboxPull.run(drive, inbox: Set(inbox.ids()), append: append)
        XCTAssertEqual(drive.downloaded.count, 2)
        // Gelen kutusu kayboldu (ya da hesaba giren biri işaretledi): yeniden alınır, bir daha işaretlenmez
        let heldBefore = drive.held.count
        let outcome = try await DriveInboxPull.run(drive, inbox: ["m0"], append: { envelopes, _ in (envelopes.count, Set(envelopes.compactMap { $0["epk"] as? String })) })
        XCTAssertEqual(outcome.added, 1)
        XCTAssertEqual(drive.downloaded.suffix(1), ["dosya-m1"])
        XCTAssertEqual(drive.held.count, heldBefore)
    }

    func testMektubunKimliğiZarfınGeçiciAnahtarıdır() async throws {
        // Dosyanın kimlik özelliği zarfınkinden farklı olsa da kutuda duran zarf Drive'dan silinir (yoksa her bakışta
        // yeniden indirilirdi)
        let drive = Bellek()
        drive.add(DriveLetterFile(fileId: "dosya", letterId: "baska", from: "mac"), try JSONSerialization.data(withJSONObject: ["v": 1, "epk": "m0"]))
        let outcome = try await DriveInboxPull.run(drive, append: append)
        XCTAssertEqual(outcome.added, 1)
        XCTAssertEqual(inbox.ids(), ["m0"])
        XCTAssertEqual(drive.held, ["dosya"])
    }

    func testÖzellikleriEksikDosyayaDokunulmamalı() async throws {
        let drive = drive([(epk: "m0", from: "mac")])
        drive.add(DriveLetterFile(fileId: "kimliksiz", letterId: nil, from: "mac"), Data("{}".utf8))
        drive.add(DriveLetterFile(fileId: "gondericisiz", letterId: "m9", from: nil), Data("{}".utf8))
        let outcome = try await DriveInboxPull.run(drive, append: append)
        XCTAssertEqual(outcome.added, 1)
        XCTAssertEqual(drive.downloaded, ["dosya-m0"])
        XCTAssertEqual(Set(drive.waiting), ["kimliksiz", "gondericisiz"])
    }

    func testListeAlınamazsaHataÇıkmalı() async {
        let drive = drive([(epk: "m0", from: "mac")])
        drive.listFails = true
        do {
            _ = try await DriveInboxPull.run(drive, append: append)
            XCTFail("Hata bekleniyordu")
        } catch {
            XCTAssertEqual((error as? URLError)?.code, .notConnectedToInternet)
        }
        XCTAssertEqual(inbox.ids(), [])
    }
}

/// iCloud ve Drive'ın ortak kutuya alması: iCloud'da bütün mektuplar tek seferde iner, kayıt adları buluttaki kimliktir.
extension DriveKutusuTests {
    /// Açılamayacak kadar büyük mektup indirilmeden silinmeli (inceleme bulgusu H7): uzantının belleği aşılmasın.
    func testÇokBüyükMektupİndirilmedenSilinmeli() async throws {
        let drive = drive([(epk: "a", from: "mac")])
        drive.add(DriveLetterFile(fileId: "dev", letterId: "dev", from: "mac", size: CloudFetchLimit.letterBytes + 1), Data())
        let outcome = try await DriveInboxPull.run(drive, append: append)
        XCTAssertEqual(outcome.added, 1)
        XCTAssertTrue(outcome.complete)
        XCTAssertFalse(drive.downloaded.contains("dev"))
        XCTAssertEqual(drive.deleted, ["dev"])
        XCTAssertEqual(inbox.ids(), ["a"])
    }

    /// Gelen kutusu dolunca gerisi indirilmemeli, Drive'da kalmalı (kasa açılınca uygulama alır); hata sayılmamalı.
    func testGelenKutusuDolunca_gerisiİndirilmemeliDrivedaKalmalı() async throws {
        _ = inbox.append((0..<(InboxFile.limit - 2)).map { ["v": 1, "epk": "eski\($0)", "sid": "s", "ct": "c"] }, from: "sahte")
        let drive = drive((0..<12).map { (epk: "m\($0)", from: "mac") })
        let outcome = try await DriveInboxPull.run(drive, append: append)
        XCTAssertEqual(outcome.added, 2)
        XCTAssertTrue(outcome.complete)
        // İlk grup (dört mektup) indirildi: ikisi kutuya girdi, ikisi Drive'da kaldı; sonraki gruplar indirilmedi
        XCTAssertEqual(drive.downloaded.count, DriveInboxPull.parallel)
        XCTAssertEqual(Set(drive.held), ["dosya-m0", "dosya-m1"])
        XCTAssertEqual(drive.waiting.count, 10)
        XCTAssertEqual(inbox.ids().count, InboxFile.limit)
    }

    func testBakışınSınırı_sırayla_sayıVeToplamBoyut() {
        XCTAssertEqual(CloudFetchLimit.letters, 500)
        XCTAssertEqual(CloudFetchLimit.bytes, 16 * 1024 * 1024)
        XCTAssertEqual(CloudFetchLimit.select(Array(0..<600)) { _ in 1 }.count, 500)
        let mb = 1024 * 1024
        // 6 + 6 sığar, üçüncü 6 aşar; sırayı korumak için arkasındaki küçük de beklemede
        XCTAssertEqual(CloudFetchLimit.select([6 * mb, 6 * mb, 6 * mb, 1]) { $0 }, [6 * mb, 6 * mb])
        // İlk mektup boyutu ne olursa olsun alınır (tek mektubun sınırı ayrı)
        XCTAssertEqual(CloudFetchLimit.select([17 * mb, 1]) { $0 }, [17 * mb])
        XCTAssertEqual(CloudFetchLimit.select([Int]()) { $0 }, [])
    }
}

final class MektupGirisiTests: XCTestCase {
    func testKutudaDuranlarİşaretlenmeliOkunamayanlarSilinmeliDuramayanKalmalı() {
        var calls: [(count: Int, from: String)] = []
        let items: [(key: String, data: Data, from: String)] = [
            ("k1", Data(#"{"epk":"m1"}"#.utf8), "mac"),
            ("k2", Data(#"{"epk":"m2"}"#.utf8), "android"),
            ("k3", Data(#"{"epk":"m3"}"#.utf8), "mac"),
            ("bozuk", Data("zarf değil".utf8), "mac"),
            ("dizi", Data("[1]".utf8), "mac"),
        ]
        let taken = LetterIntake.take(items) { envelopes, from in
            calls.append((envelopes.count, from))
            // m3 sınırdan düştü: kutuda durmuyor
            return (envelopes.count, Set(envelopes.compactMap { $0["epk"] as? String }).subtracting(["m3"]))
        }
        XCTAssertEqual(taken.added, 3)
        XCTAssertEqual(Set(taken.unreadable), ["bozuk", "dizi"])
        XCTAssertEqual(Set(taken.stored), ["k1", "k2"])
        // m3 gelen kutusu dolu olduğu için bulutta kaldı
        XCTAssertEqual(taken.kept, 1)
        // Gönderen başına bir ekleme, ilk görülme sırasıyla
        XCTAssertEqual(calls.map(\.from), ["mac", "android"])
        XCTAssertEqual(calls.map(\.count), [2, 1])
    }

    func testBoşGirişteEklemeYapılmamalı() {
        var called = false
        let taken = LetterIntake.take([]) { _, _ in called = true; return (0, []) }
        XCTAssertEqual(taken.added, 0)
        XCTAssertEqual(taken.unreadable, [])
        XCTAssertEqual(taken.stored, [])
        XCTAssertFalse(called)
    }
}

/// Alındı işaretinin ortak örneği (test-verileri/posta/alindi.json; uygulamada alindiIsareti.test.ts, Android'de DriveLettersTest.kt).
final class AlindiIsaretiTests: XCTestCase {
    private struct Örnek: Decodable {
        struct Dosya: Decodable {
            let id: String
            let appProperties: [String: String]
        }

        struct Alıcı: Decodable {
            let gelenKutusu: [String]
            let indirilecek: [String]
            let isaretliIndirilecek: [String]
            let atlanacak: [String]
        }

        struct İşaretlenemeyince: Decodable {
            let silinir: [Int]
            let kalir: [Int]
        }

        let kutu: [Dosya]
        let alici: Alıcı
        let isaretlenemeyince: İşaretlenemeyince
    }

    private func örnek() throws -> Örnek {
        let dosya = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
            .appendingPathComponent("test-verileri/posta/alindi.json")
        return try JSONDecoder().decode(Örnek.self, from: Data(contentsOf: dosya))
    }

    func testAlıcıİşaretliMektuplardanGelenKutusundaDuranlarıİndirmemeli() throws {
        let örnek = try örnek()
        let files = örnek.kutu.compactMap { DriveLetterFile(fileId: $0.id, properties: $0.appProperties, size: nil) }
        let plan = DriveInboxPull.plan(files, inbox: Set(örnek.alici.gelenKutusu))
        XCTAssertEqual(plan.download.map(\.fileId), örnek.alici.indirilecek)
        XCTAssertEqual(plan.download.filter(\.held).map(\.fileId), örnek.alici.isaretliIndirilecek)
        XCTAssertEqual(plan.skip.map(\.fileId), örnek.alici.atlanacak)
    }

    func testYalnızKalıcıRetSilmeli_geçiciHatadaMektupKutudaKalmalı() throws {
        let örnek = try örnek()
        for status in örnek.isaretlenemeyince.silinir { XCTAssertTrue(DriveInboxPull.holdRefusedForGood(status), "\(status)") }
        for status in örnek.isaretlenemeyince.kalir { XCTAssertFalse(DriveInboxPull.holdRefusedForGood(status == 0 ? nil : status), "\(status)") }
    }
}
