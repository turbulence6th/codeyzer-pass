@testable import CodeyzerKasa
import Foundation
import XCTest

/// Kayıt edilebilir alan adı (inceleme bulgusu O2): paketteki liste Android'dekinin aynısıdır, beklenenler JS'teki siteOf'un
/// (tldts) sonuçlarıdır; örnekler Android'in SitesTest'iyle aynı. Sonra iPhone otomatik doldurma uzantısının kuralları.
final class SitelerTests: XCTestCase {
    /// Android'in paketindeki liste: scripts/android-listeleri.mjs ikisini birlikte yazar.
    private static let androidList = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        .appendingPathComponent("android/app/src/main/assets/public_suffixes.txt")
    private let list = PublicSuffixList.shared

    func testPakettekiListeAndroiddekiyleAynıOlmalı() throws {
        let android = try Data(contentsOf: Self.androidList)
        XCTAssertEqual(PublicSuffixList.bundled.withUTF8Buffer { Data($0) }, android, "node scripts/android-listeleri.mjs --swift")
    }

    func testListedekiHerKuralİkiliAramaylaBulunmalı() throws {
        // Baştaki açıklama boş satırla biter; arama sıralamaya dayanır, sırası bozuk kural bulunamazdı
        let lines = try String(contentsOf: Self.androidList, encoding: .utf8).components(separatedBy: "\n")
        let rules = lines.drop(while: { !$0.isEmpty }).dropFirst().filter { !$0.isEmpty }
        XCTAssertGreaterThan(rules.count, 10_000)
        let wrong = rules.filter { rule in
            if rule.hasPrefix("!") { return list.registrableDomain(String(rule.dropFirst())) != String(rule.dropFirst()) }
            if rule.hasPrefix("*.") { return list.registrableDomain("codeyzer-deneme." + rule.dropFirst(2)) != nil }
            return list.registrableDomain(rule) != nil
        }
        XCTAssertEqual(wrong.count, 0, "Bulunamayan kurallar: \(wrong.prefix(5))")
    }

    func testAltAlanAdlarıAynıSiteÜlkeUzantılarıKayıtEdilebilirAlanAdınaDahilOlmalı() {
        XCTAssertEqual(list.site("gist.github.com"), "github.com")
        XCTAssertEqual(list.site("GitHub.com."), "github.com")
        XCTAssertEqual(list.site("giris.isbank.com.tr"), "isbank.com.tr")
        XCTAssertEqual(list.site("www.bbc.co.uk"), "bbc.co.uk")
        XCTAssertEqual(list.site("us04web.zoom.us"), "zoom.us")
        // Önceki yaklaşımın kısa ikinci düzey listesinde yoktu: com.tw'nin kendisi site sayılıyordu
        XCTAssertEqual(list.site("x.shop.com.tw"), "shop.com.tw")
    }

    func testHerkesinAltAlanAdıAldığıOrtakAlanlardaHerAltAlanAyrıSiteOlmalı() {
        XCTAssertEqual(list.site("deniz.github.io"), "deniz.github.io")
        XCTAssertEqual(list.site("a.kotu.github.io"), "kotu.github.io")
        XCTAssertEqual(list.site("proje.vercel.app"), "proje.vercel.app")
        XCTAssertEqual(list.site("blog.blogspot.com"), "blog.blogspot.com")
        // Ortak sonekin kendisi kayıt edilebilir değil: site adın kendisidir (JS: getDomain null, siteOf host)
        XCTAssertNil(list.registrableDomain("github.io"))
        XCTAssertEqual(list.site("github.io"), "github.io")
    }

    func testJokerVeİstisnaKurallarıListedekiGibiİşlemeli() {
        // *.ck: her ikinci düzey ortak sonektir; !www.ck istisnadır
        XCTAssertEqual(list.site("a.b.ck"), "a.b.ck")
        XCTAssertEqual(list.site("www.ck"), "www.ck")
        XCTAssertEqual(list.site("x.www.ck"), "www.ck")
    }

    func testIPAdresiTekEtiketliAdVePunycode() {
        XCTAssertEqual(list.site("192.168.1.1"), "192.168.1.1")
        XCTAssertNil(list.registrableDomain("192.168.1.1"))
        XCTAssertEqual(list.site("[::1]"), "[::1]")
        XCTAssertEqual(list.site("localhost"), "localhost")
        // Listede olmayan uzantı tek etiketlik ortak sonek sayılır ("*" kuralı; tldts de böyle)
        XCTAssertEqual(list.site("yazici.nas.local"), "nas.local")
        XCTAssertEqual(list.site("a.deneme.localhost"), "deneme.localhost")
        // Boş etiketli bozuk ad kısaltılmaz
        XCTAssertNil(list.registrableDomain("a..github.com"))
        // Tarayıcı sayfanın adını punycode verir; kayıtta Türkçe yazılmış olabilir (URLComponents.host da Türkçe verir)
        XCTAssertEqual(list.site("giris.örnek.com.tr"), "xn--rnek-4qa.com.tr")
        XCTAssertEqual(list.site("xn--rnek-4qa.com.tr"), list.site("örnek.com.tr"))
    }

