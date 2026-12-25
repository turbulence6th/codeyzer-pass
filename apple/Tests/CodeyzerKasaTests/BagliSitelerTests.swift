@testable import CodeyzerKasa
import Foundation
import XCTest

/// Bağlı siteler (CHROME_EKLENTISI.md 6.15): paketteki liste Android'dekinin aynısıdır; örnekler uygulamanın ve Android'in
/// testleriyle ortak (test-verileri/bagli-siteler/eslesme.json). Sonra iPhone otomatik doldurma uzantısının kuralları.
final class BagliSitelerTests: XCTestCase {
    private static let root = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()

    private struct Örnekler: Decodable {
        struct Eşleşme: Decodable {
            let record: String
            let page: String
            let match: String?
        }

        struct Hedef: Decodable {
            let record: String
            let targets: [String]
        }

        let matches: [Eşleşme]
        let targets: [Hedef]
    }

    private func örnekler() throws -> Örnekler {
        try JSONDecoder().decode(Örnekler.self, from: Data(contentsOf: Self.root.appendingPathComponent("test-verileri/bagli-siteler/eslesme.json")))
    }

    private func host(_ url: String) -> String {
        VaultCrypto.hostOf(url)!
    }

    func testPakettekiListeAndroiddekiyleAynıOlmalı() throws {
        let android = try Data(contentsOf: Self.root.appendingPathComponent("android/app/src/main/assets/linked_sites.json"))
        XCTAssertEqual(LinkedSites.bundled.withUTF8Buffer { Data($0) }, android, "node scripts/bagli-siteler.mjs")
    }

    func testOrtakÖrneklerAynıSiteBağlıSiteYaDaHiçbiri() throws {
        let cases = try örnekler().matches
        XCTAssertGreaterThan(cases.count, 10)
        for örnek in cases {
            let expected: SiteMatch? = örnek.match.map { $0 == "ayni" ? .same : .linked }
            XCTAssertEqual(LinkedSites.shared.match(record: host(örnek.record), page: host(örnek.page)), expected, "\(örnek.record) → \(örnek.page)")
        }
    }

    func testOrtakÖrneklerKaydınÖnerilebileceğiBağlıSiteler() throws {
        for örnek in try örnekler().targets {
            XCTAssertEqual(LinkedSites.shared.targets(host(örnek.record)), örnek.targets, örnek.record)
            for target in örnek.targets {
                XCTAssertTrue(LinkedSites.shared.linked(record: host(örnek.record), page: target), "\(örnek.record) → \(target)")
            }
        }
    }

