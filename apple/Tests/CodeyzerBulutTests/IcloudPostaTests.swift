import CloudKit
import CodeyzerBulut
import XCTest

final class IcloudPostaTests: XCTestCase {
    /// Ayarlar › İzinler: iCloud'un kalıcı reddi koduyla taşınır. Depolama dolunca kayıt kayıt sonuçlanan gönderimde hata
    /// kaydın kendisinde ya da kısmi hatanın içinde gelir (gerçek Mac'te: "Error saving record … Quota exceeded").
    func testKotaVeHesapHatalarıTanınmalı_geçiciHatalarTanınmamalı() {
        let record = CKRecord.ID(recordName: "mektup")
        XCTAssertEqual(IcloudPosta.issue(of: CKError(.quotaExceeded)), "icloud-dolu")
        XCTAssertEqual(
            IcloudPosta.issue(of: CKError(.partialFailure, userInfo: [CKPartialErrorsByItemIDKey: [record: CKError(.quotaExceeded)]])),
            "icloud-dolu"
        )
        XCTAssertEqual(IcloudPosta.issue(of: CKError(.notAuthenticated)), "icloud-hesap")
        XCTAssertNil(IcloudPosta.issue(of: CKError(.networkFailure)))
        XCTAssertNil(IcloudPosta.issue(of: CKError(.partialFailure, userInfo: [CKPartialErrorsByItemIDKey: [record: CKError(.zoneNotFound)]])))
        XCTAssertNil(IcloudPosta.issue(of: URLError(.notConnectedToInternet)))
    }

    /// Silinen bölge (inceleme bulgusu S20): toplu işlemin hatası kısmi hatadır; kullanıcı Ayarlar'dan iCloud verisini
    /// silince kod `userDeletedZone`'dur. İkisi de tanınmazsa bölge unutulmuyor, o eşe gönderim uygulama yeniden başlayana
    /// kadar başarısız oluyordu.
    func testSilinenBölgeKısmiHatadaVeKullanıcıSilinceDeTanınmalı() {
        let record = CKRecord.ID(recordName: "mektup")
        let other = CKRecord.ID(recordName: "öteki")
        XCTAssertTrue(IcloudPosta.isMissingZone(CKError(.zoneNotFound)))
        XCTAssertTrue(IcloudPosta.isMissingZone(CKError(.userDeletedZone)))
        XCTAssertTrue(IcloudPosta.isMissingZone(CKError(.partialFailure, userInfo: [CKPartialErrorsByItemIDKey: [record: CKError(.zoneNotFound)]])))
        XCTAssertTrue(
            IcloudPosta.isMissingZone(
                CKError(.partialFailure, userInfo: [CKPartialErrorsByItemIDKey: [record: CKError(.userDeletedZone), other: CKError(.zoneNotFound)]])
            )
        )
        XCTAssertFalse(
            IcloudPosta.isMissingZone(
                CKError(.partialFailure, userInfo: [CKPartialErrorsByItemIDKey: [record: CKError(.zoneNotFound), other: CKError(.quotaExceeded)]])
            )
        )
        XCTAssertFalse(IcloudPosta.isMissingZone(CKError(.networkFailure)))
        XCTAssertFalse(IcloudPosta.isMissingZone(URLError(.notConnectedToInternet)))
    }

    /// Bir bakışın sınırı (inceleme bulgusu H7): uygulamanın gelen kutusuyla aynı, 500 mektup ve 16 MB.
    func testBakışınSınırı_sayıVeToplamBoyut_ilkMektupHerZaman() {
        let mb = 1024 * 1024
        XCTAssertTrue(IcloudPosta.fits(letters: 0, bytes: 0, adding: 20 * mb))
        XCTAssertTrue(IcloudPosta.fits(letters: 2, bytes: 12 * mb, adding: 4 * mb))
        XCTAssertFalse(IcloudPosta.fits(letters: 2, bytes: 12 * mb, adding: 4 * mb + 1))
        XCTAssertTrue(IcloudPosta.fits(letters: 499, bytes: 0, adding: 1))
        XCTAssertFalse(IcloudPosta.fits(letters: 500, bytes: 0, adding: 1))
    }