    func testAdresinSitesiAynıysaSiteninAdresidir() {
        XCTAssertTrue(list.isSite("github.com", of: "gist.github.com"))
        XCTAssertTrue(list.isSite("github.com", of: "GitHub.com."))
        XCTAssertFalse(list.isSite("github.com", of: "evilgithub.com"))
        XCTAssertFalse(list.isSite("github.com", of: "github.com.evil.com"))
        XCTAssertFalse(list.isSite("github.com", of: nil))
        XCTAssertTrue(list.isSite("deniz.github.io", of: "x.deniz.github.io"))
        XCTAssertFalse(list.isSite("deniz.github.io", of: "kotu.github.io"))
        // Önceki sürümün yaklaşık alan adları: ortak sonek hiçbir alt alanın sitesi değil, IP'nin son iki parçası IP'nin değil
        XCTAssertFalse(list.isSite("github.io", of: "deniz.github.io"))
        XCTAssertFalse(list.isSite("1.1", of: "192.168.1.1"))
        XCTAssertTrue(list.isSite("192.168.1.1", of: "192.168.1.1"))
        XCTAssertTrue(list.isSite("xn--rnek-4qa.com.tr", of: "giris.örnek.com.tr"))
    }

    // MARK: - iPhone otomatik doldurma uzantısı

    private func kayit(_ id: String, _ url: String?) -> VaultEntry {
        VaultCrypto.entry(id: id, hlc: "h", username: "deniz", hasPassword: true, serviceName: nil, url: url, android: nil)
    }

    func testListeninÜstündeSadeceSayfanınSitesininKayıtlarıOlmalı() {
        let kayitlar = [kayit("deniz", "https://deniz.github.io"), kayit("kotu", "https://kotu.github.io/giris"), kayit("gh", "github.com/login"), kayit("adressiz", nil)]
        XCTAssertEqual(AutofillSite.matching(kayitlar, sites: AutofillSite.sites(["kotu.github.io"])).map(\.id), ["kotu"])
        XCTAssertEqual(AutofillSite.matching(kayitlar, sites: AutofillSite.sites(["gist.github.com", "x.deniz.github.io"])).map(\.id), ["deniz", "gh"])
        XCTAssertEqual(AutofillSite.sites(["gist.github.com", "github.com", "deniz.github.io"]), ["github.com", "deniz.github.io"])
    }

    func testÖneriDeposunaKaydınSitesiYazılmalı() {
        // Uygulamadaki src/app/autofill.ts › siteOf gibi
        XCTAssertEqual(AutofillSite.suggestion(for: kayit("a", "https://deniz.github.io/blog")), "deniz.github.io")
        XCTAssertEqual(AutofillSite.suggestion(for: kayit("b", "https://us04web.zoom.us/j/1")), "zoom.us")
        XCTAssertEqual(AutofillSite.suggestion(for: kayit("c", "https://192.168.1.1")), "192.168.1.1")
        XCTAssertEqual(AutofillSite.suggestion(for: kayit("d", "x.shop.com.tw")), "shop.com.tw")
        XCTAssertNil(AutofillSite.suggestion(for: kayit("e", nil)))
    }

    func testSiteyeUymayanHesapOnaylaDoldurulmalı() {
        // Aranıp seçilen başka sitenin hesabı onay ister (inceleme bulgusu H5); siteye uyan ve site bilinmeyen istek sormaz
        let kayitlar = [kayit("gh", "https://github.com"), kayit("slack", "https://slack.com")]
        let sites = AutofillSite.sites(["github.com"])
        let uyanlar = AutofillSite.matching(kayitlar, sites: sites)
        XCTAssertFalse(AutofillSite.needsConfirm(kayitlar[0], matched: uyanlar, sites: sites))
        XCTAssertTrue(AutofillSite.needsConfirm(kayitlar[1], matched: uyanlar, sites: sites))
        XCTAssertFalse(AutofillSite.needsConfirm(kayitlar[1], matched: [], sites: []))
    }

    func testÖneriAncakKaydıHâlâÖnerininSitesindeyseDoldurulmalı() {
        let kayitlar = [kayit("deniz", "https://deniz.github.io"), kayit("gh", "https://github.com")]
        XCTAssertEqual(AutofillSite.suggested("deniz", domain: "deniz.github.io", in: kayitlar)?.id, "deniz")
        XCTAssertEqual(AutofillSite.suggested("gh", domain: "github.com", in: kayitlar)?.id, "gh")
        // Önceki sürümün yaklaşık alan adıyla yazılmış öneri kotu.github.io'da da çıkar: sorulmadan doldurulmaz
        XCTAssertNil(AutofillSite.suggested("deniz", domain: "github.io", in: kayitlar))
        // Kaydın adresi öneri yazıldıktan sonra başka cihazda değişti; önerinin alan adı yok; kayıt silindi
        XCTAssertNil(AutofillSite.suggested("gh", domain: "gitlab.com", in: kayitlar))
        XCTAssertNil(AutofillSite.suggested("gh", domain: nil, in: kayitlar))
        XCTAssertNil(AutofillSite.suggested("silinen", domain: "github.com", in: kayitlar))
    }
}