    func testİkiYönlüGrupVeTekYönlüBağ() {
        let liste = LinkedSites(json: Data(#"{"shared": [["a.com", "b.com", "c.com"], ["c.com", "d.com"]], "oneWay": [{"from": ["eski.com", "eski2.com"], "to": ["yeni.com"]}]}"#.utf8))
        XCTAssertEqual(liste.match(record: "a.com", page: "b.com"), .linked)
        XCTAssertEqual(liste.match(record: "b.com", page: "a.com"), .linked)
        XCTAssertNil(liste.match(record: "a.com", page: "d.com"))
        XCTAssertEqual(liste.targets("c.com"), ["a.com", "b.com", "d.com"])
        XCTAssertEqual(liste.match(record: "eski.com", page: "yeni.com"), .linked)
        XCTAssertNil(liste.match(record: "yeni.com", page: "eski.com"))
        XCTAssertNil(liste.match(record: "eski.com", page: "eski2.com"))
        XCTAssertEqual(liste.match(record: "x.com", page: "x.com"), .same)
        XCTAssertNil(liste.match(record: "", page: "a.com"))
        XCTAssertEqual(liste.match(record: "a.com", page: "giris.a.com"), .same)
        XCTAssertTrue(liste.linked(record: "giris.eski.com", page: "yeni.com"))
        // Okunamayan liste boş sayılır: uzantı düşmez
        XCTAssertNil(LinkedSites(json: Data("{".utf8)).match(record: "a.com", page: "b.com"))
    }

    func testEşittirleYazılanAlanSiteyeGenişlememeli() {
        let alanlar = LinkedSites(json: Data(#"{"shared": [["meh.com", "=shop.univision.com"]], "oneWay": [{"from": ["heroku.com", "=soundok.koivis.com"], "to": ["=verify.salesforce.com"]}]}"#.utf8))
        // Sayfa tarafında o alan ve alt alanları
        XCTAssertEqual(alanlar.match(record: "heroku.com", page: "verify.salesforce.com"), .linked)
        XCTAssertEqual(alanlar.match(record: "heroku.com", page: "eu.verify.salesforce.com"), .linked)
        XCTAssertNil(alanlar.match(record: "heroku.com", page: "evilcorp.my.salesforce.com"))
        XCTAssertNil(alanlar.match(record: "heroku.com", page: "salesforce.com"))
        XCTAssertNil(alanlar.match(record: "heroku.com", page: "xverify.salesforce.com"))
        XCTAssertEqual(alanlar.match(record: "meh.com", page: "shop.univision.com"), .linked)
        XCTAssertNil(alanlar.match(record: "meh.com", page: "univision.com"))
        // Kayıt tarafında kaydın alanı o alan ya da alt alanı
        XCTAssertEqual(alanlar.match(record: "soundok.koivis.com", page: "verify.salesforce.com"), .linked)
        XCTAssertEqual(alanlar.match(record: "www.soundok.koivis.com", page: "verify.salesforce.com"), .linked)
        XCTAssertNil(alanlar.match(record: "koivis.com", page: "verify.salesforce.com"))
        XCTAssertNil(alanlar.match(record: "xsoundok.koivis.com", page: "verify.salesforce.com"))
        XCTAssertEqual(alanlar.match(record: "shop.univision.com", page: "meh.com"), .linked)
        XCTAssertNil(alanlar.match(record: "univision.com", page: "meh.com"))
        XCTAssertEqual(alanlar.match(record: "univision.com", page: "shop.univision.com"), .same)
        XCTAssertEqual(alanlar.targets("heroku.com"), ["verify.salesforce.com"])
        XCTAssertEqual(alanlar.targets("soundok.koivis.com"), ["verify.salesforce.com"])
        XCTAssertEqual(alanlar.targets("koivis.com"), [])
        XCTAssertEqual(alanlar.targets("meh.com"), ["shop.univision.com"])
        XCTAssertEqual(alanlar.targets("shop.univision.com"), ["meh.com"])
        XCTAssertEqual(alanlar.targets("univision.com"), [])
    }

    // MARK: - iPhone otomatik doldurma uzantısı

    private func kayit(_ id: String, _ url: String?, username: String = "deniz", title: String? = nil) -> VaultEntry {
        VaultCrypto.entry(id: id, hlc: "h", username: username, hasPassword: true, serviceName: title, url: url, android: nil)
    }

    func testBağlıSiteninHesabıSiteninHesaplarındanSonraGelmeli() {
        let kayitlar = [kayit("steam", "https://store.steampowered.com"), kayit("topluluk", "steamcommunity.com"), kayit("gh", "github.com"), kayit("eski", "discordapp.com")]
        let topluluk = AutofillSite.pages(["help.steamcommunity.com"])
        XCTAssertEqual(AutofillSite.matching(kayitlar, pages: topluluk).map(\.id), ["topluluk", "steam"])
        XCTAssertFalse(AutofillSite.isLinked(kayitlar[1], pages: topluluk))
        XCTAssertTrue(AutofillSite.isLinked(kayitlar[0], pages: topluluk))
        // Tek yönlü bağ
        XCTAssertEqual(AutofillSite.matching(kayitlar, pages: AutofillSite.pages(["discord.com"])).map(\.id), ["eski"])
        XCTAssertEqual(AutofillSite.matching(kayitlar, pages: AutofillSite.pages(["discordapp.com"])).map(\.id), ["eski"])
        XCTAssertEqual(AutofillSite.matching([kayit("yeni", "discord.com")], pages: AutofillSite.pages(["discordapp.com"])).map(\.id), [])
        // Listede seçilen bağlı hesap onay istemez (listede kaydın sitesi yazıyordu)
        let sites = AutofillSite.sites(["help.steamcommunity.com"])
        XCTAssertFalse(AutofillSite.needsConfirm(kayitlar[0], matched: AutofillSite.matching(kayitlar, pages: topluluk), sites: sites))
    }

    func testAppleYalnızAltAlanıYazdıysaBağSiteyeGenişlememeli() {
        let heroku = kayit("heroku", "https://dashboard.heroku.com/")
        XCTAssertEqual(AutofillSite.matching([heroku], pages: AutofillSite.pages(["verify.salesforce.com"])).map(\.id), ["heroku"])
        XCTAssertEqual(AutofillSite.matching([heroku], pages: AutofillSite.pages(["evilcorp.my.salesforce.com"])).map(\.id), [])
        XCTAssertEqual(AutofillSite.matching([heroku], pages: AutofillSite.pages(["Login.Salesforce.com"])).map(\.id), [])
        XCTAssertEqual(AutofillSite.suggested("heroku", domain: "verify.salesforce.com", in: [heroku])?.id, "heroku")
        XCTAssertNil(AutofillSite.suggested("heroku", domain: "evilcorp.my.salesforce.com", in: [heroku]))
        // Öneri salesforce.com'la değil verify.salesforce.com'la yazılır: iOS öneriyi alan adının alt alanlarında da gösterir
        XCTAssertEqual(AutofillSite.linked(PasswordSuggestion(site: "heroku.com", user: "g"), host: "dashboard.heroku.com"), [
            PasswordSuggestion(site: "verify.salesforce.com", user: "g · heroku.com"),
        ])
        // Kayıt tarafında da: koivis.com'un hesabı soundok.koivis.com'un bağlı sitesinde önerilmez
        XCTAssertEqual(AutofillSite.linked(PasswordSuggestion(site: "koivis.com", user: "d"), host: "koivis.com"), [])
        XCTAssertEqual(AutofillSite.linked(PasswordSuggestion(site: "koivis.com", user: "d"), host: "soundok.koivis.com"), [
            PasswordSuggestion(site: "soundok.music", user: "d · koivis.com"),
        ])
    }

    func testBağlıSiteninÖnerisiSeçilinceSorulmadanDoldurulmalı() {
        let kayitlar = [kayit("steam", "https://store.steampowered.com"), kayit("yeni", "discord.com")]
        XCTAssertEqual(AutofillSite.suggested("steam", domain: "steamcommunity.com", in: kayitlar)?.id, "steam")
        // Tek yönlü bağın tersi ve bağlı olmayan site: liste açılır
        XCTAssertNil(AutofillSite.suggested("yeni", domain: "discordapp.com", in: kayitlar))
        XCTAssertNil(AutofillSite.suggested("steam", domain: "github.com", in: kayitlar))
    }

    func testBağlıSitelerinÖnerileriKaydınSitesiyleYazılmalı() {
        // Uygulamadaki src/app/autofill.ts › linkedIdentities ile aynı: öneride kaydın kendi sitesi
        let steam = PasswordSuggestion(site: "steampowered.com", user: "oyuncu")
        XCTAssertEqual(AutofillSite.linked(steam, host: "store.steampowered.com"), [
            PasswordSuggestion(site: "steamcommunity.com", user: "oyuncu · steampowered.com"),
            PasswordSuggestion(site: "steamgames.com", user: "oyuncu · steampowered.com"),
        ])
        XCTAssertEqual(AutofillSite.linked(PasswordSuggestion(site: "discord.com", user: "deniz"), host: "discord.com"), [])
        XCTAssertEqual(AutofillSite.linked(PasswordSuggestion(site: "github.com", user: "deniz"), host: "github.com"), [])
    }
}