    /// İşaretleme (hold) yalnız kalıcı retle siler (27 Aralık 2026 incelemesi, bulgu D): production şeması alanı bilmiyorsa
    /// CloudKit "Invalid Arguments" der. Ağ, hesap, hız sınırı ve kayıt değişti hataları geçicidir: mektup işaretsiz kalır.
    func testİşaretlemeYalnızKalıcıRetteSilmeli() {
        let record = CKRecord.ID(recordName: "mektup")
        XCTAssertTrue(IcloudPosta.refusedForGood(CKError(.invalidArguments)))
        XCTAssertTrue(IcloudPosta.refusedForGood(CKError(.serverRejectedRequest)))
        XCTAssertTrue(IcloudPosta.refusedForGood(CKError(.partialFailure, userInfo: [CKPartialErrorsByItemIDKey: [record: CKError(.invalidArguments)]])))
        for code in [CKError.Code.networkFailure, .networkUnavailable, .serviceUnavailable, .requestRateLimited, .zoneBusy, .notAuthenticated, .serverRecordChanged, .unknownItem] {
            XCTAssertFalse(IcloudPosta.refusedForGood(CKError(code)), "\(code)")
        }
        XCTAssertFalse(IcloudPosta.refusedForGood(URLError(.notConnectedToInternet)))
    }

    /// Bakış önce kayıtların yalnız adını ve `durum`unu indirir (27 Aralık 2026 incelemesi, bulgu D): işaretli olup gelen kutusunda
    /// duranın zarfı hiç inmez; işaretli olup gelen kutusunda olmayan ve bekleyenler sırayla, bakışın sayı sınırına kadar istenir.
    func testBakışİşaretliVeGelenKutusundaOlanınZarfınıİstememeli() {
        let entries: [(name: String, held: Bool)] = [("m1", false), ("m2", true), ("m3", true), ("m4", false)]
        XCTAssertEqual(IcloudPosta.wanted(entries, skipping: ["m2", "m4"]), ["m1", "m3", "m4"])
        let many = (0..<(IcloudPosta.fetchLetters + 5)).map { (name: "m\($0)", held: false) }
        XCTAssertEqual(IcloudPosta.wanted(many, skipping: []), Array(many.prefix(IcloudPosta.fetchLetters).map(\.name)))
    }

    /// İndirilen zarflar istenen sırayla ve bakışın boyut sınırıyla alınır; bu arada silinen (gelmeyen) kayıt atlanır.
    func testİndirilenZarflarSırayla_sınırıAşanKutudaKalır() {
        let mb = 1024 * 1024
        let letter = { (id: String, size: Int) in IcloudPosta.Letter(id: id, envelope: String(repeating: "x", count: size), from: "mac") }
        let downloaded = ["m3": letter("m3", 10 * mb), "m1": letter("m1", 4 * mb), "m4": letter("m4", 4 * mb)]
        XCTAssertEqual(IcloudPosta.take(["m1", "m2", "m3", "m4"], downloaded: downloaded).map(\.id), ["m1", "m3"])
    }
}

/// Alındı işaretinin iCloud kısmı (test-verileri/posta/alindi.json; POSTA_VE_BULUT.md 3.12 › Alındı işareti).
final class IcloudAlindiTests: XCTestCase {
    private struct Örnek: Decodable {
        struct Icloud: Decodable {
            let kayitTuru: String
            let alan: String
            let deger: String
        }

        struct Kayıt: Decodable {
            let ad: String
            let durum: String?
        }

        struct Beklenen: Decodable {
            let bekliyor: [String]
            let gelenKutusunda: [String]
        }

        struct Gönderen: Decodable {
            let sorulan: [String]
        }

        let icloud: Icloud
        let icloudKayitlari: [Kayıt]
        let icloudBeklenen: Beklenen
        let gonderen: Gönderen
    }

    private func örnek() throws -> Örnek {
        let dosya = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
            .appendingPathComponent("test-verileri/posta/alindi.json")
        return try JSONDecoder().decode(Örnek.self, from: Data(contentsOf: dosya))
    }

    func testİşaretAynıKayıttaŞifreliAlan() throws {
        let örnek = try örnek()
        XCTAssertEqual(örnek.icloud.alan, IcloudPosta.stateField)
        XCTAssertEqual(örnek.icloud.deger, IcloudPosta.heldState)
        XCTAssertEqual(örnek.icloud.kayitTuru, "Mektup")
    }

    func testGönderenİşaretliKaydıGelenKutusunda_bilinmeyenDeğeriBekliyor_olmayanıAlınmışSaymalı() throws {
        let örnek = try örnek()
        let state = IcloudPosta.boxState(örnek.icloudKayitlari.map { ($0.ad, $0.durum) }, ids: örnek.gonderen.sorulan)
        XCTAssertEqual(state.waiting, örnek.icloudBeklenen.bekliyor)
        XCTAssertEqual(state.held, örnek.icloudBeklenen.gelenKutusunda)
    }
}
