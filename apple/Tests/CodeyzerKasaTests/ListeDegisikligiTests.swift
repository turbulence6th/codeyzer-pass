@testable import CodeyzerKasa
import XCTest

/// iPhone uzantısında liste ekrandayken mektupla gelen değişiklik (inceleme bulgusu O10): liste eşitleme bitince
/// güncellenir; görünen satırlar değiştiyse değişiklikten önce ya da hemen sonra başlayan dokunuş yok sayılır.
final class ListeDegisikligiTests: XCTestCase {
    private static func hesap(_ id: String, _ ad: String, kullanici: String = "deniz", parola: String = "gizli", url: String? = nil) -> VaultEntry {
        VaultCrypto.entry(id: id, hlc: "h", username: kullanici, hasPassword: !parola.isEmpty, serviceName: ad, url: url, android: nil)
    }

    private let adobe = ListeDegisikligiTests.hesap("ad", "Adobe", url: "https://adobe.com")
    private let gmail = ListeDegisikligiTests.hesap("gm", "Gmail", url: "https://mail.google.com")
    private let github = ListeDegisikligiTests.hesap("gh", "GitHub", url: "https://github.com")

    func testYalnizParolaDegistiyseSatirlarDegismez() {
        let yeniParola = Self.hesap("gm", "Gmail", parola: "yeni", url: "https://mail.google.com")
        XCTAssertFalse(AutofillListChange.changesRows(shown: [("Tüm hesaplar", [adobe, gmail])], latest: [("Tüm hesaplar", [adobe, yeniParola])]))
    }

    func testSiteyeUyanGirenSilinenVeAdiDegisenHesapSatirlariDegistirir() {
        let gorunen: [AutofillListChange.Section] = [("Tüm hesaplar", [adobe, gmail])]
        // github.com'da kaydı olmayan iPhone'a GitHub hesabı geldi: "Tüm hesaplar" ikiye bölünür
        XCTAssertTrue(AutofillListChange.changesRows(shown: gorunen, latest: [("github.com için", [github]), ("Diğer hesaplar", [adobe, gmail])]))
        XCTAssertTrue(AutofillListChange.changesRows(shown: gorunen, latest: [("Tüm hesaplar", [adobe, github, gmail])]))
        XCTAssertTrue(AutofillListChange.changesRows(shown: gorunen, latest: [("Tüm hesaplar", [adobe])]))
        XCTAssertTrue(AutofillListChange.changesRows(shown: gorunen, latest: [("Tüm hesaplar", [adobe, Self.hesap("gm", "Google", url: "https://mail.google.com")])]))
        XCTAssertTrue(AutofillListChange.changesRows(shown: gorunen, latest: [("Tüm hesaplar", [adobe, Self.hesap("gm", "Gmail", kullanici: "deniz2", url: "https://mail.google.com")])]))
        // Arama sonuçları da
        XCTAssertTrue(AutofillListChange.changesRows(shown: [("Sonuçlar", [gmail])], latest: [("Sonuçlar", [github, gmail])]))
        XCTAssertFalse(AutofillListChange.changesRows(shown: [("Sonuçlar", [])], latest: [("Sonuçlar", [])]))
    }

    func testListeDegisirkenYaDaHemenSonraBaslayanDokunusYokSayilir() {
        let degisti = Date(timeIntervalSince1970: 1_000)
        // Liste hiç değişmediyse her dokunuş
        XCTAssertTrue(AutofillListChange.acceptsTap(beganAt: degisti, listChangedAt: nil))
        // Değişiklikten önce başlayan dokunuş (parmak eski satırdaydı) ve hemen sonra başlayan
        XCTAssertFalse(AutofillListChange.acceptsTap(beganAt: degisti.addingTimeInterval(-0.3), listChangedAt: degisti))
        XCTAssertFalse(AutofillListChange.acceptsTap(beganAt: degisti.addingTimeInterval(0.5), listChangedAt: degisti))
        // Yeni listeyi görüp dokunan
        XCTAssertTrue(AutofillListChange.acceptsTap(beganAt: degisti.addingTimeInterval(AutofillListChange.settleTime), listChangedAt: degisti))
        XCTAssertTrue(AutofillListChange.acceptsTap(beganAt: degisti.addingTimeInterval(2), listChangedAt: degisti))
    }
}
