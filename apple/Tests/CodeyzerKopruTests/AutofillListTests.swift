import CodeyzerKopru
import XCTest

/// Mac otomatik doldurma uzantısının listesi ve arama kutusundaki Enter (inceleme bulgusu O9): Enter ancak arama
/// yazılmışsa ya da siteye uyan hesap varsa hesap seçer.
final class AutofillListTests: XCTestCase {
    // Bölüm başlıkları arayüz metnidir: testler kaynak dilde (Türkçe) karşılaştırır (AGENTS.md 16)
    override func setUp() {
        Loc.locale = "tr"
    }

    private static func hesap(_ id: String, _ title: String, host: String, eslesen: Bool = false) -> AutofillAccount {
        AutofillAccount(id: id, title: title, username: "deniz", host: host, hasPassword: true, hasCode: false, matched: eslesen)
    }

    private let adobe = AutofillListTests.hesap("ad", "Adobe", host: "adobe.com")
    private let gmail = AutofillListTests.hesap("gm", "Gmail", host: "google.com")
    private let github = AutofillListTests.hesap("gh", "GitHub", host: "github.com", eslesen: true)
    private let gitlab = AutofillListTests.hesap("gl", "GitLab", host: "gitlab.com", eslesen: true)

    func testSiteyeUyanHesapYokkenBosAramadaEnterHesapSecmez() {
        // Kaydı olmayan sitede (paypa1.com) liste bütün kasadır; ilk satır alfabedeki ilk hesap
        let hesaplar = [adobe, gmail]
        let bolumler = AutofillList.sections(hesaplar, query: "", siteName: "paypa1.com")
        XCTAssertEqual(bolumler, [AutofillList.Section(title: "Tüm hesaplar", accounts: [adobe, gmail])])
        XCTAssertNil(AutofillList.enterChoice(hesaplar, query: ""))
        XCTAssertNil(AutofillList.enterChoice(hesaplar, query: "   "))
    }

    func testBosAramadaEnterSiteyeUyanIlkHesabiSecer() {
        let hesaplar = [adobe, github, gitlab, gmail]
        let bolumler = AutofillList.sections(hesaplar, query: "", siteName: "github.com")
        XCTAssertEqual(bolumler.map(\.title), ["github.com için", "Diğer hesaplar"])
        XCTAssertEqual(bolumler.map(\.accounts), [[github, gitlab], [adobe, gmail]])
        XCTAssertEqual(AutofillList.enterChoice(hesaplar, query: ""), github)
        // Sitenin adı bilinmiyorsa (uygulamadan gelen istek)
        XCTAssertEqual(AutofillList.sections([github], query: "", siteName: nil), [AutofillList.Section(title: "Bu site için", accounts: [github])])
    }

    func testBagliSiteninHesabiSiteninHesaplarindanSonraKendiSitesiyleGorunur() {
        // CHROME_EKLENTISI.md 6.15: uygulama bağlı siteden uyanı matched ve linked işaretler
        let steam = AutofillAccount(id: "st", title: "Steam", username: "oyuncu", host: "store.steampowered.com", hasPassword: true, hasCode: false, matched: true, linked: true)
        let pin = AutofillAccount(id: "pin", title: "Steam PIN", username: "", host: "steampowered.com", hasPassword: true, hasCode: false, matched: true, linked: true)
        let topluluk = AutofillListTests.hesap("tp", "Topluluk", host: "steamcommunity.com", eslesen: true)
        let hesaplar = [adobe, steam, pin, topluluk]
        let bolumler = AutofillList.sections(hesaplar, query: "", siteName: "steamcommunity.com")
        XCTAssertEqual(bolumler.map(\.accounts), [[topluluk, steam, pin], [adobe]])
        XCTAssertEqual(AutofillList.detail(steam), "oyuncu · store.steampowered.com")
        XCTAssertEqual(AutofillList.detail(pin), "steampowered.com")
        XCTAssertEqual(AutofillList.detail(topluluk), "deniz")
        // Enter bağlı hesabı seçmez: kullanıcı kaydın sitesini görüp kendisi seçer
        XCTAssertEqual(AutofillList.enterChoice(hesaplar, query: ""), topluluk)
        XCTAssertNil(AutofillList.enterChoice([adobe, steam], query: ""))
    }

    func testAramaYazilmissaEnterIlkSonucuSecer() {
        let hesaplar = [adobe, github, gmail]
        // Arama bütün kasada: siteye uymayan hesap da seçilir (kullanıcı onu kendisi aradı)
        XCTAssertEqual(AutofillList.sections(hesaplar, query: "ADO", siteName: "github.com"), [AutofillList.Section(title: "Sonuçlar", accounts: [adobe])])
        XCTAssertEqual(AutofillList.enterChoice(hesaplar, query: "ADO"), adobe)
        // Adreste ve kullanıcı adında da aranır
        XCTAssertEqual(AutofillList.enterChoice(hesaplar, query: "google"), gmail)
        XCTAssertEqual(AutofillList.enterChoice(hesaplar, query: " deniz "), adobe)
        // Sonuç yoksa bir şey seçilmez
        XCTAssertEqual(AutofillList.sections(hesaplar, query: "yok", siteName: nil), [AutofillList.Section(title: "Sonuçlar", accounts: [])])
        XCTAssertNil(AutofillList.enterChoice(hesaplar, query: "yok"))
    }
}
