import CodeyzerKopru
import XCTest

/// Mac otomatik doldurma uzantısının açılışı (inceleme bulgusu O6): öneriden gelen istekte liste alınmaz, sadece seçilen
/// hesabın parolası ya da kodu istenir; liste tek istekle gelir; öneriler her gösterimde değil, ancak eskiyse yeniden
/// yazdırılır. Mac uygulaması burada bellekte.
final class AutofillLoadTests: XCTestCase {
    /// Bellekteki Mac uygulaması: gelen istekleri sırayla yazar.
    private final class Uygulama: AutofillDesktop {
        var acik = true
        var hesaplar = [AutofillLoadTests.hesap("gh", "GitHub", eslesen: true), AutofillLoadTests.hesap("gm", "Gmail")]
        var parolalar = ["gh": ("deniz", "gh-parola")]
        var kodlar = ["gh": "123456"]
        /// Kasa bu istek sırasında kilitlenir (otomatik kilit, ekran kilidi).
        var kilitlenen: String?
        private(set) var istekler: [String] = []
        private(set) var sorulanKokenler: [String]?

        func status() throws -> (unlocked: Bool, deviceName: String) {
            istekler.append("durum")
            return (acik, "MacBook")
        }

        func accounts(sites: [String]) throws -> [AutofillAccount] {
            istekler.append("hesaplar")
            sorulanKokenler = sites
            return hesaplar
        }

        func credential(_ id: String) throws -> (user: String, password: String) {
            istekler.append("kimlik-bilgisi")
            if kilitlenen == "kimlik-bilgisi" { throw DesktopFailure.locked }
            guard let parola = parolalar[id] else { throw DesktopFailure.refused("Kayıt bulunamadı.") }
            return (user: parola.0, password: parola.1)
        }

        func code(_ id: String) throws -> String {
            istekler.append("dogrulama-kodu")
            guard let kod = kodlar[id] else { throw DesktopFailure.refused("Bu hesapta doğrulama kodu yok.") }
            return kod
        }

        func refreshStaleSuggestions() {
            istekler.append("oneriler-tazele")
        }
    }

    private static func hesap(_ id: String, _ title: String, eslesen: Bool = false) -> AutofillAccount {
        AutofillAccount(id: id, title: title, username: "deniz", host: nil, hasPassword: true, hasCode: true, matched: eslesen)
    }

    func testOneridenGelenIstekteListeAlinmazSadeceParolaIstenir() throws {
        let uygulama = Uygulama()
        let sonuc = try AutofillLoad.run(uygulama, code: false, sites: ["https://github.com"], pending: "gh")
        XCTAssertEqual(sonuc, .password(user: "deniz", password: "gh-parola"))
        // Öneri sistemde duruyor: yeniden yazdırmaya gerek yok
        XCTAssertEqual(uygulama.istekler, ["durum", "kimlik-bilgisi"])
    }

    func testKodOnerisindeSadeceKodIstenir() throws {
        let uygulama = Uygulama()
        XCTAssertEqual(try AutofillLoad.run(uygulama, code: true, sites: [], pending: "gh"), .code("123456"))
        XCTAssertEqual(uygulama.istekler, ["durum", "dogrulama-kodu"])
    }

    func testOnerininKaydiSilindiyseListeAcilir() throws {
        let uygulama = Uygulama()
        uygulama.parolalar = [:]
        let sonuc = try AutofillLoad.run(uygulama, code: false, sites: ["https://github.com"], pending: "gh")
        XCTAssertEqual(sonuc, .list(uygulama.hesaplar))
        XCTAssertEqual(uygulama.istekler, ["durum", "kimlik-bilgisi", "hesaplar", "oneriler-tazele"])
    }

    func testKodOnerisininHesabindaKodKalmadiysaListeAcilir() throws {
        let uygulama = Uygulama()
        uygulama.kodlar = [:]
        XCTAssertEqual(try AutofillLoad.run(uygulama, code: true, sites: [], pending: "gh"), .list(uygulama.hesaplar))
        XCTAssertEqual(uygulama.istekler, ["durum", "dogrulama-kodu", "hesaplar", "oneriler-tazele"])
    }

    func testKasaKilitliyseSadeceDurumSorulur() throws {
        let uygulama = Uygulama()
        uygulama.acik = false
        XCTAssertEqual(try AutofillLoad.run(uygulama, code: false, sites: ["https://github.com"], pending: "gh"), .locked(device: "MacBook"))
        XCTAssertEqual(uygulama.istekler, ["durum"])
    }

    func testParolaAlinirkenKasaKilitlenirseListeyeDusulmez() {
        let uygulama = Uygulama()
        uygulama.kilitlenen = "kimlik-bilgisi"
        XCTAssertThrowsError(try AutofillLoad.run(uygulama, code: false, sites: [], pending: "gh")) { hata in
            XCTAssertEqual(hata as? DesktopFailure, .locked)
        }
        XCTAssertEqual(uygulama.istekler, ["durum", "kimlik-bilgisi"])
    }

    func testListeTekIstekleGelirOnerilerAncakEskiyseYenilenir() throws {
        let uygulama = Uygulama()
        let sonuc = try AutofillLoad.run(uygulama, code: false, sites: ["https://github.com"], pending: nil)
        XCTAssertEqual(sonuc, .list(uygulama.hesaplar))
        // Site başına ayrı istek yok; yenilemeye uygulama karar verir (son yazma başarısızsa ya da eskiyse)
        XCTAssertEqual(uygulama.istekler, ["durum", "hesaplar", "oneriler-tazele"])
        XCTAssertEqual(uygulama.sorulanKokenler, ["https://github.com"])
    }

    func testKokenlerinBoslariVeTekrarlariAtilirEnCok16Gider() throws {
        let uygulama = Uygulama()
        let kokenler = ["", "https://a.com", "https://a.com"] + (0..<20).map { "https://s\($0).com" }
        _ = try AutofillLoad.run(uygulama, code: false, sites: kokenler, pending: nil)
        XCTAssertEqual(uygulama.sorulanKokenler, ["https://a.com"] + (0..<15).map { "https://s\($0).com" })
        XCTAssertEqual(AutofillLoad.maxSites, 16)
    }
}
